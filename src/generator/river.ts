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

// shares of the top's highest point and of the farthest any top point gets
// from the rim
export const SOURCE_MIN_HEIGHT = 0.6
export const SOURCE_MIN_INSET = 0.5
// as a share of how far the side wall has dropped under the closest top
// points to the rim, see outletDepth
const MAX_NOTCH_DEPTH = 0.5
// world units the rim either side of an outlet can stick out past it, within
// the river's width
export const MAX_INLET_DEPTH = 0.25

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
// rebuilt round the channels with any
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
  const first = pickRiverSource(points, heights, footprint, rng)
  if (first === undefined) return { top, rivers: [] }
  // drawn after the first source, so an island that gets one river gets the
  // one it would have had before there could be more
  const count = rng.int(0, params.maxRivers)
  const halfWidth = (params.riverWidth * params.footprintRadius) / 2
  const reach = channelReach(halfWidth)
  const spacing = params.footprintRadius * params.topPointSpacing
  const ends = riverEnds(points, footprint, underside, halfWidth, spacing)
  const paths: number[][] = []
  for (let river = 0; river < count; river++) {
    const source =
      river === 0 ? first : pickRiverSource(points, heights, footprint, rng)!
    const path = traceDownhill(source, points, heights, triangles, ends)
    if (path === undefined) continue
    // one whose banks would run into an earlier one's is left out
    const middle = path.map((vertex) => points[vertex])
    const crowded = paths.some(
      (other) =>
        polylineGap(
          middle,
          other.map((vertex) => points[vertex]),
        ) <
        2 * reach,
    )
    if (!crowded) paths.push(path)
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

// the back of an inlet narrower than the river is no outlet. the cliff
// either side sticks out past it, at the rim or further down where the rings
// bulge, and falls off it would have to hang well clear of the cliff to get
// past. the points right next to one are kept clear too, or rivers ran along
// just inside the rim to get past it, and their last stretch could cut
// across the outline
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

// the closest any point on one polyline comes to the other
function polylineGap(first: Point2[], second: Point2[]) {
  let gap = Infinity
  for (const point of first) {
    gap = Math.min(gap, nearestOnPolyline(point, second).distance)
  }
  for (const point of second) {
    gap = Math.min(gap, nearestOnPolyline(point, first).distance)
  }
  return gap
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
// the spill point. undefined if the source can't reach an outlet at all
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

// priority flood. each vertex gets the lowest level it can drain to an
// outlet at, and the neighbor it drains through. every step along the
// outflows goes to a vertex reached earlier, so they all lead to an outlet.
// blocked vertices never get reached, so nothing drains through them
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
