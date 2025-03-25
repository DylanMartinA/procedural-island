export type IslandParams = {
  footprintRadius: number
  footprintIrregularity: number
  footprintNoiseFrequency: number
  footprintPoints: number

  topRingCount: number
  plateauHeight: number
  edgeBand: number
  heightNoiseFrequency: number
  heightNoiseAmplitude: number

  undersideRingCount: number
  // underside depth as a multiple of the footprint's average radius
  undersideDepthRatio: number
  undersideNoiseFrequency: number
  // how much of the gap to the nearer neighboring ring a point can move
  undersideNoiseShare: number
}

// the values the generator was built and tuned with
export const DEFAULT_PARAMS: IslandParams = {
  footprintRadius: 6,
  footprintIrregularity: 0.35,
  footprintNoiseFrequency: 0.65,
  footprintPoints: 64,

  topRingCount: 16,
  plateauHeight: 1.2,
  edgeBand: 0.45,
  heightNoiseFrequency: 0.25,
  heightNoiseAmplitude: 0.5,

  undersideRingCount: 8,
  undersideDepthRatio: 1.32,
  undersideNoiseFrequency: 0.5,
  undersideNoiseShare: 0.4,
}
