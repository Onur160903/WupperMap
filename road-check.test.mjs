import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, rmdirSync, unlinkSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import { checkRoad } from './road-check.mjs'

const sample = (s, roadZ, hitZ, structure = 'ground') => ({ s, roadZ, hitZ, structure })
const codes = report => report.issues.map(issue => issue.code)

test('a grade with a consistent collision offset is not a step', () => {
  const hill = Object.freeze([
    sample(0, 192, 192.12), sample(5, 192.8, 192.92, 'bridge'),
    sample(10, 193.6, 193.72, 'bridge'), sample(15, 194.4, 194.52)
  ].map(Object.freeze))
  assert.deepEqual(checkRoad(hill), { ok: true, checked: 4, issues: [] })
})

test('report every missing surface, even on bridges and in tunnels, without comparing across misses', () => {
  const result = checkRoad([
    sample(0, 120, 120.3), sample(4, 120, null, 'bridge'),
    sample(8, 120, 119.7), sample(12, 120, null, 'tunnel'),
    { s: 14, roadZ: 120, hitZ: null }
  ])
  assert.equal(result.ok, false)
  assert.equal(result.checked, 5)
  assert.deepEqual(result.issues, [
    { code: 'NO_SURFACE', index: 1, s: 4, structure: 'bridge' },
    { code: 'NO_SURFACE', index: 3, s: 12, structure: 'tunnel' },
    { code: 'NO_SURFACE', index: 4, s: 14, structure: 'ground' }
  ])
})

test('detect upward and downward steps independently of absolute clearance', () => {
  const result = checkRoad([
    sample(0, 90, 90.25), sample(4, 91, 90.75), sample(8, 92, 92.25)
  ])
  assert.deepEqual(result.issues, [
    { code: 'HEIGHT_STEP', index: 1, s: 4, structure: 'ground', delta: -0.5, limit: 0.45 },
    { code: 'HEIGHT_STEP', index: 2, s: 8, structure: 'ground', delta: 0.5, limit: 0.45 }
  ])
})

test('report every applicable issue and preserve signed offsets', () => {
  const result = checkRoad([
    sample(0, -2, -2.5), sample(6, -2, -1.5, 'tunnel'), sample(12, -2, null)
  ])
  assert.deepEqual(codes(result), [
    'CLEARANCE', 'SAMPLING_GAP', 'CLEARANCE', 'HEIGHT_STEP', 'SAMPLING_GAP', 'NO_SURFACE'
  ])
  assert.deepEqual(result.issues.slice(0, 5).map(issue => issue.delta), [-0.5, 6, 0.5, 1, 6])
})

test('exact boundaries pass even when subtracting decimal coordinates', () => {
  for (const sign of [-1, 1]) {
    const a = sample(1123.31, 220.1, 220.1 + sign * 0.35)
    const b = sample(1128.32, 221.1, 221.1 - sign * 0.10)
    assert.equal(checkRoad([a, b]).ok, true)
    assert.deepEqual(codes(checkRoad([{ ...a, hitZ: a.hitZ + sign * 0.0001 }])), ['CLEARANCE'])
    assert.deepEqual(codes(checkRoad([a, { ...b, hitZ: b.hitZ - sign * 0.0001 }])), ['HEIGHT_STEP'])
    assert.deepEqual(codes(checkRoad([a, { ...b, s: b.s + 0.0001 }])), ['SAMPLING_GAP'])
  }
})

test('options are independent, zero height tolerances work and defaults stay intact', () => {
  const pair = [sample(0, 0, 0), sample(3, 0, 0.25)]
  assert.deepEqual(codes(checkRoad(pair, { maxGap: 2 })), ['SAMPLING_GAP'])
  assert.deepEqual(codes(checkRoad(pair, { maxStep: 0 })), ['HEIGHT_STEP'])
  assert.deepEqual(codes(checkRoad(pair, { maxClearance: 0 })), ['CLEARANCE'])
  assert.equal(checkRoad(pair).ok, true)
})

test('reject missing or invalid fields, non-finite arithmetic and bad sample order', () => {
  const a = sample(1, 0, 0)
  for (const bad of [null, {}, [], [null], [[]], new Array(1), [{ s: 1, roadZ: 5 }],
    [sample('2', 0, 0)], [sample(1, null, 0)], [sample(1, NaN, 0)], [sample(1, 0, Infinity)],
    [sample(1, 0, false)], [sample(1, 0, 0, 'ramp')], [sample(1, 0, 0, null)]]) {
    assert.throws(() => checkRoad(bad), TypeError)
  }
  for (const bad of [[sample(-1, 0, 0)], [a, a], [a, sample(0, 0, null)],
    [sample(0, Number.MAX_VALUE, -Number.MAX_VALUE)]]) {
    assert.throws(() => checkRoad(bad), RangeError)
  }
})

test('reject malformed options and misspelled thresholds', () => {
  const point = [sample(0, 0, 0)]
  for (const bad of [null, false, [], { maxgap: 5 }, { maxStep: '0.5' }, { maxGap: NaN }]) {
    assert.throws(() => checkRoad(point, bad), TypeError)
  }
  for (const bad of [{ maxGap: 0 }, { maxStep: -1 }, { maxClearance: -0.1 }]) {
    assert.throws(() => checkRoad(point, bad), RangeError)
  }
})

test('CLI reports pass, findings and input errors as 0, 1 and 2', t => {
  const cwd = mkdtempSync(join(process.cwd(), '.road-check-'))
  const file = join(cwd, 'samples.json')
  const cli = fileURLToPath(new URL('./road-check.mjs', import.meta.url))
  t.after(() => {
    unlinkSync(file)
    rmdirSync(cwd)
  })
  const run = (...args) => spawnSync(process.execPath, [cli, ...args], { cwd, encoding: 'utf8' })
  for (const hit of [0, null]) {
    const input = [sample(0, 0, hit)]
    writeFileSync(file, '\uFEFF' + JSON.stringify(input))
    const output = run('samples.json')
    assert.equal(output.status, hit === null ? 1 : 0, output.stderr)
    assert.deepEqual(JSON.parse(output.stdout), checkRoad(input))
  }
  writeFileSync(file, '[]; process.exit(0)')
  for (const args of [[], ['samples.json'], ['.'], ['../nonlocal.json'], ['a', 'b']]) {
    const output = run(...args)
    assert.equal(output.status, 2)
    assert.equal(output.stdout, '')
    assert.ok(output.stderr.length)
  }
})
