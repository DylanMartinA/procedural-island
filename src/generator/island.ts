import { faceColors } from './colors'
import { generateFootprint } from './footprint'
import { buildIslandMesh, type MeshArrays } from './mesh'
import { computeVertexNormals } from './normals'
import { clampParams, DEFAULT_PARAMS, type IslandParams } from './params'
import { createRng } from './random'
import { addRivers, type River } from './river'
import { describeTerrain, type TerrainMetadata } from './terrain'
import { topPoints, topTriangles } from './topPoints'
import { createHeightField, pointHeights } from './topSurface'
import { buildUnderside } from './underside'

export type IslandMesh = MeshArrays & {
  // srgb from 0 to 1, three per triangle in index order. see palette.ts
  faceColors: Float32Array
  terrain: TerrainMetadata
  rivers: River[]
}

export function generateIsland(
  seed: number,
  params: IslandParams = DEFAULT_PARAMS,
): IslandMesh {
  const settings = clampParams(params)
  // one rng shared down the steps, so their order is part of the output
  const rng = createRng(seed)
  const footprint = generateFootprint(rng, settings)
  const heightAt = createHeightField(rng, settings)
  const underside = buildUnderside(footprint, rng, settings)
  // the jitter draws come after everything else, so the top points didn't
  // move the footprint or the underside for any seed
  const points = topPoints(footprint, rng, settings)
  const { top, rivers } = addRivers(
    seed,
    settings,
    {
      points,
      heights: pointHeights(points, footprint, heightAt),
      triangles: topTriangles(points, footprint),
    },
    footprint,
    heightAt,
    underside,
  )
  const { positions, indices } = buildIslandMesh(top, underside)
  const normals = computeVertexNormals(positions, indices)
  return {
    positions,
    normals,
    indices,
    faceColors: faceColors(
      positions,
      indices,
      top.triangles.length,
      underside.strataStarts,
      new Set(rivers.flatMap((river) => river.bed)),
    ),
    terrain: describeTerrain(
      positions,
      indices,
      top.points,
      top.triangles.length,
      footprint,
    ),
    rivers,
  }
}
