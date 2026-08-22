import { averageRadius, type Point2 } from './footprint'

// a tip for every this much average radius
const RADIUS_PER_TIP = 3.5
// as a share of the furthest it could go before its fan folds back over itself
const TIP_SPREAD = 0.6
// as a share of the last ring's average radius, so tips don't clump at the hub
const TIP_ROOM = 0.15
// share of the drop below the last ring that noise can take off a tip
const TIP_SHORTENING = 0.4
// above even the shortest tip, so each still comes to a point of its own
const HUB_DROP = 0.3

export type Tip = {
  point: Point2
  depth: number
  // last ring point its sector starts at, shared with the sector before
  firstPoint: number
}

// every sector needs a point between its ends to aim its tip at
export function plannedTipCount(radius: number, pointCount: number) {
  return Math.min(
    Math.max(Math.floor(radius / RADIUS_PER_TIP), 1),
    Math.floor(pointCount / 2),
  )
}

// one fewer each time they don't fit, with the rings still laid out for several
export function hangTips(
  lastRing: Point2[],
  lastDepth: number,
  depth: number,
  tipCount: number,
  noise: (x: number, y: number) => number,
  noiseFrequency: number,
): { tips: Tip[]; hubDepth?: number } {
  const room = TIP_ROOM * averageRadius(lastRing)
  for (let count = tipCount; count > 1; count--) {
    const placed = placeTips(lastRing, count)
    if (crowded(placed, room)) continue
    const drop = depth - lastDepth
    const tips = placed.map((tip) => {
      const bumps = noise(
        tip.point.x * noiseFrequency,
        tip.point.y * noiseFrequency,
      )
      const shortening = (TIP_SHORTENING * drop * (bumps + 1)) / 2
      return { ...tip, depth: depth - shortening }
    })
    return { tips, hubDepth: lastDepth + HUB_DROP * drop }
  }
  return { tips: [{ point: { x: 0, y: 0 }, depth, firstPoint: 0 }] }
}

// the hub's below the center, so distance from the center is room from the hub
function crowded(tips: Omit<Tip, 'depth'>[], room: number) {
  return tips.some((tip, index) => {
    const next = tips[(index + 1) % tips.length].point
    const gap = { x: next.x - tip.point.x, y: next.y - tip.point.y }
    return length(tip.point) < room || length(gap) < room
  })
}

// the first sector centered on the furthest point, so tips hang under long ends
function placeTips(lastRing: Point2[], tipCount: number) {
  const pointCount = lastRing.length
  let furthest = 0
  lastRing.forEach((point, index) => {
    if (length(point) > length(lastRing[furthest])) furthest = index
  })
  const boundaries: number[] = []
  for (let tip = 0; tip <= tipCount; tip++) {
    boundaries.push(Math.round((tip * pointCount) / tipCount))
  }
  const offset = furthest - Math.floor(boundaries[1] / 2)
  const tips: Omit<Tip, 'depth'>[] = []
  for (let tip = 0; tip < tipCount; tip++) {
    const firstPoint = wrap(boundaries[tip] + offset, pointCount)
    const sectorSize = boundaries[tip + 1] - boundaries[tip]
    const point = tipPoint(lastRing, firstPoint, sectorSize)
    tips.push({ point, firstPoint })
  }
  return tips
}

// a share of the way out to the first ring edge line it would cross
function tipPoint(lastRing: Point2[], firstPoint: number, sectorSize: number) {
  const pointCount = lastRing.length
  const middle =
    lastRing[(firstPoint + Math.floor(sectorSize / 2)) % pointCount]
  // a fraction of the way to the middle point
  let reach = 1
  for (let step = 0; step < sectorSize; step++) {
    const start = lastRing[(firstPoint + step) % pointCount]
    const end = lastRing[(firstPoint + step + 1) % pointCount]
    // only edges the ray runs toward can stop it
    const approach = cross(middle, { x: end.x - start.x, y: end.y - start.y })
    if (approach <= 0) continue
    reach = Math.min(reach, cross(start, end) / approach)
  }
  const scale = TIP_SPREAD * reach
  return { x: middle.x * scale, y: middle.y * scale }
}

function cross(a: Point2, b: Point2) {
  return a.x * b.y - a.y * b.x
}

function length(point: Point2) {
  return Math.sqrt(point.x * point.x + point.y * point.y)
}

function wrap(index: number, count: number) {
  return ((index % count) + count) % count
}
