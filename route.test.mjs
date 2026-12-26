import assert from 'node:assert/strict'
import test from 'node:test'
import { inspect } from './route.mjs'

const p = (s, id, x = s) => [x, 0, 0, s, id]
const line = Object.freeze([
  p(0, 1), p(2, null), p(4, 2), p(8, null),
  p(12, null), p(16, 3), p(19, null), p(22, 4)
].map(point => Object.freeze(point)))

test('only original OSM nodes define edges and spacing', () => {
  const result = inspect(line)
  assert.deepEqual(result.raw.map(row => row[4]), [1, 2, 3, 4])
  assert.equal(result.longest, 12)
  assert.equal(result.over5, 2)
  assert.equal(result.connected, true)
  assert.equal(result.gap, null)
  assert.equal(result.parts.length, 1)
  assert.equal(result.parts[0], line)
})

test('a simulated cut drops interior samples but retains both boundary nodes', () => {
  const { gap, parts, raw, connected } = inspect(line, true)
  assert.equal(connected, false)
  assert.equal(gap[0], raw[1])
  assert.equal(gap[1], raw[2])
  assert.equal(gap[0], line[2])
  assert.equal(gap[1], line[5])
  assert.deepEqual(parts, [line.slice(0, 3), line.slice(5)])
})

test('a two-node cut leaves two isolated points', () => {
  const route = [p(0, 9), p(1, 10)]
  const { parts, connected } = inspect(route, true)
  assert.deepEqual(parts, [[route[0]], [route[1]]])
  assert.equal(connected, false)
})

test('use distance along a bend, not straight-line distance', () => {
  const route = [p(0, 1), [3, 4, 0, 5, null], p(10, 2, 6)]
  assert.equal(inspect(route).longest, 10)
})

test('a tie removes the first edge, and exactly five metres is permitted', () => {
  const route = [p(0, 1), p(5, 2), p(10, 3)]
  const result = inspect(route, true)
  assert.deepEqual(result.gap, route.slice(0, 2))
  assert.equal(result.over5, 0)
  assert.equal(inspect([p(3.2, 1), p(8.2, 2)]).over5, 0)
  assert.equal(inspect([p(3.2, 1), p(8.201, 2)]).over5, 1)
})

test('coincident coordinates with distinct IDs cannot bridge a missing edge', () => {
  const route = [p(0, 1), p(1, 2), p(2, null, 2), p(4, 3, 0), p(5, 4, -1)]
  assert.equal(inspect(route, true).connected, false)
})

test('a repeated real ID can keep a loop connected when one edge is removed', () => {
  const loop = [p(0, 1), p(3, 2), [3, 4, 0, 7, 3], p(12, 1, 0)]
  const result = inspect(loop, true)
  assert.equal(result.connected, true)
  assert.deepEqual(result.gap, loop.slice(2))
})

test('reject malformed routes, non-finite fields, invalid IDs and missing endpoints', () => {
  const start = p(0, 1)
  for (const invalid of [
    null, {}, [], [start], [start, null], [start, [1, 2, 3, 4]],
    [start, [NaN, 0, 0, 1, 2]], [start, [0, Infinity, 0, 1, 2]],
    [start, [0, 0, '0', 1, 2]], [start, [0, 0, 0, NaN, 2]],
    [p(0, null), p(1, 1)], [start, p(1, null)]
  ]) assert.throws(() => inspect(invalid), TypeError)
  for (const id of [-1, 0, 1.5, '2', undefined, Infinity, 2 ** 53]) {
    assert.throws(() => inspect([start, p(1, id)]), TypeError)
  }
  assert.throws(() => inspect(line, 'false'), TypeError)
})

test('reject inconsistent node coordinates and invalid cumulative distances', () => {
  assert.throws(() => inspect([p(0, 1), p(1, 1)]), RangeError)
  assert.throws(() => inspect([p(-1, 1), p(1, 2)]), RangeError)
  assert.throws(() => inspect([p(0, 1), p(0, null), p(2, 2)]), RangeError)
  assert.throws(() => inspect([p(2, 1), p(1, 2)]), RangeError)
})
