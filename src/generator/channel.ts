import type { Point2 } from './footprint'
import { isClearInside } from './topPoints'
import { turn, type Triangle } from './triangulate'

const SMOOTHING_PASSES = 2
// as shares of the half width
const BANK_MIN_INSET = 0.75
const BANK_MIN_GAP = 0.5
const BANK_WIDTH = 2

const MIN_BED_SLOPE = 0.02

export type Channel = {
  // top vertices down the middle of the channel, ending on the path's last
  // vertex on the rim
  centerline: number[]
  // per station, its own vertex and whichever of its banks were kept
  crossSections: number[][]
}

export type ChannelPoints = { points: Point2[]; channels: Channel[] }

// stations every half width along each path, rounded off, with a bank point
// either side of each. the top's own points in the way are dropped, so none
// end up right next to the new ones. each channel's points go in after the
// last one's
export function addChannelPoints(
  points: Point2[],
  paths: number[][],
  footprint: Point2[],
  halfWidth: number,
  spacing: number,
): ChannelPoints {
  const middles = paths.map((path) => {
    const smoothed = smoothPath(path.map((vertex) => points[vertex]))
    const clear = resample(smoothed, halfWidth).filter((station) =>
      isClearInside(footprint, station, spacing),
    )
    const outlet = points[path[path.length - 1]]
    const middle = cutHairpins([...clear, outlet], 2 * halfWidth)
    // stations too close to the rim get dropped, and where the river runs
    // along near it, what's left can cut across a bend in the outline. the
    // path's own vertices are joined by edges of the top, so they never can
    if (!crossesOutline(middle, footprint)) return middle
    return cutHairpins(
      path.map((vertex) => points[vertex]),
      2 * halfWidth,
    )
  })
  const interior = points
    .slice(footprint.length)
    .filter((point) =>
      middles.every(
        (middle) =>
          nearestOnPolyline(point, middle).distance >= halfWidth + spacing / 2,
      ),
    )
  const added: Point2[] = []
  const channels = middles.map((middle, river) => {
    const stations = middle.slice(0, -1)
    const firstStation = footprint.length + interior.length + added.length
    const firstBank = firstStation + stations.length
    const banks: Point2[] = []
    const crossSections = stations.map((station, index) => {
      const section = [firstStation + index]
      const before = middle[Math.max(index - 1, 0)]
      const after = middle[index + 1]
      const alongX = after.x - before.x
      const alongY = after.y - before.y
      const length = Math.sqrt(alongX * alongX + alongY * alongY)
      for (const side of [-1, 1]) {
        const bank = {
          x: station.x - (side * alongY * halfWidth) / length,
          y: station.y + (side * alongX * halfWidth) / length,
        }
        if (!isClearInside(footprint, bank, spacing)) continue
        if (
          nearestOnPolyline(bank, middle).distance <
          BANK_MIN_INSET * halfWidth
        ) {
          continue
        }
        if (
          banks.some(
            (other) => distance(other, bank) < BANK_MIN_GAP * halfWidth,
          )
        ) {
          continue
        }
        section.push(firstBank + banks.length)
        banks.push(bank)
      }
      return section
    })
    added.push(...stations, ...banks)
    const path = paths[river]
    return {
      centerline: [
        ...stations.map((_, index) => firstStation + index),
        path[path.length - 1],
      ],
      crossSections,
    }
  })
  return { points: [...footprint, ...interior, ...added], channels }
}

function crossesOutline(polyline: Point2[], outline: Point2[]) {
  for (let index = 0; index + 1 < polyline.length; index++) {
    const from = polyline[index]
    const to = polyline[index + 1]
    for (let edge = 0; edge < outline.length; edge++) {
      const start = outline[edge]
      const end = outline[(edge + 1) % outline.length]
      if (
        turn(from, to, start) * turn(from, to, end) < 0 &&
        turn(start, end, from) * turn(start, end, to) < 0
      ) {
        return true
      }
    }
  }
  return false
}

