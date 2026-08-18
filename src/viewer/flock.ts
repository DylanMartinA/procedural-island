import type { IslandMesh } from '../generator/island'
import type { Rng } from '../generator/random'
import type { Waterfalls } from '../generator/waterfall'

// seconds a step covers, so the flock moves the same at any frame rate
export const FLOCK_STEP = 1 / 60
// every bird checks every other each step, so this is what keeps a step
// cheap
export const MAX_BIRDS = 80
// world units. birds within the first count as neighbors, and ones within
// the second are too close
const NEIGHBOR_RADIUS = 2.5
const SEPARATION_RADIUS = 0.8
// world units a second
export const MIN_SPEED = 1.5
export const MAX_SPEED = 3
// how hard each rule steers
const SEPARATION = 4
const ALIGNMENT = 1
const COHESION = 0.6
// how hard a bird gets pulled back for each world unit it's strayed
const HOMING = 1.5
// the band the flock keeps to, as shares of how far out the rim reaches, and
// world units over the top of the island
const BAND_INNER = 0.8
const BAND_OUTER = 1.5
const LOWEST = 1
const HIGHEST = 4
// world units a bird tries to keep off the island and the falls, how hard
// it's pushed away for each unit closer than that, and the height of the
// slices the island gets measured in
const CLEARANCE = 1
const AVOIDING = 20
const SLICE_HEIGHT = 0.5
// seconds ahead a bird looks for what it's about to fly into
const LOOK_AHEAD = 0.3

// what each bird is up to
export const MODES = {
  flying: 0,
  perched: 1,
  takingOff: 2,
  landing: 3,
  leaving: 4,
  // away from the island altogether, not drawn or moved
  gone: 5,
  arriving: 6,
}

// what the flock flies round
export type Obstacles = {
  // the island's highest point, and the furthest it reaches from its axis in
  // each slice of height going down from there
  top: number
  reaches: number[]
  // three per point down the middle of each fall, top to bottom, and how far
  // either side of that it reaches
  falls: { middle: Float32Array; halfWidth: number }[]
}

export type Flock = {
  count: number
  // three per bird
  positions: Float32Array
  velocities: Float32Array
  // per bird, a share of a flap, so they don't flap in step
  phases: Float32Array
  // per bird, one of MODES
  modes: Uint8Array
  // three per bird, how hard it's being turned this step
  steering: Float32Array
  // where it's pulled back to when it strays: a ring round the island's
  // middle, and heights over its top
  home: { inner: number; outer: number; low: number; high: number }
  obstacles: Obstacles
}

// scattered round a band about the island's middle, all heading the same way
// round it at different speeds
export function createFlock(
  rng: Rng,
  count: number,
  around: { radius: number; height: number },
  obstacles: Obstacles,
): Flock {
  const positions = new Float32Array(count * 3)
  const velocities = new Float32Array(count * 3)
  const phases = new Float32Array(count)
  for (let bird = 0; bird < count; bird++) {
    const angle = rng.range(0, Math.PI * 2)
    const distance = around.radius * rng.range(BAND_INNER, BAND_OUTER)
    const speed = rng.range(MIN_SPEED, MAX_SPEED)
    positions[bird * 3] = Math.cos(angle) * distance
    positions[bird * 3 + 1] = around.height + rng.range(LOWEST, HIGHEST)
    positions[bird * 3 + 2] = Math.sin(angle) * distance
    velocities[bird * 3] = -Math.sin(angle) * speed
    velocities[bird * 3 + 2] = Math.cos(angle) * speed
    phases[bird] = rng.next()
  }
  return {
    count,
    positions,
    velocities,
    phases,
    modes: new Uint8Array(count),
    steering: new Float32Array(count * 3),
    home: {
      inner: around.radius * BAND_INNER,
      outer: around.radius * BAND_OUTER,
      low: around.height + LOWEST,
      high: around.height + HIGHEST,
    },
    obstacles,
  }
}

// how far out the rim reaches and how high the top gets
export function aroundIsland({ positions, terrain }: IslandMesh) {
  let radius = 0
  for (let vertex = 0; vertex < terrain.rimVertexCount; vertex++) {
    radius = Math.max(
      radius,
      Math.hypot(positions[vertex * 3], positions[vertex * 3 + 2]),
    )
  }
  return { radius, height: Math.max(...terrain.heights) }
}

