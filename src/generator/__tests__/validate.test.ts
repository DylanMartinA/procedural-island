import { describe, expect, it } from 'vitest'
import { generateFootprint } from '../footprint'
import { buildIslandMesh } from '../mesh'
import { createRng } from '../random'
import { buildRingLayout, topSurfaceHeights } from '../topSurface'
import { buildUnderside } from '../underside'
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

// same settings as the viewer
function buildIsland(seed: number) {
  const rng = createRng(seed)
  const footprint = generateFootprint(rng, 6, 0.35, 64)
  const layout = buildRingLayout(footprint, 16)
  const heights = topSurfaceHeights(layout, rng)
  const underside = buildUnderside(footprint, 8, rng)
  return buildIslandMesh(layout, heights, underside)
}

describe('validateMesh', () => {
  it('passes a closed outward-facing tetrahedron', () => {
    const mesh = buildMesh(TETRAHEDRON_POSITIONS, TETRAHEDRON_INDICES)
    expect(validateMesh(mesh)).toEqual([])
  })

  it('flags non-finite positions and normals', () => {
    const mesh = buildMesh(TETRAHEDRON_POSITIONS, TETRAHEDRON_INDICES)
    mesh.positions[6] = NaN
    mesh.normals[4] = Infinity
    const problems = validateMesh(mesh)
    expect(problems).toContain('vertex 2 has a non-finite position (NaN, 1, 0)')
    expect(problems).toContain(
      'vertex 1 has a non-finite normal (0, Infinity, 0)',
    )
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

  it('flags edges left open by a missing face', () => {
    const mesh = buildMesh(TETRAHEDRON_POSITIONS, TETRAHEDRON_INDICES.slice(3))
    const problems = validateMesh(mesh)
    expect(problems).toContain('edge 0-1 is open')
    expect(problems).toContain('edge 0-2 is open')
    expect(problems).toContain('edge 1-2 is open')
  })

  it('flags an edge shared by more than two triangles', () => {
    // a fifth vertex with a fin hanging off edge 0-1
    const positions = [...TETRAHEDRON_POSITIONS, 0.5, -1, 0]
    const indices = [...TETRAHEDRON_INDICES, 0, 1, 4]
    const problems = validateMesh(buildMesh(positions, indices))
    expect(problems).toContain('edge 0-1 is shared by 3 triangles')
  })

  it('flags edges where a flipped face meets its neighbors', () => {
    const indices = [...TETRAHEDRON_INDICES.slice(0, 9), 1, 3, 2]
    const problems = validateMesh(buildMesh(TETRAHEDRON_POSITIONS, indices))
    for (const edge of ['1-2', '1-3', '2-3']) {
      expect(problems).toContain(
        `edge ${edge} runs the same way in both its triangles`,
      )
    }
  })

  it('flags a mesh turned inside out', () => {
    // consistent winding all the way round, just pointing in
    const indices = [...TETRAHEDRON_INDICES].reverse()
    const problems = validateMesh(buildMesh(TETRAHEDRON_POSITIONS, indices))
    expect(problems).toEqual([
      expect.stringMatching(/^signed volume is -0\.166/),
    ])
  })
})

describe('generated islands', () => {
  it('pass validation across 300 seeds', () => {
    for (let seed = 0; seed < 300; seed++) {
      expect(validateMesh(buildIsland(seed)), `seed ${seed}`).toEqual([])
    }
  })
})
