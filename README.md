# Brownsville Inequality Map

**Live map:** https://cristobalnramirez.github.io/brownsville-inequality-map/

An interactive map of housing and capital in Brownsville and Cameron County, Texas, built from public records. It shows:

- who owns single-family homes (companies, absentee and out-of-state owners, homes not claimed as anyone's residence);
- who gets home-purchase mortgages;
- how fast home values and rents are moving;
- who lives where.

It is the companion to the [Houston Inequality Map](https://github.com/cristobalnramirez/houston-inequality-map) and uses the same pipeline and definitions, so the two can be compared.

## Run it

```bash
python -m http.server 8000   # then open http://localhost:8000
```

It deploys as-is to any static host (GitHub Pages: Settings → Pages → deploy from the `main` branch, root folder).

## Layers

| Layer | Geography | Source | Vintage |
|---|---|---|---|
| Median household income (poverty, tenure and rent burden on click) | census tract | Census ACS 5-year via [Census Reporter](https://censusreporter.org) | 2020–24 |
| Hispanic or Latino share (full breakdown on click) | census tract | Census ACS 5-year | 2020–24 |
| Who owns the homes: company-owned, no homestead exemption, out-of-state owners, recent buyers that are companies | census tract | Cameron Appraisal District parcel export | Sept 2026 |
| Prices and rents: home-value and rent change, typical values, value-to-income, rent burden, renter share | ZIP | [Zillow Research](https://www.zillow.com/research/data/) ZHVI/ZORI; Census ACS | through Aug 2026 |
| Toxic releases: facilities and their air releases, chemicals and totals | facility | [EPA Toxics Release Inventory](https://www.epa.gov/toxics-release-inventory-tri-program/tri-basic-data-files-calendar-years-1987-present) Basic Data File, Texas | 2024 |
| Mortgage lending: investor share, denial rate, Hispanic borrower share | census tract | [CFPB HMDA Data Browser](https://ffiec.cfpb.gov/data-browser/) | 2023–25 |
| FEMA flood zones: 1% and 0.2% annual chance | zone polygons | [FEMA National Flood Hazard Layer](https://hazards.fema.gov/arcgis/rest/services/public/NFHL/MapServer/28), DFIRM 48061C (`scripts/build_floods.py`) | effective maps, Nov 2026 |
| Major projects: Rio Grande LNG leasehold, land owned by SpaceX (Texas LNG described, not drawn) | parcels | Cameron Appraisal District parcel export; status from NextDecade, FAA, DOE (`scripts/build_projects_districts.py`) | Sept 2026 / Nov 2026 |
| Colonias | points | [HUD Colonias Communities](https://services.arcgis.com/VTyQ9soqVukalItT/arcgis/rest/services/COLONIAS_COMMUNITIES/FeatureServer/2) (`scripts/build_colonias.py`) | layer edited Aug 2023 |
| Political districts with officeholders: city commission, Texas House and Senate, U.S. House | districts | Census TIGERweb (2026 plans); City of Brownsville GIS (2022 plan) (`scripts/build_projects_districts.py`) | officeholders as of Nov 30, 2026 |

Method, definitions, countywide figures and limits are in [METHOD.md](METHOD.md).

There is no historical narrative or timeline yet. Brownsville had no 1930s HOLC map, so the Houston map's redlining frame does not carry over.

## Rebuild the data

```bash
bash scripts/download_sources.sh           # fetches raw inputs into data/raw/ (some steps are manual; see the script)
python scripts/build_census.py
python scripts/capital/build_hmda_tracts.py --csv data/raw/hmda_48061.csv --tracts data/census/tracts.geojson --out data/capital/hmda_tracts.geojson
python scripts/capital/build_ownership.py --source cameron --input data/raw/cameron_parcels_public.zip \
       --areas data/census/tracts.geojson --area-id tract_id --out data/capital/ownership_tract.json --label "Cameron CAD parcel export, Sept 2026"
python scripts/capital/build_ownership.py --source cameron --input data/raw/cameron_parcels_public.zip \
       --areas data/capital/zcta_cameron.geojson --area-id zip --out data/capital/ownership_zip.json --label "Cameron CAD parcel export, Sept 2026"
python scripts/build_tri.py --csv PATH/tri_2024_tx.csv --county CAMERON --out data/environment/tri_sites.geojson   # EPA TRI Basic Data File for Texas
python scripts/build_capital_flow.py --zhvi PATH/Zip_zhvi_....csv --zori PATH/Zip_zori_....csv   # without arguments it uses the committed extracts
```

Requires Python 3.9+, `shapely`, `pyshp` and `pyproj`.

## Credits and license

Basemap: [OpenFreeMap](https://openfreemap.org) dark style, © OpenMapTiles, data © OpenStreetMap contributors. Census and HMDA data are U.S. government works. Appraisal records are public information from the Cameron Appraisal District, distributed without warranty. Zillow data © Zillow Research, used under its terms. Built with Leaflet and chroma.js.
