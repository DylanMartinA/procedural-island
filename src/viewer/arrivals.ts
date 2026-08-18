import type { Rng } from '../generator/random'
import { FLOCK_STEP, MODES, steerClear, type Flock } from './flock'

// times a second each flying bird leaves, on average
const LEAVE_RATE = 1 / 90
// world units a second a bird travels away at, how much of that it climbs
// by, and how hard it gets pulled round onto that for each unit a second
// it's off
const TRAVEL_SPEED = 2.5
const TRAVEL_CLIMB = 0.3
const TRAVEL_PULL = 1.5
// world units out from the island's middle a traveling bird starts to fade,
// and has gone by. about where the viewer's fog has hidden half of one and
// then most of it, from the starting camera
const FADE_FROM = 100
const FADE_TO = 150

export type Arrivals = {
  // per bird, how much of it shows, from 0 to 1
  fades: Float32Array
}

export function createArrivals({ count }: Flock): Arrivals {
  return { fades: new Float32Array(count).fill(1) }
}

// leaving birds head straight out from the island's middle, keeping clear of
// it and its falls on the way
export function steerArrivals(flock: Flock) {
  const { count, modes, positions, velocities, steering } = flock
  for (let bird = 0; bird < count; bird++) {
    if (modes[bird] !== MODES.leaving) continue
    const x = positions[bird * 3]
    const z = positions[bird * 3 + 2]
    const out = Math.max(Math.hypot(x, z), 1e-9)
    steering[bird * 3] +=
      TRAVEL_PULL * ((x / out) * TRAVEL_SPEED - velocities[bird * 3])
    steering[bird * 3 + 1] +=
      TRAVEL_PULL * (TRAVEL_CLIMB - velocities[bird * 3 + 1])
    steering[bird * 3 + 2] +=
      TRAVEL_PULL * ((z / out) * TRAVEL_SPEED - velocities[bird * 3 + 2])
    steerClear(flock, bird)
  }
}

// now and then a flying bird sets off, and a leaving one fades as it gets
// out past the fog, then goes
export function updateArrivals(flock: Flock, arrivals: Arrivals, rng: Rng) {
  const { count, modes, positions, velocities } = flock
  const { fades } = arrivals
  let flying = 0
  for (const mode of modes) if (mode === MODES.flying) flying++
  // one at a time, so the chance of any one going this step is the chance
  // of one of them going
  if (rng.next() < LEAVE_RATE * flying * FLOCK_STEP) {
    let pick = rng.int(0, flying - 1)
    for (let bird = 0; bird < count; bird++) {
      if (modes[bird] !== MODES.flying || pick-- > 0) continue
      modes[bird] = MODES.leaving
      break
    }
  }
  for (let bird = 0; bird < count; bird++) {
    if (modes[bird] !== MODES.leaving) continue
    const out = Math.hypot(positions[bird * 3], positions[bird * 3 + 2])
    fades[bird] = 1 - smoothstep(FADE_FROM, FADE_TO, out)
    if (out < FADE_TO) continue
    modes[bird] = MODES.gone
    fades[bird] = 0
    velocities.fill(0, bird * 3, bird * 3 + 3)
  }
}

function smoothstep(from: number, to: number, value: number) {
  const along = Math.min(Math.max((value - from) / (to - from), 0), 1)
  return along * along * (3 - 2 * along)
}
