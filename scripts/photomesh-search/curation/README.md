# Curation of 2026-12-22, 23 and 24: licence and relevance of every entry

One review of all the aggregate sets (`packages/tile-server/aggregate-sets/*.json`, 17,869 entries at commit
db4f3c7a), for two questions: what licence does the source state, and is the dataset worth showing.

| File | What |
|---|---|
| `agol-search.mjs` | the public ArcGIS Online catalogue of meshes, point clouds and 3D Tiles, in slices, no key (313 requests; writes `work/`, not committed) |
| `agol-items.mjs` | one portal item per ArcGIS entry → `items.jsonl` (13,108 services, 12,981 with a public item) |
| `agol-orgs.mjs` | the organisations of those services → `orgs.jsonl` (1,811; 696 keep their details private) |
| `features.mjs` | per entry: kind, footprint size from the baked bounds, item, organisation |
| `relevance.mjs` | keep, unsure or drop, with a reason; `--list=<category> --set=<set> --sample=<n>` prints a sample |
| `licence.mjs` | the licence text of each entry and where it was read |
| `apply.mjs` | writes both into the set files (`--write`), with `drops.jsonl`, `unsure.jsonl`, `moves.jsonl`, `REVIEW.md` |

`items.jsonl` and `orgs.jsonl` are caches, not committed (they name accounts). `items.jsonl` holds what the scripts
read and no more: id, title, owner, organisation id, modified, summary,
description (900 characters), terms of use, credits, tags, type keywords. HTML is stripped.

## Licence

Read in this order: a text decided by hand (`DECISIONS` in `licence.mjs`), what an earlier pass already read, the
item's terms of use, a licence or a vendor's copyright in its credits, summary or description, the terms the
organisation gives for all its data (`ORGS`), a provider's own portal (`PROVIDERS`), else "not stated on the item
(checked 2026-12-22)". The class of a text is the tile server's rule, `packages/tile-server/aggregate-licence.js`:
open (a stated open licence or grant), restricted (any term that restricts use), unknown (nothing stated).

Organisation terms that were checked on their source: US federal agencies (FEMA, USGS, NOAA, NASA, USDA NRCS, USACE:
public domain, 17 U.S.C. § 105), GEO RĪGA (CC BY 4.0, portal footer), Estonian Land Board (open data licence),
Hamburg's 3D mesh (dl-de/by-2-0, GovData). From their published terms, not read again on the item: IGN Spain
(CC BY 4.0), IPR Praha (CC BY-SA 4.0). Looked for and not found, so left unknown: Madrid, Saitama, Brest métropole's
photomesh, the German city viewer meshes that GovData does not list, the Polish ObliView cities, Annecy, Iwate.

An entry of an open set whose terms restrict use moves to `vendor-meshes` or `vendor-scans` (a vendor's or Esri's
demo, a vendor's copyright on the imagery) or to `restricted-meshes` (a public body's restricting terms).

## Relevance

