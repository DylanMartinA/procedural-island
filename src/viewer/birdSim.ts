import type { Vec3 } from '../generator/placement'
import type { Rng } from '../generator/random'
import {
  createArrivals,
  steerArrivals,
  updateArrivals,
  type Arrivals,
} from './arrivals'
import {
  createFlock,
  MAX_BIRDS,
  MODES,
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

// kept clear of three so it can be stepped and tested on its own
export type BirdSim = {
  flock: Flock
  perching: Perching
  arrivals: Arrivals
  rng: Rng
}

// population is give or take, capped by the trees. activity 1 is the usual rate
export function createBirdSim(
  rng: Rng,
  population: number,
  activity: number,
  around: { radius: number; height: number },
  obstacles: Obstacles,
  perches: Vec3[],
): BirdSim {
  const flock = createFlock(rng, MAX_BIRDS, around, obstacles)
  flock.modes.fill(MODES.gone, Math.min(population, perches.length))
  const perching = createPerching(flock, perches, rng)
  return {
    flock,
    perching,
    arrivals: createArrivals(flock, perching, population, activity, rng),
    rng,
  }
}

export function stepBirdSim({ flock, perching, arrivals, rng }: BirdSim) {
  steerFlock(flock)
  steerPerching(flock, perching)
  steerArrivals(flock)
  moveFlock(flock)
  updatePerching(flock, perching, rng)
  updateArrivals(flock, perching, arrivals, rng)
}
