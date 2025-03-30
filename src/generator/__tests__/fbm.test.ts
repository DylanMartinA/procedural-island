import { describe, expect, it } from 'vitest'
import { createFbm } from '../fbm'
import { createNoise2D } from '../noise'
import { createRng } from '../random'

const POINTS = [
  [0.3, 0.7],
  [-4.2, 9.1],
  [12.75, -3.4],
]

describe('createFbm', () => {
  it('is just the noise with a single octave', () => {
    const noise = createNoise2D(createRng(42))
    const fbm = createFbm(noise, {
      octaves: 1,
      persistence: 0.5,
      lacunarity: 2,
    })
    for (const [x, y] of POINTS) expect(fbm(x, y)).toBe(noise(x, y))
  })

  it('scales each octave by persistence and lacunarity', () => {
    const noise = createNoise2D(createRng(42))
    const fbm = createFbm(noise, {
      octaves: 3,
      persistence: 0.4,
      lacunarity: 3,
    })
    for (const [x, y] of POINTS) {
      const layered =
        noise(x, y) + 0.4 * noise(3 * x, 3 * y) + 0.16 * noise(9 * x, 9 * y)
      expect(fbm(x, y)).toBeCloseTo(layered / 1.56, 12)
    }
  })

  it('stays within [-1, 1]', () => {
    const noise = createNoise2D(createRng(3))
    const coords = createRng(4)
    for (const persistence of [0.25, 0.5, 1]) {
      const fbm = createFbm(noise, { octaves: 6, persistence, lacunarity: 2 })
      let largest = 0
      for (let i = 0; i < 50000; i++) {
        const value = fbm(coords.range(-1000, 1000), coords.range(-1000, 1000))
        largest = Math.max(largest, Math.abs(value))
      }
      expect(largest, `persistence ${persistence}`).toBeLessThanOrEqual(1)
    }
  })
})
