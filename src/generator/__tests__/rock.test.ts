import { describe, expect, it } from 'vitest'
import { createRng } from '../random'
import { generateRock } from '../rock'
import { validateMesh } from '../validate'

describe('generateRock', () => {
  it('gives closed meshes facing out', () => {
    for (let seed = 0; seed < 100; seed++) {
      expect(validateMesh(generateRock(createRng(seed)))).toEqual([])
    }
  })

  it('sits on a flat base at y = 0', () => {
    for (let seed = 0; seed < 100; seed++) {
      const { positions } = generateRock(createRng(seed))
      let bottom = Infinity
      let top = -Infinity
      let reach = 0
      for (let vertex = 0; vertex < positions.length; vertex += 3) {
        const [x, y, z] = positions.subarray(vertex, vertex + 3)
        bottom = Math.min(bottom, y)
        top = Math.max(top, y)
        reach = Math.max(reach, Math.hypot(x, z))
      }
      expect(bottom).toBe(0)
      expect(top).toBeGreaterThan(0.1)
      expect(top).toBeLessThan(0.4)
      expect(reach).toBeLessThan(0.5)
    }
  })

  it('gives every face a color', () => {
    const rock = generateRock(createRng(1))
    expect(rock.faceColors).toHaveLength(rock.indices.length)
    for (const channel of rock.faceColors) {
      expect(channel).toBeGreaterThanOrEqual(0)
      expect(channel).toBeLessThanOrEqual(1)
    }
  })

  it('gives the same rock for the same seed and a different one otherwise', () => {
    const first = generateRock(createRng(42))
    expect(generateRock(createRng(42))).toEqual(first)
    expect(generateRock(createRng(43)).positions).not.toEqual(first.positions)
  })
})