// where the river doubles back to within a width of itself, the two
// stretches' beds would overlap. the loop between them gets cut off
function cutHairpins(middle: Point2[], width: number) {
  const kept: Point2[] = []
  let index = 0
  while (index < middle.length) {
    kept.push(middle[index])
    let next = index + 1
    for (let later = middle.length - 1; later >= index + 3; later--) {
      if (distance(middle[index], middle[later]) >= width) continue
      next = later
      break
    }
    index = next
  }
  return kept
}

// how far out from the river's middle its banks reach
export function channelReach(halfWidth: number) {
  return halfWidth + BANK_WIDTH * halfWidth
}

// everything across the channel goes down to the bed, and the ground past
// the banks eases down to meet it. that takes the rim too where the river
// runs out over it, notched to outletDepth under its usual level. banks is
// per centerline vertex, the lowest ground the channel was cut into there
export function carveChannel(
  heights: number[],
  points: Point2[],
  { centerline, crossSections }: Channel,
  halfWidth: number,
  depth: number,
  outletDepth: number,
) {
  const middle = centerline.map((vertex) => points[vertex])
  const bankReach = channelReach(halfWidth)
  const nearest = points.map((point) => nearestOnPolyline(point, middle))
  // per station, across the channel and out over both banks. a bed under
  // all of it leaves the eased banks rising from it on both sides, even where
  // the river runs across a slope
  const lowest = crossSections.map((section) =>
    Math.min(...section.map((vertex) => heights[vertex])),
  )
  nearest.forEach(({ segment, distance }, vertex) => {
    if (distance >= bankReach) return
    lowest[segment] = Math.min(lowest[segment], heights[vertex])
  })
  const levels = bedLevels(lowest, points, centerline, depth, -outletDepth)
  const carved = [...heights]
  crossSections.forEach((section, index) => {
    for (const vertex of section) {
      carved[vertex] = Math.min(carved[vertex], levels[index])
    }
  })
  const inChannel = new Set(crossSections.flat())
  nearest.forEach(({ segment, along, distance }, vertex) => {
    if (inChannel.has(vertex) || distance >= bankReach) return
    const reach = (distance - halfWidth) / (bankReach - halfWidth)
    const level =
      levels[segment] + (levels[segment + 1] - levels[segment]) * along
    const eased = level + (heights[vertex] - level) * smoothstep(reach)
    carved[vertex] = Math.min(carved[vertex], eased)
  })
  return { heights: carved, banks: [...lowest, 0] }
}

// one per centerline vertex, at least depth under the lowest ground at each
// station and always dropping toward the outlet. the floor keeps it from
// dropping past the outlet before it gets there. it stays under the lowest
// ground met so far and runs down to the outlet's level, which is under the
// rim
function bedLevels(
  lowest: number[],
  points: Point2[],
  centerline: number[],
  depth: number,
  outletLevel: number,
) {
  const remaining = centerline.map(() => 0)
  for (let index = centerline.length - 2; index >= 0; index--) {
    remaining[index] =
      remaining[index + 1] +
      distance(points[centerline[index]], points[centerline[index + 1]])
  }
  let bed = Infinity
  let lowestSoFar = Infinity
  const levels = lowest.map((ground, index) => {
    const run = index === 0 ? 0 : remaining[index - 1] - remaining[index]
    lowestSoFar = Math.min(lowestSoFar, ground)
    bed = Math.min(ground - depth, bed - MIN_BED_SLOPE * run)
    const share = remaining[index] / remaining[0]
    const floor = (lowestSoFar * share + outletLevel * (2 - share)) / 2
    return Math.max(bed, floor)
  })
  return [...levels, outletLevel]
}

