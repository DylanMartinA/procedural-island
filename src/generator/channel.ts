import type { Point2 } from './footprint'
import { isClearInside } from './topPoints'

const SMOOTHING_PASSES = 2
// as shares of the half width
const BANK_MIN_INSET = 0.75
const BANK_MIN_GAP = 0.5

export type ChannelPoints = {
  points: Point2[]
  // top vertices down the middle of the channel, ending on the path's last
  // vertex on the rim
  centerline: number[]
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
      (point) => distanceToPolyline(point, middle) >= halfWidth + spacing / 2,
    )
  const banks: Point2[] = []
  stations.forEach((station, index) => {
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
      if (distanceToPolyline(bank, middle) < BANK_MIN_INSET * halfWidth) {
        continue
      }
      if (
        banks.some((other) => distance(other, bank) < BANK_MIN_GAP * halfWidth)
      ) {
        continue
      }
      banks.push(bank)
    }
  })
  const firstStation = footprint.length + interior.length
  return {
    points: [...footprint, ...interior, ...stations, ...banks],
    centerline: [...stations.map((_, index) => firstStation + index), outlet],
  }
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

export function distanceToPolyline(point: Point2, polyline: Point2[]) {
  let nearest = Infinity
  for (let index = 0; index + 1 < polyline.length; index++) {
    nearest = Math.min(
      nearest,
      distanceToSegment(point, polyline[index], polyline[index + 1]),
    )
  }
  return nearest
}

function distanceToSegment(point: Point2, start: Point2, end: Point2) {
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
  return distance(point, {
    x: start.x + along * edgeX,
    y: start.y + along * edgeY,
  })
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
