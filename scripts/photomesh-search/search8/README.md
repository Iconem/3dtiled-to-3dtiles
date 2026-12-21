# The cities without a scan, and stated resolutions (2026-12-21)

The pass after `../search7/`. It started from the [city coverage page](https://docs.3dtiled.iconem.com/docs/guide/city-coverage):
which of the 505 cities of a million and more, and of the 20 largest cities of every country, have no mesh, point
cloud or splat tileset over half of their centre (lidar blankets hidden), and is there a public, streamed dataset for
them that no set holds?

**Result: almost nothing new.** 431 of the 505 cities and 2,934 of the 3,204 had no scan before the pass, and the
same after. `open` 11,813 → 11,820, `world` 15,502 → 15,509, `world-all` 17,851 → 17,858: eight small site layers
published on ArcGIS Online since the last crawl, and one removed. What the pass did add is the resolution the sources
state: `gsdCm` on 62 meshes and splat tilesets, `density` on 10 more point clouds.

## What was looked at

| Source | Found | Kept |
| --- | --- | --- |
| ArcGIS Online items modified since 2026-12-17 (integrated meshes, point-cloud scene layers, 3D Tiles services; the `../search6/` pipeline) | 89 items | 8: 4 `esri-sites`, 1 `photomeshes-world` (an aerial mesh of 6.5 km² east of Hsinchu), 2 `splats-world`, 1 `esri-pointclouds` |
| Entwine's public EPT samples (`na-c.entwine.io`) | 6 resources | 0: Dublin and New York are twins of entries the sets hold, 4 are software samples |
| The public ArcGIS Server directories of 50 cities without a scan (`ags-scenes.mjs`, `ags-hosts.txt`) | 20 answer, 1 lists scene services (Jakarta, 29) | 0: Jakarta's are building and BIM layers of single districts, no licence stated |
| National and city portals, by web search: Poland (GUGiK 3D mesh), Prague, Melbourne, Brussels, Stockholm and Gothenburg, Tampere and Oulu, Bergen, Trondheim and Stavanger, Graz, Innsbruck and Klagenfurt, Bern, Winterthur and Lausanne, Toulouse, Montpellier, Nice and Bordeaux, Montréal, Québec, Ottawa, Calgary and Edmonton, Genoa, Naples, Florence, Palermo and Bari | meshes as OBJ downloads (GUGiK, Prague, Melbourne, Trondheim as 3ds); North Rhine-Westphalia's and Lyon's streamed meshes, which the sets hold | 0 |
| Natural Resources Canada's CanElevation point clouds (COPC on AWS) | one grid of tiles per acquisition project | 0: a tile of a grid is not a dataset |
| Cesium ion | not searched | 0: an ion asset needs a token exchanged per asset, which the tile server does not do, so no entry could load |

Every drop and each source left out, with its reason: `drops.jsonl`.

The cities that stay without a scan are where the earlier passes found nothing either: China (109 of the 505),
India (45), the United States (27: their 3DEP surveys are county-wide and count as blankets), Brazil (20), Russia,
Mexico, Pakistan, South Korea, Indonesia, Nigeria.

One entry left: the Buitrago del Lozoya point cloud, added on 2026-12-20 when it answered without a token, asks for
one again.

## Stated GSD and point density

`gsd.mjs crawl` lists the 25,515 public items of the three ArcGIS Online catalogues (314 search requests, no key) and
keeps the 92 whose title, snippet, description or tags state a ground sample distance or a point density.
`gsd.mjs apply` matches them to set entries by service and writes one field on the entry's line:

- `gsdCm` (number, centimetres) on a mesh or a splat tileset: 62 entries, from 1 cm (four site meshes in Perth) to
  18 cm (Linz);
- `density` (number, points per m², the field `pointclouds-world` already used) on a point cloud: 10 entries.

Only a figure the source states, with the words that state it (`gsd-applied.json`). A pulse density is not a point
density and is left out; an item that states two different figures is left alone.
`scripts/coverage-stats/city-coverage.mjs` shows `gsdCm` in the dataset list of the coverage page, before the GSD it
reads from a name.

## Running it again

```bash
node uncovered.mjs 1m            # the cities without a scan, by country (top20 for the other list)

# ArcGIS Online items since a date: crawl, dedupe, probe, classify, bake, place (work files outside the repo or in ../search6/work)
node ../search6/agol-crawl.mjs --q='typekeywords:"IntegratedMesh"' --since=2026-12-17 --out=<work>/im-new.json
node ../search6/agol-crawl.mjs --q='type:"Scene Service" AND typekeywords:"PointCloud"' --since=2026-12-17 --out=<work>/pc-new.json
node ../search6/agol-crawl.mjs --q='type:"3DTiles Service"' --since=2026-12-17 --out=<work>/3dt-new.json
node ../search6/dedupe.mjs --work=<work> --kind=mesh --items=im-new.json     # and --kind=pc, --kind=3dt
node ../search6/probe.mjs --work=<work> --kind=mesh                           # and pc, 3dt
node ../search6/classify.mjs --work=<work>
node ../esri-catalogue/bake-chunks.mjs --server=http://[::1]:<port> --staged=<work>/staged.json --work=<work>/bake
node ../search6/place.mjs --work=<work> [--dry-run]

node ags-scenes.mjs --hosts=ags-hosts.txt --out=<work>/ags-found.jsonl        # scene services of city servers
node check-load.mjs --server=http://[::1]:<port> --urls=<file>                # root and a first tile of each entry

node gsd.mjs crawl --work=<work>
node gsd.mjs apply --work=<work> [--dry-run]

node ../../aggregate-sources-stats.mjs --offline
node ../../coverage-stats/city-coverage.mjs
```

The eight new entries were opened through a local tile server (root and a first tile each). The five vendor uploads
the classifier had kept (a ballast cleaner as splats and as a point cloud, a track-laying machine, a rebar cage, a verification upload) were
taken out by hand before placing: objects and tests, not sites.
