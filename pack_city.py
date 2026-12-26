"""Compile a compact public subset. Coordinates are relative to EPSG:25832 360000,5668000."""
from pathlib import Path
import json, gzip
from functools import lru_cache
from PIL import Image
from terrain import utm32
from relief import building_height
OUT=Path('city')
OUT.mkdir(exist_ok=True)
manifest={'packs':{},'sources':{}}

def raw(key):
    d=json.loads(Path('local',key+'.json').read_bytes())
    manifest['sources'][key]=d['osm3s']['timestamp_osm_base']
    return d['elements']

def pack(key,data):
    b=gzip.compress(json.dumps(data,separators=(',',':'),ensure_ascii=False).encode(),mtime=0)
    files=[]
    for i in range(0,len(b),420000):
        filename=key+str(len(files))+'.bin'
        (OUT/filename).write_bytes(b[i:i+420000])
        files.append(filename)
    manifest['packs'][key]=files
    print(key,len(b),len(files),flush=True)

@lru_cache(maxsize=500000)
def xy(lon,lat):
    x,y=utm32(lon,lat)
    return round((x-360000)*10), round((y-5668000)*10)

def points(w):
    return [xy(g['lon'],g['lat']) for g in w['geometry']]

def polygon(w):
    a=[]
    for x,y in points(w):
        p=(round(x/10),round(y/10))
        if not a or a[-1]!=p:a.append(p)
    return a

def flat(a):
    return [n for p in a for n in p]

def network():
    ids={}
    nodes=[]
    roads=[]
    for w in raw('streets'):
        tags=w['tags']
        if tags.get('area')=='yes':continue
        line=[]
        for i,p in zip(w['nodes'],points(w)):
            if i not in ids:
                ids[i]=len(ids)
                nodes.extend(p)
            line.append(ids[i])
        if len(set(line))<2:continue
        flags=sum(1<<j for j,k in enumerate(['bridge','tunnel']) if tags.get(k,'no')!='no')
        if any(tags.get(k) in ('no','private','forestry','agricultural') for k in ['access','vehicle','motor_vehicle','motorcar']):flags|=4
        if tags.get('oneway') in ('yes','1','-1','true'):flags|=8
        roads.append([tags.get('name',''),tags['highway'],w['id'],flags,line])
    layers={k:[] for k in ['parks','rail','water','river','outline']}
    for w in raw('outline')[0]['members']:
        if w.get('geometry'): layers['outline'].append(flat(polygon(w)))
    for w in raw('land'):
        t=w['tags']
        key='rail' if 'railway' in t else 'river' if 'waterway' in t else 'water' if t.get('natural')=='water' else 'parks'
        a=polygon(w)
        if len(a)>1 and (key in ('rail','river') or a[0]==a[-1]):layers[key].append(flat(a))
    manifest.update(ways=len(roads),names=len(set(w[0] for w in roads if w[0])),nodes=len(ids))
    pack('net',dict(nodes=nodes,roads=roads,**layers))

def houses():
    blocks=[]
    for w in raw('houses'):
        a=polygon(w)
        if len(a)<4 or a[0]!=a[-1]:continue
        area=abs(sum(x*v-y*u for (x,y),(u,v) in zip(a,a[1:])))/2
        if area<1:continue
        h,_=building_height(w['tags'],area)
        blocks.append([round(h,1),*flat(a[:-1])])
    manifest['buildings']=len(blocks)
    pack('blocks',blocks)

if __name__=='__main__':
    network()
    with Image.open('local/dem.tif') as im:
        assert im.size==(1200,1000)
        a=[round(z*10) for z in im.getdata()]
        pack('ground',[v-(a[i-1] if i else 0) for i,v in enumerate(a)])
    houses()
    (OUT/'manifest.json').write_text(json.dumps(manifest,indent=2)+'\n',encoding='utf8')