// the island measured slice by slice, ledges and tips and all, and the falls
// as a line down their middles. a fall is a pair of vertices per row, the
// same number of rows for each river's
export function measureObstacles(
  { positions }: IslandMesh,
  waterfalls: Waterfalls | undefined,
  fallCount: number,
): Obstacles {
  let top = -Infinity
  for (let vertex = 1; vertex < positions.length; vertex += 3) {
    top = Math.max(top, positions[vertex])
  }
  const reaches: number[] = []
  for (let vertex = 0; vertex < positions.length; vertex += 3) {
    const slice = Math.floor((top - positions[vertex + 1]) / SLICE_HEIGHT)
    while (reaches.length <= slice) reaches.push(0)
    reaches[slice] = Math.max(
      reaches[slice],
      Math.hypot(positions[vertex], positions[vertex + 2]),
    )
  }
  // a slice can fall between two rows of vertices, and the island's walls run
  // between them, so each slice takes the wider of itself and the one above
  const widened = reaches.map((reach, slice) =>
    Math.max(reach, reaches[slice - 1] ?? 0),
  )
  const falls: Obstacles['falls'] = []
  if (waterfalls !== undefined) {
    const fall = waterfalls.positions.length / fallCount
    for (let first = 0; first < waterfalls.positions.length; first += fall) {
      const rows = fall / 6
      const middle = new Float32Array(rows * 3)
      let halfWidth = 0
      for (let row = 0; row < rows; row++) {
        const left = first + row * 6
        for (let axis = 0; axis < 3; axis++) {
          middle[row * 3 + axis] =
            (waterfalls.positions[left + axis] +
              waterfalls.positions[left + 3 + axis]) /
            2
        }
        halfWidth = Math.max(
          halfWidth,
          Math.hypot(
            waterfalls.positions[left + 3] - waterfalls.positions[left],
            waterfalls.positions[left + 5] - waterfalls.positions[left + 2],
          ) / 2,
        )
      }
      falls.push({ middle, halfWidth })
    }
  }
  return { top, reaches: widened, falls }
}

export function stepFlock(flock: Flock) {
  steerFlock(flock)
  moveFlock(flock)
}

// separation, alignment and cohesion for the flying birds, with nothing yet
// for the rest. every one looks at every other, fine at a few dozen. plain
// numbers rather than vectors, so a step makes no garbage
export function steerFlock(flock: Flock) {
  const { count, positions, velocities, steering, modes } = flock
  steering.fill(0)
  for (let bird = 0; bird < count; bird++) {
    if (modes[bird] !== MODES.flying) continue
    const x = positions[bird * 3]
    const y = positions[bird * 3 + 1]
    const z = positions[bird * 3 + 2]
    let awayX = 0
    let awayY = 0
    let awayZ = 0
    let headingX = 0
    let headingY = 0
    let headingZ = 0
    let middleX = 0
    let middleY = 0
    let middleZ = 0
    let neighbors = 0
    for (let other = 0; other < count; other++) {
      if (other === bird || modes[other] !== MODES.flying) continue
      const offsetX = x - positions[other * 3]
      const offsetY = y - positions[other * 3 + 1]
      const offsetZ = z - positions[other * 3 + 2]
      const squared = offsetX * offsetX + offsetY * offsetY + offsetZ * offsetZ
      if (squared > NEIGHBOR_RADIUS * NEIGHBOR_RADIUS) continue
      neighbors++
      // pushing harder the closer they are
      if (squared < SEPARATION_RADIUS * SEPARATION_RADIUS) {
        const push = 1 / Math.max(squared, 1e-6)
        awayX += offsetX * push
        awayY += offsetY * push
        awayZ += offsetZ * push
      }
      headingX += velocities[other * 3]
      headingY += velocities[other * 3 + 1]
      headingZ += velocities[other * 3 + 2]
      middleX += positions[other * 3]
      middleY += positions[other * 3 + 1]
      middleZ += positions[other * 3 + 2]
    }
    if (neighbors === 0) continue
    steering[bird * 3] =
      SEPARATION * awayX +
      ALIGNMENT * (headingX / neighbors - velocities[bird * 3]) +
      COHESION * (middleX / neighbors - x)
    steering[bird * 3 + 1] =
      SEPARATION * awayY +
      ALIGNMENT * (headingY / neighbors - velocities[bird * 3 + 1]) +
      COHESION * (middleY / neighbors - y)
    steering[bird * 3 + 2] =
      SEPARATION * awayZ +
      ALIGNMENT * (headingZ / neighbors - velocities[bird * 3 + 2]) +
      COHESION * (middleZ / neighbors - z)
  }
  for (let bird = 0; bird < count; bird++) {
    if (modes[bird] !== MODES.flying) continue
    steerHome(flock, bird)
    steerClear(flock, bird)
  }
}

