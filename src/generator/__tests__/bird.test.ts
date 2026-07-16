import { describe, expect, it } from 'vitest'
import { generateBird } from '../bird'
import { createRng } from '../random'
import { validateMesh } from '../validate'

describe('generateBird', () => {
  it('gives closed meshes facing out', () => {
    for (let seed = 0; seed < 100; seed++) {
      expect(validateMesh(generateBird(createRng(seed)))).toEqual([])
    }
  })

  it('spreads its wings along x, beak toward +z, round the origin', () => {
    for (let seed = 0; seed < 100; seed++) {
      const { positions } = generateBird(createRng(seed))
      const corners: number[][] = []
      for (let vertex = 0; vertex < positions.length; vertex += 3) {
        corners.push([...positions.subarray(vertex, vertex + 3)])
      }
      const furthest = (axis: number, sign: number) =>
        corners.reduce((best, corner) =>
          sign * corner[axis] > sign * best[axis] ? corner : best,
        )
      const beak = furthest(2, 1)
      const [left, right] = [furthest(0, -1), furthest(0, 1)]
      const span = right[0] - left[0]
      expect(beak[0]).toBe(0)
      expect(span).toBeGreaterThanOrEqual(0.6)
      expect(span).toBeLessThanOrEqual(0.8)
      expect(right[0]).toBeCloseTo(-left[0], 6)
      expect(right[2]).toBeLessThan(beak[2])
      const heights = corners.map((corner) => corner[1])
      expect(Math.max(...heights) - Math.min(...heights)).toBeLessThan(0.1)
    }
  })

  it('gives every face a color', () => {
    const bird = generateBird(createRng(1))
    expect(bird.faceColors).toHaveLength(bird.indices.length)
    for (const channel of bird.faceColors) {
      expect(channel).toBeGreaterThanOrEqual(0)
      expect(channel).toBeLessThanOrEqual(1)
    }
  })

  it('gives the same bird for the same seed and a different one otherwise', () => {
    const first = generateBird(createRng(42))
    expect(generateBird(createRng(42))).toEqual(first)
    expect(generateBird(createRng(43)).positions).not.toEqual(first.positions)
  })
})
