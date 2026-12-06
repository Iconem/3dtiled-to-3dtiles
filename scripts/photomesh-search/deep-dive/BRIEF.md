# Deep-dive search for public streamable 3D city data (brief shared by all agents)

Goal: find large, textured, already-tiled city or regional 3D datasets that stream publicly without login, that are
NOT yet known. Wanted, in order: photogrammetry meshes (3D Tiles `tileset.json` or I3S SceneServer IntegratedMesh),
Gaussian-splat 3D Tiles, colour aerial point clouds (3D Tiles pnts, COPC, Potree, EPT). Not wanted: untextured LoD1/LoD2
buildings, terrain only, download-only zips/OBJ.

Scratchpad: a working folder of your own (called <scratch> below)
- Known URLs (2,057, do not report again): `known-urls.txt`
- Earlier results to avoid repeating: `search2\found.json` (1,223 records, incl. failures) and `photomesh-world.json`
- City list: `search2\dl\geonames\cities15000.txt` (GeoNames TSV: name col 2, lat 5, lon 6, country 9, population 15)
- Reusable scripts (read their headers): `search2\scripts\probe-3dtiles.mjs` (tests a 3D Tiles or I3S URL: anonymous
  access, CORS, location, size, textured leaf), `pw\scripts\probe.py`, `pw\scripts\harvest.py` (ArcGIS Online search
  split by bbox), `search2\scripts\github-code-search.mjs` (needs `gh`, logged in), `vcmap-scan.mjs`, `skyline-rest.mjs`.

Method per city (adapt): ArcGIS Online search with a bbox around the city (`/sharing/rest/search?q=type:"Scene Service"
OR type:"3DTiles Service"&bbox=...`), ArcGIS Hub/Enterprise portals of the city and its region (`<portal>/sharing/rest/search`),
the city's and region's open-data portal and 3D/digital-twin viewer (read the viewer's JS/config for tileset URLs),
web searches in the local language with templates such as `"<city>" "tileset.json"`, `"<city>" 3D mesh open data`,
`"<city>" maillage 3D` / `Stadtmodell texturiert` / `modelo 3D malla` / `3D 实景` / `3Dメッシュ` / `реалистичная 3D модель`,
`"<city>" digital twin 3D tiles`, `site:<gov domain> tileset.json`. Also GitHub code search for the city name plus
`tileset.json`.

Test every candidate with probe-3dtiles.mjs (or probe.py for I3S). Never report a URL you did not open.

Output: append records to your own part file `search3\parts\<your-part>.json` (JSON array; write it incrementally),
fields: name, country (ISO3), city, format ("3dtiles"|"i3s"|"potree"|"copc"|"ept"), url, cors (bool), needs ("" or
"referer:<value>" | "cookie" | "token"), textured (true/false/"splat"/"rgb-points"), licence (as stated, or "not stated",
or "vendor demo, not declared open data"), vendor (bool), provider, year, lon, lat, approxKm2, tested ("ok" | "fail:<why>"),
source (how found), notes. Keep any new script you write in `search3\scripts\` (readable, parameterised, no secrets).

Rules: public endpoints only; no logins, no CAPTCHA solving; never save or print tokens, cookies, API keys or signed
URLs (describe the mechanism instead; a public embed parameter that a public page serves to every visitor is fine,
noted as such); low request rates; post nothing anywhere. Stop after about 3 hours of work or when returns fall off.

Report back: counts by country and format, the most notable finds (with size), what worked and what was dry.
