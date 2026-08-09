import type { Vec3 } from '../generator/placement'
import type { Rng } from '../generator/random'
import { FLOCK_STEP, MODES, type Flock } from './flock'

// the share of the flock that starts out in the trees, as far as there are
// perches to go round
const START_PERCHED = 0.5
// the most seconds a bird sits before it takes off
const LONGEST_SIT = 40
// world units a second up and forward a bird climbs out at, and how hard it
// gets pulled toward that for each unit a second it's off
const CLIMB = 1.6
const CLIMB_FORWARD = 0.9
const CLIMB_PULL = 3
// seconds it climbs for at least, so it's up to speed when it joins the flock
const CLIMB_TIME = 1

export type Perching = {
  // three per perch
  perches: Float32Array
  // per perch, the bird on it, -1 while it's free
  takenBy: Int32Array
  // per bird, the perch it's on, -1 for none
  perchOf: Int32Array
  // per bird, radians round y from +z, the way it faces on its perch and
  // heads off from it
  headings: Float32Array
  // per bird, seconds until a perched bird takes off, or a climbing one has
  // climbed for long enough
  timers: Float32Array
}

// some of the flock starts out sat on perches picked at random
export function createPerching(
  flock: Flock,
  perches: Vec3[],
  rng: Rng,
): Perching {
  const perching = {
    perches: new Float32Array(perches.flatMap(({ x, y, z }) => [x, y, z])),
    takenBy: new Int32Array(perches.length).fill(-1),
    perchOf: new Int32Array(flock.count).fill(-1),
    headings: new Float32Array(flock.count),
    timers: new Float32Array(flock.count),
  }
  const perched = Math.min(
    Math.round(flock.count * START_PERCHED),
    perches.length,
  )
  for (let bird = 0; bird < perched; bird++) {
    settle(flock, perching, bird, pickFreePerch(perching, rng))
    perching.headings[bird] = rng.range(0, Math.PI * 2)
    perching.timers[bird] = rng.range(0, LONGEST_SIT)
  }
  return perching
}

// climbing birds pulled up and forward the way they faced on the perch.
// nothing pushes them off the island, which they're right on top of
export function steerPerching(flock: Flock, perching: Perching) {
  const { count, modes, velocities, steering } = flock
  for (let bird = 0; bird < count; bird++) {
    if (modes[bird] !== MODES.takingOff) continue
    const heading = perching.headings[bird]
    const wanted = [
      Math.sin(heading) * CLIMB_FORWARD,
      CLIMB,
      Math.cos(heading) * CLIMB_FORWARD,
    ]
    for (let axis = 0; axis < 3; axis++) {
      steering[bird * 3 + axis] +=
        CLIMB_PULL * (wanted[axis] - velocities[bird * 3 + axis])
    }
  }
}

// perched birds take off once they've sat long enough, and climbing ones join
// the flock once they're up at its heights
export function updatePerching(flock: Flock, perching: Perching) {
  const { count, modes, positions, home } = flock
  const { timers } = perching
  for (let bird = 0; bird < count; bird++) {
    if (modes[bird] === MODES.perched) {
      timers[bird] -= FLOCK_STEP
      if (timers[bird] <= 0) takeOff(flock, perching, bird)
    } else if (modes[bird] === MODES.takingOff) {
      timers[bird] -= FLOCK_STEP
      if (timers[bird] <= 0 && positions[bird * 3 + 1] >= home.low) {
        modes[bird] = MODES.flying
      }
    }
  }
}

function pickFreePerch({ takenBy }: Perching, rng: Rng) {
  const free: number[] = []
  takenBy.forEach((bird, perch) => {
    if (bird === -1) free.push(perch)
  })
  return free.length === 0 ? -1 : free[rng.int(0, free.length - 1)]
}

function takeOff(flock: Flock, perching: Perching, bird: number) {
  flock.modes[bird] = MODES.takingOff
  perching.takenBy[perching.perchOf[bird]] = -1
  perching.perchOf[bird] = -1
  perching.timers[bird] = CLIMB_TIME
}

function settle(flock: Flock, perching: Perching, bird: number, perch: number) {
  flock.modes[bird] = MODES.perched
  flock.positions.set(
    perching.perches.subarray(perch * 3, perch * 3 + 3),
    bird * 3,
  )
  flock.velocities.fill(0, bird * 3, bird * 3 + 3)
  perching.takenBy[perch] = bird
  perching.perchOf[bird] = perch
}
