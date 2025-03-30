import { createFbm, type FbmSettings } from './fbm'
import type { Point2 } from './footprint'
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

// each octave twice the frequency and half the amplitude of the one before. at
// the defaults the 4th octave's wavelength is only about two ring spacings,
// right at the limit of what the rings can resolve
const HEIGHT_FBM: FbmSettings = { octaves: 4, persistence: 0.5, lacunarity: 2 }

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
  // one noise under every octave, so the rng hands the underside the same state
  // it did with a single octave
  const noise = createFbm(createNoise2D(rng), HEIGHT_FBM)

  // the noise is scaled by the falloff too, so the rim stays pinned at 0
  function heightAt(point: Point2, falloff: number) {
    const bumps = noise(
      point.x * params.heightNoiseFrequency,
      point.y * params.heightNoiseFrequency,
    )
    return (
      falloff * (params.plateauHeight + params.heightNoiseAmplitude * bumps)
    )
  }

  const ringCount = layout.rings.length
  return {
    center: heightAt(layout.center, edgeFalloff(0, params.edgeBand)),
    rings: layout.rings.map((ring, index) => {
      const radialFraction = (index + 1) / ringCount
      const falloff = edgeFalloff(radialFraction, params.edgeBand)
      return ring.map((point) => heightAt(point, falloff))
    }),
  }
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
