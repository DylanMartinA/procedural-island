import { averageRadius, type Point2 } from './footprint'
import { createNoise2D } from './noise'
import type { IslandParams } from './params'
import type { Rng } from './random'
import { hangTips, plannedTipCount, type Tip } from './tips'

// with several tips, the rings follow the same taper but only fill this much
// of the depth, and the tips hang the rest of the way. rings filling all of
// it left the last one so small and so close to full depth that the tips
// merged back into one point
const SPLIT_DEPTH = 0.7
// a ledge after every this many rings groups them into strata
const STRATUM_RINGS = 2
// a ledge's height as a share of what an even gap between rings would be. the
// walls between ledges stretch to make up the rest
const LEDGE_SHARE = 0.25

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
  const tipCount = plannedTipCount(radius, footprint.length)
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

  const hanging = hangTips(
    rings[ringCount - 1],
    depths[ringCount - 1],
    depth,
    tipCount,
    noise,
    params.undersideNoiseFrequency,
  )
  return { rings, depths, strataStarts, ...hanging }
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

// 1 at the rim down to 0 at full depth. squared so the sides stay steep under
// the rim and pull in faster toward the bottom, like an upside down cone with
// the edges rounded over
function taperScale(depthFraction: number) {
  return 1 - depthFraction * depthFraction
}
