import { describe, expect, it } from 'vitest'
import { hashMesh } from '../hash'
import { generateIsland } from '../island'

function tetrahedron() {
  return {
    positions: new Float32Array([0, 0, 0, 1.5, 0, 0, 0, 1.25, 0, 0, -0.5, 1]),
    normals: new Float32Array(12),
    indices: new Uint32Array([0, 2, 1, 0, 1, 3, 0, 3, 2, 1, 2, 3]),
    faceColors: new Float32Array([
      0.2, 0.4, 0.6, 0.8, 0.1, 0.3, 0.5, 0.7, 0.9, 0.25, 0.5, 0.75,
    ]),
  }
}

describe('hashMesh', () => {
  it('matches the value a port has to reproduce', () => {
    expect(hashMesh(tetrahedron())).toBe('29530b58')
  })

  it('gives the same island the same hash', () => {
    expect(hashMesh(generateIsland(42))).toBe(hashMesh(generateIsland(42)))
  })

  it('tells neighboring seeds apart', () => {
    const hashes = new Set<string>()
    for (let seed = 0; seed < 20; seed++) {
      hashes.add(hashMesh(generateIsland(seed)))
    }
    expect(hashes.size).toBe(20)
  })

  it('ignores differences under the rounding', () => {
    const nudged = tetrahedron()
    nudged.positions[3] += 0.00001
    nudged.positions[10] -= 0.00001
    nudged.faceColors[0] += 0.00001
    expect(hashMesh(nudged)).toBe(hashMesh(tetrahedron()))
  })

  it('changes with any index, position or color', () => {
    const original = hashMesh(tetrahedron())
    const moved = tetrahedron()
    moved.positions[3] += 0.0002
    const recolored = tetrahedron()
    recolored.faceColors[11] -= 0.0002
    const rewound = tetrahedron()
    rewound.indices.set([0, 1, 2], 0)
    for (const changed of [moved, recolored, rewound]) {
      expect(hashMesh(changed)).not.toBe(original)
    }
  })

  it('rounds halves up, negative ones included', () => {
    // -1/32 is exactly -312.5 steps. dart's round would take it away from zero
    // to -313 instead
    const half = tetrahedron()
    half.positions[10] = -0.03125
    const nearby = tetrahedron()
    nearby.positions[10] = -0.0312
    expect(hashMesh(half)).toBe(hashMesh(nearby))
  })
})
