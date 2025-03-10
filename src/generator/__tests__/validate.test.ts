import { describe, expect, it } from 'vitest'
import { validateMesh } from '../validate'

// the smallest closed mesh there is, every face wound to point outward
const TETRAHEDRON_POSITIONS = [0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1]
const TETRAHEDRON_INDICES = [0, 2, 1, 0, 1, 3, 0, 3, 2, 1, 2, 3]

function buildMesh(positions: number[], indices: number[]) {
  return {
    positions: new Float32Array(positions),
    normals: new Float32Array(positions.length),
    indices: new Uint32Array(indices),
  }
}

describe('validateMesh', () => {
  it('passes a closed outward-facing tetrahedron', () => {
    const mesh = buildMesh(TETRAHEDRON_POSITIONS, TETRAHEDRON_INDICES)
    expect(validateMesh(mesh)).toEqual([])
  })

  it('flags a triangle that repeats a vertex', () => {
    const indices = [...TETRAHEDRON_INDICES, 1, 1, 2]
    const mesh = buildMesh(TETRAHEDRON_POSITIONS, indices)
    expect(validateMesh(mesh)).toContain('triangle 4 repeats a vertex')
  })

  it('flags a triangle with no area', () => {
    // vertex 3 moved onto the line through 0 and 1, flattening triangle 1
    const positions = [0, 0, 0, 1, 0, 0, 0, 1, 0, 2, 0, 0]
    const mesh = buildMesh(positions, TETRAHEDRON_INDICES)
    expect(validateMesh(mesh)).toContainEqual(
      expect.stringMatching(/^triangle 1 has near-zero area/),
    )
  })
})
