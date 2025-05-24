import { describe, expect, it } from 'vitest'
import { createRng } from '../random'
import { generateTree } from '../tree'
import { validateMesh } from '../validate'

function bounds(positions: Float32Array) {
  let bottom = Infinity
  let top = -Infinity
  let reach = 0
  for (let vertex = 0; vertex < positions.length; vertex += 3) {
    const [x, y, z] = positions.subarray(vertex, vertex + 3)
    bottom = Math.min(bottom, y)
    top = Math.max(top, y)
    reach = Math.max(reach, Math.hypot(x, z))
  }
  return { bottom, top, reach }
}

describe('generateTree', () => {
  it('gives closed meshes facing out', () => {
    for (let seed = 0; seed < 100; seed++) {
      expect(validateMesh(generateTree(createRng(seed)))).toEqual([])
    }
  })

  it('stands on y = 0 and stays inside the size it promises', () => {
    for (let seed = 0; seed < 100; seed++) {
      const { bottom, top, reach } = bounds(
        generateTree(createRng(seed)).positions,
      )
      expect(bottom).toBe(0)
      expect(top).toBeGreaterThan(1)
      expect(top).toBeLessThan(1.4)
      // under half the placement spacing, so neighbors don't touch
      expect(reach).toBeLessThan(0.5)
    }
  })

  it('gives every face a color', () => {
    const tree = generateTree(createRng(1))
    expect(tree.faceColors).toHaveLength(tree.indices.length)
    for (const channel of tree.faceColors) {
      expect(channel).toBeGreaterThanOrEqual(0)
      expect(channel).toBeLessThanOrEqual(1)
    }
  })

  it('gives the same tree for the same seed and a different one otherwise', () => {
    const first = generateTree(createRng(42))
    expect(generateTree(createRng(42))).toEqual(first)
    expect(generateTree(createRng(43)).positions).not.toEqual(first.positions)
  })
})