// stations along a straight stretch line up exactly, and one landing on an
// edge between two points already in leaves a triangle with no area. banks
// either side break those up, but where none fit there's nothing to. the
// edge the station lies on gets flipped, splitting the triangle across it
// instead
export function flipFlatTriangles(points: Point2[], triangles: Triangle[]) {
  const result = triangles.map((triangle): Triangle => [...triangle])
  result.forEach((triangle, index) => {
    for (let corner = 0; corner < 3; corner++) {
      const middle = triangle[corner]
      const from = triangle[(corner + 1) % 3]
      const to = triangle[(corner + 2) % 3]
      if (!liesOn(points[middle], points[from], points[to])) continue
      const neighbor = result.findIndex(
        (other) =>
          other.includes(from) && other.includes(to) && !other.includes(middle),
      )
      if (neighbor === -1) return
      const across = result[neighbor].find(
        (vertex) => vertex !== from && vertex !== to,
      )!
      result[index] = [from, across, middle]
      result[neighbor] = [across, to, middle]
      return
    }
  })
  return result
}

// within rounding of the line between start and end, and between them
function liesOn(point: Point2, start: Point2, end: Point2) {
  const edgeX = end.x - start.x
  const edgeY = end.y - start.y
  const lengthSquared = edgeX * edgeX + edgeY * edgeY
  if (Math.abs(turn(start, end, point)) > 1e-9 * lengthSquared) return false
  const along =
    ((point.x - start.x) * edgeX + (point.y - start.y) * edgeY) / lengthSquared
  return along > 0 && along < 1
}

// chaikin, keeping both ends where they are
function smoothPath(path: Point2[]) {
  let smoothed = path
  for (let pass = 0; pass < SMOOTHING_PASSES; pass++) {
    const next = [smoothed[0]]
    for (let index = 0; index + 1 < smoothed.length; index++) {
      next.push(lerp(smoothed[index], smoothed[index + 1], 0.25))
      next.push(lerp(smoothed[index], smoothed[index + 1], 0.75))
    }
    next.push(smoothed[smoothed.length - 1])
    smoothed = next
  }
  return smoothed
}

// evenly spaced from the first point, stopping short of the last one
function resample(polyline: Point2[], step: number) {
  const lengths: number[] = []
  let total = 0
  for (let index = 0; index + 1 < polyline.length; index++) {
    lengths.push(distance(polyline[index], polyline[index + 1]))
    total += lengths[index]
  }
  const count = Math.max(Math.round(total / step), 1)
  const samples: Point2[] = []
  let segment = 0
  let segmentStart = 0
  for (let sample = 0; sample < count; sample++) {
    const target = (sample * total) / count
    while (segmentStart + lengths[segment] < target) {
      segmentStart += lengths[segment]
      segment++
    }
    const along = (target - segmentStart) / lengths[segment]
    samples.push(lerp(polyline[segment], polyline[segment + 1], along))
  }
  return samples
}

// which segment the nearest point is on, and how far along it
export function nearestOnPolyline(point: Point2, polyline: Point2[]) {
  let nearest = { segment: 0, along: 0, distance: Infinity }
  for (let segment = 0; segment + 1 < polyline.length; segment++) {
    const start = polyline[segment]
    const end = polyline[segment + 1]
    const edgeX = end.x - start.x
    const edgeY = end.y - start.y
    const along = Math.min(
      Math.max(
        ((point.x - start.x) * edgeX + (point.y - start.y) * edgeY) /
          (edgeX * edgeX + edgeY * edgeY),
        0,
      ),
      1,
    )
    const gap = distance(point, lerp(start, end, along))
    if (gap < nearest.distance) nearest = { segment, along, distance: gap }
  }
  return nearest
}

// 0 at 0 up to 1 at 1, flat at both ends. anything under 0 counts as 0
function smoothstep(value: number) {
  const clamped = Math.max(value, 0)
  return clamped * clamped * (3 - 2 * clamped)
}

function lerp(from: Point2, to: Point2, amount: number) {
  return {
    x: from.x + (to.x - from.x) * amount,
    y: from.y + (to.y - from.y) * amount,
  }
}

export function distance(a: Point2, b: Point2) {
  const offsetX = a.x - b.x
  const offsetY = a.y - b.y
  return Math.sqrt(offsetX * offsetX + offsetY * offsetY)
}
