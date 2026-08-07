import { describe, expect, it } from 'vitest'
import { generateIsland } from '../../generator/island'
import { createRng } from '../../generator/random'
import { buildWaterfalls } from '../../generator/waterfall'
import {
  createFlock,
  MAX_SPEED,
  measureObstacles,
  MIN_SPEED,
  stepFlock,
  type Flock,
  type Obstacles,
} from '../flock'

const AROUND = { radius: 6, height: 1.5 }
const NOTHING: Obstacles = { top: -Infinity, reaches: [], falls: [] }

// birds at the given spots, flying the given ways
// with a home that takes in everywhere, so only the flocking rules steer
function flockOf(birds: { at: number[]; heading: number[] }[]): Flock {
  return {
    count: birds.length,
    positions: new Float32Array(birds.flatMap(({ at }) => at)),
    velocities: new Float32Array(birds.flatMap(({ heading }) => heading)),
    phases: new Float32Array(birds.length),
    modes: new Uint8Array(birds.length),
    steering: new Float32Array(birds.length * 3),
    home: { inner: 0, outer: Infinity, low: -Infinity, high: Infinity },
    obstacles: NOTHING,
  }
}

function steps(flock: Flock, count: number) {
  for (let step = 0; step < count; step++) stepFlock(flock)
}

function vectorOf(values: Float32Array, bird: number) {
  return [...values.subarray(bird * 3, bird * 3 + 3)]
}

describe('createFlock', () => {
  it('starts the same flock from the same stream', () => {
    const first = createFlock(createRng(9), 24, AROUND, NOTHING)
    const second = createFlock(createRng(9), 24, AROUND, NOTHING)
    steps(first, 120)
    steps(second, 120)
    expect(second).toEqual(first)
  })

  it('takes no birds at all', () => {
    const flock = createFlock(createRng(1), 0, AROUND, NOTHING)
    steps(flock, 10)
    expect(flock.positions).toHaveLength(0)
  })

  it('starts every bird in its band round the island, over the top', () => {
    const { positions, home } = createFlock(createRng(3), 40, AROUND, NOTHING)
    expect(home.inner).toBeGreaterThan(0)
    expect(home.low).toBeGreaterThan(AROUND.height)
    for (let bird = 0; bird < 40; bird++) {
      const [x, y, z] = vectorOf(positions, bird)
      const out = Math.hypot(x, z)
      expect(out).toBeGreaterThanOrEqual(home.inner)
      expect(out).toBeLessThanOrEqual(home.outer)
      expect(y).toBeGreaterThanOrEqual(home.low)
      expect(y).toBeLessThanOrEqual(home.high)
    }
  })
})

describe('stepFlock', () => {
  it('keeps every bird between the slowest and fastest it can fly', () => {
    const flock = createFlock(createRng(5), 40, AROUND, NOTHING)
    for (let step = 0; step < 200; step++) {
      stepFlock(flock)
      for (let bird = 0; bird < flock.count; bird++) {
        const speed = Math.hypot(...vectorOf(flock.velocities, bird))
        expect(speed).toBeGreaterThanOrEqual(MIN_SPEED - 1e-4)
        expect(speed).toBeLessThanOrEqual(MAX_SPEED + 1e-4)
      }
    }
  })

  it('pushes birds that are too close apart', () => {
    const flock = flockOf([
      { at: [0, 0, 0], heading: [0, 0, 2] },
      { at: [0.3, 0, 0], heading: [0, 0, 2] },
    ])
    steps(flock, 30)
    const [a, b] = [0, 1].map((bird) => vectorOf(flock.positions, bird))
    expect(b[0] - a[0]).toBeGreaterThan(0.3)
  })

  it('turns a bird toward the way the birds round it are heading', () => {
    const flock = flockOf([
      { at: [0, 0, 0], heading: [2, 0, 0] },
      { at: [1, 0, 1], heading: [0, 0, 2] },
      { at: [-1, 0, 1], heading: [0, 0, 2] },
      { at: [0, 0, 1.5], heading: [0, 0, 2] },
    ])
    steps(flock, 30)
    // it started heading along +x, square to them
    const [x, , z] = vectorOf(flock.velocities, 0)
    const turned = (Math.atan2(z, x) * 180) / Math.PI
    expect(turned).toBeGreaterThan(30)
  })

  it('draws a straggler in toward the others', () => {
    const flock = flockOf([
      { at: [2, 0, 0], heading: [0, 0, 2] },
      { at: [0, 0, 0], heading: [0, 0, 2] },
      { at: [0, 0, 1], heading: [0, 0, 2] },
    ])
    const start = flock.positions[0]
    steps(flock, 30)
    const middle = (flock.positions[3] + flock.positions[6]) / 2
    expect(flock.positions[0] - middle).toBeLessThan(start)
  })
})