Kept: a monument, a heritage or archaeological site, a city or district captured by a public body, a landscape or
natural site, a campus or public space, at least about 20 m wide. Removed, by category: `works-survey` (construction
progress, engineering, quarry, stockpile and inspection surveys; the site uploads under 1.5 km of survey, drone and
engineering firms), `lidar-extract` (class extracts of Norway's national lidar mosaic), `twin`, `unidentified`,
`test`, `tiny`, `dead`, `interior`, `bim-cad`, `object`, `private`. A keyword alone does not remove a scan 3 km wide
or more, and heritage words win over the others. In doubt, the entry stays and is listed in `unsure.jsonl`.

`REVIEW.md` has the counts by set and reason, the licence classes before and after, the 50 largest removed entries
and the 50 largest kept with a doubt. To bring a category back, take its lines of `drops.jsonl` (set, name, URL)
and the entries of the same URL in the set files of commit db4f3c7a.

## Round 2 (2026-12-23)

Ten decisions of the owner on round 1's result. `round2.mjs` applies them all, always starting from round 1's sets
(commit 39086771; entries that come back are read from commit db4f3c7a), so it can be run again and gives the same
files.

| File | What |
|---|---|
| `base.mjs` | the set files of a commit |
| `org-fetch.mjs`, `org-sites-fetch.mjs` | each organisation's portal, its most viewed public items and the terms page of its open-data site → `work/` |
| `oh3d-licences.mjs` | Open Heritage 3D's licence per scan: project page label, its link, the DOI record → `work/` |
| `org-terms.mjs` | the organisations whose terms cover all their data → `org-terms.json`, each with the page it was read on |
| `status.mjs` | the status of each entry round 2 decides: keep, small-scans, drop (with a category) or review |
| `round2.mjs` | writes the sets (`--write`), `small-scans.json`, `drops.jsonl`, `unsure-resolved.jsonl`, `unidentified-resolved.jsonl`, `unsure.jsonl`, `moves.jsonl`, `licence-changes.jsonl`, `REVIEW.md` |

What it did, with the counts (`REVIEW.md` has them by set):

1. **Organisation terms.** For the organisation of every entry of unknown licence: a statement on its open-data site
   (15 organisations), its other public items when at least 10 state an open licence and 85 % of those that state
   any agree, public bodies only (28), US federal law (3), a restricting portal description (1). 257 entries left
   the unknown class: 235 open, 22 "all rights reserved" (moved to `restricted-meshes`). Unknown: 7,016 → 4,828.
   Host-based searches (GovData, data.gouv.fr) found next to nothing, so those stay unknown.
2. **`open-nc`.** A Creative Commons NC or ND licence is not open (`licenceNonCommercial` in
   `packages/tile-server/aggregate-licence.js`; rule `licence: 'nc'` of a set). 442 entries: 427 of Open Heritage
   3D's 441 (14 are CC BY or CC BY-SA; nothing outside Creative Commons, the strictest CC BY-NC-ND; 40 pages whose
   label and link disagree keep the stricter one, noted in the licence text), the two `funes` splats, 13 ArcGIS
   items. ODbL alone counts as not open.
3. **Utrecht** left `OPEN_DATA` in `aggregate-live.js`; the same mesh was already in `restricted-meshes`.
4. **Class extracts.** `classExtract` in `relevance.mjs`: one class cut from a point cloud is dropped in any set.
   350 more left (211 among the doubts, 139 elsewhere); round 1's 549 stay out.
5. **Promotions.** 14 entries with a stated open licence left `vendor-scans` (13) and `restricted-meshes` (1) for the
   open sets. Round 1 had counted 16: two said "no open licence", which the rule read as open (fixed).
6. **Names.** A publisher is its organisation's portal name, or "ArcGIS Online organisation <id>" (the id is in the
   service address) where the portal gives none: 6,812 entries rewritten, 1,648 with the neutral name. No file here
   or in the sets holds an account name or an e-mail; `relevance.mjs` and `licence.mjs` know accounts by a hash.
7. **`small-scans`.** Round 1's drops as `interior`, `bim-cad`, `object`, `private` and `tiny` (182) come back in a
   set of its own, with 83 of the doubts: 265. In no composite set.
8. **Doubts.** Round 1's 3,681 "unsure, kept": 969 keep, 2,627 drop, 83 small-scans, 2 review
   (`unsure-resolved.jsonl`; `unsure.jsonl` now holds the 2). Round 1's 205 "unidentified" drops: 28 restored, 177
   stay out (`unidentified-resolved.jsonl`, and listed in `REVIEW.md`). The entries were read by hand in chunks;
   the reading notes are in `work/` and the result in those two files, which `status.mjs` reads when the notes are
   not there.

Removed by round 2: 2,766 (unidentified 1,309, works-survey 806, lidar-extract 350, test 162, twin 129, bim-cad 6,
object 4). Removed by both rounds: 6,131, all in `drops.jsonl` with a `round` field.

