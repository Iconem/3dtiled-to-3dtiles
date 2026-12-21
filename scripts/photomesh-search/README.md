# Photomesh search

The scripts behind the worldwide search for public, streamable photomeshes, splats and colour point clouds
(2026-12-05 and 2026-12-06). How they fit together, what they found and how to run them again:
[Finding public photomeshes](https://docs.3dtiled.iconem.com/docs/guide/photomesh-search)
(`apps/docs/content/docs/guide/photomesh-search.mdx`).

- `arcgis/`: every public ArcGIS Online integrated mesh (harvest, probe, post, geo, cand, select, final, nodes)
- `3dtiles/`: 3D Tiles outside ArcGIS (GitHub code search, VC Map, Skyline, CKAN, Wayback, probe, merge)
- `splats/`: walk a Gaussian-splat 3D Tiles set (`crawl.py`)
- `esri-only/`: the Esri integrated meshes of terrain-viewer's coverage layer that no set held (dedupe, probe, geocode, classify, add, check-bounds; 2026-12-08)
- `esri-catalogue/`: the whole ArcGIS Online integrated-mesh catalogue (crawl, dedupe, probe, classify, bake, place; 2026-12-08)
- `search6/`: ArcGIS Online colour point clouds, every 3D Tiles splat service, PLATEAU's textured city models (2026-12-19)
- `search7/`: the US lidar surveys of USGS 3DEP and NOAA as EPT, the ArcGIS 3D-object layers that name an open licence (2026-12-20)
- `search8/`: the cities of the coverage page without a scan (ArcGIS items since the last crawl, city ArcGIS servers, Entwine samples), and the GSD or point density the sources state (2026-12-21)

They read public endpoints only, and save no token, cookie or signed URL. Run Python with `-I`.
