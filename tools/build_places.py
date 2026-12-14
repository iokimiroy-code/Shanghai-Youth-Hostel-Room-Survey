"""Extract name, category and representative points for local Shanghai searches.
Run with pyosmium installed and a Geofabrik Shanghai .osm.pbf as argv[1].
Source © OpenStreetMap contributors, ODbL 1.0. No user data in this index.
"""
from collections import defaultdict
from pathlib import Path
import json
import sys

import osmium

places = {}
roads = defaultdict(list)
labels = {
    'park':'公园', 'garden':'花园', 'hotel':'酒店', 'museum':'博物馆', 'university':'大学',
    'cafe':'咖啡馆', 'restaurant':'餐厅', 'hospital':'医院', 'mall':'商场', 'school':'学校',
    'library':'图书馆', 'attraction':'景点', 'cinema':'电影院', 'aerodrome':'机场',
    'theatre':'剧院', 'ferry_terminal':'码头', 'stadium':'体育场', 'artwork':'艺术品',
    'bus_station':'汽车站', 'supermarket':'超市', 'place_of_worship':'宗教场所',
}
categories = {'tourism':'旅游','leisure':'休闲','amenity':'公共设施','aeroway':'航空',
              'historic':'历史遗迹','shop':'商店','building':'建筑','office':'办公',
              'place':'地名','landuse':'区域','natural':'自然','waterway':'河道'}

def add(name, kind, point, alias=''):
    lat,lon = point
    if not (30.64 < lat < 31.9 and 120.82 < lon < 122.2):
        return
    key=(name, kind, round(lat,4), round(lon,4))
    places[key] = [name,kind,round(lat,6),round(lon,6)] + ([alias] if alias else [])

def representative(points):
    # Use an actual mapped point closest to the centre, including for curved streets.
    lat = sum(p[0] for p in points)/len(points)
    lon = sum(p[1] for p in points)/len(points)
    return min(points, key=lambda p:(p[0]-lat)**2 + .73*(p[1]-lon)**2)

source = osmium.FileProcessor(sys.argv[1]).with_locations()
for obj in source:
    t=obj.tags
    name=t.get('name:zh') or t.get('name')
    if not name or obj.is_relation():
        continue
    if t.get('railway') in ('station','halt'):
        kind = '地铁站' if t.get('station') == 'subway' or t.get('subway') == 'yes' else '车站'
    elif t.get('highway') == 'bus_stop' or t.get('public_transport') == 'platform':
        kind='公交站'
    elif t.get('highway') and obj.is_way():
        kind='道路'
    elif t.get('railway') or t.get('route'):
        continue
    else:
        kind=next((labels.get(t.get(k), v) for k,v in categories.items() if t.get(k)), '地点')
    if obj.is_node():
        point=(obj.location.lat,obj.location.lon)
    else:
        pts=[(n.lat,n.lon) for n in obj.nodes if n.location.valid()]
        if not pts:
            continue
        if kind=='道路':
            roads[name].extend(pts)
            continue
        point=(sum(p[0] for p in pts)/len(pts),sum(p[1] for p in pts)/len(pts))
    alias=t.get('short_name') or t.get('alt_name') or ''
    add(name,kind,point,alias if alias != name else '')
for name,pts in roads.items():
    add(name,'道路',representative(pts))
out=Path(sys.argv[2])
out.write_text(json.dumps(list(places.values()),ensure_ascii=False,separators=(',',':')),encoding='utf8')
print(len(places),out.stat().st_size)
