import type { Point2 } from './footprint'
import type { TopSurface } from './mesh'
import { createRng, RNG_STREAMS, streamSeed, type Rng } from './random'
import { distanceToOutline } from './terrain'
import type { Triangle } from './triangulate'

// shares of the top's highest point and of the farthest any top point gets
// from the rim
const SOURCE_MIN_HEIGHT = 0.6
const SOURCE_MIN_INSET = 0.5

export type River = {
  // top vertices from the source downhill, see traceDownhill
  path: number[]
}

// seed is the island's
export function planRivers(
  seed: number,
  riverCount: number,
  top: TopSurface,
  footprint: Point2[],
): River[] {
  if (riverCount === 0) return []
  const rng = createRng(streamSeed(seed, RNG_STREAMS.river))
  const { points, heights, triangles } = top
  const source = pickRiverSource(points, heights, footprint, rng)
  if (source === undefined) return []
  const path = traceDownhill(
    source,
    points,
    heights,
    triangles,
    footprint.length,
  )
  return [{ path }]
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

// each step goes to the neighbor the ground drops away to fastest. stops on
// the rim, or on a vertex with no neighbor lower than it
export function traceDownhill(
  source: number,
  points: Point2[],
  heights: number[],
  triangles: Triangle[],
  rimVertexCount: number,
) {
  const neighbors = vertexNeighbors(points.length, triangles)
  const path = [source]
  let current = source
  while (current >= rimVertexCount) {
    let next = -1
    let steepest = 0
    for (const neighbor of neighbors[current]) {
      const drop = heights[current] - heights[neighbor]
      const slope = drop / distance(points[current], points[neighbor])
      if (slope <= steepest) continue
      next = neighbor
      steepest = slope
    }
    if (next === -1) break
    path.push(next)
    current = next
  }
  return path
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

function distance(a: Point2, b: Point2) {
  const offsetX = a.x - b.x
  const offsetY = a.y - b.y
  return Math.sqrt(offsetX * offsetX + offsetY * offsetY)
}
