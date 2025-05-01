import { PALETTE, type Rgb } from './palette'

// slope cosines, read off the normal's y. grass starts giving way to dirt at
// about 32 degrees and is gone by about 53. at the defaults that leaves the
// plateau green and browns the steepest parts of the edge band, and the rim
// itself, whose normals lean out with the cliff faces below it
const GRASS_STEEPEST = 0.85
const DIRT_FLATTEST = 0.6

// three floats per vertex. the top's vertices come first in positions, the
// rest are the underside
export function vertexColors(
  positions: Float32Array,
  normals: Float32Array,
  topVertexCount: number,
) {
  let peak = 0
  let deepest = 0
  for (let vertex = 0; vertex < positions.length / 3; vertex++) {
    const height = positions[vertex * 3 + 1]
    if (vertex < topVertexCount) peak = Math.max(peak, height)
    else deepest = Math.min(deepest, height)
  }
  const colors = new Float32Array(positions.length)
  for (let vertex = 0; vertex < positions.length / 3; vertex++) {
    const height = positions[vertex * 3 + 1]
    if (vertex >= topVertexCount) {
      colors.set(strataColor(height / deepest), vertex * 3)
      continue
    }
    // at plateau height 0 the whole top is flat at 0 and there's no range
    const heightFraction = peak > 0 ? height / peak : 0
    const grass = mix(PALETTE.grassLow, PALETTE.grassHigh, heightFraction)
    const steepness = smoothstep(
      GRASS_STEEPEST,
      DIRT_FLATTEST,
      normals[vertex * 3 + 1],
    )
    colors.set(mix(grass, PALETTE.dirt, steepness), vertex * 3)
  }
  return colors
}

// depthFraction runs from 0 at the rim to 1 at the deepest point. the deepest
// point itself would land one past the last band
function strataColor(depthFraction: number) {
  const bandCount = PALETTE.strata.length
  const band = Math.min(Math.floor(depthFraction * bandCount), bandCount - 1)
  return PALETTE.strata[band]
}

function mix(from: Rgb, to: Rgb, amount: number): Rgb {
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
