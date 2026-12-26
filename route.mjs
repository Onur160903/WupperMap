// A route is one ordered line. Each original node is joined to its successor
// by construction. Coordinates, including coincident ones, never imply a join.
function originalIndices(route) {
  if (!Array.isArray(route) || route.length < 2) {
    throw new TypeError('Expected a route with at least two points')
  }
  const indices = []
  const known = new Map()
  for (let i = 0; i < route.length; i++) {
    const point = route[i]
    if (!Array.isArray(point) || point.length !== 5) {
      throw new TypeError(`Point ${i} must be [x, y, z, s, id]`)
    }
    const [x, y, z, s, id] = point
    if (![x, y, z, s].every(Number.isFinite)) {
      throw new TypeError(`Point ${i} has a non-finite coordinate or distance`)
    }
    if (s < 0 || (i > 0 && s <= route[i - 1][3])) {
      throw new RangeError(`Distance must be nonnegative and strictly increasing at point ${i}`)
    }
    if (id === null) {
      if (i === 0 || i === route.length - 1) {
        throw new TypeError('Both endpoints must have an OSM node ID')
      }
      continue
    }
    if (!Number.isSafeInteger(id) || id <= 0) {
      throw new TypeError(`Invalid OSM node ID at point ${i}`)
    }
    const prior = known.get(id)
    if (prior && (prior[0] !== x || prior[1] !== y || prior[2] !== z)) {
      throw new RangeError(`Conflicting coordinates for OSM node ${id}`)
    }
    known.set(id, point)
    indices.push(i)
  }
  return indices
}

// Undirected topology only. One-way rules and vehicle access are out of scope.
function isConnected(nodes, omitted) {
  const neighbors = new Map(nodes.map(p => [p[4], []]))
  for (let i = 1; i < nodes.length; i++) {
    if (i === omitted) continue
    const a = nodes[i - 1][4]
    const b = nodes[i][4]
    neighbors.get(a).push(b)
    neighbors.get(b).push(a)
  }
  const pending = [nodes[0][4]]
  const visited = new Set(pending)
  while (pending.length) {
    for (const id of neighbors.get(pending.pop())) {
      if (visited.has(id)) continue
      visited.add(id)
      pending.push(id)
    }
  }
  return visited.size === neighbors.size
}

/**
 * Measure original edges along cumulative distance s (metres). Points with
 * null IDs are interpolated samples for drawing. A long edge is not a gap.
 * The simulation removes the first longest edge and all of its samples.
 */
export function inspect(route, simulate = false) {
  if (typeof simulate !== 'boolean') throw new TypeError('simulate must be a boolean')
  const indices = originalIndices(route)
  const raw = indices.map(i => route[i])
  let longest = raw[1][3] - raw[0][3]
  let end = 1
  let over5 = 0
  for (let i = 1; i < raw.length; i++) {
    const s = raw[i][3]
    const length = s - raw[i - 1][3]
    // At decimal offsets, subtraction can turn 5 m into 5.000000000000001 m.
    const tolerance = Number.EPSILON * s
    if (length > 5 + tolerance) over5++
    if (length > longest + tolerance) {
      longest = length
      end = i
    }
  }
  const gap = simulate ? [raw[end - 1], raw[end]] : null
  const connected = isConnected(raw, simulate ? end : -1)
  const parts = simulate
    ? [route.slice(0, indices[end - 1] + 1), route.slice(indices[end])]
    : [route]
  return { raw, longest, over5, gap, connected, parts }
}
