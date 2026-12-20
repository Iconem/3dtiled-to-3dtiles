# ArcGIS colour point clouds, every splat tileset, PLATEAU (2026-12-19)

The pass that took the open sets past 10,000 datasets: `open` 7,016 → 10,181, `world` 9,407 → 13,542, `world-all`
9,520 → 13,655. Three sources crawled whole, each kept one dataset per entry:

- every public ArcGIS Online point-cloud scene layer (`type:"Scene Service" typekeywords:"PointCloud"`), kept with real
  colour → `esri-pointclouds` (new, open), `vendor-scans` (new, world only), `restricted-meshes`;
- every public ArcGIS Online 3D Tiles service (`type:"3DTiles Service"`), the Gaussian-splat ones → `splats-world`,
  `vendor-scans`, `restricted-meshes`;
- the integrated meshes published since the 2026-12-08 catalogue crawl (`../esri-catalogue/`) → `esri-sites`,
  `photomeshes-world`, `vendor-meshes`;
- the textured 3D city models of the PLATEAU VIEW data catalogue → `plateau` (new, open, CC BY 4.0).

All files of a run go to one work folder (`--work=<dir>`, `work/` here by default, git-ignored).

| Step | Script | Output in the work folder |
| --- | --- | --- |
| 1. Crawl the ArcGIS Online search for a query, sliced by `modified` year under the 10,000-result cap | `agol-crawl.mjs --q=… --out=…` | `pc-items.json`, `3dt-items.json`, `im-new.json` |
| 2. Dedupe: Esri test and publisher accounts, services a set holds, services an earlier import dropped, second items of one service; list the owners with an item whose terms restrict use | `dedupe.mjs --kind=pc\|3dt\|mesh --items=…` | `<kind>-candidates.json`, `<kind>-drops.jsonl`, `<kind>-restricted-owners.json` |
| 3. Probe anonymously. Point cloud: layer, node page 0, the RGB attribute of two nodes decoded (LEPCC). 3D Tiles: down to the first file with contents, the deepest tile and `--tiles` more: splat extensions, textures, colours. Mesh: as `../esri-catalogue/probe.mjs`. 6 requests per host at most | `probe.mjs --kind=…` | `<kind>-probe.jsonl` (resumable) |
| 4. Classify: public, vendor or restricted (`lib.mjs`); drop failed probes, point clouds without real colour (under 32 distinct colours, or grey only), grids and routes published one layer a part (over 12 members of one owner and title pattern), older versions on one spot, twins, tests, generic names without a description, objects of a few m², planning models | `classify.mjs` | `staged.json`, `groups.json`, `drops.jsonl` |
| 5. PLATEAU: list the textured `latest` tilesets, probe them (`probe.mjs --kind=3dt --name=plateau --tiles=24 --per-host=3`), stage those with a texture | `plateau.mjs list`, `plateau.mjs stage` | `plateau-candidates.json`, `plateau-staged.json`, `plateau-drops.jsonl` |
| 6. Bake bounds and footprints through a running tile server | `../esri-catalogue/bake-chunks.mjs --staged=<work>/staged.json --work=<work>/bake --server=http://[::1]:<port>`, `../../aggregate-bake-bounds.mjs <work>/plateau-staged.json --server=… --fresh` | the staged manifests, with bounds |
| 7. Drop unbelievable bounds (none, far from the surface, at 0°, 0°, on the equator without a usable item extent, under 20 m²) and twins of what the sets hold; name each entry from Esri's reverse geocoder; write it into its set | `place.mjs [--dry-run]` | the set files, `placed.json`, `geocache.json`, `drops.jsonl` |

Then `node scripts/aggregate-sources-stats.mjs` for the sources table and the Sankey figures.

## Result

| Source | Items | After dedupe | Kept |
| --- | --- | --- | --- |
| Point-cloud scene layers | 12,541 | 11,671 | 3,437: 2,631 `esri-pointclouds`, 759 `vendor-scans`, 47 `restricted-meshes` |
| 3D Tiles services | 1,022 | 522 | 346 splat tilesets (190 `splats-world`, 142 `vendor-scans`, 14 `restricted-meshes`) and 2 point clouds (`esri-pointclouds`, `vendor-scans`) |
| Integrated meshes since 2026-12-06 | 120 | 54 | 35: 25 `esri-sites`, 3 `photomeshes-world`, 6 `vendor-meshes`, 1 `restricted-meshes` |
| PLATEAU textured tilesets | 407 | 407 | 315 `plateau`: 265 buildings (LOD2 to LOD4), 33 bridges, 17 roads |

