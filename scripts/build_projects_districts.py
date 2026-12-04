"""
Build two Brownsville layers:

  data/projects/major_projects.geojson   land held for the big industrial projects, from appraisal records
  data/political/districts.geojson       Congress, Texas Senate, Texas House and city commission districts

Inputs (all saved files; nothing is fetched here)
  --parcels   Cameron Appraisal District GIS export, parcels_public.zip
              https://www.cameroncad.org/cad/exports/GIS/parcels_public.zip
  --cd --sldu --sldl
              Census TIGERweb Legislative MapServer queries for districts touching Cameron County,
              layers 0 (120th Congress), 1 (2026 Texas Senate), 2 (2026 Texas House), saved as
              {"source_url", "fetched", "data": <GeoJSON>}
  --city      City of Brownsville GIS, COB/Accela_Map_Service/MapServer/24 "Brownsville Electoral
              Districts" (the 2022 single-member district plan; the older "Bville_Map" layer 74 still
              has the pre-2022 lines), saved the same way

Major projects
  Rio Grande LNG: the leasehold account RIO GRANDE LNG LLC (Port of Brownsville land lease #4375).
  SpaceX: every parcel owned by SPACE EXPLORATION TECHNOLOGIES CORP, merged.
  Texas LNG has no account of its own in the September 2026 export (its site is Port land), so it
  is described in the legend but not drawn; no coordinates are guessed.
  Status lines and links are set in PROJECTS below, each with its source and date.
  Flood exposure: the share of each project's parcel area inside FEMA's 1% annual-chance zone
  (and inside the 1% or 0.2% zones), from data/environment/flood_zones.geojson.

Officeholders are set in OFFICES below, with sources. District geometry is clipped to the county.

Usage
  python build_projects_districts.py --parcels parcels_public.zip --cd tigerweb_cd120_cameron_2026-11-30.json \
      --sldu tigerweb_sldu2026_cameron_2026-11-30.json --sldl tigerweb_sldl2026_cameron_2026-11-30.json \
      --city brownsville_commission_districts_2022plan_cob_2026-11-30.json
Requires: pyshp, pyproj, shapely
"""

import argparse
import io
import json
import os
import zipfile

import shapefile
from pyproj import Transformer
from shapely import make_valid, set_precision
from shapely.geometry import mapping, shape
from shapely.ops import transform, unary_union

HERE = os.path.dirname(os.path.abspath(__file__))
DATA = os.path.join(HERE, '..', 'data')
AS_OF = '2026-11-30'

PROJECTS = {
    'rio_grande_lng': {
        'match': lambda owner: owner.startswith('RIO GRANDE LNG'),
        'name': 'Rio Grande LNG', 'kind': 'LNG export terminal', 'developer': 'NextDecade',
        'status': 'Under construction: five liquefaction trains (about 30 million tonnes a year). As of September 2026, '
                  'trains 1–2 were 79.7% complete, train 3 55.2%, train 4 22.5%, train 5 14.0%. First gas into the plant is '
                  'expected before the end of 2026 and first LNG in the second quarter of 2027. Train 6 has a target '
                  'investment decision in the second half of 2027; trains 7–8 are in early development.',
        'land': 'Leased from the Port of Brownsville (appraisal-district leasehold account, lease #4375).',
        'links': [['NextDecade, Q3 2026 business update (Oct 29, 2026)', 'https://finviz.com/news/411469/nextdecade-provides-third-quarter-2026-business-update'],
                  ['FERC docket CP16-454 (terminal)', 'https://elibrary.ferc.gov/eLibrary/search?docketNumber=CP16-454']],
    },
    'spacex': {
        'match': lambda owner: owner.startswith('SPACE EXPLORATION TECHNOLOGIES'),
        'name': 'SpaceX (Starbase)', 'kind': 'Rocket factory and launch site', 'developer': 'Space Exploration Technologies Corp.',
        'status': 'The FAA currently allows up to 25 Starship launches and 50 landings a year here. SpaceX has asked for up to '
                  '100 launches a year at first and up to 456 later; the FAA is preparing a programmatic environmental impact '
                  'statement, and written scoping comments are due December 7, 2026 (docket FAA-2026-12808).',
        'land': 'All parcels whose owner of record is Space Exploration Technologies Corp., including homes in the Starbase area.',
        'links': [['FAA: Starship Super Heavy at the Boca Chica launch site', 'https://www.faa.gov/space/stakeholder_engagement/spacex_starship'],
                  ['Comment docket FAA-2026-12808', 'https://www.regulations.gov/docket/FAA-2026-12808']],
    },
}
TEXAS_LNG_NOTE = ('Texas LNG (Glenfarne), planned for Port of Brownsville land on the north side of the ship channel, is not drawn: '
                  'it has no account of its own in the appraisal records. It has not made a final investment decision; in July 2026 it '
                  'authorized early engineering and equipment orders, and FERC’s deadline to build it is November 22, 2029 '
                  '(DOE progress report, Sept. 30, 2026).')
