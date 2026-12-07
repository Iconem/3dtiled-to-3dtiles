# Resume note (2026-12-07, before laptop sleep)

Main worktree clean, pushed: origin/main = de9e9ee (lightbox a9b8668, sources table fb347cf, splat/camera/colour de9e9ee).

Still running (check with task_status / thread read before repeating):
- Viewer aggregate loading — branch fix/aggregate-set-loading-cors, worktree t3-356d17f8-0af7ddc158a2f373. Crashed once, resumed. Proxy path .json fix, footprint gate, cache, check scripts.
- Footprints — child thread ...2a350dfb...; re-baking photomeshes-world 2–6, pointclouds-world, restricted-meshes, vendor-meshes.

Then:
1. Merge both branches (CHANGELOG conflicts: keep both, then regenerate changelog.mdx with sync-changelog).
2. Merge search4/vendors.json (314 records): vendor → vendor-meshes, agency → photomeshes-world/pointclouds-world; drop the 9 "same dataset as known"; check point-cloud colour (Wisconsin). Bake bounds for the new ones.
3. Fix "SÃ£o Paulo" mojibake in pointclouds-world.json.
4. Push, dispatch desktop.yml + desktop-unix.yml on jo-chemla AND Iconem.
5. Nudge the terrain-viewer agent (thread mcp:d6566235-4de2-4dbe-993c-ca63afeb579d) to rebuild layers; give it the footprint format change.
6. Ask Jonathan before replacing docs-media screenshots (new ones: a3f1c11afa44b7b8\...\scratchpad\shots-jpg-new).
7. Remove the agent worktrees' node_modules junctions with [System.IO.Directory]::Delete before removing worktrees.
