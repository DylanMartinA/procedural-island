import type { Vec3 } from '../generator/placement'
import type { Rng } from '../generator/random'
import {
  createFlock,
  moveFlock,
  steerFlock,
  type Flock,
  type Obstacles,
} from './flock'
import {
  createPerching,
  steerPerching,
  updatePerching,
  type Perching,
} from './perching'

// everything the birds get up to, kept clear of three so it can be stepped
// and checked on its own
export type BirdSim = { flock: Flock; perching: Perching; rng: Rng }

export function createBirdSim(
  rng: Rng,
  count: number,
  around: { radius: number; height: number },
  obstacles: Obstacles,
  perches: Vec3[],
): BirdSim {
  const flock = createFlock(rng, count, around, obstacles)
  return { flock, perching: createPerching(flock, perches, rng), rng }
}

export function stepBirdSim({ flock, perching, rng }: BirdSim) {
  steerFlock(flock)
  steerPerching(flock, perching)
  moveFlock(flock)
  updatePerching(flock, perching, rng)
}
