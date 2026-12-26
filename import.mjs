import {length} from './network.mjs'
import {checkRoad} from './road-check.mjs'

// Keep review parts independent of a user's imported GeoJSON in the same tab.
export function lineSlot(params){
  const id=params.get('piece')
  return params.get('way')==='-1'&&/^[1-9]\d{0,14}-[12]$/.test(id)?'line/'+id:'line'
}

// WGS84 approximated as ETRS89, same local TM series as terrain.utm32.
export function project(point,exact=false){
  if(!Array.isArray(point)||!Number.isFinite(point[0])||!Number.isFinite(point[1]))throw Error('Ungültige Koordinaten')
  const [lon,lat]=point
  if(lon<6.9||lon>7.5||lat<51||lat>51.5)throw Error('Koordinaten außerhalb von Wuppertal. Erwartet Längengrad, Breitengrad.')
  const {sin,cos,tan,sqrt,PI}=Math
  const p=lat*PI/180,f=1/298.257222101,e=f*(2-f),n=6378137/sqrt(1-e*sin(p)**2)
  const t=tan(p)**2,c=e/(1-e)*cos(p)**2,d=(lon-9)*PI/180*cos(p)
  const m=6378137*((1-e/4-3*e**2/64-5*e**3/256)*p-
    (3*e/8+3*e**2/32+45*e**3/1024)*sin(2*p)+
    (15*e**2/256+45*e**3/1024)*sin(4*p)-35*e**3/3072*sin(6*p))
  const x=140000+.9996*n*(d+(1-t+c)*d**3/6+(5-18*t+t*t+72*c-58*e/(1-e))*d**5/120)
  const y=.9996*(m+n*tan(p)*(d*d/2+(5-t+9*c+4*c*c)*d**4/24+
    (61-58*t+t*t+600*c-330*e/(1-e))*d**6/720))-5668000
  if(exact)return [x,y]
  const u=Math.round(x*10),v=Math.round(y*10)
  if(u<1000||u>239000||v<1000||v>199000)throw Error('Außerhalb des Geländerasters')
  return [u,v]
}

// Solve the same forward projection so GeoJSON round-trips to the original decimetres.
export function geographic([x,y]){
  let lon=7.15,lat=51.25
  for(let i=0;i<5;i++){
    const [u,v]=project([lon,lat],true)
    lon+=(x-u)/69800
    lat+=(y-v)/111250
  }
  return [+lon.toFixed(7),+lat.toFixed(7)]
}

export function importLine(net,json){
  const one=json?.type==='FeatureCollection'&&json.features?.length===1?json.features[0]:json
  const geometry=one?.type==='Feature'?one.geometry:one
  const a=geometry?.coordinates
  if(geometry?.type!=='LineString'||!Array.isArray(a)||a.length<2||a.length>5000)
    throw Error('Eine GeoJSON-Linie mit 2 bis 5.000 Punkten wählen.')
  const points=a.map(p=>project(p)),base=net.nodes.length/2
  for(let i=1;i<points.length;i++){
    const [x,y]=points[i], [u,v]=points[i-1]
    if(x===u&&y===v)throw Error('Doppelter Punkt bei Position '+(i+1))
    if(i>1){
      const [a,b]=points[i-2]
      if((x-u)*(v-b)===(y-v)*(u-a)&&(x-u)*(u-a)+(y-v)*(v-b)<0)
        throw Error('Die Linie kehrt bei Punkt '+i+' um 180° um.')
    }
  }
  const ids=a.map((_,i)=>base+i),nodes=net.nodes.concat(points.flat())
  const d=length({nodes},ids)
  if(d<5||d>50000)throw Error('Länge muss zwischen 5 m und 50 km liegen.')
  const options=one?.properties?.wuppermap
  const name=typeof options?.name==='string'&&options.name.trim()?options.name.trim().slice(0,80):'Eigener Entwurf'
  const width=options?.width??6,offsets=options?.offsets??a.map(()=>0)
  if(!Number.isFinite(width)||width<3||width>14||!Array.isArray(offsets)||offsets.length!==a.length||
    offsets.some(z=>!Number.isFinite(z)||Math.abs(z)>40))throw Error('Breite oder Höhenkorrektur ungültig.')
  const w=[name,'road',-1,0,ids]
  return {...net,draft:{width,offsets,name},roads:[...net.roads,w],nodes,meta:{...net.meta,nodes:nodes.length/2}}
}
export function importedChecks(rows){
  if(!Array.isArray(rows)||rows.length<2||rows.length>100000)throw Error('2 bis 100.000 Messpunkte als JSON-Array erwartet.')
  const report=checkRoad(rows)
  return report.ok?report.checked+' Messpunkte ohne Befund.':report.issues.length+' Hinweise · '+report.issues.slice(0,4)
    .map(i=>i.code+' bei '+Number(i.s.toFixed(2)).toLocaleString('de-DE')+' m').join(' · ')
}
