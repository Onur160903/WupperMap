import {appendFileSync,readFileSync,writeFileSync} from 'node:fs'
import {execFileSync} from 'node:child_process'
import {gunzipSync} from 'node:zlib'
import {parseArgs} from 'node:util'
import {decode} from './network.mjs'
import {scan,validate,changes} from './stadtcheck-core.mjs'

const file='stadtcheck-baseline.json'
const baseline=new URL(file,import.meta.url)
const git=(...args)=>execFileSync('git',args,{encoding:'utf8',maxBuffer:32*1024*1024})
function previousVersion(){
  const event=JSON.parse(readFileSync(process.env.GITHUB_EVENT_PATH))
  const sha=event.pull_request?.base.sha??event.before
  if(!sha||/^0+$/.test(sha))return null
  if(!/^[a-f0-9]{40}$/.test(sha))throw Error('Ungültiger Basis-Commit.')
  if(!git('ls-tree','--name-only',sha,'--',file).trim())return null
  return {label:sha.slice(0,12),data:JSON.parse(git('show',sha+':'+file))}
}
function currentCity(){
  const read=f=>readFileSync(new URL('city/'+f,import.meta.url))
  const meta=JSON.parse(read('manifest.json'))
  const unpack=k=>JSON.parse(gunzipSync(Buffer.concat(meta.packs[k].map(read))))
  return {...unpack('net'),meta,ground:decode(unpack('ground'))}
}

const labels={newFailures:'Neue Fehler',fixed:'Behobene Fehler',moved:'Verschobene oder geänderte Befunde',
  removed:'Entfallene Abschnitte',newWarnings:'Neue Hinweise',clearedWarnings:'Erledigte Hinweise',
  addedClean:'Neue Abschnitte ohne Befund'}
function finding(row){
  if(!row)return '–'
  const f=row.first
  return f?[f.code,f.wheel??'',f.s+' m','('+f.x+', '+f.y+')'].join(' '):'ohne Befund'
}
function report(result){
  const {reference,totals:t,rows,diff,stale}=result
  const lines=['## Stadtcheck · '+rows+' Abschnitte · trocken · 30 km/h',
    '',t.fail+' Fehler · '+t.warn+' Hinweise · '+t.pass+' ohne Befund · '+t.checks+' Radprüfungen',
    '', 'Vergleich mit '+reference+'. Die Koordinaten sind lokale Meter (Ost, Nord).','']
  for(const [key,items] of Object.entries(diff)){
    lines.push('### '+labels[key]+' · '+items.length,'')
    for(const {way,before,after} of items.slice(0,20)){
      const name='OSM '+way
      const link=after?'['+name+'](https://onur160903.github.io/WupperMap/radcheck.html?way='+way+')':name
      lines.push('- '+link+' · '+finding(before)+' → '+finding(after))
    }
    if(items.length>20)lines.push('Weitere '+(items.length-20)+' Einträge im JSON-Bericht.')
    lines.push('')
  }
  lines.push('Links öffnen die veröffentlichte Karte. Änderungen aus dem Branch lokal nachfahren.')
  if(stale)lines.push('','Die Karte ist veraltet. Erst prüfen, dann mit node stadtcheck-cli.mjs --update neu erzeugen.')
  return lines.join('\n')+'\n'
}

try{
  const {values:{base,update,json,ci}}=parseArgs({options:{
    base:{type:'string'},update:{type:'boolean'},json:{type:'boolean'},ci:{type:'boolean'}
  }})
  if(ci&&(base||update)||update&&(base||json))throw Error('Optionen nicht kombinierbar.')
  const previous=ci?previousVersion():null
  const city=validate(scan(currentCity()))
  if(update){
    // One way per line makes even small updates reviewable in Git.
    const {rows,...header}=city
    const body=rows.map(row=>JSON.stringify(row)).join(',\n')
    writeFileSync(baseline,JSON.stringify(header).slice(0,-1)+',"rows":[\n'+body+'\n]}\n')
    console.log(file,rows.length,header.totals)
  }else{
    const published=validate(JSON.parse(readFileSync(baseline)))
    const before=previous?.data??(base?JSON.parse(readFileSync(base)):published)
    const result={reference:previous?.label??(base?'externer Referenz':file),
      totals:city.totals,rows:city.rows.length,diff:changes(before,city),
      stale:JSON.stringify(published)!==JSON.stringify(city)}
    const summary=report(result)
    if(ci)appendFileSync(process.env.GITHUB_STEP_SUMMARY,summary)
    console.log(json||ci?JSON.stringify(result,null,2):summary)
    if(result.diff.newFailures.length)process.exitCode=1
    else if(result.stale)process.exitCode=2
  }
}catch(error){
  console.error(error.message)
  process.exitCode=2
}
