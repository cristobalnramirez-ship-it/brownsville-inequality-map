#!/usr/bin/env bash
# Download the raw inputs into data/raw/. Run from the repo root on a machine with normal internet access.
set -euo pipefail
mkdir -p data/raw

# HMDA home-purchase applications (originated, approved-not-accepted, denied), Cameron County, 2023-2025.
# The API returns only the first year when several are requested, so fetch one year at a time.
HMDA="https://ffiec.cfpb.gov/v2/data-browser-api/view/csv"
rm -f data/raw/hmda_48061.csv
for y in 2023 2024 2025; do
  curl -L --fail -o data/raw/hmda_48061_$y.csv "$HMDA?years=$y&counties=48061&loan_purposes=1&actions_taken=1,2,3"
  if [ -f data/raw/hmda_48061.csv ]; then tail -n +2 data/raw/hmda_48061_$y.csv >> data/raw/hmda_48061.csv
  else cp data/raw/hmda_48061_$y.csv data/raw/hmda_48061.csv; fi
done

# Cameron Appraisal District parcels with owner data (~67 MB)
curl -L --fail -o data/raw/cameron_parcels_public.zip "https://www.cameroncad.org/cad/exports/GIS/parcels_public.zip"

# Census Reporter: tract and ZIP boundaries plus ACS tables, bundled into one file.
CR="https://api.censusreporter.org/1.0"
curl -L --fail -o data/raw/_tract_geo.json "$CR/geo/show/tiger2024?geo_ids=140|05000US48061"
curl -L --fail -o data/raw/_zcta_geo.json  "$CR/geo/show/tiger2024?geo_ids=860|05000US48061"
curl -L --fail -o data/raw/_tract_acs.json "$CR/data/show/acs2024_5yr?table_ids=B01003,B19013,B17001,B03002,B25003,B25070&geo_ids=140|05000US48061"
curl -L --fail -o data/raw/_zcta_acs.json  "$CR/data/show/acs2024_5yr?table_ids=B01003,B19013,B25064,B25077,B25003,B25070&geo_ids=860|05000US48061"
python3 - <<'EOF'
import json, datetime
b = {'fetched': datetime.datetime.utcnow().isoformat() + 'Z', 'source_urls': {}}
for k in ('tract_geo', 'zcta_geo', 'tract_acs', 'zcta_acs'):
    b[k] = json.load(open(f'data/raw/_{k}.json'))
b['source_urls']['zcta_acs'] = 'https://api.censusreporter.org/1.0/data/show/acs2024_5yr?table_ids=B01003,B19013,B25064,B25077,B25003,B25070&geo_ids=860|05000US48061'
json.dump(b, open('data/raw/cameron_census_acs2024.json', 'w'))
EOF

# Zillow (manual): download the full ZIP-level ZHVI and ZORI CSVs from https://www.zillow.com/research/data/
#   Zip_zhvi_uc_sfrcondo_tier_0.33_0.67_sm_sa_month.csv and Zip_zori_uc_sfrcondomfr_sm_month.csv
echo "Done. Now run the build commands in README.md."
