// Local metres, east/north/up. Roof styles and window lights are illustrative.
const cross = (a, b, c) =>
  (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1])
const width = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1])
const at = (p, z) => [p[0], p[1], z]
const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]
const edgeKey = (a, b) => a[0] < b[0] || (a[0] === b[0] && a[1] < b[1])
  ? `${a}:${b}` : `${b}:${a}`

// For counterclockwise rings the outward normal is (dy, -dx).
function light(a, b) {
  return ((a[0] - b[0]) + (a[1] - b[1])) * Math.SQRT1_2 / width(a, b)
}

function randomSource(seed) {
  let state = Math.imul(seed + 1, 0x9e3779b1)
  return () => {
    state ^= state << 13
    state ^= state >>> 17
    state ^= state << 5
    return (state >>> 0) / 4294967296
  }
}

// Remove zero-area spikes from metre rounding and orient without mutating data.
function outlines(points) {
  const ring = points.slice()
  for (let i = ring.length - 1; i >= 0 && ring.length >= 3; i--) {
    const n = ring.length
    if (!cross(ring[(i + n - 1) % n], ring[i], ring[(i + 1) % n])) {
      ring.splice(i, 1)
      i = ring.length
    }
  }
  const n = ring.length
  if (n < 3) return []
  // Map clipping can leave two lobes touching on the boundary. Split them
  // at the contact, so ear clipping never fills across the gap between them.
  for (let i = 0; i < n; i++) {
    const a = ring[i], b = ring[(i + 1) % n]
    for (let j = i + 2; j < n; j++) {
      if (i === 0 && j === n - 1) continue
      const c = ring[j], d = ring[(j + 1) % n]
      const u = cross(a, b, c), v = cross(a, b, d)
      if (u === v || u * v > 0 || cross(c, d, a) * cross(c, d, b) > 0) continue
      const p = u === 0 ? c : v === 0 ? d : mix(c, d, u / (u - v))
      return [
        ...outlines([p, ...ring.slice(i + 1, j + 1)]),
        ...outlines([p, ...ring.slice(j + 1), ...ring.slice(0, i + 1)])
      ]
    }
  }
  const area = ring.reduce((s, p, i) => s + cross(ring[0], p, ring[(i + 1) % n]), 0)
  return [area < 0 ? ring.reverse() : ring]
}

// Clip convex ears. Ignore contacts on existing sides of an ear, but never
// cut a new diagonal through a vertex of a re-entrant corner.
function flatRoof(ring, z, shade, emit) {
  const remaining = ring.map(p => at(p, z))
  while (remaining.length >= 3) {
    const n = remaining.length
    const ear = remaining.findIndex((b, i) => {
      const a = remaining[(i + n - 1) % n], c = remaining[(i + 1) % n]
      if (cross(a, b, c) <= 0) return false
      return !remaining.some(p => cross(a, b, p) > 0 && cross(b, c, p) > 0 && cross(c, a, p) >= 0)
    })
    if (ear < 0) break // Only collapsed remnants of clipped rings have no ear.
    emit(remaining[(ear + n - 1) % n], remaining[ear], remaining[(ear + 1) % n], 'roof', shade)
    remaining.splice(ear, 1)
  }
}

// Give roughly rectangular houses pitched roofs. The ridge, not the eaves,
// reaches the supplied building height. Other shapes retain their full outline.
function roof(ring, z, height, random, emit) {
  const shade = .86 + .15 * random()
  if (ring.length === 4 && height >= 6 && random() < .72) {
    let [a, b, c, d] = ring
    if (width(a, b) < width(b, c)) [a, b, c, d] = [b, c, d, a]
    const span = width(b, c)
    if (span >= 4 && span <= 18 && width(a, b) <= 35 &&
        ring.every((p, i) => {
          const q = ring[(i + 1) % 4], r = ring[(i + 2) % 4]
          return cross(p, q, r) > .93 * width(p, q) * width(q, r)
        })) {
      const eave = z - Math.min(height * .20, span * .22)
      const left = mix(d, a, .5), right = mix(b, c, .5)
      const inset = Math.min(.32, .28 * span / width(left, right))
      const l = at(mix(left, right, inset), z), r = at(mix(right, left, inset), z)
      for (const [p, q, peak, end] of [[a, b, r, l], [b, c, r], [c, d, l, r], [d, a, l]]) {
        const tone = shade - .05 + .19 * light(p, q)
        emit(at(p, eave), at(q, eave), peak, 'roof', tone)
        if (end) emit(at(p, eave), peak, end, 'roof', tone)
      }
      return eave
    }
  }
  flatRoof(ring, z, shade, emit)
  return z
}

