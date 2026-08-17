import { describe, expect, it } from 'vitest'
import { generateIsland } from '../../generator/island'
import { placeOnIsland } from '../../generator/placement'
import { scatterProps } from '../../generator/props'
import { createRng } from '../../generator/random'
import { createBirdSim, stepBirdSim } from '../birdSim'
import { aroundIsland, measureObstacles } from '../flock'

function run(seed: number, steps: number) {
  const island = generateIsland(seed)
  const { perches } = scatterProps(
    island,
    placeOnIsland(island, seed),
    seed,
    1,
  )
  const sim = createBirdSim(
    createRng(seed),
    24,
    aroundIsland(island),
    measureObstacles(island, undefined, 0),
    perches,
  )
  for (let step = 0; step < steps; step++) stepBirdSim(sim)
  const { flock, perching } = sim
  return {
    positions: flock.positions,
    velocities: flock.velocities,
    modes: flock.modes,
    perchOf: perching.perchOf,
    takenBy: perching.takenBy,
    timers: perching.timers,
    headings: perching.headings,
    next: sim.rng.next(),
  }
}

describe('stepBirdSim', () => {
  it('gives the same birds for the same seed and number of steps', () => {
    for (const seed of [1, 2]) {
      expect(run(seed, 1800)).toEqual(run(seed, 1800))
    }
  })

  it('gives different birds for a different seed', () => {
    expect(run(1, 600).positions).not.toEqual(run(2, 600).positions)
  })
})
