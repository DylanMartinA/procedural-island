import { generateFootprint } from './footprint'
import { buildIslandMesh, computeVertexNormals, type MeshArrays } from './mesh'
import { createRng } from './random'
import { buildRingLayout, topSurfaceHeights } from './topSurface'
import { buildUnderside } from './underside'

const FOOTPRINT_RADIUS = 6
const FOOTPRINT_IRREGULARITY = 0.35
const FOOTPRINT_POINTS = 64
const RING_COUNT = 16
const UNDERSIDE_RING_COUNT = 8

export function generateIsland(seed: number): MeshArrays {
  // one rng shared down the steps, so their order is part of the output
  const rng = createRng(seed)
  const footprint = generateFootprint(
    rng,
    FOOTPRINT_RADIUS,
    FOOTPRINT_IRREGULARITY,
    FOOTPRINT_POINTS,
  )
  const layout = buildRingLayout(footprint, RING_COUNT)
  const heights = topSurfaceHeights(layout, rng)
  const underside = buildUnderside(footprint, UNDERSIDE_RING_COUNT, rng)
  const { positions, indices } = buildIslandMesh(layout, heights, underside)
  const normals = computeVertexNormals(positions, indices)
  return { positions, normals, indices }
}
