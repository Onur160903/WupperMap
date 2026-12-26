import {checkRoad} from './road-check.mjs'

/**
 * Adapter for a synchronous driving-surface query. The host chooses the
 * drivable collision layer and matching deck. Use one ordered track per call.
 * Stations use metres in any consistent local east/north/up coordinate system.
 */
export function probeRoad(stations, hitAt, options={}) {
  if (!Array.isArray(stations) || !stations.length || typeof hitAt !== 'function') {
    throw new TypeError('Expected ordered stations and a surface query')
  }
  const input = stations.map(({x, y, roadZ, s, structure='ground'}) => {
    if (![x, y, roadZ, s].every(Number.isFinite)) throw new TypeError('Invalid station')
    return {x, y, roadZ, s, structure}
  })
  const samples = input.map(p => {
    const {roadZ, s, structure} = p
    const hitZ = hitAt({...p})
    return {s, roadZ, hitZ, structure}
  })
  const report = checkRoad(samples, options)
  const issues = report.issues.map(issue => {
    const {x, y, roadZ} = input[issue.index]
    return {...issue, x, y, roadZ, hitZ:samples[issue.index].hitZ}
  })
  return {samples, report:{...report, issues}}
}