TEXAS_LNG_LINK = 'https://www.energy.gov/sites/default/files/2026-10/Texas%20LNG%20Progress%20Report%20%28H1%202026%29_Final.pdf'

# Officeholders as of AS_OF. 'next' = the winner of the Nov 3, 2026 election who takes office in January 2027.
OFFICES = {
    ('congress', '34'): {'rep': 'Vicente Gonzalez', 'party': 'D', 'src': 'https://ballotpedia.org/Texas%27_34th_Congressional_District_election,_2026'},
    ('state_senate', '27'): {'rep': 'Adam Hinojosa', 'party': 'R', 'src': 'https://www.senate.texas.gov/member.php?d=27'},
    ('state_house', '35'): {'rep': 'Oscar Longoria', 'party': 'D', 'src': 'https://house.texas.gov/members/2485'},
    ('state_house', '37'): {'rep': 'Janie Lopez', 'party': 'R', 'next': 'Oziel Ochoa', 'next_party': 'D',
                            'src': 'https://ballotpedia.org/Janie_Lopez'},
    ('state_house', '38'): {'rep': 'Erin Gámez', 'party': 'D', 'src': 'https://house.texas.gov/members/38'},
    ('city', '1'): {'rep': 'Bryan L. Martinez', 'party': 'NP', 'src': 'https://www.brownsvilletx.gov/807/City-Commission'},
    ('city', '2'): {'rep': 'Linda C. Macias', 'party': 'NP', 'src': 'https://www.brownsvilletx.gov/807/City-Commission'},
    ('city', '3'): {'rep': 'Gustavo De León', 'party': 'NP', 'src': 'https://www.brownsvilletx.gov/807/City-Commission'},
    ('city', '4'): {'rep': 'Pedro Cardenas', 'party': 'NP', 'src': 'https://www.brownsvilletx.gov/807/City-Commission'},
}
LABELS = {'congress': 'U.S. House District {}', 'state_senate': 'Texas Senate District {}',
          'state_house': 'Texas House District {}', 'city': 'Brownsville City Commission District {}'}


def clean(g):
    g = make_valid(set_precision(g, 1e-5))
    parts = [p for p in getattr(g, 'geoms', [g]) if p.geom_type in ('Polygon', 'MultiPolygon')]
    return unary_union(parts)


def rounded(g):
    return json.loads(json.dumps(mapping(g)), parse_float=lambda x: round(float(x), 5))


def build_projects(parcels_zip):
    z = zipfile.ZipFile(parcels_zip)
    r = shapefile.Reader(shp=io.BytesIO(z.read('parcels_public.shp')), shx=io.BytesIO(z.read('parcels_public.shx')),
                         dbf=io.BytesIO(z.read('parcels_public.dbf')))
    to_wgs = Transformer.from_crs(z.read('parcels_public.prj').decode(), 'EPSG:4326', always_xy=True).transform
    found = {k: {'geoms': [], 'ids': set(), 'acres': 0.0, 'market': 0.0} for k in PROJECTS}
    for i, rec in enumerate(r.iterRecords(fields=['PROP_ID', 'owner', 'acres', 'market'])):
        owner = str(rec['owner'] or '').strip().upper()
        for k, p in PROJECTS.items():
            if not p['match'](owner):
                continue
            try:
                g = shape(r.shape(i).__geo_interface__).buffer(0)
            except Exception:
                continue
            f = found[k]
            f['geoms'].append(g)
            if rec['PROP_ID'] not in f['ids']:          # some accounts are split across several polygons
                f['ids'].add(rec['PROP_ID'])
                f['acres'] += float(rec['acres'] or 0)
                f['market'] += float(rec['market'] or 0)
    with open(os.path.join(DATA, 'environment', 'flood_zones.geojson'), encoding='utf-8') as fh:
        fz = json.load(fh)['features']
    sfha = unary_union([shape(x['geometry']) for x in fz if x['properties']['sfha']])
    anyz = unary_union([shape(x['geometry']) for x in fz])
    feats = []
    for k, p in PROJECTS.items():
        f = found[k]
        full = transform(to_wgs, unary_union(f['geoms']))
        g = full.simplify(0.00003, preserve_topology=True)
        flood_1pct = round(100 * full.intersection(sfha).area / full.area, 1)
        flood_any = round(100 * full.intersection(anyz).area / full.area, 1)
        props = {k2: p[k2] for k2 in ('name', 'kind', 'developer', 'status', 'land', 'links')}
        props.update({'id': k, 'accounts': len(f['ids']), 'acres': round(f['acres'], 1),
                      'market_value': round(f['market']), 'as_of': AS_OF,
                      'flood_1pct_share': flood_1pct, 'flood_any_share': flood_any})
        feats.append({'type': 'Feature', 'properties': props, 'geometry': rounded(clean(g))})
    meta = {'source': 'Cameron Appraisal District GIS parcel export (September 2026)',
            'source_url': 'https://www.cameroncad.org/cad/exports/GIS/parcels_public.zip',
            'texas_lng_note': TEXAS_LNG_NOTE, 'texas_lng_link': TEXAS_LNG_LINK, 'as_of': AS_OF}
    return {'type': 'FeatureCollection', 'metadata': meta, 'features': feats}


