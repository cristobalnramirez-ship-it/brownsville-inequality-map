"""
Build data/housing/colonias.geojson: colonias in Cameron County as points.

Input:  HUD "COLONIAS_COMMUNITIES" feature service (Section 916 colonias, points; layer last edited 2023-08-16),
        https://services.arcgis.com/VTyQ9soqVukalItT/arcgis/rest/services/COLONIAS_COMMUNITIES/FeatureServer/2
        queried for Texas points in a box around the county and saved as {"source_url", "fetched", "data"}.
Output: the points inside the county outline (from data/census/tracts.geojson).

HUD's points carry only a name (cut off at 25 characters) and an ID. The Texas Attorney General's colonia
boundaries and its red/yellow/green infrastructure ratings are not downloadable; they have to be
requested from the OAG.

Usage:  python build_colonias.py hud_colonias_cameron_bbox_2026-11-30.json
"""
import json
import os
import sys

from shapely.geometry import Point, shape
from shapely.ops import unary_union

HERE = os.path.dirname(os.path.abspath(__file__))
DATA = os.path.join(HERE, '..', 'data')


def main():
    with open(sys.argv[1], encoding='utf-8') as f:
        saved = json.load(f)
    with open(os.path.join(DATA, 'census', 'tracts.geojson'), encoding='utf-8') as f:
        county = unary_union([shape(ft['geometry']) for ft in json.load(f)['features']])
    feats = []
    for ft in saved['data']['features']:
        x, y = ft['geometry']['coordinates'][:2]
        if county.contains(Point(x, y)):
            p = ft['properties']
            feats.append({'type': 'Feature', 'geometry': {'type': 'Point', 'coordinates': [round(x, 5), round(y, 5)]},
                          'properties': {'name': (p.get('NAME') or '').strip(), 'hud_id': p.get('ID'),
                                         'name_truncated': len(p.get('NAME') or '') >= 25}})
    feats.sort(key=lambda f: f['properties']['name'])
    meta = {'source': 'U.S. Department of Housing and Urban Development, Colonias Communities (Section 916)',
            'source_url': saved['source_url'].split('/query')[0], 'fetched': saved['fetched'],
            'layer_last_edited': saved.get('layer_last_edited'), 'count': len(feats)}
    out = os.path.join(DATA, 'housing', 'colonias.geojson')
    os.makedirs(os.path.dirname(out), exist_ok=True)
    with open(out, 'w', encoding='utf-8') as f:
        json.dump({'type': 'FeatureCollection', 'metadata': meta, 'features': feats}, f, separators=(',', ':'), ensure_ascii=False)
    print(f'{len(feats)} colonias in Cameron County -> {out}')


if __name__ == '__main__':
    main()
