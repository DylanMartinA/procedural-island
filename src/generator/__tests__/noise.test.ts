import { describe, expect, it } from 'vitest'
import { createNoise2D } from '../noise'
import { createRng } from '../random'

// a 7x7 spread over negative and positive coords. the offsets keep points off
// lattice corners, where noise is 0 for every seed
const SAMPLE_POINTS = Array.from({ length: 49 }, (_, index) => [
  ((index % 7) - 3) * 7.31 + 0.13,
  (Math.floor(index / 7) - 3) * 5.17 + 0.29,
])

function sampleNoise(seed: number) {
  const noise = createNoise2D(createRng(seed))
  return SAMPLE_POINTS.map(([x, y]) => noise(x, y))
}

describe('createNoise2D', () => {
  it('gives the same values for the same seed', () => {
    expect(sampleNoise(7)).toEqual(sampleNoise(7))
  })

  it('matches pinned values for seed 42', () => {
    const noise = createNoise2D(createRng(42))
    expect(noise(0.3, 0.7)).toBe(0.11870595738812163)
    expect(noise(-4.2, 9.1)).toBe(-0.0377045208550107)
    expect(noise(12.75, -3.4)).toBe(-0.07125380697306714)
  })

  it('differs between seeds', () => {
    const base = sampleNoise(1)
    for (const seed of [2, 3, 1000]) {
      const other = sampleNoise(seed)
      const differing = other.filter((value, index) => value !== base[index])
      // not all of them, two seeds can pick the same corner gradients by chance
      expect(differing.length).toBeGreaterThan(SAMPLE_POINTS.length * 0.9)
    }
  })

  it('does not share state between instances', () => {
    const first = createNoise2D(createRng(1))
    const before = SAMPLE_POINTS.map(([x, y]) => first(x, y))
    const second = createNoise2D(createRng(2))
    SAMPLE_POINTS.forEach(([x, y]) => second(x, y))
    expect(SAMPLE_POINTS.map(([x, y]) => first(x, y))).toEqual(before)
  })

  it('stays within [-1, 1] and uses most of that range', () => {
    const noise = createNoise2D(createRng(3))
    const coords = createRng(4)
    let min = Infinity
    let max = -Infinity
    for (let i = 0; i < 200000; i++) {
      const value = noise(coords.range(-1000, 1000), coords.range(-1000, 1000))
      min = Math.min(min, value)
      max = Math.max(max, value)
    }
    expect(min).toBeGreaterThanOrEqual(-1)
    expect(max).toBeLessThanOrEqual(1)
    expect(min).toBeLessThan(-0.9)
    expect(max).toBeGreaterThan(0.9)
  })
})