def build_districts(paths, county):
    feats, sources = [], {}
    for dtype, (path, field) in paths.items():
        with open(path, encoding='utf-8') as f:
            saved = json.load(f)
        sources[dtype] = {'url': saved['source_url'], 'fetched': saved['fetched']}
        for ft in saved['data']['features']:
            p = ft['properties']
            num = str(p.get(field) or p.get('BASENAME') or '').lstrip('D').lstrip('0') or str(p.get(field))
            g = clean(shape(ft['geometry']).intersection(county))
            if g.is_empty or g.area < 0.002 * county.area and dtype != 'city':
                continue                                   # districts that only graze the county edge
            off = OFFICES.get((dtype, num))
            if not off:
                raise SystemExit(f'no officeholder entry for {dtype} {num}')
            props = {'district_type': dtype, 'district_number': num, 'district_id': f'{dtype}-{num}',
                     'name': LABELS[dtype].format(num), 'representative': off['rep'], 'party': off['party'],
                     'source': off['src'], 'as_of': AS_OF}
            if off.get('next'):
                props.update({'next_representative': off['next'], 'next_party': off['next_party']})
            feats.append({'type': 'Feature', 'properties': props, 'geometry': rounded(g.simplify(0.0001, preserve_topology=True))})
    meta = {'sources': sources, 'as_of': AS_OF,
            'countywide': {'county_judge': 'Eddie Treviño Jr. (D); Steve Guerra (D) takes office in January 2027',
                           'county_judge_source': 'https://www.portisabelsouthpadre.com/2026/05/28/cameron-county-races-decided/',
                           'mayor': 'John Cowen Jr.', 'at_large': 'At-Large A: Tino Villarreal Jr.; At-Large B: Nurith Galonsky',
                           'city_source': 'https://www.brownsvilletx.gov/807/City-Commission'},
            'not_shown': 'Cameron County commissioner precincts: the county publishes them only as a PDF and an interactive map, with no downloadable boundaries.'}
    return {'type': 'FeatureCollection', 'metadata': meta, 'features': feats}


def main():
    ap = argparse.ArgumentParser()
    for a in ('parcels', 'cd', 'sldu', 'sldl', 'city'):
        ap.add_argument('--' + a, required=True)
    args = ap.parse_args()
    with open(os.path.join(DATA, 'census', 'tracts.geojson'), encoding='utf-8') as f:
        county = unary_union([shape(ft['geometry']) for ft in json.load(f)['features']]).buffer(0.0005).buffer(-0.0005)

    proj = build_projects(args.parcels)
    dist = build_districts({'congress': (args.cd, 'BASENAME'), 'state_senate': (args.sldu, 'BASENAME'),
                            'state_house': (args.sldl, 'BASENAME'), 'city': (args.city, 'D_Number')}, county)
    for sub, name, obj in (('projects', 'major_projects.geojson', proj), ('political', 'districts.geojson', dist)):
        out = os.path.join(DATA, sub, name)
        os.makedirs(os.path.dirname(out), exist_ok=True)
        with open(out, 'w', encoding='utf-8') as f:
            json.dump(obj, f, separators=(',', ':'), ensure_ascii=False)
        print(out, f'{os.path.getsize(out) / 1e3:.0f} KB')
    for ft in proj['features']:
        p = ft['properties']
        print(f"  {p['name']}: {p['accounts']} accounts, {p['acres']:,} acres, ${p['market_value']:,}, "
              f"{p['flood_1pct_share']}% in the 1% flood zone ({p['flood_any_share']}% in 1% or 0.2%)")
    print('  districts:', [ft['properties']['district_id'] for ft in dist['features']])


if __name__ == '__main__':
    main()
