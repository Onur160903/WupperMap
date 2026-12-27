// Build only from shipped public data. No private recordings, logs, paths or
// user settings are included. The target must not exist, even if it is empty.
import {readFileSync,writeFileSync,mkdirSync,lstatSync} from 'node:fs'
import {join,resolve} from 'node:path'
import {gunzipSync} from 'node:zlib'
import {createHash} from 'node:crypto'
import assert from 'node:assert/strict'
import {decode} from './network.mjs'
import {comparison} from './fahrphysik.mjs'
import {exportSurface} from './radflaeche.mjs'
import {makeCase,compareDrive} from './spielauto.mjs'
import {demoDrive} from './spielprobe.mjs'

const read=f=>readFileSync(new URL(f,import.meta.url))
const sha=s=>createHash('sha256').update(s).digest('hex')
const json=data=>JSON.stringify(data)+'\n'

function diagnostics(files,cases){
  const checks=Object.fromEntries(Object.entries(files).map(([name,value])=>[name,sha(value)]))
  return `import {readFileSync} from 'node:fs'
import {resolve} from 'node:path'
import {pathToFileURL} from 'node:url'
import {createHash} from 'node:crypto'
import assert from 'node:assert/strict'

const sha=s=>createHash('sha256').update(s).digest('hex')
const files=${JSON.stringify(checks,null,2)}
const cases=${JSON.stringify(cases,null,2)}
const read=f=>readFileSync(new URL(f,import.meta.url))
if(process.argv.length>3)throw Error('Aufruf  node kontrollieren.mjs [WupperMap-Ordner]')
for(const [name,expected] of Object.entries(files))
  assert.equal(sha(read(name)),expected,'Datei verändert oder beschädigt · '+name)
const {createRecorder}=await import('./spielauto.mjs')
const pairs=cases.map(({variant,triangles})=>{
  const id='-35111852-'+variant+'-fixed.json'
  const plan=JSON.parse(read('fahrplan'+id))
  const road=JSON.parse(read('flaeche'+id))
  createRecorder(plan,'test')
  assert.equal(plan.way,35111852)
  assert.equal(plan.variant,variant)
  assert.equal(plan.start,'fixed')
  assert.equal(road.way,plan.way)
  assert.equal(road.variant,variant)
  assert.deepEqual(road.origin,plan.origin)
  assert.equal(road.triangles.length,triangles)
  console.log(variant+' · '+triangles+' Dreiecke')
  return {plan,road}
})
for(const key of ['origin','station','pose','limit','wet'])
  assert.deepEqual(pairs[0].plan[key],pairs[1].plan[key])
console.log('Beide Fahrpläne und Flächen passen zusammen. Gleiche Startpose bestätigt.')

if(process.argv[2]){
  // Optional. Load only an explicitly selected local WupperMap checkout.
  const path=resolve(process.argv[2],'spielprobe.mjs')
  const {demoDrive}=await import(pathToFileURL(path).href)
  for(const [i,{plan,road}] of pairs.entries()){
    const file=demoDrive(plan,road,120)
    assert.equal(file.source,'test')
    const contacts=file.frames.flatMap(frame=>frame.contacts)
    assert.equal(contacts.length,124)
    assert.equal(sha(JSON.stringify(contacts)),cases[i].contactCheck,'Abweichender Kontaktverlauf')
    console.log('Cannon-Test · '+plan.variant+' · '+contacts.filter(Boolean).length+'/124 Kontakte')
  }
  console.log('Beide Kontrollfahrten stimmen mit dem Modell überein. Keine Spielmessung.')
}
`
}

