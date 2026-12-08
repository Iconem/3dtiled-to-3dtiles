# Esri-only integrated meshes (2026-12-08)

914 public ArcGIS Integrated Mesh scene layers that the terrain-viewer coverage layer listed but no aggregate set
held yet (`esri-only-meshes.json`, from terrain-viewer's Esri footprints minus the 3DTiled index and the live world
aggregate). How they were vetted, in order:

| Step | Script | Output |
| --- | --- | --- |
| 1. Dedupe against every aggregate set and search4's `vendors.json` (host + path, no `/layers/N`; org id + service name across SceneServer/3DTilesServer), and twins within the list | `dedupe.mjs` | `deduped.json`, `drops.jsonl` |
| 2. Probe: the item (sharing REST: licence, credits, description), the layer, its root node page, one geometry resource; 4 requests per host at most | `probe.mjs` | `probe.jsonl` |
| 3. Scene name and ISO3 country (Esri World geocoder, reverse) | `geocode.mjs` | `geocache.json` |
| 4. Classify (public bodies → `photomeshes-world`, vendors and Esri staff → `vendor-meshes`, Queensland SISP → `restricted-meshes`) and drop tests, junk names, spatial twins | `classify.mjs` | `new-entries.json`, `drops.jsonl` |
| 5. Append to the sets | `add-entries.mjs` | the three set files |
| 6. Bake bounds, then drop entries with unbelievable bounds (centre deep in the planet, no georeference, sphere > 60 km without a footprint, footprint < 0.01 km²) | `aggregate-bake-bounds.mjs`, then `check-bounds.mjs --log=<bake log> --remove` | the set files, `drops.jsonl` |

Every drop is in `drops.jsonl` with its stage and reason. Lithuania's 408 layers were all one account
(`scenelayerpublisher`): Esri's automated publishing test, the same two ~3 km clips near Anykščiai republished
every week since 2024-10, not a national mesh. All dropped.

Public endpoints only; no token, cookie or signed URL is saved.
