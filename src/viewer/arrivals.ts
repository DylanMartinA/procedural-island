import type { Rng } from '../generator/random'
import { FLOCK_STEP, MODES, steerClear, type Flock } from './flock'
import { joinFlock, type Perching } from './perching'

// the most birds an island can be given, leaving the flock room for travelers
export const MAX_POPULATION = 30
// average seconds a bird stays at the target. leaving scales with count squared
const STAY = 120
// trees cap the birds, but even a bare island gets about this many passing
const PASSING = 0.5
// the chance a new arrival heads straight for a free perch
const LAND_ON_ARRIVAL = 0.5
// world units a second traveling, the share of it climbed, and the pull onto it
const TRAVEL_SPEED = 2.5
const TRAVEL_CLIMB = 0.3
const TRAVEL_PULL = 1.5
// world units from the camera a traveling bird starts to fade, and is gone by
export const FADE_FROM = 80
export const FADE_TO = 120

export type Arrivals = {
  // per bird, how much of it shows, from 0 to 1
  fades: Float32Array
  // birds round the island, give or take, trees allowing. a growth-stage hook
  population: number
  // how often birds come and go, as a share of the usual. at 0 nobody does
  activity: number
  // the camera in the flock's space, the island's middle till the viewer says
  viewer: { x: number; y: number; z: number }
}

// starts with arrivals already on the way, so the island doesn't thin out first
export function createArrivals(
  flock: Flock,
  perching: Perching,
  population: number,
  activity: number,
  rng: Rng,
): Arrivals {
  const { modes, home } = flock
  const arrivals = {
    fades: Float32Array.from(modes, (mode) => (mode === MODES.gone ? 0 : 1)),
    population,
    activity,
    viewer: { x: 0, y: 0, z: 0 },
  }
  const target = targetOf(arrivals, perching)
  const coming =
    ((target * activity) / STAY) * ((FADE_TO - home.outer) / TRAVEL_SPEED)
  for (let sent = 0; sent < Math.round(coming); sent++) {
    const bird = modes.indexOf(MODES.gone)
    if (bird === -1) break
    arrive(flock, bird, rng.range(home.outer, FADE_TO), rng)
  }
  return arrivals
}

// leaving birds head straight out and climb, arriving ones in to the flock
export function steerArrivals(flock: Flock) {
  const { count, modes, positions, velocities, steering, home } = flock
  for (let bird = 0; bird < count; bird++) {
    const mode = modes[bird]
    if (mode !== MODES.leaving && mode !== MODES.arriving) continue
    const x = positions[bird * 3]
    const y = positions[bird * 3 + 1]
    const z = positions[bird * 3 + 2]
    const out = Math.max(Math.hypot(x, z), 1e-9)
    const away = mode === MODES.leaving ? TRAVEL_SPEED : -TRAVEL_SPEED
    const climb =
      mode === MODES.leaving ? TRAVEL_CLIMB : (home.low + home.high) / 2 - y
    steering[bird * 3] +=
      TRAVEL_PULL * ((x / out) * away - velocities[bird * 3])
    steering[bird * 3 + 1] += TRAVEL_PULL * (climb - velocities[bird * 3 + 1])
    steering[bird * 3 + 2] +=
      TRAVEL_PULL * ((z / out) * away - velocities[bird * 3 + 2])
    steerClear(flock, bird)
  }
}

export function updateArrivals(
  flock: Flock,
  perching: Perching,
  arrivals: Arrivals,
  rng: Rng,
) {
  const { count, modes, positions, velocities, home } = flock
  const { fades, activity, viewer } = arrivals
  const target = targetOf(arrivals, perching)
  // with the camera far back, the fade moves past the flock so none fade in it
  const viewerDistance = Math.hypot(viewer.x, viewer.y, viewer.z)
  const fadeFrom = Math.max(
    FADE_FROM,
    viewerDistance + Math.hypot(home.outer, home.high),
  )
  const fadeTo = fadeFrom + FADE_TO - FADE_FROM
  let flying = 0
  let staying = 0
  for (const mode of modes) {
    if (mode === MODES.flying) flying++
    if (mode !== MODES.gone && mode !== MODES.leaving) staying++
    if (mode === MODES.arriving) staying--
  }
  // one at a time, so the rate is the chance of one coming this step
  if (rng.next() < ((target * activity) / STAY) * FLOCK_STEP) {
    const bird = modes.indexOf(MODES.gone)
    // that far past the camera is at least that far from it, whichever way
    if (bird !== -1) arrive(flock, bird, fadeTo + viewerDistance, rng)
  }
  const leaving =
    target === 0 ? Infinity : (staying * staying * activity) / (target * STAY)
  // only a flying bird sets off, so a sat one takes off first
  if (activity > 0 && flying > 0 && rng.next() < leaving * FLOCK_STEP) {
    let pick = rng.int(0, flying - 1)
    for (let bird = 0; bird < count; bird++) {
      if (modes[bird] !== MODES.flying || pick-- > 0) continue
      modes[bird] = MODES.leaving
      break
    }
  }
  for (let bird = 0; bird < count; bird++) {
    const mode = modes[bird]
    if (mode !== MODES.leaving && mode !== MODES.arriving) continue
    const seen = Math.hypot(
      positions[bird * 3] - viewer.x,
      positions[bird * 3 + 1] - viewer.y,
      positions[bird * 3 + 2] - viewer.z,
    )
    fades[bird] = 1 - smoothstep(fadeFrom, fadeTo, seen)
    const out = Math.hypot(positions[bird * 3], positions[bird * 3 + 2])
    if (mode === MODES.leaving && seen >= fadeTo) {
      modes[bird] = MODES.gone
      fades[bird] = 0
      velocities.fill(0, bird * 3, bird * 3 + 3)
    } else if (mode === MODES.arriving && out <= home.outer) {
      // 1 by now unless pushed over the flock, and not worked out again
      fades[bird] = 1
      joinFlock(flock, perching, bird, rng)
      if (rng.next() < LAND_ON_ARRIVAL) perching.timers[bird] = 0
    }
  }
}

function targetOf({ population }: Arrivals, { takenBy }: Perching) {
  return Math.min(population, Math.max(takenBy.length, PASSING))
}

// out from the middle at the flock's heights, heading in
function arrive(flock: Flock, bird: number, out: number, rng: Rng) {
  const { positions, velocities, modes, home } = flock
  const angle = rng.range(0, Math.PI * 2)
  positions[bird * 3] = Math.cos(angle) * out
  positions[bird * 3 + 1] = rng.range(home.low, home.high)
  positions[bird * 3 + 2] = Math.sin(angle) * out
  velocities[bird * 3] = -Math.cos(angle) * TRAVEL_SPEED
  velocities[bird * 3 + 1] = 0
  velocities[bird * 3 + 2] = -Math.sin(angle) * TRAVEL_SPEED
  modes[bird] = MODES.arriving
}

function smoothstep(from: number, to: number, value: number) {
  const along = Math.min(Math.max((value - from) / (to - from), 0), 1)
  return along * along * (3 - 2 * along)
}
