import { averageRadius, type Point2 } from './footprint'

// a tip for every this much average radius. at the defaults all but a few
// lobed islands keep one, and at the biggest radius they get four or five
const RADIUS_PER_TIP = 3.5
// how far out a tip sits, as a share of the furthest it could go before part
// of its fan would fold back over itself
const TIP_SPREAD = 0.6
// closest a tip can come to the hub or to the next tip, as a share of the last
// ring's average radius. on jagged rings some sectors have hardly any room
// and their tips clumped up around the hub. at the defaults this almost never
// costs a tip
const TIP_ROOM = 0.15
// share of the drop from the last ring to full depth that noise can take off
// a tip, so they don't all hang to the same line
const TIP_SHORTENING = 0.4
// where the hub sits between the last ring and full depth. above even the
// shortest tip, so each one still comes to a point of its own
const HUB_DROP = 0.3

export type Tip = {
  point: Point2
  depth: number
  // the last ring point its sector starts at. a sector runs on to the next
  // tip's first point, so neighboring sectors share their end points
  firstPoint: number
}

// how many tips an island of this average radius gets if they fit. every
// sector needs a point between its ends to aim its tip at
export function plannedTipCount(radius: number, pointCount: number) {
  return Math.min(
    Math.max(Math.floor(radius / RADIUS_PER_TIP), 1),
    Math.floor(pointCount / 2),
  )
}

// one fewer each time they don't fit. the rings were already laid out for
// several though, so an island that ends up with one still has its tip
// hanging from the higher, wider last ring. depth is the full depth below the
// rim, where a lone tip hangs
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

// the hub is straight below the center, so a tip's distance from the center
// is how much room it has from the hub
function crowded(tips: Omit<Tip, 'depth'>[], room: number) {
  return tips.some((tip, index) => {
    const next = tips[(index + 1) % tips.length].point
    const gap = { x: next.x - tip.point.x, y: next.y - tip.point.y }
    return length(tip.point) < room || length(gap) < room
  })
}

// sectors of as near equal a share of the last ring as the point count allows,
// the first one centered on the point reaching furthest out, so a long or
// lobed island hangs its tips under its long ends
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

// on the way out to the sector's middle point, which keeps it strictly between
// the sector's ends seen from the center. the hub's triangles need that. the
// fan's triangles each need the tip on the inner side of their ring edge's
// line, and the center is on the inner side of every one, since the ring is
// one radius per angle. so it goes a share of the way along to the first of
// those lines it would cross. the nearest line in any direction was too strict:
// on jagged rings an edge down a notch can point almost at the center, and its
// line pinned the tips there in a clump
function tipPoint(lastRing: Point2[], firstPoint: number, sectorSize: number) {
  const pointCount = lastRing.length
  const middle =
    lastRing[(firstPoint + Math.floor(sectorSize / 2)) % pointCount]
  // as a fraction of the way to the middle point. the two edges meeting there
  // stop it at 1 anyway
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