function guide(date,cases,pose){
  return `# Hipkendahl · Gleicher Start, zwei Fahrbahnen

Verliert das rechte Vorderrad auch in der eigenen Szene den Kontakt? Zwei Testflächen derselben Kurve helfen, die Ursache einzugrenzen. Die Fahrpläne halten Position, Fahrtrichtung, Tempo und Lenkung gleich. Die beiden Fahrbahnen sind Alternativen. Immer nur eine davon laden.

## 1. Paket prüfen

Im entpackten Ordner mit Node.js 22 oder neuer ausführen. Die Prüfung läuft offline.

    node kontrollieren.mjs

Das Skript prüft die unveränderten Dateien und den gemeinsamen Start. Es liest keine Spielmessungen. Die Prüfsummen helfen beim Erkennen versehentlicher Änderungen. Sie sind keine Signatur.

| Versuch | Fahrplan | Fahrbahn |
|---|---|---|
| Vorher | fahrplan-35111852-original-fixed.json | flaeche-35111852-original-fixed.json |
| Nachher | fahrplan-35111852-opening-fixed.json | flaeche-35111852-opening-fixed.json |

## 2. Kontrollfahrt im Modell

Optional mit einer vertrauenswürdigen lokalen Kopie von WupperMap prüfen. Der folgende Aufruf lädt das Modul spielprobe.mjs aus dem angegebenen Ordner. Den Pfad zur eigenen Kopie einsetzen.

    node kontrollieren.mjs "../WupperMap"

Bei 120 Hz ergibt der lokale Cannon-Test ${cases[0].hits} von 124 Radkontakten vorher und ${cases[1].hits} von 124 nachher. Die Prüfung vergleicht jeden einzelnen Kontakt. Eine andere Schrittweite kann die Werte ändern. Die Schaltfläche „Kontrollfahrt starten“ im Browser verwendet bewusst 60 Hz. Beide Versuche laufen in Testwelten. Im Paket liegt keine Aufnahme eines Spiels.

## 3. Kontrollfahrt in der eigenen Szene

1. Originalfläche in einer leeren Szene laden. Die Dreiecke sind bereits lokal in Metern mit X nach Osten, Y nach Norden und Z nach oben. Den Ursprung aus EPSG:25832 nur zur Umrechnung in ein anderes Koordinatensystem benutzen. Keine Punkte verschmelzen, Dreiecke umdrehen oder Flächen glätten.
2. Fahrzeug auf die Pose aus dem zugehörigen Fahrplan setzen. Trocken, Zieltempo 30 km/h. Beim Start fährt der Wagen tatsächlich ${(pose.speed*3.6).toFixed(2).replace('.',',')} km/h. Schwerpunkt und Lenkung übernehmen, mit waagerechtem Wagen ohne Drehung starten, Gas und Bremse loslassen. Die Lenkung konstant halten.
3. Die Messung ab der ersten Physikprobe bei 0 s über 250 ms aufzeichnen. Nur den wirklichen Kontakt jedes Rads zur Fahrbahn zählen. Die Ausgabe lokal mit der passenden Variante im Namen speichern.
4. Szene komplett neu starten und das Gleiche für die geöffnete Kurve wiederholen. Keine Feder- oder Geschwindigkeitswerte aus dem ersten Lauf übernehmen.
5. In WupperMap den Spieltest für Hipkendahl, Weg 35111852, mit „Gleicher Start“, „Öffnende Kurve“, 30 km/h und „Trocken“ öffnen. Erst „Vorher“ und die erste Datei über „Messung öffnen“ auswählen, dann „Nachher“ und die zweite Datei. Auf das erste abweichende Rad sowie den Abstand zur Modellfahrt achten.

Mit einer lokalen WupperMap-Kopie im Projektordner über \`python -m http.server 8080 --bind 127.0.0.1\` starten und [Spieltest öffnen](http://127.0.0.1:8080/spieltest.html?way=35111852).

### Adapter für Cannon-es

Nach dem Einsetzen des Wagens mit car.addToWorld(world) und vor dem ersten Physikschritt registrieren. Die folgenden Zeilen laufen im eigenen Spiel. plan ist der unveränderte Inhalt der Fahrplan-JSON. Die 1 steht beispielhaft für die Kollisionsmaske der Straße. Ausschließlich Fahrbahnkörper dürfen in dieser Gruppe liegen.

    import {listenCannon} from './spielauto.mjs'
    const recording = listenCannon(plan, car, 1, 'game')

    // Nach den normalen Spielschritten prüfen und einmalig abspeichern.
    function readWhenReady() {
      if (!recording.done) return null
      return JSON.stringify(recording.finish())
    }

Der Beobachter liest die vorhandenen Radtreffer im preStep. Er verändert die Physik nicht. Bei Abbruch recording.stop() aufrufen. Das Fahrzeug benötigt lokale Achsen +X rechts, +Y vorwärts, +Z oben und die Radfolge VL, VR, HL, HR. In Cannon die Z-Drehung auf −yaw und die Vorderräder auf −steer setzen.

### Andere Motoren

Die Position bezieht sich auf den Schwerpunkt. yaw ist die Richtung in Radiant, 0 nach Norden, positiv nach rechts. steer ist der Vorderradwinkel in Radiant nach rechts. speed ist in m/s angegeben. Startgeschwindigkeit in X und Y als sin(yaw) × speed und cos(yaw) × speed berechnen. Anfangs ist die vertikale Geschwindigkeit null. Pro Physikschritt Pose und Straßenkontakt desselben Zeitpunkts übergeben.

    import {createRecorder} from './spielauto.mjs'
    const recording = createRecorder(plan, 'game')

    function measure(time, pose, wheel) {
      const contacts = [wheel.VL, wheel.VR, wheel.HL, wheel.HR]
      const done = recording.sample({...pose, time, contacts})
      return done ? JSON.stringify(recording.finish()) : null
    }

time ist in Sekunden ab 0. Mindestens 30 Hz bis zur ersten Probe bei oder über 0,25 s verwenden. Jedes Rad meldet true oder false. Sobald die Funktion eine JSON-Zeichenfolge zurückgibt, lokal speichern und keine weiteren Proben senden. Für eine separate Testszene als Quelle 'test' statt 'game' verwenden.

## Daten und Nutzungsgrenzen

Nur zur Diagnose. Das Original enthält auch fehlerhafte Dreiecke. Die Fläche ist kein freigegebenes Spiel-Asset. Das Paket enthält weder Spielcode eines Dritten noch eine Freigabe zur Übernahme in ein Spiel.

- Straße © [OpenStreetMap-Mitwirkende](https://www.openstreetmap.org/copyright), OSM-Weg 35111852, Stand ${date}. Die abgeleiteten Kartendaten stehen unter [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/).
- Höhe aus [Geobasis NRW DGM1](https://www.wcs.nrw.de/geobasis/wcs_nw_dgm?SERVICE=WCS&VERSION=2.0.1&REQUEST=GetCapabilities), [Datenlizenz Deutschland – Zero 2.0](https://www.govdata.de/dl-de/zero-2-0).
- Die Datenlizenzen gelten unabhängig vom WupperMap-Programmcode. Für den Adapter und das Prüfskript ist hier keine zusätzliche Softwarelizenz erteilt.
`
}

