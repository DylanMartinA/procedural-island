import type { Vec3 } from '../generator/placement'
import type { Rng } from '../generator/random'
import { FLOCK_STEP, MODES, type Flock } from './flock'

// the share of the flock that starts out in the trees, as far as there are
// perches to go round
const START_PERCHED = 0.5
// seconds a bird sits before it takes off, and flies before it looks for a
// perch to land on
const SIT_TIME = { min: 8, max: 40 }
const FLIGHT_TIME = { min: 10, max: 40 }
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
// world units a second a bird comes in to land at, slowing by the second
// for each unit closer once it's near, down to the last
const LAND_SPEED = 2
const SLOWING = 1.5
const TOUCHDOWN_SPEED = 0.15
// how steeply it comes down onto its perch, height for each unit across
const GLIDE = 2
// how hard it gets pulled toward the way it wants to go, for each unit a
// second it's off
const LAND_PULL = 4
// world units from its perch it settles at
const SETTLE_DISTANCE = 0.05
// world units a second across it has to be moving for its heading to be
// worth taking from that
const TURNING_SPEED = 0.3

export type Perching = {
  // three per perch
  perches: Float32Array
  // per perch, the bird on it, -1 while it's free
  takenBy: Int32Array
  // per bird, the perch it's on, -1 for none
  perchOf: Int32Array
  // per bird, radians round y from +z, the way it faces on its perch and
  // heads off from it, or last flew coming in to land
  headings: Float32Array
  // per bird, seconds until a perched bird takes off, a climbing one has
  // climbed for long enough, or a flying one goes looking for a perch
  timers: Float32Array
  // per bird, the one it's about to take off after, -1 if it'll go on its own
  leaders: Int32Array
}

// some of the flock starts out sat on perches picked at random. the birds
// that are there come first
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
  let active = 0
  for (const mode of flock.modes) if (mode !== MODES.gone) active++
  const perched = Math.min(
    Math.round(active * START_PERCHED),
    perches.length,
  )
  // started part way through, so the first ones don't all wait out the
  // shortest sit or flight
  for (let bird = 0; bird < flock.count; bird++) {
    if (bird < perched) {
      settle(flock, perching, bird, pickFreePerch(perching, rng))
      perching.headings[bird] = rng.range(0, Math.PI * 2)
    }
    const { max } = bird < perched ? SIT_TIME : FLIGHT_TIME
    perching.timers[bird] = rng.range(0, max)
  }
  return perching
}

// climbing birds pulled up and forward the way they faced on the perch, and
// landing ones in to theirs
export function steerPerching(flock: Flock, perching: Perching) {
  const { count, modes, velocities, steering } = flock
  const wanted = [0, 0, 0]
  for (let bird = 0; bird < count; bird++) {
    if (modes[bird] === MODES.takingOff) {
      const heading = perching.headings[bird]
      wanted[0] = Math.sin(heading) * CLIMB_FORWARD
      wanted[1] = CLIMB
      wanted[2] = Math.cos(heading) * CLIMB_FORWARD
      for (let axis = 0; axis < 3; axis++) {
        steering[bird * 3 + axis] +=
          CLIMB_PULL * (wanted[axis] - velocities[bird * 3 + axis])
      }
    } else if (modes[bird] === MODES.landing) {
      steerLanding(flock, perching, bird, wanted)
    }
  }
}

// in at the bottom of the flock's band, then down a cone round the perch
// steep enough to stay over the ground by the trees. birds set off from the
// flock, up over the island's top, and from anywhere above the cone a
// straight line in stays above it, so nothing has to push them off the
// island. the flock's push would, since it takes everything under the top
// as solid
function steerLanding(
  flock: Flock,
  perching: Perching,
  bird: number,
  wanted: number[],
) {
  const { positions, velocities, steering, home } = flock
  const perch = perching.perchOf[bird]
  const x = positions[bird * 3]
  const y = positions[bird * 3 + 1]
  const z = positions[bird * 3 + 2]
  const perchX = perching.perches[perch * 3]
  const perchY = perching.perches[perch * 3 + 1]
  const perchZ = perching.perches[perch * 3 + 2]
  const across = Math.hypot(perchX - x, perchZ - z)
  const aimY =
    perchY + Math.min(across * GLIDE, Math.max(home.low - perchY, 0))
  const toAim = Math.max(Math.hypot(perchX - x, aimY - y, perchZ - z), 1e-9)
  const left = Math.hypot(perchX - x, perchY - y, perchZ - z)
  const speed = Math.min(Math.max(left * SLOWING, TOUCHDOWN_SPEED), LAND_SPEED)
  wanted[0] = ((perchX - x) / toAim) * speed
  wanted[1] = ((aimY - y) / toAim) * speed
  wanted[2] = ((perchZ - z) / toAim) * speed
  for (let axis = 0; axis < 3; axis++) {
    steering[bird * 3 + axis] +=
      LAND_PULL * (wanted[axis] - velocities[bird * 3 + axis])
  }
  const acrossSpeed = Math.hypot(velocities[bird * 3], velocities[bird * 3 + 2])
  if (acrossSpeed > TURNING_SPEED) {
    perching.headings[bird] = Math.atan2(
      velocities[bird * 3],
      velocities[bird * 3 + 2],
    )
  }
}

