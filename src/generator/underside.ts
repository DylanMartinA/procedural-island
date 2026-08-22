import { averageRadius, type Point2 } from './footprint'
import { createNoise2D } from './noise'
import type { IslandParams } from './params'
import type { Rng } from './random'
import { hangTips, plannedTipCount, type Tip } from './tips'

// with several tips, rings fill this much of the depth and tips hang the rest
const SPLIT_DEPTH = 0.7
// a ledge after every this many rings groups them into strata
const STRATUM_RINGS = 2
// a ledge's height as a share of an even gap between rings
const LEDGE_SHARE = 0.25

export type Underside = {
  // top to bottom, each one the footprint scaled in toward the center
  rings: Point2[][]
  // how far below the rim each ring sits
  depths: number[]
  // depth below the rim each stratum after the first starts, under its ledge
  strataStarts: number[]
  // in order round the last ring. a single tip sits straight below the center
  tips: Tip[]
  // with several tips, the hub's depth straight below the center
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
  // the gaps under the rim are tiny, so the wobble isn't held to them alone
  const averageGap = (1 - taperScale(ringSpan)) / (ringCount + 1)
  const rings: Point2[][] = []
  const depths: number[] = []
  for (let ring = 1; ring <= ringCount; ring++) {
    // steps evenly by ring, so a short ledge pulls in as much as a tall wall
    const scale = taperScale((ring / (ringCount + 1)) * ringSpan)
    // taperScale is 1 and 0 past the end rings, so they get the right gaps
    const gapAbove =
      taperScale(((ring - 1) / (ringCount + 1)) * ringSpan) - scale
    const gapBelow =
      scale - taperScale(((ring + 1) / (ringCount + 1)) * ringSpan)
    // rings can swap radius past the smaller gap, but each goes once round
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

// fractions of the full depth: the rim, each ring, then span below the last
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

// gap 0 is rim to first ring, gap ringCount is last ring to the tips
function isLedge(gap: number, ringCount: number) {
  return gap > 0 && gap < ringCount && gap % STRATUM_RINGS === 0
}

// squared so the sides stay steep under the rim and pull in toward the bottom
function taperScale(depthFraction: number) {
  return 1 - depthFraction * depthFraction
}
