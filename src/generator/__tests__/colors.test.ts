import { describe, expect, it } from 'vitest'
import { faceColors } from '../colors'
import { generateIsland } from '../island'
import { DEFAULT_PARAMS } from '../params'
import { PALETTE, type Rgb } from '../palette'

type Corner = [x: number, y: number, z: number]

// every triangle gets its own three vertices, in the order given
function buildMesh(triangles: Corner[][]) {
  const corners = triangles.flat()
  return {
    positions: new Float32Array(corners.flat()),
    indices: new Uint32Array(corners.map((_, index) => index)),
  }
}

// flat, facing up, at the given height
function flatTriangle(height: number): Corner[] {
  return [
    [0, height, 0],
    [0, height, 1],
    [1, height, 0],
  ]
}

function colorOf(colors: Float32Array, triangle: number) {
  return Array.from(colors.subarray(triangle * 3, triangle * 3 + 3))
}

function expectColor(actual: number[], expected: Rgb) {
  actual.forEach((channel, index) => {
    expect(channel).toBeCloseTo(expected[index], 6)
  })
}

function halfway(from: Rgb, to: Rgb) {
  return from.map((channel, index) => (channel + to[index]) / 2) as Rgb
}

describe('faceColors', () => {
  it('blends flat ground from low to high grass over its height range', () => {
    const { positions, indices } = buildMesh([
      flatTriangle(0),
      flatTriangle(1),
      flatTriangle(2),
    ])
    const colors = faceColors(positions, indices, 3)
    expectColor(colorOf(colors, 0), PALETTE.grassLow)
    expectColor(
      colorOf(colors, 1),
      halfway(PALETTE.grassLow, PALETTE.grassHigh),
    )
    expectColor(colorOf(colors, 2), PALETTE.grassHigh)
  })

  it('turns steep ground on the top to dirt', () => {
    // tilted about the z axis by the angle whose cosine is normalY
    function slopedTriangle(normalY: number): Corner[] {
      const rise = Math.sqrt(1 - normalY * normalY) / normalY
      return [
        [0, 0, 0],
        [0, 0, 1],
        [1, rise, 0],
      ]
    }
    // about 30, 44 and 60 degrees. the middle one's cosine sits right
    // between the two limits, where smoothstep gives half. the flat one at
    // height 2 keeps the sloped ones' heights at the low end of the range
    const { positions, indices } = buildMesh([
      slopedTriangle(0.87),
      slopedTriangle(0.725),
      slopedTriangle(0.5),
      flatTriangle(2),
    ])
    const colors = faceColors(positions, indices, 4)
    const peak = 2
    const grassAt = (triangle: number) => {
      const height = positions[indices[triangle * 3 + 2] * 3 + 1] / 3
      return PALETTE.grassLow.map(
        (channel, index) =>
          channel + (PALETTE.grassHigh[index] - channel) * (height / peak),
      ) as Rgb
    }
    expectColor(colorOf(colors, 0), grassAt(0))
    expectColor(colorOf(colors, 1), halfway(grassAt(1), PALETTE.dirt))
    expectColor(colorOf(colors, 2), PALETTE.dirt)
  })

  it('bands the underside by depth, both halves of a quad together', () => {
    // one top face, then a quad from depth 1 to 2 split in two, then a face
    // from 2 down to 2.8. their middles sit at 1.5 and 2.4, so 0.625 and 1 of
    // the way down. the quad's centroids at 0.56 and 0.69 straddle the band
    // edge at 4 / 6, which split quads into teeth before
    const { positions, indices } = buildMesh([
      flatTriangle(0),
      [
        [0, -1, 0],
        [1, -1, 0],
        [0, -2, 0],
      ],
      [
        [1, -1, 0],
        [1, -2, 0],
        [0, -2, 0],
      ],
      [
        [0, -2, 0],
        [1, -2, 0],
        [0, -2.8, 0],
      ],
    ])
    const colors = faceColors(positions, indices, 1)
    const bandCount = PALETTE.strata.length
    const quadBand = PALETTE.strata[Math.floor(0.625 * bandCount)]
    expectColor(colorOf(colors, 1), quadBand)
    expectColor(colorOf(colors, 2), quadBand)
    expectColor(colorOf(colors, 3), PALETTE.strata[bandCount - 1])
  })

  it('gives a flat top low grass instead of dividing by zero', () => {
    const { positions, indices } = buildMesh([
      flatTriangle(0),
      flatTriangle(0),
      flatTriangle(-2),
    ])
    const colors = faceColors(positions, indices, 2)
    expectColor(colorOf(colors, 0), PALETTE.grassLow)
    expectColor(colorOf(colors, 1), PALETTE.grassLow)
  })
})

describe('island colors', () => {
  it('gives every face a color inside 0 to 1', () => {
    for (const plateauHeight of [0, DEFAULT_PARAMS.plateauHeight]) {
      for (let seed = 0; seed < 20; seed++) {
        const island = generateIsland(seed, {
          ...DEFAULT_PARAMS,
          plateauHeight,
        })
        expect(island.faceColors.length).toBe(island.indices.length)
        for (const channel of island.faceColors) {
          expect(channel).toBeGreaterThanOrEqual(0)
          expect(channel).toBeLessThanOrEqual(1)
        }
      }
    }
  })
})
