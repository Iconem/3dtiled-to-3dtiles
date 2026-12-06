# Photomesh search

The scripts behind the worldwide search for public, streamable photomeshes, splats and colour point clouds
(2026-12-05 and 2026-12-06). How they fit together, what they found and how to run them again:
[Finding public photomeshes](https://docs.3dtiled.iconem.com/docs/guide/photomesh-search)
(`apps/docs/content/docs/guide/photomesh-search.mdx`).

- `arcgis/`: every public ArcGIS Online integrated mesh (harvest, probe, post, geo, cand, select, final, nodes)
- `3dtiles/`: 3D Tiles outside ArcGIS (GitHub code search, VC Map, Skyline, CKAN, Wayback, probe, merge)
- `splats/`: walk a Gaussian-splat 3D Tiles set (`crawl.py`)

They read public endpoints only, and save no token, cookie or signed URL. Run Python with `-I`.
