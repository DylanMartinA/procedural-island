import { describe, expect, it } from 'vitest'
import { generateIsland } from '../../generator/island'
import { placeOnIsland, type Vec3 } from '../../generator/placement'
import { scatterProps } from '../../generator/props'
import { createRng } from '../../generator/random'
import { createBirdSim, stepBirdSim } from '../birdSim'
import { aroundIsland, measureObstacles, MODES, type Flock } from '../flock'
import { movePerches, type Perching } from '../perching'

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
    1,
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

function vectorOf(values: Float32Array, index: number) {
  return [...values.subarray(index * 3, index * 3 + 3)]
}

function firstIn(flock: Flock, mode: number) {
  return flock.modes.indexOf(mode)
}

// every perch held by one bird at most, and the two sides of the books agree
function expectPerchesKept({ count, modes }: Flock, perching: Perching) {
  const held = new Set<number>()
  for (let bird = 0; bird < count; bird++) {
    const perch = perching.perchOf[bird]
    expect(perch !== -1).toBe(holding(modes[bird]))
    if (perch === -1) continue
    expect(held.has(perch)).toBe(false)
    held.add(perch)
    expect(perching.takenBy[perch]).toBe(bird)
  }
  perching.takenBy.forEach((bird) => {
    if (bird !== -1) expect(perching.perchOf[bird]).not.toBe(-1)
  })
}

describe('createPerching', () => {
  it('starts half the birds sat right on perch points, each on its own', () => {
    for (const seed of [1, 2, 3]) {
      const { sim, perches } = birdsOn(seed, [1], 24, 0)
      const { flock, perching } = sim
      const perched = [...flock.modes].filter((mode) => mode === MODES.perched)
      const there = Math.min(24, perches[0].length)
      expect(perched).toHaveLength(Math.round(there / 2))
      for (let bird = 0; bird < flock.count; bird++) {
        if (flock.modes[bird] !== MODES.perched) continue
        const perch = perching.perchOf[bird]
        expect(vectorOf(flock.positions, bird)).toEqual(
          vectorOf(perching.perches, perch),
        )
        expect(vectorOf(flock.velocities, bird)).toEqual([0, 0, 0])
      }
      expectPerchesKept(flock, perching)
    }
  })

  it('starts no more birds than the island has trees for', () => {
    const { sim, perches } = birdsOn(4, [0.1], 40, 0)
    const { modes } = sim.flock
    const there = [...modes].filter(
      (mode) => mode !== MODES.gone && mode !== MODES.arriving,
    )
    const perched = there.filter((mode) => mode === MODES.perched)
    expect(perches[0].length).toBeLessThan(20)
    expect(there).toHaveLength(perches[0].length)
    expect(perched).toHaveLength(Math.round(perches[0].length / 2))
  })
})

describe('perching', () => {
  it('keeps sat birds right on their perch points', () => {
    const { sim } = birdsOn(5, [1], 40, 0)
    const { flock, perching } = sim
    for (let step = 0; step < 1800; step++) {
      stepBirdSim(sim)
      for (let bird = 0; bird < flock.count; bird++) {
        if (flock.modes[bird] !== MODES.perched) continue
        expect(vectorOf(flock.positions, bird)).toEqual(
          vectorOf(perching.perches, perching.perchOf[bird]),
        )
      }
    }
  })

  it('takes a bird off its perch once its time is up, and climbs it into the flock', () => {
    for (const seed of [1, 2, 3]) {
      const { sim } = birdsOn(seed, [1], 24, 0)
      const { flock, perching } = sim
      const bird = firstIn(flock, MODES.perched)
      const perch = perching.perchOf[bird]
      perching.timers[bird] = 0
      stepBirdSim(sim)
      expect(flock.modes[bird]).toBe(MODES.takingOff)
      expect(perching.perchOf[bird]).toBe(-1)
      expect(perching.takenBy[perch]).toBe(-1)
      let height = flock.positions[bird * 3 + 1]
      let steps = 0
      while (flock.modes[bird] === MODES.takingOff && steps++ < 600) {
        stepBirdSim(sim)
        expect(flock.positions[bird * 3 + 1]).toBeGreaterThan(height)
        height = flock.positions[bird * 3 + 1]
      }
      expect(flock.modes[bird]).toBe(MODES.flying)
      expect(height).toBeGreaterThanOrEqual(flock.home.low)
    }
  })

  it('sometimes takes off a few birds sat nearby with one going on its own', () => {
    let followed = 0
    for (const seed of [1, 2, 3]) {
      const { sim } = birdsOn(seed, [1], 24, 0)
      const { flock, perching } = sim
      for (let step = 0; step < 3600; step++) {
        const modes = Uint8Array.from(flock.modes)
        const leaders = Int32Array.from(perching.leaders)
        stepBirdSim(sim)
        for (let bird = 0; bird < flock.count; bird++) {
          const leader = leaders[bird]
          if (modes[bird] !== MODES.perched) continue
          if (flock.modes[bird] !== MODES.takingOff || leader === -1) continue
          followed++
          // off within a moment of its leader, so it's still climbing, and
          // heading much the same way
          expect(flock.modes[leader]).toBe(MODES.takingOff)
          const turn = perching.headings[bird] - perching.headings[leader]
          expect(Math.abs(turn)).toBeLessThanOrEqual(0.3)
        }
      }
    }
    expect(followed).toBeGreaterThan(5)
  })

  it('brings a flying bird in to a free perch, slowly, and settles it there', () => {
    for (const seed of [1, 2, 3]) {
      const { sim } = birdsOn(seed, [1], 24, 0)
      const { flock, perching } = sim
      const bird = firstIn(flock, MODES.flying)
      perching.timers[bird] = 0
      stepBirdSim(sim)
      expect(flock.modes[bird]).toBe(MODES.landing)
      const perch = perching.perchOf[bird]
      expect(perching.takenBy[perch]).toBe(bird)
      let speed = Infinity
      let steps = 0
      while (flock.modes[bird] === MODES.landing && steps++ < 60 * 60) {
        speed = Math.hypot(...vectorOf(flock.velocities, bird))
        stepBirdSim(sim)
        expect(perching.perchOf[bird]).toBe(perch)
      }
      expect(flock.modes[bird]).toBe(MODES.perched)
      expect(speed).toBeLessThan(0.5)
      expect(vectorOf(flock.positions, bird)).toEqual(
        vectorOf(perching.perches, perch),
      )
    }
  })

  it('keeps everyone in the air with no trees to land in', () => {
    const { sim } = birdsOn(6, [0], 24, 0)
    const { flock } = sim
    for (let step = 0; step < 3600; step++) {
      stepBirdSim(sim)
      for (const mode of flock.modes) expect(holding(mode)).toBe(false)
    }
  })

  it('never has two birds on, or headed for, the same perch', () => {
    for (const seed of [1, 2, 3]) {
      // as many birds as there are trees, so they're after the same perches
      const { sim, perches } = birdsOn(seed, [1], 80, 0)
      expect(perches[0].length).toBeLessThan(80)
      let landed = 0
      for (let step = 0; step < 3600; step++) {
        const modes = Uint8Array.from(sim.flock.modes)
        stepBirdSim(sim)
        expectPerchesKept(sim.flock, sim.perching)
        sim.flock.modes.forEach((mode, bird) => {
          if (modes[bird] === MODES.landing && mode === MODES.perched) landed++
        })
      }
      expect(landed, `seed ${seed}`).toBeGreaterThan(10)
    }
  })
})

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
