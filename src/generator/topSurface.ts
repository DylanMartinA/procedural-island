import { createFbm } from './fbm'
import { footprintRadiusAt, type Point2 } from './footprint'
import { createNoise2D } from './noise'
import type { IslandParams } from './params'
import type { Rng } from './random'

// each octave twice the frequency of the one before
const HEIGHT_NOISE_LACUNARITY = 2

export type HeightField = (point: Point2, radialFraction: number) => number

// radialFraction runs from 0 at the center to 1 on the outline. makes its
// noise straight away, so whatever draws from the rng next sees the same state
// however late the heights get read
export function createHeightField(rng: Rng, params: IslandParams): HeightField {
  // one noise under every octave, so the rng hands the underside the same state
  // it did with a single octave
  const noise = createFbm(createNoise2D(rng), {
    octaves: params.heightNoiseOctaves,
    persistence: params.heightNoisePersistence,
    lacunarity: HEIGHT_NOISE_LACUNARITY,
  })

  // the noise is scaled by the falloff too, so the rim stays pinned at 0
  return function heightAt(point: Point2, radialFraction: number) {
    const falloff = edgeFalloff(radialFraction, params.edgeBand)
    const bumps = noise(
      point.x * params.heightNoiseFrequency,
      point.y * params.heightNoiseFrequency,
    )
    const height =
      falloff * (params.plateauHeight + params.heightNoiseAmplitude * bumps)
    return terrace(height, params)
  }
}

// rounds to the nearest level, so the top comes out as flat tiers with sloped
// risers between them. the levels are fractions of the plateau height rather
// than of each island's own height range, so they line up from one island to
// the next. a flat top has no plateau height to split up
function terrace(height: number, params: IslandParams) {
  if (params.terraceSteps === 0 || params.plateauHeight === 0) return height
  const step = params.plateauHeight / params.terraceSteps
  // js rounds halves up and dart away from zero, which only differ below 0,
  // and heights never go there
  return Math.round(height / step) * step
}

// the outline's own points sit on the rim. everything else is measured against
// the outline's radius in its own direction
export function pointHeights(
  points: Point2[],
  footprint: Point2[],
  heightAt: HeightField,
) {
  return points.map((point, index) => {
    if (index < footprint.length) return heightAt(point, 1)
    const distance = Math.sqrt(point.x * point.x + point.y * point.y)
    return heightAt(point, distance / footprintRadiusAt(footprint, point))
  })
}

// 1 across the plateau, easing down to exactly 0 at the rim. smoothstep so the
// slope is 0 at both ends of the band and the plateau doesn't fold into it
function edgeFalloff(radialFraction: number, edgeBand: number) {
  const bandStart = 1 - edgeBand
  if (radialFraction <= bandStart) return 1
  // measured in from the rim so the rim comes out as exactly 0
  const inset = (1 - radialFraction) / edgeBand
  return inset * inset * (3 - 2 * inset)
}
