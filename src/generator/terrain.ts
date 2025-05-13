import { computeVertexNormals } from './normals'

// what's needed to decide where things can go on the top, kept apart from
// the mesh arrays so a renderer can ignore it
export type TerrainMetadata = {
  // vertices 0 to topVertexCount - 1 are the top surface, and the first
  // topTriangleCount triangles in indices are its faces
  topVertexCount: number
  topTriangleCount: number
  // one value per top vertex. heights are y, with the rim at 0
  heights: Float32Array
  // degrees from level, 0 on flat ground
  slopes: Float32Array
}

export function describeTerrain(
  positions: Float32Array,
  indices: Uint32Array,
  topVertexCount: number,
  topTriangleCount: number,
): TerrainMetadata {
  // the top's faces only use top vertices, so they get normals of their own.
  // leaving the sides out gives the rim the slope of the ground running up to
  // it instead of a blend with the cliff below
  const normals = computeVertexNormals(
    positions.subarray(0, topVertexCount * 3),
    indices.subarray(0, topTriangleCount * 3),
  )
  const heights = new Float32Array(topVertexCount)
  const slopes = new Float32Array(topVertexCount)
  for (let vertex = 0; vertex < topVertexCount; vertex++) {
    heights[vertex] = positions[vertex * 3 + 1]
    slopes[vertex] = (Math.acos(normals[vertex * 3 + 1]) * 180) / Math.PI
  }
  return { topVertexCount, topTriangleCount, heights, slopes }
}
