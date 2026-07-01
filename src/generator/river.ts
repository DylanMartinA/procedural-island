import {
  addChannelPoints,
  carveChannel,
  channelReach,
  distance,
  flipFlatTriangles,
} from './channel'
import type { Point2 } from './footprint'
import type { TopSurface } from './mesh'
import { createMinQueue } from './minQueue'
import type { IslandParams } from './params'
import { createRng, RNG_STREAMS, streamSeed, type Rng } from './random'
import { distanceToOutline } from './terrain'
import { MIN_OUTLINE_DISTANCE, topTriangles } from './topPoints'
import { pointHeights, type HeightField } from './topSurface'
import type { Triangle } from './triangulate'
import type { Underside } from './underside'

// shares of the top's highest point and of the farthest any top point gets
// from the rim
export const SOURCE_MIN_HEIGHT = 0.6
export const SOURCE_MIN_INSET = 0.5
// as a share of how far the side wall has dropped under the closest top
// points to the rim, see outletDepth
const MAX_NOTCH_DEPTH = 0.5

export type River = {
  // top vertices down the middle of the river, from the source to the rim
  path: number[]
  // top vertices across its flat bed, the middle and both edges
  bed: number[]
  // one per path vertex, the lowest ground beside the river there before it
  // was cut, out to where its banks meet the ground. the rim's 0 at the end
  banks: number[]
  // world units across its flat bed
  width: number
  // world units out either side of the middle to where the banks meet the
  // ground
  reach: number
}

// seed is the island's. the top comes back as it was with no river, and
// rebuilt round the channel with one
export function addRivers(
  seed: number,
  params: IslandParams,
  top: TopSurface,
  footprint: Point2[],
  heightAt: HeightField,
  underside: Underside,
): { top: TopSurface; rivers: River[] } {
  if (params.riverCount === 0) return { top, rivers: [] }
  const rng = createRng(streamSeed(seed, RNG_STREAMS.river))
  const { points, heights, triangles } = top
  const source = pickRiverSource(points, heights, footprint, rng)
  if (source === undefined) return { top, rivers: [] }
  const path = traceDownhill(
    source,
    points,
    heights,
    triangles,
    footprint.length,
  )
  const halfWidth = (params.riverWidth * params.footprintRadius) / 2
  const spacing = params.footprintRadius * params.topPointSpacing
  const channel = addChannelPoints(points, path, footprint, halfWidth, spacing)
  const { centerline } = channel
  const centerlineEdges = centerline
    .slice(1)
    .map((vertex, index): [number, number] => [centerline[index], vertex])
  const carved = carveChannel(
    pointHeights(channel.points, footprint, heightAt),
    channel,
    halfWidth,
    params.riverDepth,
    outletDepth(
      footprint,
      underside,
      MIN_OUTLINE_DISTANCE * spacing,
      params.riverDepth,
    ),
  )
  return {
    top: {
      points: channel.points,
      heights: carved.heights,
      triangles: flipFlatTriangles(
        channel.points,
        topTriangles(channel.points, footprint, centerlineEdges),
      ),
    },
    rivers: [
      {
        path: centerline,
        bed: [
          ...channel.crossSections.flat(),
          centerline[centerline.length - 1],
        ],
        banks: carved.banks,
        width: 2 * halfWidth,
        reach: channelReach(halfWidth),
      },
    ],
  }
}

// the side wall slopes from the rim down to the first ring, and nothing on
// the top but the rim gets closer to the outline than clearance. with the
// ring far in, a notch at full depth would leave the bed near the rim under
// the wall, so it's held to the share of the drop the wall has made by then
function outletDepth(
  footprint: Point2[],
  underside: Underside,
  clearance: number,
  riverDepth: number,
) {
  const firstRing = underside.rings[0]
  let inset = 0
  footprint.forEach((point, index) => {
    inset = Math.max(inset, length(point) - length(firstRing[index]))
  })
  const wallDrop = underside.depths[0] * Math.min(clearance / inset, 1)
  return Math.min(riverDepth, MAX_NOTCH_DEPTH * wallDrop)
}

function length(point: Point2) {
  return Math.sqrt(point.x * point.x + point.y * point.y)
}

// a top point picked at random from the ones high up and well in from the
// rim, or undefined when none are both
export function pickRiverSource(
  points: Point2[],
  heights: number[],
  footprint: Point2[],
  rng: Rng,
) {
  const insets = points.map((point) => distanceToOutline(point, footprint))
  const peak = Math.max(...heights)
  const deepest = Math.max(...insets)
  const candidates: number[] = []
  for (let vertex = footprint.length; vertex < points.length; vertex++) {
    if (heights[vertex] < SOURCE_MIN_HEIGHT * peak) continue
    if (insets[vertex] < SOURCE_MIN_INSET * deepest) continue
    candidates.push(vertex)
  }
  if (candidates.length === 0) return undefined
  return candidates[rng.int(0, candidates.length - 1)]
}

// steepest descent over the heights with every hollow filled to where it
// spills over. on a filled hollow's flat top it follows the flood back out to
// the spill point
export function traceDownhill(
  source: number,
  points: Point2[],
  heights: number[],
  triangles: Triangle[],
  rimVertexCount: number,
) {
  const neighbors = vertexNeighbors(points.length, triangles)
  const { spillHeights, outflows } = floodFromRim(
    heights,
    neighbors,
    rimVertexCount,
  )
  const path = [source]
  let current = source
  while (current >= rimVertexCount) {
    let next = outflows[current]
    let steepest = 0
    for (const neighbor of neighbors[current]) {
      const drop = spillHeights[current] - spillHeights[neighbor]
      const slope = drop / distance(points[current], points[neighbor])
      if (slope <= steepest) continue
      next = neighbor
      steepest = slope
    }
    path.push(next)
    current = next
  }
  return path
}

// priority flood. each vertex gets the lowest level it can drain to the rim
// at, and the neighbor it drains through. every step along the outflows goes
// to a vertex reached earlier, so they all lead to the rim
function floodFromRim(
  heights: number[],
  neighbors: Set<number>[],
  rimVertexCount: number,
) {
  const spillHeights = heights.map(() => Infinity)
  const outflows = heights.map(() => -1)
  const queue = createMinQueue()
  for (let vertex = 0; vertex < rimVertexCount; vertex++) {
    spillHeights[vertex] = heights[vertex]
    queue.push(vertex, heights[vertex])
  }
  while (!queue.isEmpty()) {
    const vertex = queue.pop()
    for (const neighbor of neighbors[vertex]) {
      if (spillHeights[neighbor] !== Infinity) continue
      spillHeights[neighbor] = Math.max(heights[neighbor], spillHeights[vertex])
      outflows[neighbor] = vertex
      queue.push(neighbor, spillHeights[neighbor])
    }
  }
  return { spillHeights, outflows }
}

function vertexNeighbors(vertexCount: number, triangles: Triangle[]) {
  const neighbors = Array.from({ length: vertexCount }, () => new Set<number>())
  for (const [a, b, c] of triangles) {
    neighbors[a].add(b).add(c)
    neighbors[b].add(c).add(a)
    neighbors[c].add(a).add(b)
  }
  return neighbors
}
