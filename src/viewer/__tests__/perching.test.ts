import { describe, expect, it } from 'vitest'
import { generateIsland } from '../../generator/island'
import { placeOnIsland, type Vec3 } from '../../generator/placement'
import { scatterProps } from '../../generator/props'
import { createRng } from '../../generator/random'
import { createBirdSim, stepBirdSim } from '../birdSim'
import { aroundIsland, measureObstacles, MODES } from '../flock'
import { movePerches } from '../perching'

// the island's perches at each tree density, and a flock round it that's
// had a while to take off and land
function birdsOn(seed: number, densities: number[], count = 40, steps = 600) {
  const island = generateIsland(seed)
  const placements = placeOnIsland(island, seed)
  const perches = densities.map(
    (density) => scatterProps(island, placements, seed, density).perches,
  )
  const sim = createBirdSim(
    createRng(seed),
    count,
    aroundIsland(island),
    measureObstacles(island, undefined, 0),
    perches[0],
  )
  for (let step = 0; step < steps; step++) stepBirdSim(sim)
  return { sim, perches }
}

// as the sim holds it
function spot({ x, y, z }: Vec3) {
  return [x, y, z].map(Math.fround).join()
}

function holding(mode: number) {
  return mode === MODES.perched || mode === MODES.landing
}

describe('movePerches', () => {
  it('keeps birds on the trees that stay, and sends up the ones whose tree went', () => {
    let stayed = 0
    let left = 0
    for (const seed of [1, 2, 3]) {
      const { sim, perches } = birdsOn(seed, [1, 0.4])
      const [full, thinned] = perches
      const { flock, perching } = sim
      const modes = Uint8Array.from(flock.modes)
      const positions = Float32Array.from(flock.positions)
      const held = Int32Array.from(perching.perchOf)
      movePerches(flock, perching, thinned)
      const kept = new Set(thinned.map(spot))
      expect(flock.positions).toEqual(positions)
      for (let bird = 0; bird < flock.count; bird++) {
        if (!holding(modes[bird])) {
          expect(flock.modes[bird]).toBe(modes[bird])
          continue
        }
        const tree = spot(full[held[bird]])
        const perch = perching.perchOf[bird]
        if (kept.has(tree)) {
          stayed++
          expect(flock.modes[bird]).toBe(modes[bird])
          expect(spot(thinned[perch])).toBe(tree)
          expect(perching.takenBy[perch]).toBe(bird)
        } else {
          left++
          expect(flock.modes[bird]).toBe(MODES.takingOff)
          expect(perch).toBe(-1)
        }
      }
      perching.takenBy.forEach((bird, perch) => {
        if (bird !== -1) expect(perching.perchOf[bird]).toBe(perch)
      })
    }
    expect(stayed).toBeGreaterThan(0)
    expect(left).toBeGreaterThan(0)
  })

  it('makes free perches of new trees', () => {
    for (const seed of [1, 2, 3]) {
      const { sim, perches } = birdsOn(seed, [0.4, 1])
      const [thinned, full] = perches
      const { flock, perching } = sim
      const modes = Uint8Array.from(flock.modes)
      const trees = Array.from(perching.perchOf, (perch) =>
        perch === -1 ? undefined : spot(thinned[perch]),
      )
      movePerches(flock, perching, full)
      expect(flock.modes).toEqual(modes)
      expect(perching.perches).toHaveLength(full.length * 3)
      const old = new Set(thinned.map(spot))
      full.forEach((tree, perch) => {
        if (old.has(spot(tree))) return
        expect(perching.takenBy[perch]).toBe(-1)
      })
      for (let bird = 0; bird < flock.count; bird++) {
        const perch = perching.perchOf[bird]
        if (trees[bird] === undefined) {
          expect(perch).toBe(-1)
          continue
        }
        expect(spot(full[perch])).toBe(trees[bird])
        expect(perching.takenBy[perch]).toBe(bird)
      }
    }
  })
})
