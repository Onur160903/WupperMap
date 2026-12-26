import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { buildings } from './buildings.mjs'

function render(rings, heights, route = [], ground = () => 100) {
  const faces = []
  buildings({ buildings: rings, route }, { heights }, ground, (a, b, c, material, shade) => {
    faces.push({ points: [a, b, c], material, shade })
  })
  return faces
}

function roofArea(faces) {
  let area = 0
  for (const { material, points: [a, b, c] } of faces) {
    if (material !== 'roof') continue
    const twice = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1])
    assert.ok(twice > 0)
    area += twice / 2
  }
  return area
}

const house = [[0, 0], [16, 0], [16, 10], [0, 10]]
const glass = face => face.material === 'window' || face.material === 'lit'

test('concave roofs preserve the courtyard and work with both winding orders', () => {
  const u = [[0, 0], [7, 0], [7, 6], [5, 6], [5, 2], [2, 2], [2, 6], [0, 6]]
  for (const ring of [u, u.toReversed()]) {
    const faces = render([ring], [9], [], (x, y) => 100 + x + y)
    assert.equal(roofArea(faces), 30)
    for (const { material, points } of faces) {
      if (material !== 'roof') continue
      assert.ok(points.every(p => p[2] === 122))
      const x = points.reduce((s, p) => s + p[0], 0) / 3
      const y = points.reduce((s, p) => s + p[1], 0) / 3
      assert.ok(x <= 2 || x >= 5 || y <= 2)
    }
  }
})

test('map-edge contacts, crossings and collapsed spikes leave no extra roof', () => {
  const lobes = [[0, 0], [8, 0], [8, 4], [4, 0], [0, 4]]
  const crossing = [[0, 0], [4, 4], [4, 0], [0, 4]]
  const spike = [[0, 0], [4, 0], [4, 3], [2, 3], [2, 5], [2, 3], [0, 3], [0, 0]]
  assert.equal(roofArea(render([lobes], [3])), 16)
  assert.equal(roofArea(render([crossing], [3])), 8)
  assert.equal(roofArea(render([spike], [3])), 12)
})

test('the highest roof point honors the supplied height and the NW face is brighter', () => {
  const rings = Array.from({ length: 10 }, (_, i) => house.map(([x, y]) => [x + 25 * i, y]))
  const faces = render(rings, rings.map(() => 12))
  const roofs = faces.filter(f => f.material === 'roof')
  assert.equal(roofArea(faces), rings.length * 160)
  assert.ok(roofs.some(f => f.points.some(p => p[2] < 112)))
  assert.ok(roofs.every(f => Math.max(...f.points.map(p => p[2])) === 112))
  const walls = faces.filter(f => f.material === 'wall')
  const onSide = x => walls.find(f => f.points.every(p => p[0] === x))
  assert.ok(onSide(0).shade > onSide(16).shade)
})

test('windows are stable between runs, nearby, and offset from the wall plane', () => {
  const before = structuredClone(house)
  const route = [[8, -8]]
  const faces = render([house], [12], route)
  assert.deepEqual(faces, render([house], [12], route))
  assert.deepEqual(house, before)
  for (const kind of ['lit', 'window', 'ridge']) assert.ok(faces.some(f => f.material === kind))
  for (const { points } of faces.filter(glass)) {
    for (const [x, y, z] of points) {
      assert.ok(x < 0 || x > 16 || y < 0 || y > 10)
      assert.ok(z > 100 && z < 112)
    }
  }
  assert.ok(!render([house], [12], [[8, -150]]).some(glass))
})

test('neighbors share one exposed wall above the shorter roof, without glass', () => {
  const neighbor = house.map(([x, y]) => [x + 16, y])
  const faces = render([house, neighbor], [12, 3], [[16, -5]])
  const shared = faces.filter(f => f.material === 'wall' && f.points.every(p => p[0] === 16))
  assert.equal(shared.length, 2)
  assert.ok(shared.every(f => f.points.every(p => p[2] >= 103)))
  assert.ok(!faces.some(f => glass(f) && f.points.every(p => Math.abs(p[0] - 16) < .1)))
})

test('invalid elevations or a mismatched height table fail explicitly', () => {
  assert.throws(() => render([house], []), RangeError)
  assert.throws(() => render([house], [-1]), RangeError)
  assert.throws(() => render([house], [10], [], () => NaN), RangeError)
})

test('published city stays within the mesh budget with valid nonzero triangles', () => {
  const read = name => JSON.parse(readFileSync(new URL(name, import.meta.url), 'utf8'))
  const data = read('./data.json'), relief = read('./relief.json')
  const { step, cols, rows, terrain } = relief
  const ground = (x, y) => terrain[Math.round((rows - 1) / 2 + y / step) * cols +
    Math.round((cols - 1) / 2 + x / step)] / 10
  const counts = { roof: 0, wall: 0, ridge: 0, lit: 0, window: 0 }
  buildings(data, relief, ground, (a, b, c, kind, shade) => {
    assert.ok(Object.hasOwn(counts, kind))
    counts[kind]++
    assert.ok(shade >= .6 && shade <= 1.15)
    const x = b[0] - a[0], y = b[1] - a[1], z = b[2] - a[2]
    const u = c[0] - a[0], v = c[1] - a[1], w = c[2] - a[2]
    const twice = Math.hypot(y * w - z * v, z * u - x * w, x * v - y * u)
    assert.ok(Number.isFinite(twice) && twice > 1e-8)
  })
  assert.ok(counts.roof >= data.buildings.length && counts.wall > counts.roof)
  assert.ok(counts.ridge > 0 && counts.lit > 0 && counts.window > counts.lit)
  assert.ok(Object.values(counts).reduce((a, b) => a + b) < 400000)
})