function prepare(){
  const meta=JSON.parse(read('city/manifest.json'))
  const unpack=k=>JSON.parse(gunzipSync(Buffer.concat(meta.packs[k].map(f=>read('city/'+f)))))
  const net={...unpack('net'),meta,ground:decode(unpack('ground')),blocks:unpack('blocks')}
  const result=comparison(net,{way:35111852,v:'opening',same:true,limit:30,wet:false})
  const files={'spielauto.mjs':read('spielauto.mjs').toString('utf8').replace(/\r\n/g,'\n')}
  const cases=[]
  let before
  for(const i of [0,1]){
    const plan=makeCase(result,i)
    if(i===0)before=plan
    else for(const key of ['origin','station','pose'])assert.deepEqual(plan[key],before[key])
    const road=exportSurface(result.drives[i].track,result.plans[i])
    const id='-35111852-'+plan.variant+'-fixed.json'
    const a=files['fahrplan'+id]=json(plan)
    const b=files['flaeche'+id]=json(road)
    const log=demoDrive(JSON.parse(a),JSON.parse(b))
    const report=compareDrive(plan,result.runs[i],log)
    assert.equal(report.changes.length,0)
    assert.ok(report.maxDrift<1e-8)
    const contacts=log.frames.flatMap(f=>f.contacts)
    cases.push({variant:plan.variant,triangles:road.triangles.length,
      hits:contacts.filter(Boolean).length,contactCheck:sha(JSON.stringify(contacts))})
  }
  files['README.md']=guide(meta.sources.streets,cases,before.pose)
  files['kontrollieren.mjs']=diagnostics(files,cases)
  return files
}

try{
  const args=process.argv.slice(2)
  if(args.length!==1||!args[0].trim()||args[0].startsWith('-'))
    throw Error('Aufruf  node spielpaket.mjs <neuer Zielordner>')
  const target=resolve(args[0])
  if(lstatSync(target,{throwIfNoEntry:false}))throw Error('Ziel existiert bereits. Bitte einen neuen Ordner wählen.')
  const files=prepare()
  // Exclusive creation also rejects concurrent attempts after the first check.
  mkdirSync(target)
  for(const [name,data] of Object.entries(files))writeFileSync(join(target,name),data,{flag:'wx'})
  console.log('Hipkendahl · Zwei Kontrollfahrten geprüft. '+Object.keys(files).length+' Dateien erstellt.')
  console.log('Im neuen Ordner mit node kontrollieren.mjs beginnen.')
}catch(error){
  console.error(error.message)
  process.exitCode=1
}