describe('keeping the flock round the island', () => {
  it('holds every bird near its band and heights for a long flight', () => {
    for (const seed of [1, 2, 3]) {
      const flock = createFlock(createRng(seed), 40, AROUND, NOTHING)
      const { inner, outer, low, high } = flock.home
      // a minute in, long past where the start could still be holding it
      steps(flock, 60 * 60)
      for (let bird = 0; bird < flock.count; bird++) {
        const [x, y, z] = vectorOf(flock.positions, bird)
        const out = Math.hypot(x, z)
        expect(out, `seed ${seed}`).toBeGreaterThan(inner - 2)
        expect(out, `seed ${seed}`).toBeLessThan(outer + 2)
        expect(y, `seed ${seed}`).toBeGreaterThan(low - 1.5)
        expect(y, `seed ${seed}`).toBeLessThan(high + 1.5)
      }
    }
  })

  it('pulls a bird that has strayed back toward the band', () => {
    const flock = createFlock(createRng(4), 1, AROUND, NOTHING)
    flock.positions.set([AROUND.radius * 3, AROUND.height + 10, 0])
    flock.velocities.set([2, 0, 0])
    const start = Math.hypot(flock.positions[0], flock.positions[2])
    steps(flock, 600)
    const [x, y, z] = vectorOf(flock.positions, 0)
    expect(Math.hypot(x, z)).toBeLessThan(start)
    expect(y).toBeLessThan(AROUND.height + 10)
  })
})

describe('flying round the island', () => {
  it('keeps out of the island and its falls when the flock skims the cliff', () => {
    for (const seed of [0, 2, 3]) {
      const island = generateIsland(seed)
      const waterfalls = buildWaterfalls(island, seed, 1)
      const obstacles = measureObstacles(
        island,
        waterfalls,
        island.rivers.length,
      )
      expect(obstacles.falls.length, `seed ${seed}`).toBe(island.rivers.length)
      const widest = Math.max(...obstacles.reaches)
      // started and kept down round the cliff right outside it, past the
      // ledges and through where the falls come down
      const flock = createFlock(
        createRng(seed),
        24,
        { radius: (widest + 0.5) / 0.8, height: -5 },
        obstacles,
      )
      flock.home = {
        inner: widest + 0.5,
        outer: widest + 2.5,
        low: -4,
        high: 0,
      }
      const intrusions: string[] = []
      for (let step = 0; step < 1200; step++) {
        stepFlock(flock)
        for (let bird = 0; bird < flock.count; bird++) {
          const [x, y, z] = vectorOf(flock.positions, bird)
          const slice = Math.floor((obstacles.top - y) / 0.5)
          const reach = y <= obstacles.top ? (obstacles.reaches[slice] ?? 0) : 0
          if (Math.hypot(x, z) < reach) {
            intrusions.push(`step ${step} bird ${bird} in the island`)
          }
          for (const { middle, halfWidth } of obstacles.falls) {
            for (let point = 0; point < middle.length; point += 3) {
              const gap = Math.hypot(
                x - middle[point],
                y - middle[point + 1],
                z - middle[point + 2],
              )
              if (gap < halfWidth) {
                intrusions.push(`step ${step} bird ${bird} in a fall`)
              }
            }
          }
        }
      }
      expect(intrusions, `seed ${seed}`).toEqual([])
    }
  })
})
