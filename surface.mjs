// Local metres, east/north/up. Width is a modelling choice in metres.
import {probeRoad} from './probe.mjs'
const epsilon = 1e-9

export function borders(route,width=6) {
  if(!Number.isFinite(width)||width<1||width>30)throw RangeError('Invalid road width')
  const halfWidth=width/2
  const normals = []
  for (let i = 0; i < route.length; i++) {
    const p = route[i]
    if (!Array.isArray(p) || p.length < 4 || !p.slice(0, 4).every(Number.isFinite)) {
      throw new TypeError('Expected finite [x, y, z, s] coordinates')
    }
    if (!i) continue
    const previous = route[i - 1]
    const dx = p[0] - previous[0]
    const dy = p[1] - previous[1]
    const length = Math.hypot(dx, dy)
    if (p[3] <= previous[3] || length <= epsilon) {
      throw new RangeError('Expected increasing distances and distinct adjacent positions')
    }
    normals.push([-dy / length, dx / length])
  }

  return route.map(([x, y, z], i) => {
    const a = normals[i - 1] ?? normals[0]
    const b = normals[i] ?? a
    const nx = a[0] + b[0]
    const ny = a[1] + b[1]
    const length = Math.hypot(nx, ny)
    if (length <= epsilon) throw new RangeError('Undefined normal at a 180 degree reversal')
    const dx = halfWidth * nx / length
    const dy = halfWidth * ny / length
    return [[x + dx, y + dy, z], [x - dx, y - dy, z]]
  })

}

export function faces(route,edges,broken=false) {
  const triangles = []
  for (let i = 1; i < edges.length; i++) {
    const middle = (route[i - 1][3] + route[i][3]) / 2
    const gap = route[0][3] > 0 || route.at(-1)[3] > 600 ? middle >= 560 && middle <= 590 :
      Math.abs(i - .5 - (route.length-1)/2) <= Math.min((route.length-3)/2,3)
    if (broken && gap) continue
    const [left, right] = edges[i - 1]
    const [nextLeft, nextRight] = edges[i]
    triangles.push([left, right, nextLeft], [right, nextRight, nextLeft])
  }
  return triangles
}

// Project a downward vertical ray into XY. Barycentric coordinates give
// height even on sloped triangles. Accept shared boundaries from either side.
export function intersect(x, y, [a, b, c], margin=0) {
  const bx = b[0] - a[0]
  const by = b[1] - a[1]
  const cx = c[0] - a[0]
  const cy = c[1] - a[1]
  const det = bx * cy - by * cx
  if (Math.abs(det) <= epsilon) return null
  const dx = x - a[0]
  const dy = y - a[1]
  const u = (dx * cy - dy * cx) / det
  const v = (bx * dy - by * dx) / det
  if(margin){
    // OBJ text coordinates can round a boundary probe a few micrometres outside.
    const pad=margin/Math.abs(det)
    if(u< -pad*Math.hypot(cx,cy)||v< -pad*Math.hypot(bx,by)||
      u+v>1+pad*Math.hypot(bx-cx,by-cy))return null
  }else if (u < -epsilon || v < -epsilon || u + v > 1 + epsilon) return null
  return a[2] + u * (b[2] - a[2]) + v * (c[2] - a[2])
}

export function sampleRoad(route, broken = false, width=6) {
  if (!Array.isArray(route) || route.length < 2) throw new TypeError('Expected at least two points')
  if (typeof broken !== 'boolean') throw new TypeError('broken must be a boolean')
  const triangles = faces(route,borders(route,width),broken)
  const stations = route.map(([x,y,roadZ,s]) => ({x,y,roadZ,s}))
  const result = probeRoad(stations, ({x, y}) => {
    let hitZ = null
    for (const triangle of triangles) {
      const z = intersect(x, y, triangle)
      if (z !== null && (hitZ === null || z > hitZ)) hitZ = z
    }
    return hitZ
  })
  return { ...result, triangles }
}
