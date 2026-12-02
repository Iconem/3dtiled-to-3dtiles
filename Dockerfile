# Multi-stage build for the three runnable pieces of this repo:
#   - tile-server: the live <format> -> OGC 3D Tiles middleware (packages/tile-server)
#   - viewer:      apps/viewer ("3D Tiled", React + vite build) — also serves the legacy standalone
#                  vanilla-viewer.html at /vanilla-viewer, built into the same dist/
#   - docs:        apps/docs (Fumadocs/Next), with the slides/ deck served at /docs/slides/ — kept as its OWN service; its search API needs a live
#                  Node server, not just static files, so it can't fold into the viewer's static
#                  dist/ the way vanilla-viewer.html does. If you put a reverse proxy in front of all
#                  three, route /docs + its asset/API routes (see docker-compose.yml's comment) at
#                  this service and everything else at viewer — matching what apps/viewer's own
#                  vite dev-server proxy already does for local dev.
#
# Build + run all three:
#   docker compose up --build
# Build just one image:
#   docker build --target tile-server -t 3dtiles-tile-server .
#   docker build --target viewer      -t 3dtiles-viewer .
#   docker build --target docs        -t 3dtiles-docs .

FROM node:22-slim AS base
RUN corepack enable
WORKDIR /app

# ---- deps: install the whole workspace once, shared by all three build paths below ----
# Copies packages/, apps/viewer/, AND apps/docs/ in full (not package.json-only layer-caching) —
# NOT just for cache-simplicity like packages/ (small JS packages, not worth the COPY-glob
# gymnastics pnpm workspace:* resolution would otherwise need), but because apps/docs' own
# `"postinstall": "fumadocs-mdx"` script runs automatically as part of THIS install step and needs
# its real source.config.ts + content/ already present — package.json alone isn't enough, and a
# failing postinstall here fails `pnpm install` for every target, not just docs.
FROM base AS deps
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml .npmrc ./
# pnpm applies these during the install (package.json's pnpm.patchedDependencies) and refuses to install without them
COPY patches patches
COPY packages packages
COPY apps/viewer apps/viewer
COPY apps/docs apps/docs
RUN pnpm install --frozen-lockfile

# ---- viewer: vite build → static dist/, served by a tiny static file server ----
FROM deps AS viewer-build
# Baked PERMANENTLY into the static bundle at `docker build` time (see apps/viewer/src/lib/
# formats.ts's MW export) — setting this in a compose file's `environment:` block does nothing,
# since a container's runtime env is invisible to an already-built static JS bundle. Prefer the
# RUNTIME-configurable TILE_SERVER_URL env var instead (see docker-entrypoint.sh + public/
# env-config.js below) for a deployment where the tile-server lives on its own domain/origin (e.g.
# behind Traefik, one Host-routed subdomain per service) — it takes effect on container restart, no
# rebuild needed. This ARG stays as a build-time-only alternative for anyone who prefers it. Empty
# by default — apps/viewer falls back to same-host-port-3001 (correct for local dev and this repo's
# own bundled docker-compose.yml, where viewer and tile-server really do share a host, just on
# different ports).
ARG VITE_TILE_SERVER_URL=""
ENV VITE_TILE_SERVER_URL=${VITE_TILE_SERVER_URL}
RUN pnpm --filter 3d-tiled build

FROM node:22-slim AS viewer
RUN npm install -g serve@14
WORKDIR /app
COPY --from=viewer-build /app/apps/viewer/dist ./dist
COPY apps/viewer/docker-entrypoint.sh /usr/local/bin/docker-entrypoint.sh
RUN chmod +x /usr/local/bin/docker-entrypoint.sh
EXPOSE 3000
# Regenerates dist/env-config.js from $TILE_SERVER_URL and $DOCS_URL on every container start — see
# the script's own comment. This is what actually makes those URLs configurable per-deployment
# without rebuilding the image; the VITE_* build args above only ever take effect at `docker build`
# time. Set DOCS_URL in your compose file's `environment:` block when docs lives on its own
# subdomain (e.g. behind Traefik) — without it, apps/viewer falls back to guessing
# <this host>:3002/docs, which is wrong once viewer and docs aren't on the same host.
ENTRYPOINT ["docker-entrypoint.sh"]
# `serve`'s SPA fallback would break the adapters' "real 404 for a missing optional file" probing
# (see vite.config.ts's own comment on this) — -s only rewrites a bare `/` request, not every path.
# `dist/serve.json` (vite's publicDir → apps/viewer/public/serve.json) supplies the /vanilla-viewer
# extension-less rewrite that vite's OWN dev-only middleware handles in `pnpm dev`.
CMD ["serve", "-l", "3000", "dist"]

