import {readFileSync} from 'node:fs'
import {sampleRoad} from './surface.mjs'

const {route} = JSON.parse(readFileSync(new URL('./data.json', import.meta.url)))
const args = process.argv.slice(2)
if (args.length > 1 || (args.length && args[0] !== '--remove-surface')) {
  console.error('Usage: node demo-check.mjs [--remove-surface]')
  process.exitCode = 2
} else {
  const {report} = sampleRoad(route, args.length > 0)
  console.log(JSON.stringify(report, null, 2))
  process.exitCode = report.ok ? 0 : 1
}
