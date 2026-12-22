# Curation of 2026-12-22: licence and relevance of every entry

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

`items.jsonl` holds what the scripts read and no more: id, title, owner, organisation id, modified, summary,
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
