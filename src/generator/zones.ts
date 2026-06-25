// open ground takes trees, rocky ground rocks, and steep, rim or river ground
// nothing
export type Zone = 'open' | 'rocky' | 'steep' | 'rim' | 'river'

// the terrain metadata at one spot
export type Ground = {
  // degrees from level, the steeper of the face's own and the terrain's
  // around it
  slope: number
  // as a share of the top's highest point, 0 at the rim
  heightFraction: number
  // world units in from the outline
  edgeDistance: number
}

// every threshold the zones use, kept together so they get tuned together.
// over 200 seeds at the defaults they split the samples about 36% open, 28%
// rocky, 9% steep and 27% rim
export const ZONE_LIMITS = {
  // world units in from the outline. any closer and anything with much of a
  // footprint would hang out over the edge
  rimDistance: 0.5,
  // degrees. a little past where colors.ts starts turning grass to dirt
  steepSlope: 40,
  // past any one of these the ground is rocky. the slope is in degrees, the
  // edge distance in world units, and the height a share of the top's peak,
  // which puts rocks on the hilltops
  rockySlope: 30,
  rockyEdgeDistance: 1,
  rockyHeight: 0.9,
}

export function classifyGround(ground: Ground): Zone {
  if (ground.edgeDistance < ZONE_LIMITS.rimDistance) return 'rim'
  if (ground.slope > ZONE_LIMITS.steepSlope) return 'steep'
  if (
    ground.slope > ZONE_LIMITS.rockySlope ||
    ground.edgeDistance < ZONE_LIMITS.rockyEdgeDistance ||
    ground.heightFraction > ZONE_LIMITS.rockyHeight
  ) {
    return 'rocky'
  }
  return 'open'
}
