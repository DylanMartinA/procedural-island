import { createFbm } from './fbm'
import { footprintRadiusAt, type Point2 } from './footprint'
import { createNoise2D } from './noise'
import type { IslandParams } from './params'
import type { Rng } from './random'

const HEIGHT_NOISE_LACUNARITY = 2

export type HeightField = (point: Point2, radialFraction: number) => number

// the noise is made now, so later draws don't depend on when heights are read
export function createHeightField(rng: Rng, params: IslandParams): HeightField {
  // one noise under every octave, so octaves take no extra rng draws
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

// levels are fractions of the plateau height so they line up between islands
function terrace(height: number, params: IslandParams) {
  if (params.terraceSteps === 0 || params.plateauHeight === 0) return height
  const step = params.plateauHeight / params.terraceSteps
  // safe to port as Dart's round, since heights are never negative
  return Math.round(height / step) * step
}

// the outline's own points sit on the rim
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

// smoothstep so the slope is 0 at both ends and the plateau doesn't fold
function edgeFalloff(radialFraction: number, edgeBand: number) {
  const bandStart = 1 - edgeBand
  if (radialFraction <= bandStart) return 1
  // measured in from the rim so the rim comes out exactly 0
  const inset = (1 - radialFraction) / edgeBand
  return inset * inset * (3 - 2 * inset)
}