// The sixth argument stores two UV bits per corner for the glass shader.
// Both triangles share the same light, even when viewed at a grazing angle.
const lowerPane = [0, 1, 3], upperPane = [0, 3, 2]
function windows(a, b, base, top, random, emit) {
  const length = width(a, b)
  const floors = Math.min(20, Math.round((top - base) / 3.1))
  const columns = Math.floor(length / 2.85)
  if (floors < 1 || !columns) return
  const dx = (b[0] - a[0]) / length, dy = (b[1] - a[1]) / length
  const step = length / columns, storey = (top - base) / floors
  const half = Math.min(step * .31, .62 + .35 * random())
  // Stand glass slightly proud of masonry, even with a mobile depth buffer.
  const point = (s, z) => [a[0] + dx * s + .09 * dy, a[1] + dy * s - .09 * dx, z]
  for (let row = 0; row < floors; row++) {
    const bottom = base + (row + .29) * storey, head = base + (row + .76) * storey
    const occupied = random() < .27
    for (let i = 0; i < columns; i++) {
      const middle = (i + .5) * step
      const x = middle - half, y = middle + half
      const kind = random() < (occupied ? .64 : .21) ? 'lit' : 'window'
      const shade = .64 + .50 * random()
      const p = point(x, bottom), q = point(y, bottom), r = point(y, head), s = point(x, head)
      emit(p, q, r, kind, shade, lowerPane)
      emit(p, r, s, kind, shade, upperPane)
    }
  }
}

// The route is sampled at most 5 m apart. Only nearby blocks need glass.
function proximity(route = [], radius) {
  const cells = new Map()
  for (const p of route) {
    const key = Math.floor(p[0] / radius) * 65536 + Math.floor(p[1] / radius)
    if (!cells.has(key)) cells.set(key, [])
    cells.get(key).push(p)
  }
  return (x, y) => {
    const key = Math.floor(x / radius) * 65536 + Math.floor(y / radius)
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
      const points = cells.get(key + 65536 * i + j)
      if (points?.some(p => (p[0] - x) ** 2 + (p[1] - y) ** 2 <= radius ** 2)) return true
    }
    return false
  }
}

export function buildings(data, relief, ground, emit) {
  if (data.buildings.length !== relief.heights.length) throw new RangeError('Missing building heights')
  const shared = new Map(), blocks = []
  const nearStreet = proximity(data.route, data.eco ? 64 : 120)
  function addBlock(ring, index) {
    const height = relief.heights[index]
    const terrain = ring.map(([x, y]) => ground(x, y))
    const low = Math.min(...terrain) - 1, high = Math.max(...terrain)
    if (!(height > 0) || !Number.isFinite(high + height)) throw new RangeError('Invalid building elevation')
    const center = ring.reduce(([x, y], p) => [x + p[0], y + p[1]], [0, 0])
    const near = nearStreet(center[0] / ring.length, center[1] / ring.length)
    const random = randomSource(index)
    const top = roof(ring, high + height, height, random, emit)
    const block = { ring, low, high, top, near, random }
    for (let i = 0; i < ring.length; i++) {
      const key = edgeKey(ring[i], ring[(i + 1) % ring.length])
      const other = shared.get(key)
      if (!other) shared.set(key, { owner: block, bottom: low, shared: false })
      else if (top > other.owner.top) shared.set(key, { owner: block, bottom: other.owner.top, shared: true })
      else {
        other.bottom = Math.max(other.bottom, top)
        other.shared = true
      }
    }
    blocks.push(block)
  }
  data.buildings.forEach((points, index) => {
    for (const ring of outlines(points)) addBlock(ring, index)
  })

  for (const block of blocks) {
    const { ring, high, top, near, random } = block
    const tone = .80 + .16 * random()
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i], b = ring[(i + 1) % ring.length]
      const party = shared.get(edgeKey(a, b))
      if (party.owner !== block) continue
      const bottom = party.bottom
      if (top - bottom < .001) continue
      const sun = light(a, b)
      const shade = Math.max(.60,Math.min(1.15,tone + .37 * sun))
      // The cornice is part of the wall, never a coplanar overlay.
      const trim = near ? Math.max(top - .22, bottom) : top
      if (trim - bottom >= .001) {
        emit(at(a, bottom), at(b, bottom), at(b, trim), 'wall', shade)
        emit(at(a, bottom), at(b, trim), at(a, trim), 'wall', shade)
      }
      if (near) {
        emit(at(a, trim), at(b, trim), at(b, top), 'ridge', .90 + .19 * sun)
        emit(at(a, trim), at(b, top), at(a, top), 'ridge', .90 + .19 * sun)
        if (!party.shared && top - high > 3.5) windows(a, b, high, trim, random, emit)
      }
    }
  }
}
