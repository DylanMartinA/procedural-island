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
// world units round a bird taking off on its own that others sat might go
// with it, the chance each one does, and how many seconds after it
const FOLLOW_RADIUS = 3
const FOLLOW_CHANCE = 0.5
const FOLLOW_DELAY = { min: 0.1, max: 0.8 }
// the most radians to either side of its leader's way a follower heads off
const FOLLOW_SPREAD = 0.3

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
  // per bird, the one it's about to take off after, -1 if it'll go on its own
  leaders: Int32Array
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
    leaders: new Int32Array(flock.count).fill(-1),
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
export function updatePerching(flock: Flock, perching: Perching, rng: Rng) {
  const { count, modes, positions, home } = flock
  const { timers } = perching
  for (let bird = 0; bird < count; bird++) {
    if (modes[bird] === MODES.perched) {
      timers[bird] -= FLOCK_STEP
      if (timers[bird] <= 0) takeOff(flock, perching, bird, rng)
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

// a bird going on its own sometimes takes a few sat near it along, and
// they head off its way
function takeOff(flock: Flock, perching: Perching, bird: number, rng: Rng) {
  const { count, modes, positions } = flock
  const { takenBy, perchOf, timers, leaders, headings } = perching
  modes[bird] = MODES.takingOff
  takenBy[perchOf[bird]] = -1
  perchOf[bird] = -1
  timers[bird] = CLIMB_TIME
  const leader = leaders[bird]
  if (leader !== -1) {
    headings[bird] =
      headings[leader] + rng.range(-FOLLOW_SPREAD, FOLLOW_SPREAD)
    leaders[bird] = -1
    return
  }
  for (let other = 0; other < count; other++) {
    if (modes[other] !== MODES.perched || leaders[other] !== -1) continue
    const apart = Math.hypot(
      positions[other * 3] - positions[bird * 3],
      positions[other * 3 + 1] - positions[bird * 3 + 1],
      positions[other * 3 + 2] - positions[bird * 3 + 2],
    )
    if (apart > FOLLOW_RADIUS || rng.next() >= FOLLOW_CHANCE) continue
    leaders[other] = bird
    timers[other] = rng.range(FOLLOW_DELAY.min, FOLLOW_DELAY.max)
  }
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
