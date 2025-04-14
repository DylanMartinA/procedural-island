import { createFbm } from './fbm'
import { footprintRadiusAt, type Point2 } from './footprint'
import { createNoise2D } from './noise'
import type { IslandParams } from './params'
import type { Rng } from './random'

export type RingLayout = {
  center: Point2
  // innermost first. the last ring is the footprint itself
  rings: Point2[][]
}

// same shape as RingLayout, one height per point
export type RingHeights = {
  center: number
  rings: number[][]
}

// each octave twice the frequency of the one before
const HEIGHT_NOISE_LACUNARITY = 2

// ring k is the footprint scaled by k / ringCount, so point i sits at the same
// angle on every ring and neighboring rings pair up point for point
export function buildRingLayout(
  footprint: Point2[],
  ringCount: number,
): RingLayout {
  const rings: Point2[][] = []
  for (let ring = 1; ring <= ringCount; ring++) {
    const scale = ring / ringCount
    rings.push(
      footprint.map((point) => ({ x: point.x * scale, y: point.y * scale })),
    )
  }
  // footprints are generated around the origin
  return { center: { x: 0, y: 0 }, rings }
}

export function topSurfaceHeights(
  layout: RingLayout,
  rng: Rng,
  params: IslandParams,
): RingHeights {
  const heightAt = createHeightField(rng, params)
  const ringCount = layout.rings.length
  return {
    center: heightAt(layout.center, 0),
    rings: layout.rings.map((ring, index) =>
      ring.map((point) => heightAt(point, (index + 1) / ringCount)),
    ),
  }
}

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
    return (
      falloff * (params.plateauHeight + params.heightNoiseAmplitude * bumps)
    )
  }
}

// the outline's own points sit on the rim. everything else is measured against
// the outline's radius in its own direction, which is what the rings' index
// over the ring count was too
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
