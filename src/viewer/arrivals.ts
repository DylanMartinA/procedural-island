import type { Rng } from '../generator/random'
import { FLOCK_STEP, MODES, steerClear, type Flock } from './flock'
import { joinFlock, type Perching } from './perching'

// the most birds an island can be given, leaving the rest of the flock's
// room for the ones on their way in or out
export const MAX_POPULATION = 30
// seconds a bird stays round the island on average at the usual activity,
// once the numbers have settled at the target. birds arrive at the target's
// worth each stay, and
// leave faster the more of them there are, with the square of it, so the
// two match at the target and pull back toward it from either side
const STAY = 120
// an island holds no more birds than it has trees for, but even a bare one
// is passed through by about this many
const PASSING = 0.5
// the chance a bird that's just arrived goes straight to a perch, if
// there's one free, rather than flying round with the flock first
const LAND_ON_ARRIVAL = 0.5
// world units a second a bird travels away at, how much of that it climbs
// by, and how hard it gets pulled round onto that for each unit a second
// it's off
const TRAVEL_SPEED = 2.5
const TRAVEL_CLIMB = 0.3
const TRAVEL_PULL = 1.5
// world units from the camera a traveling bird starts to fade, and has gone
// by, about a third and then 60% of the way into the viewer's fog. at 150
// and 200, where the fog had all but hidden them, they flew a long way out
// before they went. measured from the island's middle instead, they faded in
// plain view once it was zoomed out
export const FADE_FROM = 80
export const FADE_TO = 120

export type Arrivals = {
  // per bird, how much of it shows, from 0 to 1
  fades: Float32Array
  // how many birds the island would have round it, give or take, if it had
  // the trees for them. like treeDensity and the water's flow, a hook for
  // Elaris's growth stages: an island could draw more birds as it grows
  population: number
  // how often birds come and go, as a share of the usual. at 0 nobody does
  activity: number
  // where the camera is, in the flock's own space. the island's middle until
  // the viewer says otherwise
  viewer: { x: number; y: number; z: number }
}

// with as many birds already on their way in as there would be at the
// target's rate of arrivals, spread along the way, so the island doesn't
// thin out waiting for the first of them to get there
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

// now and then a bird that's gone comes back and a flying one sets off,
// each fading as it comes in from a way off or gets out there. an arriving one
// joins the flock or comes in to land once it's in among it, and a leaving
// one goes once it's out there
export function updateArrivals(
  flock: Flock,
  perching: Perching,
  arrivals: Arrivals,
  rng: Rng,
) {
  const { count, modes, positions, velocities, home } = flock
  const { fades, activity, viewer } = arrivals
  const target = targetOf(arrivals, perching)
  // with the camera pulled back far enough that the flock's out there itself,
  // the fade moves out past the far side of it, or birds would fade while
  // still round the island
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
  // one at a time, so the chance of any one coming or going this step is
  // the chance of one of them doing it
  if (rng.next() < ((target * activity) / STAY) * FLOCK_STEP) {
    const bird = modes.indexOf(MODES.gone)
    // that far out past the camera is at least that far from it, whichever
    // way
    if (bird !== -1) arrive(flock, bird, fadeTo + viewerDistance, rng)
  }
  const leaving =
    target === 0 ? Infinity : (staying * staying * activity) / (target * STAY)
  // only a flying bird can set off, so one that's sat is left to take off
  // first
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
      // 1 by now anyway unless it's been pushed up over the flock's heights,
      // and it isn't worked out again till the bird leaves
      fades[bird] = 1
      joinFlock(flock, perching, bird, rng)
      if (rng.next() < LAND_ON_ARRIVAL) perching.timers[bird] = 0
    }
  }
}

function targetOf({ population }: Arrivals, { takenBy }: Perching) {
  return Math.min(population, Math.max(takenBy.length, PASSING))
}

// out from the island's middle in some direction, at the flock's heights,
// heading in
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
