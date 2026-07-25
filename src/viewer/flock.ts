import type { Rng } from '../generator/random'

// seconds a step covers, so the flock moves the same at any frame rate
export const FLOCK_STEP = 1 / 60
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

export type Flock = {
  count: number
  // three per bird
  positions: Float32Array
  velocities: Float32Array
  // per bird, a share of a flap, so they don't flap in step
  phases: Float32Array
  // three per bird, how hard it's being turned this step
  steering: Float32Array
  // where it's pulled back to when it strays: a ring round the island's
  // middle, and heights over its top
  home: { inner: number; outer: number; low: number; high: number }
}

// scattered round a band about the island's middle, all heading the same way
// round it at different speeds
export function createFlock(
  rng: Rng,
  count: number,
  around: { radius: number; height: number },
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
    steering: new Float32Array(count * 3),
    home: {
      inner: around.radius * BAND_INNER,
      outer: around.radius * BAND_OUTER,
      low: around.height + LOWEST,
      high: around.height + HIGHEST,
    },
  }
}

// one step of separation, alignment and cohesion. every bird looks at every
// other, fine at a few dozen. plain numbers rather than vectors, so a step
// makes no garbage
export function stepFlock(flock: Flock) {
  const { count, positions, velocities, steering } = flock
  steering.fill(0)
  for (let bird = 0; bird < count; bird++) {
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
      if (other === bird) continue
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
    steerHome(flock, bird)
    for (let axis = 0; axis < 3; axis++) {
      velocities[bird * 3 + axis] += steering[bird * 3 + axis] * FLOCK_STEP
    }
    clampSpeed(velocities, bird)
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

function clampSpeed(velocities: Float32Array, bird: number) {
  const speed = Math.max(
    Math.hypot(
      velocities[bird * 3],
      velocities[bird * 3 + 1],
      velocities[bird * 3 + 2],
    ),
    1e-9,
  )
  const clamped = Math.min(Math.max(speed, MIN_SPEED), MAX_SPEED)
  for (let axis = 0; axis < 3; axis++) {
    velocities[bird * 3 + axis] *= clamped / speed
  }
}
