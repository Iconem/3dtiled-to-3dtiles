<!-- Written on 2026-12-26 from the public ArcGIS items and I3S node pages of the FEMA and Houston layers (work/round4/fema-*.mjs, fema-report.cjs; no owner fields kept). round5.mjs copies it into REVIEW.md. -->
## Round 5: FEMA's event point clouds and Houston's complete_WSL layers (not flagged; for the owner)

FEMA publishes 240 of the entries (227 point clouds, 13 meshes) on ArcGIS Online, made with Site Scan for ArcGIS (the tag of 239 of them) from aerial imagery after a disaster; their items carry no description. Of the 227 point clouds whose layer was read, 223 carry RGB and no intensity (photogrammetric, not lidar). Events are inferred from the layers' names, places and creation dates (only Hurricane Lee, the Dixie Fire, Maui and the Nashville and Bartlesville tornadoes are named in the layers); dates are the items' creation dates (the flights are a few days earlier). Densities are the points of the layer's node pages over its baked footprint (198 layers counted in full: median 3.0 points/m²).

| event | point clouds | meshes | created | area (km²) | median density (points/m²) | sets |
|---|--:|--:|---|--:|--:|---|
| Hurricane Ian, September 2022 (central Florida; St Johns River flooding into November) | 70 | 0 | 2022-10-06 to 2022-11-17 | 1,310 | 2.6 | esri-pointclouds 50, pointclouds-world 20 |
| Eastern Kentucky floods, July 2022 | 37 | 0 | 2022-08-04 to 2022-09-21 | 996 | 3.2 | esri-pointclouds 36, pointclouds-world 1 |
| Hurricane Fiona, September 2022 (Puerto Rico) | 24 | 0 | 2022-09-22 to 2022-09-29 | 541 | 3.4 | esri-pointclouds 6, pointclouds-world 18 |
| California winter storms and floods, January 2023 | 22 | 0 | 2023-01-15 to 2023-02-02 | 1,073 | 11.2 | esri-pointclouds 11, pointclouds-world 11 |
| Hurricane Lee, September 2023 (pre-landfall, Puerto Rico and St Croix) | 21 | 0 | 2024-01-02 to 2024-01-03 | 577 | 3.4 | esri-pointclouds 6, pointclouds-world 15 |
| Dixie Fire, 2021 (Plumas County, California) | 12 | 8 | 2022-07-13 to 2022-07-25 | 537 | 3.1 | esri-pointclouds 12, photomeshes-world 8 |
| Tornadoes of 26–28 April 2024 (Elkhorn and Omaha, Nebraska–Iowa; Marietta, Sulphur, Holdenville, Oklahoma) | 13 | 0 | 2024-05-02 to 2024-05-05 | 514 | 2.6 | esri-pointclouds-intensity 1, esri-pointclouds 9, pointclouds-world 3 |
| Southeast Texas floods, May 2024 (San Jacinto River, Lake Houston area) | 10 | 0 | 2024-05-13 | 349 | 2.8 | esri-pointclouds 6, pointclouds-world 4 |
| Tests (Vacaville "Test 1733 Images", a GoPro test, Livingston TX) | 4 | 4 | 2022-06-09 to 2023-01-15 | 158 | 8.6 | esri-pointclouds 4, esri-sites 1, photomeshes-world 3 |
| York and Lancaster counties, Pennsylvania, August 2023 (event not named) | 6 | 0 | 2023-08-10 to 2023-08-13 | 313 | 3.1 | esri-pointclouds 6 |
| Tornado of 6 May 2024 (Bartlesville and Barnsdall, Oklahoma) | 3 | 0 | 2024-05-10 | 73 | 3.1 | esri-pointclouds 1, pointclouds-world 2 |
| Pennsylvania river survey (PEMA), May 2023 | 2 | 0 | 2023-05-19 | 105 | 2.8 | pointclouds-world 2 |
| Tropical Storm Hilary, August 2023 (Coachella Valley) | 1 | 0 | 2023-08-24 | 69 | 1.9 | esri-pointclouds 1 |
| Nashville tornado, March 2020 | 0 | 1 | 2020-06-17 | 14 | – | photomeshes-world 1 |
| Sanford, Florida, May 2023 (event not named) | 1 | 0 | 2023-05-17 | 51 | 1.2 | pointclouds-world 1 |
| Maui wildfires, August 2023 | 1 | 0 | 2023-08-10 | 134 | 0.9 | pointclouds-world 1 |
| all | 227 | 13 | | 6,813 | 3.0 | |

Houston: the 8 `complete_WSL` layers (1, 2, 4, 6 to 10; no 3, no 5) of City of Houston GIS, published together on 2022-01-19, are colourised airborne lidar, not imagery: each is a LAS dataset with intensity, returns and classes (ELEVATION, INTENSITY, RGB, CLASS_CODE, FLAGS, RETURNS). They are not one city-wide lidar in parts: each is one neighbourhood of the city's Complete Communities programme ("complete"), named by its LAS dataset: alief westwood (67 km², at least 3.6 points/m²), acres home (50 km², at least 4.6 points/m²), sunnyside (53 km², at least 4.6 points/m²), fortbend houston (43 km², at least 5.7 points/m²), kashmere gardens (39 km², at least 6.1 points/m²), gulfton (25 km², at least 8.2 points/m²), third ward (23 km², at least 10.3 points/m²), near northside (25 km², at least 7.9 points/m²): 324 km² in all. The two missing numbers are presumably the programme's other neighbourhoods (Second Ward, Magnolia Park–Manchester). The items carry no description: the year of the flight is not stated. Counts stop at 400 node pages, hence "at least".
