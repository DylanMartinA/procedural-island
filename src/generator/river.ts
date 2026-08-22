import {
  addChannelPoints,
  carveChannel,
  channelReach,
  distance,
  flipFlatTriangles,
  nearestOnPolyline,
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

// shares of the top's peak and of the farthest any top point gets from the rim
export const SOURCE_MIN_HEIGHT = 0.6
export const SOURCE_MIN_INSET = 0.5
// share of the side wall's drop under the top points nearest the rim
const MAX_NOTCH_DEPTH = 0.5
// world units the rim beside an outlet can stick out past it
export const MAX_INLET_DEPTH = 0.25

export type River = {
  // top vertices down the middle of the river, from the source to the rim
  path: number[]
  // top vertices across its flat bed, the middle and both edges
  bed: number[]
  // per path vertex, the lowest ground beside the river before it was cut
  banks: number[]
  // world units across its flat bed
  width: number
  // world units from the middle out to where the banks meet the ground
  reach: number
}

// the top as it was with no river, rebuilt round the channels with any
export function addRivers(
  seed: number,
  params: IslandParams,
  top: TopSurface,
  footprint: Point2[],
  heightAt: HeightField,
  underside: Underside,
): { top: TopSurface; rivers: River[] } {
  if (params.maxRivers === 0) return { top, rivers: [] }
  const rng = createRng(streamSeed(seed, RNG_STREAMS.river))
  const { points, heights, triangles } = top
  const halfWidth = (params.riverWidth * params.footprintRadius) / 2
  const reach = channelReach(halfWidth)
  const spacing = params.footprintRadius * params.topPointSpacing
  let ends = riverEnds(points, footprint, underside, halfWidth, spacing)
  const first = pickRiverSource(points, heights, footprint, rng, ends.blocked)
  if (first === undefined) return { top, rivers: [] }
  // drawn after the first source, so one river is the same at any max
  const count = rng.int(0, params.maxRivers)
  const paths: number[][] = []
  for (let river = 0; river < count; river++) {
    const source =
      river === 0
        ? first
        : pickRiverSource(points, heights, footprint, rng, ends.blocked)
    if (source === undefined) break
    const path = traceDownhill(source, points, heights, triangles, ends)
    if (path === undefined) continue
    paths.push(path)
    // the next keeps off this one's channel and banks, with room to smooth
    const middle = path.map((vertex) => points[vertex])
    const blocked = ends.blocked.map(
      (off, vertex) =>
        off ||
        nearestOnPolyline(points[vertex], middle).distance <
          2 * reach + spacing,
    )
    ends = {
      outlets: ends.outlets.map((outlet, vertex) => outlet && !blocked[vertex]),
      blocked,
    }
  }
  if (paths.length === 0) return { top, rivers: [] }

  const { points: channelPoints, channels } = addChannelPoints(
    points,
    paths,
    footprint,
    halfWidth,
    spacing,
  )
  const uncut = pointHeights(channelPoints, footprint, heightAt)
  const notch = outletDepth(
    footprint,
    underside,
    MIN_OUTLINE_DISTANCE * spacing,
    params.riverDepth,
  )
  const carves = channels.map((channel) =>
    carveChannel(
      uncut,
      channelPoints,
      channel,
      halfWidth,
      params.riverDepth,
      notch,
    ),
  )
  const centerlineEdges = channels.flatMap(({ centerline }) =>
    centerline
      .slice(1)
      .map((vertex, index): [number, number] => [centerline[index], vertex]),
  )
  return {
    top: {
      points: channelPoints,
      heights: uncut.map((_, vertex) =>
        Math.min(...carves.map(({ heights }) => heights[vertex])),
      ),
      triangles: flipFlatTriangles(
        channelPoints,
        topTriangles(channelPoints, footprint, centerlineEdges),
      ),
    },
    rivers: channels.map(({ centerline, crossSections }, river) => ({
      path: centerline,
      bed: [...crossSections.flat(), centerline[centerline.length - 1]],
      banks: carves[river].banks,
      width: 2 * halfWidth,
      reach,
    })),
  }
}

export type RiverEnds = {
  // per top vertex, whether a river can run out over the rim there
  outlets: boolean[]
  // per top vertex, whether rivers have to keep off it
  blocked: boolean[]
}

// the back of an inlet narrower than the river is no outlet, nor beside it
function riverEnds(
  points: Point2[],
  footprint: Point2[],
  underside: Underside,
  halfWidth: number,
  spacing: number,
): RiverEnds {
  const cliff = [...footprint, ...underside.rings.flat()]
  const count = footprint.length
  const inInlet = footprint.map((point, index) => {
    const before = footprint[(index + count - 1) % count]
    const after = footprint[(index + 1) % count]
    const length = distance(before, after)
    const acrossX = (after.x - before.x) / length
    const acrossY = (after.y - before.y) / length
    return cliff.some((other) => {
      const offsetX = other.x - point.x
      const offsetY = other.y - point.y
      const sideways = offsetX * acrossX + offsetY * acrossY
      const ahead = offsetX * acrossY - offsetY * acrossX
      return Math.abs(sideways) <= halfWidth && ahead > MAX_INLET_DEPTH
    })
  })
  // all of them in inlets leaves nowhere else to go
  const inlets = inInlet.every(Boolean)
    ? []
    : footprint.filter((_, index) => inInlet[index])
  const blocked = points.map((point) =>
    inlets.some((inlet) => distance(point, inlet) < spacing),
  )
  return {
    outlets: points.map((_, vertex) => vertex < count && !blocked[vertex]),
    blocked,
  }
}

// held to the share of the drop the side wall's made, or the bed dips under it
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

// a random high, well-in, unblocked top point, or undefined if there's none
export function pickRiverSource(
  points: Point2[],
  heights: number[],
  footprint: Point2[],
  rng: Rng,
  blocked: boolean[],
) {
  const insets = points.map((point) => distanceToOutline(point, footprint))
  const peak = Math.max(...heights)
  const deepest = Math.max(...insets)
  const candidates: number[] = []
  for (let vertex = footprint.length; vertex < points.length; vertex++) {
    if (heights[vertex] < SOURCE_MIN_HEIGHT * peak) continue
    if (insets[vertex] < SOURCE_MIN_INSET * deepest) continue
    if (blocked[vertex]) continue
    candidates.push(vertex)
  }
  if (candidates.length === 0) return undefined
  return candidates[rng.int(0, candidates.length - 1)]
}

// steepest descent with hollows filled. undefined if no outlet is reachable
export function traceDownhill(
  source: number,
  points: Point2[],
  heights: number[],
  triangles: Triangle[],
  ends: RiverEnds,
) {
  const neighbors = vertexNeighbors(points.length, triangles)
  const { spillHeights, outflows } = floodFromRim(heights, neighbors, ends)
  if (spillHeights[source] === Infinity) return undefined
  const path = [source]
  let current = source
  while (!ends.outlets[current]) {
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

// priority flood. blocked vertices never get reached, so nothing drains through
function floodFromRim(
  heights: number[],
  neighbors: Set<number>[],
  { outlets, blocked }: RiverEnds,
) {
  const spillHeights = heights.map(() => Infinity)
  const outflows = heights.map(() => -1)
  const queue = createMinQueue()
  outlets.forEach((outlet, vertex) => {
    if (!outlet) return
    spillHeights[vertex] = heights[vertex]
    queue.push(vertex, heights[vertex])
  })
  while (!queue.isEmpty()) {
    const vertex = queue.pop()
    for (const neighbor of neighbors[vertex]) {
      if (spillHeights[neighbor] !== Infinity) continue
      if (blocked[neighbor]) continue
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
