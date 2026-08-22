import type { Point2 } from './footprint'
import { computeVertexNormals } from './normals'

// kept apart from the mesh arrays so a renderer can ignore it
export type TerrainMetadata = {
  // the top's vertices and triangles come first, the rim's vertices first
  topVertexCount: number
  topTriangleCount: number
  rimVertexCount: number
  // one value per top vertex. heights are y, with the rim at 0
  heights: Float32Array
  // degrees from level, 0 on flat ground
  slopes: Float32Array
  // straight across the footprint to the outline, so 0 along the rim
  edgeDistances: Float32Array
}

// points are the top's, outline first, in footprint space
export function describeTerrain(
  positions: Float32Array,
  indices: Uint32Array,
  points: Point2[],
  topTriangleCount: number,
  footprint: Point2[],
): TerrainMetadata {
  const topVertexCount = points.length
  // top faces only, so the rim gets the ground's slope rather than the cliff's
  const normals = computeVertexNormals(
    positions.subarray(0, topVertexCount * 3),
    indices.subarray(0, topTriangleCount * 3),
  )
  const heights = new Float32Array(topVertexCount)
  const slopes = new Float32Array(topVertexCount)
  const edgeDistances = new Float32Array(topVertexCount)
  for (let vertex = 0; vertex < topVertexCount; vertex++) {
    heights[vertex] = positions[vertex * 3 + 1]
    slopes[vertex] = (Math.acos(normals[vertex * 3 + 1]) * 180) / Math.PI
    edgeDistances[vertex] = distanceToOutline(points[vertex], footprint)
  }
  return {
    topVertexCount,
    topTriangleCount,
    rimVertexCount: footprint.length,
    heights,
    slopes,
    edgeDistances,
  }
}

// every edge, since the nearest point can be off beside a long edge's middle
export function distanceToOutline(point: Point2, outline: Point2[]) {
  let nearestSquared = Infinity
  outline.forEach((start, index) => {
    const end = outline[(index + 1) % outline.length]
    const edgeX = end.x - start.x
    const edgeY = end.y - start.y
    // nearest spot on the edge, as a fraction of the way from start to end
    const along = Math.min(
      Math.max(
        ((point.x - start.x) * edgeX + (point.y - start.y) * edgeY) /
          (edgeX * edgeX + edgeY * edgeY),
        0,
      ),
      1,
    )
    const offsetX = start.x + along * edgeX - point.x
    const offsetY = start.y + along * edgeY - point.y
    nearestSquared = Math.min(
      nearestSquared,
      offsetX * offsetX + offsetY * offsetY,
    )
  })
  return Math.sqrt(nearestSquared)
}