# ---- docs: next build → static files, its own service (see the Traefik-routing note up top) ----
FROM deps AS docs-build
COPY CHANGELOG.md ./
# Optional page-view counting (see deploy/analytics): the static pages are built here, so these are build args.
ARG NEXT_PUBLIC_UMAMI_SRC=""
ARG NEXT_PUBLIC_UMAMI_WEBSITE_ID=""
ENV NEXT_PUBLIC_UMAMI_SRC=${NEXT_PUBLIC_UMAMI_SRC}
ENV NEXT_PUBLIC_UMAMI_WEBSITE_ID=${NEXT_PUBLIC_UMAMI_WEBSITE_ID}
ENV DOCS_STATIC_EXPORT=1
ENV DOCS_BASE_PATH=""
RUN pnpm --filter docs build

# ---- slides: the open-slide deck (slides/) -> static files, served by the docs image at /docs/slides/ ----
# slides/ is its own pnpm root with its own lockfile, outside the workspace installed in `deps`, so it
# gets its own install. SLIDES_BASE is the sub-path its assets and routes are built for; `pnpm build`
# also copies index.html onto every route of the single-page app (scripts/static-routes.mjs), since
# `serve` below has no rewrite to it. No route of the docs site lives under /docs/slides/.
FROM base AS slides-build
WORKDIR /app/slides
COPY slides/package.json slides/pnpm-lock.yaml slides/pnpm-workspace.yaml ./
RUN pnpm install --frozen-lockfile
COPY slides ./
ENV SLIDES_BASE=/docs/slides/
RUN pnpm build
# The PDF lives on the `slide-decks` release ("Media: slide decks", refreshed by docs-pages.yml), never in git; fetched here so the docs page can open it in place
# (same origin, served as application/pdf). ADD re-checks the URL on every build, so a re-uploaded PDF is picked up.
ADD https://github.com/jo-chemla/3dtiled-to-3dtiles/releases/download/slide-decks/3dtiled.pdf dist/pdf/3dtiled.pdf
RUN chmod 644 dist/pdf/3dtiled.pdf

# Every page, the search index and the og images are files by now; no Next.js server runs.
FROM node:22-slim AS docs
RUN npm install -g serve@14
WORKDIR /app
COPY --from=docs-build /app/apps/docs/out ./out
COPY --from=slides-build /app/slides/dist ./out/docs/slides
EXPOSE 3002
# `out/serve.json` (apps/docs/public/serve.json) redirects / and sets the search index's type.
CMD ["serve", "-l", "3002", "out"]

# ---- tile-server: the Node middleware, no build step needed (plain ESM) ----
# `packages/` (source + its per-package node_modules symlinks) is already correct from `deps` — don't
# re-COPY it from a plain `COPY . .`: pnpm's strict linking means each package resolves deps through
# its OWN node_modules, not just a hoisted root one, so re-copying from the build context would wipe
# those symlinks and break resolution (e.g. @gltf-transform/core inside packages/tile-server missing).
FROM deps AS tile-server
ENV TILE_PORT=3001
# Tiles decoded and encoded on worker threads (one per core but one, at most 8; about 50 MB each), not on the thread
# that answers every request. TILED_WORKERS=0 in the stack puts them back on it.
ENV TILED_WORKERS=auto
EXPOSE 3001
# TLS_REJECT_UNAUTHORIZED=1 opts back into strict cert verification (server.js relaxes it by
# default — this is a read-only dev proxy for public tilesets, see server.js's own comment).
CMD ["node", "packages/tile-server/server.js"]
