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

// everything the birds get up to, kept clear of three so it can be stepped
// and checked on its own
export type BirdSim = {
  flock: Flock
  perching: Perching
  arrivals: Arrivals
  rng: Rng
}

// population is how many birds the island has round it, give or take, as
// far as its trees go. they start out there, and the rest of the flock's
// room starts out gone. activity is how often they come and go, 1 as usual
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
