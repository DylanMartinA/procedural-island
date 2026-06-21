import { PALETTE, type Rgb } from './palette'

// slope cosines, read off the face normal's y. grass starts giving way to dirt
// at about 32 degrees and is gone by about 53
const GRASS_STEEPEST = 0.85
const DIRT_FLATTEST = 0.6

// three floats per triangle, in index order. a color per vertex blended across
// every face sharing it, so the strata bands and the dirt smeared out over
// whole ring gaps. one per face keeps the edges sharp. the top's triangles come
// first in indices, the rest are the underside. strataStarts are depths below
// the rim, see Underside. riverbed is the top vertices on rivers' beds, see
// River
export function faceColors(
  positions: Float32Array,
  indices: Uint32Array,
  topTriangleCount: number,
  strataStarts: number[],
  riverbed: Set<number>,
) {
  const triangleCount = indices.length / 3
  const heights = new Float64Array(triangleCount)
  let peak = 0
  for (let triangle = 0; triangle < triangleCount; triangle++) {
    const [a, b, c] = indices.subarray(triangle * 3, triangle * 3 + 3)
    const cornerHeights = [a, b, c].map((vertex) => positions[vertex * 3 + 1])
    if (triangle < topTriangleCount) {
      const height =
        (cornerHeights[0] + cornerHeights[1] + cornerHeights[2]) / 3
      heights[triangle] = height
      peak = Math.max(peak, height)
      continue
    }
    // the middle of the face's span rather than its centroid. the two halves of
    // a quad between rings have their centroids at different depths, and a band
    // edge falling between them made a row of teeth
    heights[triangle] =
      (Math.min(...cornerHeights) + Math.max(...cornerHeights)) / 2
  }

  const colors = new Float32Array(triangleCount * 3)
  for (let triangle = 0; triangle < triangleCount; triangle++) {
    const height = heights[triangle]
    if (triangle >= topTriangleCount) {
      colors.set(strataColor(-height, strataStarts), triangle * 3)
      continue
    }
    const corners = indices.subarray(triangle * 3, triangle * 3 + 3)
    const onBed = [...corners].filter((vertex) => riverbed.has(vertex)).length
    if (onBed > 0) {
      const color = onBed === 3 ? PALETTE.riverbed : PALETTE.riverBank
      colors.set(color, triangle * 3)
      continue
    }
    // at plateau height 0 the whole top is flat at 0 and there's no range
    const heightFraction = peak > 0 ? height / peak : 0
    const grass = mix(PALETTE.grassLow, PALETTE.grassHigh, heightFraction)
    const steepness = smoothstep(
      GRASS_STEEPEST,
      DIRT_FLATTEST,
      faceNormalY(positions, indices, triangle),
    )
    colors.set(mix(grass, PALETTE.dirt, steepness), triangle * 3)
  }
  return colors
}

function faceNormalY(
  positions: Float32Array,
  indices: Uint32Array,
  triangle: number,
) {
  const a = indices[triangle * 3] * 3
  const b = indices[triangle * 3 + 1] * 3
  const c = indices[triangle * 3 + 2] * 3
  const abX = positions[b] - positions[a]
  const abY = positions[b + 1] - positions[a + 1]
  const abZ = positions[b + 2] - positions[a + 2]
  const acX = positions[c] - positions[a]
  const acY = positions[c + 1] - positions[a + 1]
  const acZ = positions[c + 2] - positions[a + 2]
  const normalX = abY * acZ - abZ * acY
  const normalY = abZ * acX - abX * acZ
  const normalZ = abX * acY - abY * acX
  const length = Math.sqrt(
    normalX * normalX + normalY * normalY + normalZ * normalZ,
  )
  return normalY / length
}

// a band per stratum, so the colors change where the rock steps in instead
// of at even shares of the depth. a ledge faces down, the underside of the
// stratum above it, so it takes that one's color. the last stratum, the one
// the tips hang from, always gets the last color
function strataColor(depth: number, strataStarts: number[]) {
  const stratum = strataStarts.filter((start) => depth > start).length
  const last = PALETTE.strata.length - 1
  if (stratum === strataStarts.length) return PALETTE.strata[last]
  // more strata than colors start over from the top, short of the last one
  return PALETTE.strata[stratum % last]
}

export function mix(from: Rgb, to: Rgb, amount: number): Rgb {
  return [
    from[0] + (to[0] - from[0]) * amount,
    from[1] + (to[1] - from[1]) * amount,
    from[2] + (to[2] - from[2]) * amount,
  ]
}

// 0 at edge0 to 1 at edge1, eased at both ends. the edges can run either way
function smoothstep(edge0: number, edge1: number, value: number) {
  const t = Math.min(Math.max((value - edge0) / (edge1 - edge0), 0), 1)
  return t * t * (3 - 2 * t)
}
