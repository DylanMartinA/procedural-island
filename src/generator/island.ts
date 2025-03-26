import { generateFootprint } from './footprint'
import { buildIslandMesh, computeVertexNormals, type MeshArrays } from './mesh'
import { clampParams, DEFAULT_PARAMS, type IslandParams } from './params'
import { createRng } from './random'
import { buildRingLayout, topSurfaceHeights } from './topSurface'
import { buildUnderside } from './underside'

export function generateIsland(
  seed: number,
  params: IslandParams = DEFAULT_PARAMS,
): MeshArrays {
  const settings = clampParams(params)
  // one rng shared down the steps, so their order is part of the output
  const rng = createRng(seed)
  const footprint = generateFootprint(rng, settings)
  const layout = buildRingLayout(footprint, settings.topRingCount)
  const heights = topSurfaceHeights(layout, rng, settings)
  const underside = buildUnderside(footprint, rng, settings)
  const { positions, indices } = buildIslandMesh(layout, heights, underside)
  const normals = computeVertexNormals(positions, indices)
  return { positions, normals, indices }
}
