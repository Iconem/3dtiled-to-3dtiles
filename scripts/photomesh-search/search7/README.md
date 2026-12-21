# US lidar surveys, building layers with an open licence (2026-12-20)

The pass after `../search6/`: `open` 10,944 → 11,812, `world` 14,328 → 15,501, `world-all` 14,441 → 17,850. San Francisco's
buildings, added on 2026-12-21 once `/stream` read Draco-only I3S geometry, make them 11,813, 15,502 and 17,851.

- **USGS 3DEP and NOAA Digital Coast as Entwine Point Tiles** (`ept-us.mjs`) → `lidar-usa` (new, open: the 841
  surveys under 50 km) and `lidar-usa-regional` (new, in `world-all` only like `flai`: the 2,236 of 50 km and more).
  One entry is one resource as its agency publishes it: a USGS project, a NOAA data set. Licences as the AWS Open
  Data registry states them: US Government public domain (USGS), "open to the public and can be used as desired",
  attribution requested (NOAA).
- **ArcGIS Online 3D-object scene layers whose item names an open licence** (`agol-buildings.mjs`) →
  `buildings-3d` (+29, and San Francisco's on 2026-12-21). 134,104 public layers listed, 2,300 state a licence, 289 name an open one, each read.
- **The colourless ArcGIS point clouds `search6` had left out** (vendor uploads and restricting terms) →
  `vendor-scans` (+271), `restricted-meshes` (+32), with `pointAttributes`. Done with the `search6` scripts:
  `intensity.mjs --only=left-out`, `classify.mjs --shade-groups=vendor,restricted`, the bake, `place.mjs`.

Work files go to one folder (`--work=<dir>`): use `../search6/work`, which is git-ignored.

```bash
# US lidar
node ept-us.mjs list  --work=../search6/work
node ept-us.mjs probe --work=../search6/work
node ept-us.mjs stage --work=../search6/work
node ../esri-catalogue/bake-chunks.mjs --server=http://[::1]:<port> --staged=../search6/work/ept-staged.json --work=../search6/work/ept-bake
node ept-us.mjs place --work=../search6/work [--dry-run]

# building layers
node ../search6/agol-crawl.mjs --q='type:"Scene Service" AND typekeywords:"3DObject"' --out=../search6/work/obj-items.json
node agol-buildings.mjs select --work=../search6/work     # the list to read
node agol-buildings.mjs stage  --work=../search6/work     # the ones in its KEEP table
node ../../aggregate-bake-bounds.mjs ../search6/work/obj-staged.json --server=http://[::1]:<port> --fresh
node agol-buildings.mjs place  --work=../search6/work [--dry-run]
```

The bake of 3,096 EPT trees reads each `ept.json` and a few hierarchy pages from S3, which resets connections under
load: the staged list was split in three, each third baked through its own server.

## Result

| Source | Listed | Kept | Dropped |
| --- | --- | --- | --- |
| USGS 3DEP EPT resources | 2,287 | 2,276: 552 `lidar-usa`, 1,724 `lidar-usa-regional` | 10 twins of another resource on the same footprint (a hydroflattened variant, a project under two names), 1 placed 52 km off the ellipsoid |
| NOAA Digital Coast EPT data sets | 1,005 | 801: 289 `lidar-usa`, 512 `lidar-usa-regional` | 97 whose `ept.json` does not answer, 95 copies of USGS surveys, 7 twins, 4 a set already held, 1 without bounds |
| ArcGIS 3D-object layers naming an open licence | 289 | 30 `buildings-3d` (San Francisco's on 2026-12-21) | 91 suburb layers of Wellington, 53 tutorials, trials and single buildings, 41 planning models, 42 copies, versions and other LODs, 7 borough layers (Montréal, Toronto), 23 whose terms restrict use after all, 2 behind a token |
| Colourless ArcGIS clouds left out on 2026-12-19 | 380 | 303: 271 `vendor-scans`, 32 `restricted-meshes` | 61 twins, 16 the bake could not place or placed on a twin |

Every drop and its reason: `ept-drops.jsonl`, `buildings-drops.jsonl` here, and `../search6/drops.jsonl` for the
colourless clouds.

Not added, on purpose: PLATEAU's vegetation and street-furniture layers (about 230, CC BY 4.0) and its untextured
LOD2 twins; the 131,804 3D-object layers that state no licence.