Point clouds dropped after dedupe (8,234): 3,488 behind a token, 104 gone or unreadable, 1,805 without an RGB
attribute, 196 with one colour or class colours, 77 grey only, 934 parts of 21 grids or routes, 83 older versions,
911 twins, 437 generic names, 114 tests, 24 tiny, 4 planning models, 1 marked FOUO, 56 the bake could not place
(28 far from the surface, 9 without bounds, 10 at 0°, 0°, 9 on the equator).
3D Tiles services: 436 hold splats, 67 are meshes (49 3D-object or voxel layers), 2 point clouds, 17 failed; 62 splat
tilesets were twins or misplaced (11 in the Dutch RD grid). PLATEAU: 68 without a texture in 25 tiles, 24 empty
`latest` wrappers.

Checks after placing: every kept ArcGIS layer whose item has a usable extent lies within 50 km of it; every licence
text kept was read, which widened `RESTRICTED_LICENCE` in `lib.mjs` (non-commercial, demonstration or education only,
not without permission, "the property of") and moved 62 entries to `restricted-meshes`.

Committed: the scripts and `drops.jsonl` (one line per dropped item, with its reason). Not committed: the work folder
(crawls, probes, staged manifests, geocoder cache), about 50 MB, rebuilt by the scripts.

## Follow-up, 2026-12-20

| Step | Script | Output |
| --- | --- | --- |
| The point clouds dropped for having no colour, read again: the item of each as it is today, then the intensity (LEPCC, decoded in the script), class codes and RGB of two nodes | `intensity.mjs items`, `intensity.mjs probe` | `pci-candidates.json`, `pci-restricted-owners.json`, `pci-probe.jsonl` |
| Classify them with the same filters; public ones only | `classify.mjs --kinds=pci` (`pc,pci` with a `pc-candidates.json` of colour layers to add) | `staged.json`, `groups.json`, `drops.jsonl` |
| Bake and place as above | `bake-chunks.mjs`, `place.mjs` | `esri-pointclouds-intensity` (new, open), `esri-pointclouds` |
| The entries of the open sets the licence rule flags, with the decision for each | `licence-review.mjs [--apply]` | the set files |

- **No colour, 2,078 layers**: 1,445 carry an intensity that varies (16 distinct values or more), 1,049 a
  classification (2 classes or more), 77 a grey RGB; 463 carry nothing to shade by. Kept: 785 in
  `esri-pointclouds-intensity`, each with `pointAttributes` (684 intensity, 516 classification, 46 grey). Left out: 340
  vendor uploads and 40 with restricting terms, 34 tests, 27 generic names, 89 parts of two grids and older versions,
  220 twins of one another, 57 twins found after the bake (39 of a cloud a set holds, the colour version of the same
  survey mostly, 18 of another new one), 3 tiny, 19 the bake could not place, 1 failed probe. /stream passes positions and RGB only: these draw white until it
  passes the I3S `INTENSITY` (`lepcc-intensity`) and `CLASS_CODE` attributes as `_INTENSITY` and `_CLASSIFICATION`.
- **Behind a token, 3,509 items**: 3,465 in an ArcGIS organisation whose subscription is disabled (2,897), cancelled
  (563) or expired (5); 20 no longer public; 22 public items whose service is not shared, with no token on the item
  or in the public web scenes of their owner that reference them; 2 that answer without a token today (one survey
  twice: one entry added to `esri-pointclouds`). No token was looked for outside the owner's own public pages.
- **Licences**: 23 older entries of the open sets flagged by the wider rule, each read: 20 to `restricted-meshes`,
  1 to `vendor-meshes`, 1 to `vendor-scans`, 1 kept with a `licenceNote` (Helsinki, CC BY 4.0). The rule gained
  "for educational use", Esri's G-141 form and a Norwegian non-commercial clause (and `education use only`, which
  the old pattern missed): one more mesh went from `esri-sites` to `restricted-meshes`.
- `drops.jsonl` follows: the 786 layers now kept are gone from it, and the token and no-colour lines say what the
  second reading found.

`open` 10,181 → 10,944, `world` 13,542 → 14,328, `world-all` 13,655 → 14,441.

**Second follow-up, same day.** The 380 colourless clouds left out above (340 vendor uploads, 40 under restricting
terms) are placed beside their colour counterparts: `intensity.mjs --only=left-out`, then
`classify.mjs --shade-groups=vendor,restricted`, the bake and `place.mjs`. 61 are twins, 16 the bake could not place
or placed on a twin: 271 went to `vendor-scans`, 32 to `restricted-meshes`, each with `pointAttributes`. funes left
`open` (CC BY-NC; `licence-review.mjs` no longer lists it as a curated open source), Open Heritage 3D stays. The
rest of that pass is in `../search7/`.

The scripts read public endpoints only and save no token, cookie or signed URL.
