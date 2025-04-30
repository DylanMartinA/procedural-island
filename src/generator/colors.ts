import { PALETTE, type Rgb } from './palette'

// three floats per vertex. the top's vertices come first in positions, the
// rest are the underside
export function vertexColors(positions: Float32Array, topVertexCount: number) {
  let peak = 0
  for (let vertex = 0; vertex < topVertexCount; vertex++) {
    peak = Math.max(peak, positions[vertex * 3 + 1])
  }
  const colors = new Float32Array(positions.length)
  for (let vertex = 0; vertex < positions.length / 3; vertex++) {
    const height = positions[vertex * 3 + 1]
    // at plateau height 0 the whole top is flat at 0 and there's no range
    const heightFraction = peak > 0 ? height / peak : 0
    const color =
      vertex < topVertexCount
        ? mix(PALETTE.grassLow, PALETTE.grassHigh, heightFraction)
        : PALETTE.earth
    colors.set(color, vertex * 3)
  }
  return colors
}

function mix(from: Rgb, to: Rgb, amount: number): Rgb {
  return [
    from[0] + (to[0] - from[0]) * amount,
    from[1] + (to[1] - from[1]) * amount,
    from[2] + (to[2] - from[2]) * amount,
  ]
}
