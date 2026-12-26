import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { sampleRoad } from './surface.mjs'

const { route } = JSON.parse(readFileSync(new URL('./data.json', import.meta.url), 'utf8'))
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-8, `${a} vs ${b}`)

test('every WupperMap route sample hits the intact strip including both ends', () => {
  const { samples, triangles } = sampleRoad(route)
  assert.equal(triangles.length, 2 * (route.length - 1))
  assert.equal(samples.length, route.length)
  samples.forEach(({ s, roadZ, hitZ }, i) => {
    assert.equal(s, route[i][3])
    assert.equal(roadZ, route[i][2])
    assert.notEqual(hitZ, null)
    near(hitZ, roadZ)
  })
})

test('removing actual triangles exposes missing hits inside the simulated cut', () => {
  const { samples, triangles } = sampleRoad(route, true)
  const removed = route.slice(1).map((p, i) => (route[i][3] + p[3]) / 2)
    .map(s => s >= 560 && s <= 590)
  assert.equal(triangles.length, 2 * removed.filter(cut => !cut).length)
  assert.ok(samples.filter(p => p.hitZ === null).length >= 4)
  samples.forEach(({ hitZ }, i) => {
    assert.equal(hitZ === null, Boolean(removed[i - 1] && removed[i]))
  })
})

test('sloped strip is six metres wide with an averaged unit corner normal', () => {
  const points = [[0, 0, -4, 0], [20, 0, -2, 20], [20, 10, 0, 30]]
  const { samples, triangles } = sampleRoad(points)
  const left = triangles[0][2]
  const right = triangles[1][1]
  near(left[0], 20 - 3 / Math.sqrt(2))
  near(left[1], 3 / Math.sqrt(2))
  near(Math.hypot(left[0] - right[0], left[1] - right[1]), 6)
  assert.equal(left[2], -2)
  assert.equal(right[2], -2)
  samples.forEach(({ hitZ, roadZ }) => {
    assert.notEqual(hitZ, null)
    near(hitZ, roadZ)
  })
})

test('a later sloped overpass wins over the road sample below', () => {
  const crossing = [
    [0, 0, 0, 0], [20, 0, 0, 20], [20, -20, 5, 40], [0, -20, 10, 60],
    [0, -5, 10, 75], [0, 15, 30, 95], [0, 20, 30, 100]
  ]
  const { samples } = sampleRoad(crossing)
  assert.equal(samples[0].roadZ, 0)
  near(samples[0].hitZ, 15)
})

test('both cut limits are inclusive and adjacent faces retain boundary hits', () => {
  const line = [545, 555, 565, 575, 585, 595, 605].map(s => [s, 0, 5, s])
  const { triangles, samples } = sampleRoad(line, true)
  assert.equal(triangles.length, 4)
  assert.deepEqual(samples.map(p => p.hitZ), [5, 5, null, null, null, 5, 5])
  assert.deepEqual(sampleRoad(line.slice(1, 3), true).triangles, [])
})

test('reject invalid coordinates, zero lengths and undefined corner normals', () => {
  const a = [0, 0, 0, 0]
  const b = [10, 0, 0, 10]
  assert.throws(() => sampleRoad([a]), TypeError)
  assert.throws(() => sampleRoad([a, [1, 0, null, 1]]), TypeError)
  assert.throws(() => sampleRoad([a, [0, 0, 0, 1]]), RangeError)
  assert.throws(() => sampleRoad([b, a]), RangeError)
  assert.throws(() => sampleRoad([a, b, [0, 0, 0, 20]]), RangeError)
})
