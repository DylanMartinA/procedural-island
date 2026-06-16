import type { Point2 } from './footprint'
import { isClearInside } from './topPoints'

const SMOOTHING_PASSES = 2
// as shares of the half width
const BANK_MIN_INSET = 0.75
const BANK_MIN_GAP = 0.5
const BANK_WIDTH = 2

const MIN_BED_SLOPE = 0.02

export type ChannelPoints = {
  points: Point2[]
  // top vertices down the middle of the channel, ending on the path's last
  // vertex on the rim
  centerline: number[]
  // per station, its own vertex and whichever of its banks were kept
  crossSections: number[][]
}

// stations every half width along the path, rounded off, with a bank point
// either side of each. the top's own points in the way are dropped, so none
// end up right next to the new ones
export function addChannelPoints(
  points: Point2[],
  path: number[],
  footprint: Point2[],
  halfWidth: number,
  spacing: number,
): ChannelPoints {
  const outlet = path[path.length - 1]
  const smoothed = smoothPath(path.map((vertex) => points[vertex]))
  const stations = resample(smoothed, halfWidth).filter((station) =>
    isClearInside(footprint, station, spacing),
  )
  const middle = [...stations, points[outlet]]
  const interior = points
    .slice(footprint.length)
    .filter(
      (point) =>
        nearestOnPolyline(point, middle).distance >= halfWidth + spacing / 2,
    )
  const firstStation = footprint.length + interior.length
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
        banks.some((other) => distance(other, bank) < BANK_MIN_GAP * halfWidth)
      ) {
        continue
      }
      section.push(firstBank + banks.length)
      banks.push(bank)
    }
    return section
  })
  return {
    points: [...footprint, ...interior, ...stations, ...banks],
    centerline: [...stations.map((_, index) => firstStation + index), outlet],
    crossSections,
  }
}

// everything across the channel goes down to the bed, and the ground past
// the banks eases down to meet it. that takes the rim too where the river
// runs out over it, notched to outletDepth under its usual level
export function carveChannel(
  heights: number[],
  channel: ChannelPoints,
  halfWidth: number,
  depth: number,
  outletDepth: number,
) {
  const { points, centerline, crossSections } = channel
  const levels = bedLevels(heights, channel, depth, -outletDepth)
  const carved = [...heights]
  crossSections.forEach((section, index) => {
    for (const vertex of section) {
      carved[vertex] = Math.min(carved[vertex], levels[index])
    }
  })
  const inChannel = new Set(crossSections.flat())
  const middle = centerline.map((vertex) => points[vertex])
  const bankWidth = BANK_WIDTH * halfWidth
  for (let vertex = 0; vertex < points.length; vertex++) {
    if (inChannel.has(vertex)) continue
    const nearest = nearestOnPolyline(points[vertex], middle)
    const reach = (nearest.distance - halfWidth) / bankWidth
    if (reach >= 1) continue
    const { segment, along } = nearest
    const level =
      levels[segment] + (levels[segment + 1] - levels[segment]) * along
    const eased = level + (heights[vertex] - level) * smoothstep(reach)
    carved[vertex] = Math.min(carved[vertex], eased)
  }
  return carved
}

// one per centerline vertex, at least depth under the lower of the banks
// and always dropping toward the outlet. the floor keeps it from dropping
// past the outlet before it gets there. it stays under the lowest bank met so
// far and runs down to the outlet's level, which is under the rim
function bedLevels(
  heights: number[],
  channel: ChannelPoints,
  depth: number,
  outletLevel: number,
) {
  const { points, centerline, crossSections } = channel
  const remaining = centerline.map(() => 0)
  for (let index = centerline.length - 2; index >= 0; index--) {
    remaining[index] =
      remaining[index + 1] +
      distance(points[centerline[index]], points[centerline[index + 1]])
  }
  let bed = Infinity
  let lowestBank = Infinity
  const levels = crossSections.map((section, index) => {
    const run = index === 0 ? 0 : remaining[index - 1] - remaining[index]
    const lowest = Math.min(...section.map((vertex) => heights[vertex]))
    lowestBank = Math.min(lowestBank, lowest)
    bed = Math.min(lowest - depth, bed - MIN_BED_SLOPE * run)
    const share = remaining[index] / remaining[0]
    const floor = (lowestBank * share + outletLevel * (2 - share)) / 2
    return Math.max(bed, floor)
  })
  return [...levels, outletLevel]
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
function nearestOnPolyline(point: Point2, polyline: Point2[]) {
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