| Set | Round 1 | Round 2 |
|---|--:|--:|
| `buildings-3d` | 76 | 75 |
| `esri-pointclouds` | 1,891 | 1,178 |
| `esri-pointclouds-intensity` | 606 | 416 |
| `esri-sites` | 3,526 | 2,607 |
| `photomeshes-world` | 1,267 | 1,199 |
| `pointclouds-world` | 353 | 307 |
| `restricted-meshes` | 257 | 240 |
| `small-scans` | | 265 |
| `splats-world` | 201 | 148 |
| `vendor-meshes` | 1,183 | 744 |
| `vendor-scans` | 751 | 376 |
| `open` | 2,714 | 2,471 |
| `open-nc` | | 442 |
| `licence-unknown` | 7,016 | 4,828 |
| `open-regional` | 4,950 | 4,707 |
| `world` | 11,934 | 9,112 |
| `world-all` | 14,283 | 11,461 |

To bring an entry back, change its status in `unsure-resolved.jsonl` or `unidentified-resolved.jsonl` (or delete
its line of `drops.jsonl` for a rule's drop and add an exception in `relevance.mjs`) and run
`node round2.mjs --write`, then the three statistics scripts (`scripts/aggregate-sources-stats.mjs --offline`,
`scripts/aggregate-sets-flow.mjs`, `scripts/coverage-stats/city-coverage.mjs`).

## Round 3 (2026-12-24)

`node round3.mjs` (dry run) or `node round3.mjs --write`. It starts from round 2's commit (`base.mjs` `ROUND2`), so
it gives the same files each time; when both rounds are run again, run `round2.mjs` first.

1. **Licences found outside the items.** The unknown class was searched publisher by publisher, the 230 with five
   or more entries first: the open-data portal and the legal notice (`page-terms.mjs`, `org-sites-deep.mjs`), the
   national open-data catalogue (`catalogue-search.mjs`: data.gouv.fr, GovData, data.overheid.nl, datos.gob.es,
   data.europa.eu) and the terms a publisher's own 3D viewer shows for a layer (`viewer-terms.mjs`, which reads a
   VC Map configuration). A finding goes into `org-terms.mjs` (`SITE3` for an ArcGIS Online organisation, `HOSTS`
   for another host, with a pattern when it covers some layers only) and from there into `org-terms.json` with
   `round: 3` and its source URL. A publisher searched without a result goes into `org-terms-searched.json`, with
   what was read and why it does not settle the question.
   The rule: open needs an open licence the publisher states for that data. A portal's licence does not reach a
   model the portal does not list (Bonn, Köln, Bremen, Land Oberösterreich, Madrid), and a record of the building
   model does not cover the photomesh (Rotterdam, Köln). 66 entries left the unknown class: 63 open, 3 restricted
   (moved to `restricted-meshes`).
2. **Works surveys that are real sites.** The 3,011 works surveys removed by rounds 1 and 2 were read again
   publisher by publisher for the 71 publishers with ten or more. `RESTORE` in `round3.mjs` names what comes back
   (29 entries: districts, landmarks, campuses, a nature reserve), `FLAG` the publishers worth a second look.
   `restored.jsonl` lists them; they leave `drops.jsonl`.
3. **small-scans in the composite sets.** No entry moves: `aggregate-live.js` lists `small-scans` with the open
   sets, so `open`, `open-nc` and `licence-unknown` take its entries by licence class and `world` takes all of them.