// every bird in the air turned by its steering. only the flying ones have to
// keep up their speed
export function moveFlock({
  count,
  positions,
  velocities,
  steering,
  modes,
}: Flock) {
  for (let bird = 0; bird < count; bird++) {
    if (modes[bird] === MODES.perched || modes[bird] === MODES.gone) continue
    for (let axis = 0; axis < 3; axis++) {
      velocities[bird * 3 + axis] += steering[bird * 3 + axis] * FLOCK_STEP
    }
    clampSpeed(velocities, bird, modes[bird] === MODES.flying ? MIN_SPEED : 0)
    for (let axis = 0; axis < 3; axis++) {
      positions[bird * 3 + axis] += velocities[bird * 3 + axis] * FLOCK_STEP
    }
  }
}

// nothing inside the band, and a pull back growing with how far out of it
// a bird has got
function steerHome({ positions, steering, home }: Flock, bird: number) {
  const x = positions[bird * 3]
  const y = positions[bird * 3 + 1]
  const z = positions[bird * 3 + 2]
  const out = Math.max(Math.hypot(x, z), 1e-9)
  const stray = Math.max(out - home.outer, 0) - Math.max(home.inner - out, 0)
  steering[bird * 3] -= (HOMING * stray * x) / out
  steering[bird * 3 + 2] -= (HOMING * stray * z) / out
  const climb = Math.max(home.low - y, 0) - Math.max(y - home.high, 0)
  steering[bird * 3 + 1] += HOMING * climb
}

// out from the island's side at the bird's height, up off its top, and away
// from any fall, each harder the closer the bird is about to get
export function steerClear(
  { positions, velocities, steering, obstacles }: Flock,
  bird: number,
) {
  const { top, reaches, falls } = obstacles
  const x = positions[bird * 3] + velocities[bird * 3] * LOOK_AHEAD
  const y = positions[bird * 3 + 1] + velocities[bird * 3 + 1] * LOOK_AHEAD
  const z = positions[bird * 3 + 2] + velocities[bird * 3 + 2] * LOOK_AHEAD
  const out = Math.max(Math.hypot(x, z), 1e-9)
  if (y <= top) {
    const reach = reaches[Math.floor((top - y) / SLICE_HEIGHT)] ?? 0
    const inside = reach + CLEARANCE - out
    if (reach > 0 && inside > 0) {
      steering[bird * 3] += (AVOIDING * inside * x) / out
      steering[bird * 3 + 2] += (AVOIDING * inside * z) / out
    }
  } else if (out < reaches[0] && y < top + CLEARANCE) {
    steering[bird * 3 + 1] += AVOIDING * (top + CLEARANCE - y)
  }
  for (const { middle, halfWidth } of falls) {
    const nearest = nearestOnLine(middle, x, y, z)
    const inside = halfWidth + CLEARANCE - nearest.distance
    if (inside <= 0) continue
    const distance = Math.max(nearest.distance, 1e-9)
    steering[bird * 3] += (AVOIDING * inside * nearest.offsetX) / distance
    steering[bird * 3 + 1] += (AVOIDING * inside * nearest.offsetY) / distance
    steering[bird * 3 + 2] += (AVOIDING * inside * nearest.offsetZ) / distance
  }
}

// the offset from the closest point on a line of points, three per point
function nearestOnLine(line: Float32Array, x: number, y: number, z: number) {
  let nearest = { distance: Infinity, offsetX: 0, offsetY: 0, offsetZ: 0 }
  for (let start = 0; start + 3 < line.length; start += 3) {
    const edgeX = line[start + 3] - line[start]
    const edgeY = line[start + 4] - line[start + 1]
    const edgeZ = line[start + 5] - line[start + 2]
    const along = Math.min(
      Math.max(
        ((x - line[start]) * edgeX +
          (y - line[start + 1]) * edgeY +
          (z - line[start + 2]) * edgeZ) /
          (edgeX * edgeX + edgeY * edgeY + edgeZ * edgeZ),
        0,
      ),
      1,
    )
    const offsetX = x - (line[start] + along * edgeX)
    const offsetY = y - (line[start + 1] + along * edgeY)
    const offsetZ = z - (line[start + 2] + along * edgeZ)
    const distance = Math.hypot(offsetX, offsetY, offsetZ)
    if (distance < nearest.distance) {
      nearest = { distance, offsetX, offsetY, offsetZ }
    }
  }
  return nearest
}

function clampSpeed(velocities: Float32Array, bird: number, slowest: number) {
  const speed = Math.max(
    Math.hypot(
      velocities[bird * 3],
      velocities[bird * 3 + 1],
      velocities[bird * 3 + 2],
    ),
    1e-9,
  )
  const clamped = Math.min(Math.max(speed, slowest), MAX_SPEED)
  for (let axis = 0; axis < 3; axis++) {
    velocities[bird * 3 + axis] *= clamped / speed
  }
}
