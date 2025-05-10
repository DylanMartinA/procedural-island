import type { Point2 } from './footprint'
import { createNoise2D } from './noise'
import type { IslandParams } from './params'
import type { Rng } from './random'

// a tip for every this much average radius. at the defaults all but a few
// lobed islands keep one, and at the biggest radius they get four or five
const RADIUS_PER_TIP = 3.5
// with several tips, the rings follow the same taper but only fill this much
// of the depth, and the tips hang the rest of the way. rings filling all of
// it left the last one so small and so close to full depth that the tips
// merged back into one point
const SPLIT_DEPTH = 0.7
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
// a ledge after every this many rings groups them into strata
const STRATUM_RINGS = 2
// a ledge's height as a share of what an even gap between rings would be. the
// walls between ledges stretch to make up the rest
const LEDGE_SHARE = 0.25

export type Tip = {
  point: Point2
  depth: number
  // the last ring point its sector starts at. a sector runs on to the next
  // tip's first point, so neighboring sectors share their end points
  firstPoint: number
}

export type Underside = {
  // top to bottom, each one the footprint scaled in toward the center
  rings: Point2[][]
  // how far below the rim each ring sits
  depths: number[]
  // how far below the rim each stratum after the first starts, at the lower
  // edge of the ledge above it
  strataStarts: number[]
  // in order around the last ring. a single tip sits straight below the
  // center and its sector is the whole ring
  tips: Tip[]
  // with several tips, the depth of the point straight below the center that
  // closes the gaps between their sectors
  hubDepth?: number
}

export function buildUnderside(
  footprint: Point2[],
  rng: Rng,
  params: IslandParams,
): Underside {
  const ringCount = params.undersideRingCount
  const noise = createNoise2D(rng)
  const radius = averageRadius(footprint)
  // full depth below the rim, where the taper closes in on the center
  const depth = params.undersideDepthRatio * radius
  // every sector needs a point between its ends to aim its tip at
  const tipCount = Math.min(
    Math.max(Math.floor(radius / RADIUS_PER_TIP), 1),
    Math.floor(footprint.length / 2),
  )
  const ringSpan = tipCount > 1 ? SPLIT_DEPTH : 1
  const levelDepths = steppedDepths(ringCount, ringSpan)
  // the taper is nearly flat under the rim, so the gaps between the top rings'
  // scales are tiny. with the wobble held to those alone, the top band came out
  // smooth next to the rest
  const averageGap = (1 - taperScale(ringSpan)) / (ringCount + 1)
  const rings: Point2[][] = []
  const depths: number[] = []
  for (let ring = 1; ring <= ringCount; ring++) {
    // the scale steps evenly by ring whatever the depths do, so the radius
    // drops about as much over a short ledge as down a tall wall. with one tip
    // it hits 0 at full depth, so the last ring stops a step short of it
    const scale = taperScale((ring / (ringCount + 1)) * ringSpan)
    // past the first and last rings taperScale gives 1 and 0, the rim and the
    // center, so the end rings get the right gaps too
    const gapAbove =
      taperScale(((ring - 1) / (ringCount + 1)) * ringSpan) - scale
    const gapBelow =
      scale - taperScale(((ring + 1) / (ringCount + 1)) * ringSpan)
    // past the smaller gap, neighboring rings can swap radius in places and
    // leave a small overhang. that's fine, every ring is the footprint pushed
    // straight out or in along its own angles, so a band's cross section at
    // any depth still goes once round the center and can't cross itself
    const wobble =
      params.undersideNoiseShare *
      Math.max(Math.min(gapAbove, gapBelow), averageGap)
    rings.push(
      footprint.map((point) => {
        const bumps = noise(
          point.x * scale * params.undersideNoiseFrequency,
          point.y * scale * params.undersideNoiseFrequency,
        )
        const pointScale = scale + wobble * bumps
        return { x: point.x * pointScale, y: point.y * pointScale }
      }),
    )
    depths.push(levelDepths[ring] * depth)
  }
  // a ledge's gap runs from the ring above it down to depths[gap]
  const strataStarts = depths.filter((_, gap) => isLedge(gap, ringCount))

  // one fewer each time they don't fit. the rings were already laid out for
  // several though, so an island that ends up with one still has its tip
  // hanging from the higher, wider last ring
  const lastRing = rings[ringCount - 1]
  const room = TIP_ROOM * averageRadius(lastRing)
  for (let count = tipCount; count > 1; count--) {
    const placed = placeTips(lastRing, count)
    if (crowded(placed, room)) continue
    const lastDepth = depths[ringCount - 1]
    const drop = depth - lastDepth
    const tips = placed.map((tip) => {
      const bumps = noise(
        tip.point.x * params.undersideNoiseFrequency,
        tip.point.y * params.undersideNoiseFrequency,
      )
      const shortening = (TIP_SHORTENING * drop * (bumps + 1)) / 2
      return { ...tip, depth: depth - shortening }
    })
    return {
      rings,
      depths,
      strataStarts,
      tips,
      hubDepth: lastDepth + HUB_DROP * drop,
    }
  }
  return {
    rings,
    depths,
    strataStarts,
    tips: [{ point: { x: 0, y: 0 }, depth, firstPoint: 0 }],
  }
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

// fractions of the full depth for the rim, each ring and the level below the
// last ring, which is span. gaps are even except every STRATUM_RINGS rings,
// where one shrinks to a ledge. never right under the rim or above the tips,
// which keep a wall
function steppedDepths(ringCount: number, span: number) {
  const gapCount = ringCount + 1
  const ledgeCount = Math.floor((ringCount - 1) / STRATUM_RINGS)
  const ledgeGap = (LEDGE_SHARE * span) / gapCount
  const wallGap = (span - ledgeCount * ledgeGap) / (gapCount - ledgeCount)
  const levels = [0]
  for (let gap = 0; gap < gapCount; gap++) {
    levels.push(levels[gap] + (isLedge(gap, ringCount) ? ledgeGap : wallGap))
  }
  return levels
}

// gap 0 runs from the rim to the first ring, and gap ringCount from the last
// ring down to the tips
function isLedge(gap: number, ringCount: number) {
  return gap > 0 && gap < ringCount && gap % STRATUM_RINGS === 0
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

function averageRadius(outline: Point2[]) {
  let total = 0
  for (const point of outline) total += length(point)
  return total / outline.length
}

function length(point: Point2) {
  return Math.sqrt(point.x * point.x + point.y * point.y)
}

function wrap(index: number, count: number) {
  return ((index % count) + count) % count
}

// 1 at the rim down to 0 at full depth. squared so the sides stay steep under
// the rim and pull in faster toward the bottom, like an upside down cone with
// the edges rounded over
function taperScale(depthFraction: number) {
  return 1 - depthFraction * depthFraction
}
