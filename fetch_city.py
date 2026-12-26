"""Download Wuppertal only. Raw OSM attributes remain in the ignored local folder."""
from pathlib import Path
import urllib.parse,urllib.request,json,gzip,time
CACHE=Path('local')
CACHE.mkdir(exist_ok=True)
def get(name,query):
    path=CACHE/(name+'.json')
    if path.exists():return
    q='[out:json][timeout:165];rel(62478)->.city;.city map_to_area->.a;'+query
    url='https://overpass-api.de/api/interpreter?'+urllib.parse.urlencode(dict(data=q))
    req=urllib.request.Request(url,headers={'User-Agent':'WupperMap/2.0 (github.com/Onur160903/WupperMap)','Accept-Encoding':'gzip'})
    with urllib.request.urlopen(req,timeout=210) as r:
        content=r.read()
        if content.startswith(b'\x1f\x8b'):content=gzip.decompress(content)
        d=json.loads(content)
    if d.get('remark') or not d.get('elements'):raise ValueError(d.get('remark'))
    print(name,len(d['elements']),d['osm3s']['timestamp_osm_base'],flush=True)
    path.write_bytes(content)
    time.sleep(3)
if __name__=='__main__':
    get('streets','way(area.a)["highway"];out body geom;')
    get('outline','.city out geom;')
    get('houses','way(area.a)["building"];out body geom;')
    get('land','(way(area.a)["waterway"="river"];way(area.a)["natural"~"^(wood|water)$"];way(area.a)["landuse"~"^(forest|grass|cemetery|recreation_ground)$"];way(area.a)["leisure"="park"];way(area.a)["railway"~"^(rail|monorail)$"];);out body geom;')
