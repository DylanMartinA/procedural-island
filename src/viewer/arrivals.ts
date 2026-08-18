import type { Rng } from '../generator/random'
import { FLOCK_STEP, MODES, steerClear, type Flock } from './flock'
import { joinFlock, type Perching } from './perching'

// times a second each flying bird leaves, and each one that's gone comes
// back, on average
const LEAVE_RATE = 1 / 90
const RETURN_RATE = 1 / 60
// the chance a bird that's just arrived goes straight to a perch, if
// there's one free, rather than flying round with the flock first
const LAND_ON_ARRIVAL = 0.5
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

// leaving birds head straight out from the island's middle and climb a
// little, arriving ones straight in toward the middle of the flock's
// heights, both keeping clear of the island and its falls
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

// now and then a flying bird sets off and one that's gone comes back, each
// fading as it gets out past the fog or in from it. a leaving one goes once
// it's out there, and an arriving one joins the flock or comes in to land
// once it's in among it
export function updateArrivals(
  flock: Flock,
  perching: Perching,
  arrivals: Arrivals,
  rng: Rng,
) {
  const { count, modes, positions, velocities, home } = flock
  const { fades } = arrivals
  let flying = 0
  let gone = 0
  for (const mode of modes) {
    if (mode === MODES.flying) flying++
    if (mode === MODES.gone) gone++
  }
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
  if (rng.next() < RETURN_RATE * gone * FLOCK_STEP) {
    arrive(flock, modes.indexOf(MODES.gone), rng)
  }
  for (let bird = 0; bird < count; bird++) {
    const mode = modes[bird]
    if (mode !== MODES.leaving && mode !== MODES.arriving) continue
    const out = Math.hypot(positions[bird * 3], positions[bird * 3 + 2])
    fades[bird] = 1 - smoothstep(FADE_FROM, FADE_TO, out)
    if (mode === MODES.leaving && out >= FADE_TO) {
      modes[bird] = MODES.gone
      fades[bird] = 0
      velocities.fill(0, bird * 3, bird * 3 + 3)
    } else if (mode === MODES.arriving && out <= home.outer) {
      joinFlock(flock, perching, bird, rng)
      if (rng.next() < LAND_ON_ARRIVAL) perching.timers[bird] = 0
    }
  }
}

// from somewhere out past the fog, at the flock's heights, heading in
function arrive(flock: Flock, bird: number, rng: Rng) {
  const { positions, velocities, modes, home } = flock
  const angle = rng.range(0, Math.PI * 2)
  positions[bird * 3] = Math.cos(angle) * FADE_TO
  positions[bird * 3 + 1] = rng.range(home.low, home.high)
  positions[bird * 3 + 2] = Math.sin(angle) * FADE_TO
  velocities[bird * 3] = -Math.cos(angle) * TRAVEL_SPEED
  velocities[bird * 3 + 1] = 0
  velocities[bird * 3 + 2] = -Math.sin(angle) * TRAVEL_SPEED
  modes[bird] = MODES.arriving
}

function smoothstep(from: number, to: number, value: number) {
  const along = Math.min(Math.max((value - from) / (to - from), 0), 1)
  return along * along * (3 - 2 * along)
}
