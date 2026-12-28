import { describe, expect, it } from 'vitest'
import { generateIsland } from '../../generator/island'
import { placeOnIsland } from '../../generator/placement'
import { scatterProps } from '../../generator/props'
import { createRng } from '../../generator/random'
import { FADE_FROM, FADE_TO } from '../arrivals'
import { createBirdSim, stepBirdSim, type BirdSim } from '../birdSim'
import { aroundIsland, measureObstacles, MODES } from '../flock'

// the viewer's starting camera
const CAMERA = { x: 14, y: 10, z: 14 }

function birdsOn(seed: number, population: number, treeDensity = 1) {
  const island = generateIsland(seed)
  const { perches } = scatterProps(
    island,
    placeOnIsland(island, seed),
    seed,
    treeDensity,
  )
  const sim = createBirdSim(
    createRng(seed),
    population,
    1,
    aroundIsland(island),
    measureObstacles(island, undefined, 0),
    perches,
  )
  sim.arrivals.viewer = { ...CAMERA }
  return { sim, trees: perches.length }
}

// round the island, not on the way in or out
function present({ flock }: BirdSim) {
  return flock.modes.filter(
    (mode) =>
      mode !== MODES.gone && mode !== MODES.arriving && mode !== MODES.leaving,
  ).length
}

function fromCamera({ flock, arrivals }: BirdSim, bird: number) {
  const { viewer } = arrivals
  return Math.hypot(
    flock.positions[bird * 3] - viewer.x,
    flock.positions[bird * 3 + 1] - viewer.y,
    flock.positions[bird * 3 + 2] - viewer.z,
  )
}

// a step, and which birds started or stopped doing what in it
function stepWatching(sim: BirdSim) {
  const modes = Uint8Array.from(sim.flock.modes)
  const fades = Float32Array.from(sim.arrivals.fades)
  stepBirdSim(sim)
  return { modes, fades }
}

describe('departures', () => {
  it('fades a leaving bird out a way off before it goes', () => {
    let gone = 0
    for (const seed of [1, 2]) {
      const { sim } = birdsOn(seed, 20)
      const { flock, arrivals } = sim
      for (let step = 0; step < 60 * 240; step++) {
        const before = stepWatching(sim)
        for (let bird = 0; bird < flock.count; bird++) {
          if (before.modes[bird] !== MODES.leaving) continue
          if (flock.modes[bird] === MODES.leaving) {
            expect(arrivals.fades[bird]).toBeLessThanOrEqual(before.fades[bird])
            continue
          }
          gone++
          expect(flock.modes[bird]).toBe(MODES.gone)
          expect(before.fades[bird]).toBeLessThan(0.01)
          expect(arrivals.fades[bird]).toBe(0)
          expect(fromCamera(sim, bird)).toBeGreaterThanOrEqual(FADE_TO)
        }
      }
    }
    expect(gone).toBeGreaterThan(5)
  })
})

describe('arrivals', () => {
  it('brings birds in from a way off, wherever the camera is, fading in on the way', () => {
    let arrived = 0
    for (const [seed, camera] of [
      [1, CAMERA],
      [2, { x: 0, y: 40, z: 90 }],
    ] as const) {
      const { sim } = birdsOn(seed, 20)
      const { flock, arrivals } = sim
      arrivals.viewer = { ...camera }
      for (let step = 0; step < 60 * 240; step++) {
        const before = stepWatching(sim)
        for (let bird = 0; bird < flock.count; bird++) {
          if (before.modes[bird] === MODES.gone) {
            if (flock.modes[bird] !== MODES.arriving) continue
            arrived++
            expect(arrivals.fades[bird]).toBeCloseTo(0, 6)
            expect(fromCamera(sim, bird)).toBeGreaterThan(FADE_TO - 1)
          } else if (flock.modes[bird] === MODES.arriving) {
            expect(arrivals.fades[bird]).toBeGreaterThanOrEqual(
              before.fades[bird],
            )
            if (arrivals.fades[bird] < 1) {
              expect(fromCamera(sim, bird)).toBeGreaterThan(FADE_FROM)
            }
          }
        }
      }
    }
    expect(arrived).toBeGreaterThan(5)
  }, 30_000)

  it('has arrivals join the flock or come in to land', () => {
    const joined = new Set<number>()
    const { sim } = birdsOn(3, 20)
    const { flock } = sim
    for (let step = 0; step < 60 * 300; step++) {
      const before = stepWatching(sim)
      for (let bird = 0; bird < flock.count; bird++) {
        if (before.modes[bird] !== MODES.arriving) continue
        if (flock.modes[bird] === MODES.arriving) continue
        expect(flock.modes[bird]).toBe(MODES.flying)
        joined.add(bird)
      }
    }
    expect(joined.size).toBeGreaterThan(5)
  })
})