// perched birds take off once they've sat long enough, climbing ones join
// the flock once they're up at its heights, flying ones go looking for a
// perch now and then, and landing ones settle once they're on it
export function updatePerching(flock: Flock, perching: Perching, rng: Rng) {
  const { count, modes, positions, home } = flock
  const { timers, perches, perchOf } = perching
  for (let bird = 0; bird < count; bird++) {
    const mode = modes[bird]
    if (mode !== MODES.landing) timers[bird] -= FLOCK_STEP
    if (mode === MODES.perched) {
      if (timers[bird] <= 0) takeOff(flock, perching, bird, rng)
    } else if (mode === MODES.takingOff) {
      if (timers[bird] <= 0 && positions[bird * 3 + 1] >= home.low) {
        joinFlock(flock, perching, bird, rng)
      }
    } else if (mode === MODES.flying) {
      if (timers[bird] > 0) continue
      const perch = pickFreePerch(perching, rng)
      if (perch === -1) {
        timers[bird] = rng.range(FLIGHT_TIME.min, FLIGHT_TIME.max)
        continue
      }
      // taken from here on, so nobody else heads for it too
      modes[bird] = MODES.landing
      perching.takenBy[perch] = bird
      perchOf[bird] = perch
    } else if (mode === MODES.landing) {
      const perch = perchOf[bird]
      const left = Math.hypot(
        perches[perch * 3] - positions[bird * 3],
        perches[perch * 3 + 1] - positions[bird * 3 + 1],
        perches[perch * 3 + 2] - positions[bird * 3 + 2],
      )
      if (left > SETTLE_DISTANCE) continue
      settle(flock, perching, bird, perch)
      timers[bird] = rng.range(SIT_TIME.min, SIT_TIME.max)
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

// the trees changed under the birds. a tree that's still there keeps the
// bird on it or coming in to it, a new one is a free perch, and a bird whose
// tree went climbs back out, sat or halfway down to it
export function movePerches(flock: Flock, perching: Perching, perches: Vec3[]) {
  const moved = new Float32Array(perches.flatMap(({ x, y, z }) => [x, y, z]))
  // the same tree's top comes out the same at any density
  const spots = new Map<string, number>()
  for (let perch = 0; perch < perches.length; perch++) {
    spots.set(moved.subarray(perch * 3, perch * 3 + 3).join(), perch)
  }
  const takenBy = new Int32Array(perches.length).fill(-1)
  const { perchOf } = perching
  for (let bird = 0; bird < flock.count; bird++) {
    const old = perchOf[bird]
    if (old === -1) continue
    const perch = spots.get(
      perching.perches.subarray(old * 3, old * 3 + 3).join(),
    )
    if (perch === undefined) {
      liftOff(flock, perching, bird)
      continue
    }
    takenBy[perch] = bird
    perchOf[bird] = perch
  }
  perching.perches = moved
  perching.takenBy = takenBy
}

// for a while, until it next looks for somewhere to land
export function joinFlock(
  flock: Flock,
  perching: Perching,
  bird: number,
  rng: Rng,
) {
  flock.modes[bird] = MODES.flying
  perching.timers[bird] = rng.range(FLIGHT_TIME.min, FLIGHT_TIME.max)
}

// a bird going on its own sometimes takes a few sat near it along, and
// they head off its way
function takeOff(flock: Flock, perching: Perching, bird: number, rng: Rng) {
  const { count, modes, positions } = flock
  const { leaders, headings, timers } = perching
  const leader = leaders[bird]
  liftOff(flock, perching, bird)
  if (leader !== -1) {
    headings[bird] =
      headings[leader] + rng.range(-FOLLOW_SPREAD, FOLLOW_SPREAD)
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

function liftOff(flock: Flock, perching: Perching, bird: number) {
  flock.modes[bird] = MODES.takingOff
  perching.takenBy[perching.perchOf[bird]] = -1
  perching.perchOf[bird] = -1
  perching.timers[bird] = CLIMB_TIME
  perching.leaders[bird] = -1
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
