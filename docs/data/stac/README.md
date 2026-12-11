# STAC sample

`funes/` is the `funes` aggregate set as a static STAC 1.1 catalog: one Collection (`collection.json`) and one Item
per dataset (`items/`), all links relative. It was written by

    node scripts/aggregate-set-to-stac.mjs funes docs/data/stac/funes --clean

and validated with `npx stac-node-validator docs/data/stac/funes` (core, projection and scientific schemas).

Every Item's `tileset-in-set` asset is `/aggregate/tileset.json?set=<set>&id=<id>` on 3dtiled: the set's mosaic reduced
to that one dataset. The `&id=` parameter answers only on a tile server that has it; an older one ignores it and
serves the whole set. The Collection's `tileset` asset is the whole set as one 3D Tiles tileset.

Catalogs of sets whose members are share links (iconem-public, iconem-full) go to `.local/stac/`, never here.
