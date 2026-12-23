# Curation of 2026-12-22 and 2026-12-23: licence and relevance of every entry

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
