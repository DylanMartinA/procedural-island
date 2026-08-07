import type { Vec3 } from '../generator/placement'
import type { Rng } from '../generator/random'
import { MODES, type Flock } from './flock'

// the share of the flock that starts out in the trees, as far as there are
// perches to go round
const START_PERCHED = 0.5

export type Perching = {
  // three per perch
  perches: Float32Array
  // per perch, the bird on it, -1 while it's free
  takenBy: Int32Array
  // per bird, the perch it's on, -1 for none
  perchOf: Int32Array
  // per bird, radians round y from +z, the way it faces on its perch
  headings: Float32Array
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
  }
  const perched = Math.min(
    Math.round(flock.count * START_PERCHED),
    perches.length,
  )
  for (let bird = 0; bird < perched; bird++) {
    settle(flock, perching, bird, pickFreePerch(perching, rng))
    perching.headings[bird] = rng.range(0, Math.PI * 2)
  }
  return perching
}

function pickFreePerch({ takenBy }: Perching, rng: Rng) {
  const free: number[] = []
  takenBy.forEach((bird, perch) => {
    if (bird === -1) free.push(perch)
  })
  return free.length === 0 ? -1 : free[rng.int(0, free.length - 1)]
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