4. **Review lists.** `REVIEW.md` starts with three tables, each entry with a link that opens it in the demo viewer
   (built as `scripts/aggregate-sources-stats.mjs` builds a dataset's): the 177 unidentified removals, the 211 class
   extracts with where their cloud comes from (176 a public lidar programme, 35 the publisher's own scan: a reading
   of titles, publishers and footprints), and the works surveys by publisher.

| Set | Round 2 | Round 3 |
|---|--:|--:|
| `esri-sites` | 2,607 | 2,610 |
| `photomeshes-world` | 1,199 | 1,196 |
| `restricted-meshes` | 240 | 243 |
| `vendor-meshes` | 744 | 768 |
| `vendor-scans` | 376 | 378 |
| `open` | 2,471 | 2,552 |
| `open-nc` | 442 | 442 |
| `licence-unknown` | 4,828 | 4,919 |
| `open-regional` | 4,707 | 4,788 |
| `world` | 9,112 | 9,406 |
| `world-all` | 11,461 | 11,755 |

`open`, `licence-unknown` and `world` grew mostly because they now read `small-scans` (18, 154 and 265 entries).
Without it, licence unknown went from 4,828 to 4,765.

To bring a works survey back, add its name to `RESTORE` and run `node round3.mjs --write`, then the three statistics
scripts. To accept a publisher's terms, add a row to `SITE3` or `HOSTS` in `org-terms.mjs`, run `node org-terms.mjs`
(it needs `work/org-items`), then `round3.mjs --write`.

## Rounds 4 to 9 (2026-12-26 to 29)

Run in order, each after the one before: `node round4.mjs --write`, `node round5.mjs --write`, `node round6.mjs --write`,
`node round7.mjs --write`.
Each decides on the files of the commit before it (`BEFORE5`, `BEFORE6`…), so a second run changes nothing; `REVIEW.md`
puts the latest round on top.

| File | What |
|---|---|
| `round4.mjs` | regional flags (629, narrowed by round 5), licences from the organisations' open-data portals, Madrid's tunnels and works dropped |
| `round5.mjs` | regional narrowed to national and state-wide lidar and coarse region-wide surveys (39), Madrid's strips of lidar tiles dropped, Capelle aan den IJssel to `restricted-meshes`; `fema-houston.md` |
| `round6.mjs` | PG&E's Diablo Canyon / San Simeon coast survey flagged regional; FEMA's event datasets moved to the new set `disasters` (234, each with its `event`), 6 test flights dropped |
| `round7.mjs` | density floor: the city and county lidar below 16 points/m² flagged regional (243); crops of national lidar programmes dropped (111: clips of larger projects; county- and city-wide projects, the Estonian town surveys and dense town-wide PNOA kept under the floor) or, when our only copy, flagged regional (6), Cantabria's region-wide campaigns flagged (5); the sample data of capture-hardware makers added (215: Wingtra, Phoenix LiDAR Systems, RIEGL, Leica Geosystems) |
| `regional.jsonl` | every entry flagged `regional` and why (round 5's 39, round 6's 1, round 7's 254) |
| `density.jsonl` | the density of each of `density.md`'s 599 entries and of 3 kept crops measured in round 7 (Võhma, Keila, Kīlauea) (points/m², how it was measured), read by `round7.mjs` |
| `vendor-samples.jsonl` | the 215 entries of the capture-hardware makers with their set, bounds baked (`scripts/aggregate-bake-bounds.mjs`) and tiler read (`scripts/tilers/tiler-detect.mjs`), added by `round7.mjs`; the research is in `work/hardware-vendors` (git-ignored) |
| `round8.mjs` | XGRIDS' LCC2 sample scenes, read from their zips in place: the 4 georeferenced ones added to `splats-world`, the 20 in a local frame left out |
| `xgrids-samples.jsonl` | those 4 entries, bounds baked and tiler read, added by `round8.mjs` |
| `round9.mjs` | XGRIDS' scenes are all rights reserved (their manifests): the 4 of round 8 moved from `splats-world` to `vendor-scans`; Stanford University and Havlíčkovy sady placed by name (`lon`/`lat`/`alt`, `placedBy`) and added to `vendor-scans`; the other 18 stay out |
| `xgrids-placed.jsonl` | those 2 placed entries, bounds baked and tiler read, added by `round9.mjs` |
| `fema-missions.jsonl` | FEMA's 240 entries: the mission each item's summary names and the item's creation date (public item fields, no owner), read by `round6.mjs` |
