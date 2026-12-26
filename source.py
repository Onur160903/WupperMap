"""Cache the local Overpass response. Only publish the filtered build output."""
import json, urllib.parse, urllib.request, pathlib
ROOT = pathlib.Path(__file__).resolve().parent
QUERY = """[out:json][timeout:55][bbox:51.268,7.185,51.289,7.225];
(
 way["building"];
 way["highway"~"^(primary|secondary|tertiary|residential|unclassified|living_street|pedestrian|service|trunk|motorway|primary_link|secondary_link)$"];
 way["railway"~"^(rail|monorail)$"];
 way["natural"~"^(wood|water)$"];
 way["waterway"="river"];
 way["landuse"~"^(forest|grass|cemetery|recreation_ground)$"];
 way["leisure"="park"];
);
out body geom;"""
def fetch(destination):
    url = 'https://overpass-api.de/api/interpreter?' + urllib.parse.urlencode({'data':QUERY})
    req=urllib.request.Request(url, headers={'User-Agent':'WupperMap/1.0 (small manual Wuppertal map study)'})
    with urllib.request.urlopen(req,timeout=85) as r:
        d=json.load(r)
    if d.get('remark') or not d.get('elements'):
        raise ValueError(d.get('remark','empty result'))
    print(d['osm3s']['timestamp_osm_base'],len(d['elements']))
    destination.write_text(json.dumps(d),encoding='utf-8')
if __name__=='__main__':
    fetch(ROOT / 'area.raw.json')
