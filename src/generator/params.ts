export type IslandParams = {
  footprintRadius: number
  footprintIrregularity: number
  // radius of the circle traced through noise space. bigger means more,
  // smaller bumps
  footprintNoiseFrequency: number
  // how far the domain warp can push the radius noise's sample point, in noise
  // space
  footprintWarp: number
  // length over width of the stretch along a random axis. 1 leaves it round
  footprintElongation: number
  // odds that an island gets one or two lobes bulging out of its outline
  footprintLobeChance: number
  // how far a lobe reaches past the rest of the outline, as a fraction of the
  // radius
  footprintLobeSize: number
  footprintPoints: number

  // grid spacing of the top surface's points, as a fraction of the footprint
  // radius
  topPointSpacing: number
  plateauHeight: number
  // outer fraction of the radius that slopes from the plateau down to the rim
  edgeBand: number
  heightNoiseFrequency: number
  heightNoiseAmplitude: number
  // fbm layers on the height noise, see fbm.ts
  heightNoiseOctaves: number
  heightNoisePersistence: number
  // levels from the rim up to the plateau that the heights get rounded to. 0
  // leaves them smooth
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

// the values the generator was built and tuned with
export const DEFAULT_PARAMS: IslandParams = {
  footprintRadius: 6,
  footprintIrregularity: 0.35,
  // 0.8 was already getting wiggly, 0.5 mostly gave lumpy circles
  footprintNoiseFrequency: 0.65,
  // from outlines of a spread of seeds: 0.25 still read as round blobs, 0.75
  // started notching the outline
  footprintWarp: 0.5,
  // 1.25 got lost under the noise, 1.7 made every island an oval first. 1.4
  // looked fine alone, but lobes on the long axis stretched into long spurs
  footprintElongation: 1.3,
  // half of a 32 seed spread had lobes and it didn't look repetitive
  footprintLobeChance: 0.5,
  // 0.3 lobes were lost among the noise bumps. at 0.5 a lobe landing on a noise
  // peak could grow into a thin spur, 0.4 keeps those shorter
  footprintLobeSize: 0.4,
  footprintPoints: 64,

  // a fixed 0.5 world units put about 5000 points on a radius 16 island, 300ms
  // to triangulate. the outline's own points spread out with the radius too,
  // so a fraction of it keeps the two matched
  topPointSpacing: 0.08,
  plateauHeight: 1.2,
  // picked back on the ring mesh: at 0.3 only about 5 rings crossed the band,
  // too few for smoothstep to round anything off
  edgeBand: 0.45,
  heightNoiseFrequency: 0.25,
  // fbm averages its octaves, so the 0.5 picked back with one octave left the
  // plateau about two thirds as bumpy. over 400 seeds, 0.75 puts the bumps'
  // spread just under where one octave had it and their range just over. 0.8
  // overshot the range and turned more of the top to dirt
  heightNoiseAmplitude: 0.75,
  // picked on the ring mesh, where the 4th octave's wavelength was about two
  // ring spacings. it's about one and a half point spacings on the triangulated
  // top, so that octave is mostly a little roughness now
  heightNoiseOctaves: 4,
  heightNoisePersistence: 0.5,
  terraceSteps: 0,

  undersideRingCount: 12,
  // keeps seed 42 at about the fixed depth of 8 it had before
  undersideDepthRatio: 1.32,
  undersideNoiseFrequency: 0.5,
  undersideNoiseShare: 0.4,

  maxRivers: 2,
  riverWidth: 0.16,
  riverDepth: 0.3,
}

type ParamRange = { min: number; max: number; integer?: boolean }

// checked by validating a couple thousand random combinations inside them
export const PARAM_RANGES: Record<keyof IslandParams, ParamRange> = {
  // a small radius with lots of outline points and underside rings makes tiny
  // triangles. at 2, with the counts maxed out, they're still well clear of
  // validate's cutoff
  footprintRadius: { min: 2, max: 16 },
  // past 1, more and more of the outline just sits on the min radius floor
  footprintIrregularity: { min: 0, max: 1 },
  footprintNoiseFrequency: { min: 0, max: 2 },
  // the radius stays inside base * (1 +- irregularity) at any warp, but past
  // about 1 it mostly adds jagged spikes
  footprintWarp: { min: 0, max: 2 },
  footprintElongation: { min: 1, max: 3 },
  footprintLobeChance: { min: 0, max: 1 },
  footprintLobeSize: { min: 0, max: 1 },
  // long outline edges crowd out the interior points, see crowdsOutline. at 4
  // or fewer there's never any left, and up to 22 the odd stretched, jagged
  // outline out of a few thousand still lost them all and came out flat
  footprintPoints: { min: 24, max: 128, integer: true },

  // at 0.04 the most stretched, lobed shapes get close to 3000 points and take
  // about 85ms to triangulate. at 0.25 the defaults still keep a couple dozen
  // points inside the outline, enough for a plateau
  topPointSpacing: { min: 0.04, max: 0.25 },
  plateauHeight: { min: 0, max: 4 },
  // at 0 the rim gets the full plateau height instead of sitting at y = 0
  edgeBand: { min: 0.05, max: 1 },
  heightNoiseFrequency: { min: 0, max: 1 },
  // also capped at plateauHeight, see clampParams
  heightNoiseAmplitude: { min: 0, max: 4 },
  // fbm divides by the summed amplitudes, so 0 octaves would be 0 / 0. at the
  // default frequency the 7th and 8th are already finer than the tightest ring
  // spacing can resolve
  heightNoiseOctaves: { min: 1, max: 8, integer: true },
  // past 1 the finest octaves would outweigh the broad ones
  heightNoisePersistence: { min: 0, max: 1 },
  // at the defaults, 8 steps leave under a tenth of the top's faces flat on a
  // level, and past that it mostly reads as rougher noise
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

// keeps every value inside PARAM_RANGES, with counts rounded to whole numbers.
// NaN gets past min and max, so it falls back to the default instead
export function clampParams(params: IslandParams): IslandParams {
  const clamped = { ...params }
  for (const key of Object.keys(PARAM_RANGES) as (keyof IslandParams)[]) {
    const range = PARAM_RANGES[key]
    const value = Number.isNaN(params[key]) ? DEFAULT_PARAMS[key] : params[key]
    const rounded = range.integer ? Math.round(value) : value
    clamped[key] = Math.min(Math.max(rounded, range.min), range.max)
  }
  // noise bigger than the plateau could pull the interior under the rim, and
  // with a shallow underside, right through it
  clamped.heightNoiseAmplitude = Math.min(
    clamped.heightNoiseAmplitude,
    clamped.plateauHeight,
  )
  return clamped
}
