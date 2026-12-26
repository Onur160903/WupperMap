const defaults = { maxClearance: 0.35, maxStep: 0.45, maxGap: 5.01 }
const structures = new Set(['bridge', 'tunnel', 'ground'])

function isRecord(value) {
  if (!value || typeof value !== 'object') return false
  const proto = Object.getPrototypeOf(value)
  return proto === Object.prototype || proto === null
}

function thresholds(options) {
  if (!isRecord(options)) throw new TypeError('Expected an options object')
  const limits = { ...defaults }
  for (const [key, value] of Object.entries(options)) {
    if (!Object.hasOwn(defaults, key)) throw new TypeError(`Unknown option: ${key}`)
    if (!Number.isFinite(value)) throw new TypeError(`${key} must be a finite number`)
    if (value < 0 || (key === 'maxGap' && value === 0)) {
      throw new RangeError(`Invalid distance for ${key}`)
    }
    limits[key] = value
  }
  return limits
}

// Subtracting elevations near 200 m can turn an exact 0.35 m into 0.35000000000002.
function exceeds(delta, limit, scale) {
  if (!Number.isFinite(delta)) throw new RangeError('Difference exceeds numeric range')
  if (limit === 0) return delta !== 0
  return Math.abs(delta) > limit + Math.min(1e-9, 2 * Number.EPSILON * scale)
}

/**
 * Check pre-sampled driving surfaces, not raw map nodes or terrain elevations.
 * All values and thresholds are metres. Supply ordered {s, roadZ, hitZ, structure?}
 * records. hitZ is the downward collision hit on the drivable layer, or null.
 * Bridges and tunnels require the same check as ground-level roads.
 *
 * Inclusive heuristics (tune to the physics engine): maxClearance = 0.35 for
 * abs(hitZ - roadZ), maxStep = 0.45 for changes in that signed error between
 * adjacent hits, maxGap = 5.01 for sample spacing. Issues identify the later
 * sample of a pair. Passing only covers the supplied measurements.
 */
export function checkRoad(samples, options = {}) {
  if (!Array.isArray(samples) || !samples.length) {
    throw new TypeError('Expected a non-empty array of road samples')
  }
  const { maxClearance, maxStep, maxGap } = thresholds(options)
  const issues = []
  let previousS = null
  let previousError = null
  let previousScale = 0

  for (let index = 0; index < samples.length; index++) {
    const sample = samples[index]
    if (!isRecord(sample)) throw new TypeError(`Expected an object at sample ${index}`)
    const { s, roadZ, hitZ, structure = 'ground' } = sample
    if (!Number.isFinite(s) || !Number.isFinite(roadZ) ||
        (hitZ !== null && !Number.isFinite(hitZ))) {
      throw new TypeError(`Expected finite s, roadZ and finite or null hitZ at sample ${index}`)
    }
    if (!structures.has(structure)) throw new TypeError(`Invalid structure at sample ${index}`)
    if (s < 0 || (previousS !== null && s <= previousS)) {
      throw new RangeError(`Distance must be nonnegative and strictly increasing at sample ${index}`)
    }

    if (previousS !== null && exceeds(s - previousS, maxGap, s)) {
      issues.push({ code: 'SAMPLING_GAP', index, s, structure, delta: s - previousS, limit: maxGap })
    }
    previousS = s
    if (hitZ === null) {
      issues.push({ code: 'NO_SURFACE', index, s, structure })
      previousError = null
      continue
    }

    const error = hitZ - roadZ
    const scale = Math.max(Math.abs(roadZ), Math.abs(hitZ))
    if (exceeds(error, maxClearance, scale)) {
      issues.push({ code: 'CLEARANCE', index, s, structure, delta: error, limit: maxClearance })
    }
    if (previousError !== null && exceeds(error - previousError, maxStep, Math.max(scale, previousScale))) {
      issues.push({ code: 'HEIGHT_STEP', index, s, structure, delta: error - previousError, limit: maxStep })
    }
    previousError = error
    previousScale = scale
  }
  return { ok: issues.length === 0, issues, checked: samples.length }
}

// Only the CLI reads files. Check both the requested path and the resolved target.
async function runCli(args) {
  if (args.length !== 1) throw new Error('Usage: node road-check.mjs input.json')
  const { readFile, realpath, stat } = await import('node:fs/promises')
  const { isAbsolute, relative, resolve, sep } = await import('node:path')
  function localFile(root, path) {
    const name = relative(root, path)
    if (isAbsolute(name) || name === '..' || name.startsWith('..' + sep)) {
      throw new Error('Input must be inside the working directory')
    }
    return path
  }
  const input = localFile(process.cwd(), resolve(args[0]))
  const file = localFile(await realpath('.'), await realpath(input))
  if (!(await stat(file)).isFile()) throw new Error('Expected a regular file')
  const json = await readFile(file, 'utf8')
  const report = checkRoad(JSON.parse(json.replace(/^\uFEFF/, '')))
  console.log(JSON.stringify(report))
  process.exitCode = report.ok ? 0 : 1
}

if (import.meta.url.startsWith('file:') && typeof process !== 'undefined' &&
    process.versions?.node && process.argv[1]) {
  const { pathToFileURL } = await import('node:url')
  if (import.meta.url === pathToFileURL(process.argv[1]).href) {
    runCli(process.argv.slice(2)).catch(error => {
      console.error(error.message)
      process.exitCode = 2
    })
  }
}