describe('fading', () => {
  it('keeps birds round the island all there, however far back the camera is', () => {
    let left = 0
    for (const [seed, camera] of [
      [1, CAMERA],
      [2, { x: 0, y: 40, z: 90 }],
      [3, { x: -120, y: 60, z: 80 }],
    ] as const) {
      const { sim } = birdsOn(seed, 20)
      const { flock, arrivals } = sim
      arrivals.viewer = { ...camera }
      for (let step = 0; step < 60 * 240; step++) {
        const before = stepWatching(sim)
        for (let bird = 0; bird < flock.count; bird++) {
          const mode = flock.modes[bird]
          if (mode === MODES.gone || mode === MODES.arriving) continue
          if (mode !== MODES.leaving) {
            expect(arrivals.fades[bird]).toBe(1)
          } else if (before.modes[bird] !== MODES.leaving) {
            left++
            expect(arrivals.fades[bird]).toBeGreaterThan(0.95)
          }
        }
      }
    }
    expect(left).toBeGreaterThan(5)
  }, 30_000)
})

describe('activity', () => {
  it('has birds come and go more often with more of it, and not at all with none', () => {
    const comings = [0, 1, 2].map((activity) => {
      const { sim } = birdsOn(2, 20)
      sim.arrivals.activity = activity
      let moves = 0
      for (let step = 0; step < 60 * 300; step++) {
        const before = stepWatching(sim)
        sim.flock.modes.forEach((mode, bird) => {
          const was = before.modes[bird]
          if (was === MODES.gone && mode === MODES.arriving) moves++
          if (was !== MODES.leaving && mode === MODES.leaving) moves++
        })
      }
      return moves
    })
    expect(comings[0]).toBe(0)
    expect(comings[2]).toBeGreaterThan(comings[1] * 1.5)
  })
})

describe('population', () => {
  it('keeps the count drifting round the target', () => {
    for (const seed of [1, 4]) {
      const { sim, trees } = birdsOn(seed, 12)
      expect(trees).toBeGreaterThan(12)
      const counts: number[] = []
      for (let step = 0; step < 60 * 600; step++) {
        stepBirdSim(sim)
        if (step % 600 === 0) counts.push(present(sim))
      }
      const mean =
        counts.reduce((total, count) => total + count) / counts.length
      expect(mean, `seed ${seed}`).toBeGreaterThan(10)
      expect(mean, `seed ${seed}`).toBeLessThan(14)
      expect(Math.min(...counts), `seed ${seed}`).toBeGreaterThan(4)
      expect(Math.max(...counts), `seed ${seed}`).toBeLessThan(22)
    }
  })

  it('drifts to a new target without sending birds off or bringing them in all at once', () => {
    const { sim } = birdsOn(1, 20)
    for (let step = 0; step < 60 * 60; step++) stepBirdSim(sim)
    sim.arrivals.population = 4
    let last = present(sim)
    for (let step = 0; step < 60 * 480; step++) {
      stepBirdSim(sim)
      expect(Math.abs(present(sim) - last)).toBeLessThanOrEqual(1)
      last = present(sim)
    }
    expect(last).toBeLessThan(9)
  })

  it('holds no more birds than the island has trees for', () => {
    for (const seed of [1, 2]) {
      const { sim, trees } = birdsOn(seed, 30, 0.15)
      expect(trees).toBeLessThan(10)
      const counts: number[] = []
      for (let step = 0; step < 60 * 600; step++) {
        stepBirdSim(sim)
        if (step % 600 === 0) counts.push(present(sim))
      }
      const mean =
        counts.reduce((total, count) => total + count) / counts.length
      expect(mean, `seed ${seed}`).toBeLessThan(trees + 1.5)
      expect(mean, `seed ${seed}`).toBeGreaterThan(trees / 2)
    }
  })

  it('still has the odd bird pass a bare island, never landing', () => {
    const { sim, trees } = birdsOn(5, 12, 0)
    expect(trees).toBe(0)
    const { flock } = sim
    let arrived = 0
    let settling = 0
    for (let step = 0; step < 60 * 1200; step++) {
      const before = stepWatching(sim)
      for (let bird = 0; bird < flock.count; bird++) {
        const mode = flock.modes[bird]
        if (before.modes[bird] === MODES.gone && mode !== MODES.gone) arrived++
        if (mode === MODES.landing || mode === MODES.perched) settling++
      }
    }
    expect(arrived).toBeGreaterThan(1)
    expect(settling).toBe(0)
    expect(present(sim)).toBeLessThan(4)
  })
})
