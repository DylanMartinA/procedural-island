import { describe, expect, it } from 'vitest'
import { createRng } from '../../generator/random'
import {
  createFlock,
  MAX_SPEED,
  MIN_SPEED,
  stepFlock,
  type Flock,
} from '../flock'

const AROUND = { radius: 6, height: 1.5 }

// birds at the given spots, flying the given ways
function flockOf(birds: { at: number[]; heading: number[] }[]): Flock {
  return {
    count: birds.length,
    positions: new Float32Array(birds.flatMap(({ at }) => at)),
    velocities: new Float32Array(birds.flatMap(({ heading }) => heading)),
    phases: new Float32Array(birds.length),
    steering: new Float32Array(birds.length * 3),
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
    const first = createFlock(createRng(9), 24, AROUND)
    const second = createFlock(createRng(9), 24, AROUND)
    steps(first, 120)
    steps(second, 120)
    expect(second).toEqual(first)
  })

  it('starts every bird round the island and over its top', () => {
    const { positions } = createFlock(createRng(3), 40, AROUND)
    for (let bird = 0; bird < 40; bird++) {
      const [x, y, z] = vectorOf(positions, bird)
      expect(Math.hypot(x, z)).toBeGreaterThanOrEqual(AROUND.radius * 0.9)
      expect(y).toBeGreaterThan(AROUND.height)
    }
  })
})

describe('stepFlock', () => {
  it('keeps every bird between the slowest and fastest it can fly', () => {
    const flock = createFlock(createRng(5), 40, AROUND)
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
