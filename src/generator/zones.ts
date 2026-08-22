// open ground takes trees, rocky takes rocks, the rest take nothing
export type Zone = 'open' | 'rocky' | 'steep' | 'rim' | 'river'

// the terrain metadata at one spot
export type Ground = {
  // degrees, the steeper of the face's own and the terrain's around it
  slope: number
  // as a share of the top's highest point, 0 at the rim
  heightFraction: number
  // world units in from the outline
  edgeDistance: number
}

// kept together so they get tuned together
export const ZONE_LIMITS = {
  // world units. any closer and props would hang out over the edge
  rimDistance: 0.5,
  // degrees, past where colors.ts starts turning grass to dirt
  steepSlope: 40,
  // rocky past any of these: degrees, world units, and a share of the peak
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
