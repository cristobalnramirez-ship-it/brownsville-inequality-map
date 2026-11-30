"""
Build the census layers for Cameron County from one Census Reporter download.

Input: data/raw/cameron_census_acs2024.json, saved in a browser from these Census Reporter API calls
(the URLs are also stored in the file under "source_urls"):
  tract_geo  /1.0/geo/show/tiger2024?geo_ids=140|05000US48061             2020 census tracts in Cameron County
  zcta_geo   /1.0/geo/show/tiger2024?geo_ids=860|05000US48061             ZIP Code Tabulation Areas touching the county
  tract_acs  /1.0/data/show/acs2024_5yr?table_ids=B01003,B19013,B17001,B03002,B25003,B25070&geo_ids=140|05000US48061
  zcta_acs   /1.0/data/show/acs2024_5yr?table_ids=B01003,B19013,B25064,B25077,B25003,B25070&geo_ids=860|05000US48061

Outputs:
  data/census/tracts.geojson                 one feature per tract: income, poverty, race/ethnicity, tenure, rent burden
  data/capital/zcta_cameron.geojson          ZCTA boundaries (property "zip")
  data/capital/acs2024_5yr_cameron_zips.json the ZCTA tables, in the format build_capital_flow.py reads

Estimates are nulled where they are unreliable: tracts under 50 people, and medians whose
margin of error is larger than the estimate itself.
"""

import json
import os

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.join(HERE, '..')
RAW = os.path.join(ROOT, 'data', 'raw', 'cameron_census_acs2024.json')


def main():
    with open(RAW, encoding='utf-8') as f:
        b = json.load(f)

    acs = b['tract_acs']['data']

    def est(g, k):
        t = acs.get(g, {}).get(k[:6], {})
        return (t.get('estimate') or {}).get(k)

    def moe(g, k):
        t = acs.get(g, {}).get(k[:6], {})
        return (t.get('error') or {}).get(k)

    def share(n, d):
        return round(100 * n / d, 1) if (n is not None and d) else None

    feats = []
    for ft in b['tract_geo']['features']:
        gid = ft['properties']['geoid']                     # 14000US48061010101
        pop = est(gid, 'B01003001')
        ok = (pop or 0) >= 50
        inc, inc_moe = est(gid, 'B19013001'), moe(gid, 'B19013001')
        if inc is not None and inc_moe is not None and inc_moe > inc:
            inc = None
        tot = est(gid, 'B03002001')
        pov_univ, pov = est(gid, 'B17001001'), est(gid, 'B17001002')
        hh, renters = est(gid, 'B25003001'), est(gid, 'B25003003')
        univ, not_comp = est(gid, 'B25070001'), est(gid, 'B25070011') or 0
        burden = sum(est(gid, f'B25070{c:03d}') or 0 for c in (7, 8, 9, 10))
        computed = (univ or 0) - not_comp
        name = ft['properties']['name'].split(',')[0]
        p = {
            'tract_id': gid[7:],
            'name': name,
            'population': pop,
            'income': inc if ok else None,
            'income_moe': inc_moe if ok and inc is not None else None,
            'poverty_rate': share(pov, pov_univ) if ok and (pov_univ or 0) >= 50 else None,
            'pct_hispanic': share(est(gid, 'B03002012'), tot) if ok else None,
            'pct_white': share(est(gid, 'B03002003'), tot) if ok else None,
            'pct_black': share(est(gid, 'B03002004'), tot) if ok else None,
            'pct_asian': share(est(gid, 'B03002006'), tot) if ok else None,
            'renter_pct': share(renters, hh) if ok and (hh or 0) >= 50 else None,
            'rent_burdened_pct': share(burden, computed) if ok and computed >= 50 else None,
        }
        feats.append({'type': 'Feature', 'properties': p, 'geometry': ft['geometry']})
    feats.sort(key=lambda f: f['properties']['tract_id'])
    meta = {'source': 'U.S. Census Bureau ACS 2020-2024 5-year estimates via Census Reporter',
            'release': b['tract_acs']['release'], 'fetched': b.get('fetched'), 'source_urls': b.get('source_urls')}
    os.makedirs(os.path.join(ROOT, 'data', 'census'), exist_ok=True)
    os.makedirs(os.path.join(ROOT, 'data', 'capital'), exist_ok=True)
    with open(os.path.join(ROOT, 'data', 'census', 'tracts.geojson'), 'w', encoding='utf-8') as f:
        json.dump({'type': 'FeatureCollection', 'metadata': meta, 'features': feats}, f)

    zf = [{'type': 'Feature', 'properties': {'zip': ft['properties']['geoid'][7:]}, 'geometry': ft['geometry']}
          for ft in b['zcta_geo']['features']]
    with open(os.path.join(ROOT, 'data', 'capital', 'zcta_cameron.geojson'), 'w', encoding='utf-8') as f:
        json.dump({'type': 'FeatureCollection', 'features': zf}, f)
    with open(os.path.join(ROOT, 'data', 'capital', 'acs2024_5yr_cameron_zips.json'), 'w', encoding='utf-8') as f:
        json.dump({'source_url': b['source_urls']['zcta_acs'], 'fetched': b.get('fetched'), 'response': b['zcta_acs']}, f)
    print(f"{len(feats)} tracts, {len(zf)} ZCTAs")


if __name__ == '__main__':
    main()
