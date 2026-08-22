export type IslandParams = {
  footprintRadius: number
  footprintIrregularity: number
  // radius of the circle read through noise space. bigger for smaller bumps
  footprintNoiseFrequency: number
  // how far the domain warp can push the sample point, in noise space
  footprintWarp: number
  // length over width of the stretch along a random axis. 1 leaves it round
  footprintElongation: number
  // odds that an island gets one or two lobes bulging out of its outline
  footprintLobeChance: number
  // how far a lobe reaches past the outline, as a fraction of the radius
  footprintLobeSize: number
  footprintPoints: number

  // the top's grid spacing, as a fraction of the footprint radius
  topPointSpacing: number
  plateauHeight: number
  // outer fraction of the radius that slopes from the plateau down to the rim
  edgeBand: number
  heightNoiseFrequency: number
  heightNoiseAmplitude: number
  // fbm layers on the height noise, see fbm.ts
  heightNoiseOctaves: number
  heightNoisePersistence: number
  // levels from the rim to the plateau the heights get rounded to, 0 for smooth
  terraceSteps: number

  undersideRingCount: number
  // underside depth as a multiple of the footprint's average radius
  undersideDepthRatio: number
  undersideNoiseFrequency: number
  // how much of the gap to the nearer neighboring ring a point can move
  undersideNoiseShare: number

  // the most rivers an island can have. how many it gets is seeded
  maxRivers: number
  // as a share of the footprint radius
  riverWidth: number
  // how far the bed is cut under the lowest ground beside it
  riverDepth: number
}

export const DEFAULT_PARAMS: IslandParams = {
  footprintRadius: 6,
  footprintIrregularity: 0.35,
  footprintNoiseFrequency: 0.65,
  footprintWarp: 0.5,
  footprintElongation: 1.3,
  footprintLobeChance: 0.5,
  footprintLobeSize: 0.4,
  footprintPoints: 64,

  // a fraction of the radius, so the grid spreads out with the outline's points
  topPointSpacing: 0.08,
  plateauHeight: 1.2,
  edgeBand: 0.45,
  heightNoiseFrequency: 0.25,
  // fbm averages its octaves, so this is higher than one octave would want
  heightNoiseAmplitude: 0.75,
  heightNoiseOctaves: 4,
  heightNoisePersistence: 0.5,
  terraceSteps: 0,

  undersideRingCount: 12,
  undersideDepthRatio: 1.32,
  undersideNoiseFrequency: 0.5,
  undersideNoiseShare: 0.4,

  maxRivers: 2,
  riverWidth: 0.16,
  riverDepth: 0.3,
}

type ParamRange = { min: number; max: number; integer?: boolean }

export const PARAM_RANGES: Record<keyof IslandParams, ParamRange> = {
  // a small radius with the counts maxed out makes tiny triangles
  footprintRadius: { min: 2, max: 16 },
  // past 1, more and more of the outline just sits on the min radius floor
  footprintIrregularity: { min: 0, max: 1 },
  footprintNoiseFrequency: { min: 0, max: 2 },
  // past about 1 it mostly adds jagged spikes
  footprintWarp: { min: 0, max: 2 },
  footprintElongation: { min: 1, max: 3 },
  footprintLobeChance: { min: 0, max: 1 },
  footprintLobeSize: { min: 0, max: 1 },
  // fewer leaves long edges that crowd out the interior, see crowdsOutline
  footprintPoints: { min: 24, max: 128, integer: true },

  // finer gets slow to triangulate, coarser leaves too few points for a plateau
  topPointSpacing: { min: 0.04, max: 0.25 },
  plateauHeight: { min: 0, max: 4 },
  // at 0 the rim gets the full plateau height instead of sitting at y = 0
  edgeBand: { min: 0.05, max: 1 },
  heightNoiseFrequency: { min: 0, max: 1 },
  // also capped at plateauHeight, see clampParams
  heightNoiseAmplitude: { min: 0, max: 4 },
  // 0 octaves would be 0 / 0, and past 8 they're finer than the mesh can show
  heightNoiseOctaves: { min: 1, max: 8, integer: true },
  // past 1 the finest octaves would outweigh the broad ones
  heightNoisePersistence: { min: 0, max: 1 },
  // past 8 it mostly reads as rougher noise
  terraceSteps: { min: 0, max: 8, integer: true },

  undersideRingCount: { min: 1, max: 32, integer: true },
  // at 0 a flat top and a flat underside close on each other with no volume
  undersideDepthRatio: { min: 0.25, max: 3 },
  undersideNoiseFrequency: { min: 0, max: 2 },
  // has to stay under half or neighboring rings can cross
  undersideNoiseShare: { min: 0, max: 0.45 },

  maxRivers: { min: 0, max: 2, integer: true },
  riverWidth: { min: 0.04, max: 0.3 },
  riverDepth: { min: 0, max: 2 },
}

// NaN gets past min and max, so it falls back to the default
export function clampParams(params: IslandParams): IslandParams {
  const clamped = { ...params }
  for (const key of Object.keys(PARAM_RANGES) as (keyof IslandParams)[]) {
    const range = PARAM_RANGES[key]
    const value = Number.isNaN(params[key]) ? DEFAULT_PARAMS[key] : params[key]
    const rounded = range.integer ? Math.round(value) : value
    clamped[key] = Math.min(Math.max(rounded, range.min), range.max)
  }
  // noise past the plateau height could pull the top under the rim
  clamped.heightNoiseAmplitude = Math.min(
    clamped.heightNoiseAmplitude,
    clamped.plateauHeight,
  )
  return clamped
}
