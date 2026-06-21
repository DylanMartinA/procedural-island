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

// a wall between two depths below the rim, as two triangles
function quad(top: number, bottom: number): Corner[][] {
  return [
    [
      [0, -top, 0],
      [1, -top, 0],
      [0, -bottom, 0],
    ],
    [
      [1, -top, 0],
      [1, -bottom, 0],
      [0, -bottom, 0],
    ],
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
    const colors = faceColors(positions, indices, 3, [], new Set())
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
    const colors = faceColors(positions, indices, 4, [], new Set())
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

  it('bands the underside by stratum, ledges with the one above', () => {
    // strata starting 2 and 4 below the rim. a wall from 0.5 down to 1.8, the
    // ledge under it from 1.8 to 2, the next wall from 2 to 3.5, then a face
    // from 4 to 5 in the last stratum. a ledge and a wall each as the two
    // halves of a quad
    const { positions, indices } = buildMesh([
      flatTriangle(0),
      ...quad(0.5, 1.8),
      ...quad(1.8, 2),
      ...quad(2, 3.5),
      quad(4, 5)[0],
    ])
    const colors = faceColors(positions, indices, 1, [2, 4], new Set())
    const { strata } = PALETTE
    for (const triangle of [1, 2, 3, 4]) {
      expectColor(colorOf(colors, triangle), strata[0])
    }
    expectColor(colorOf(colors, 5), strata[1])
    expectColor(colorOf(colors, 6), strata[1])
    expectColor(colorOf(colors, 7), strata[strata.length - 1])
  })

  it('starts the colors over when there are more strata than colors', () => {
    // a face in each of 8 strata
    const strataStarts = [1, 2, 3, 4, 5, 6, 7]
    const faces = [0, ...strataStarts].map(
      (depth) => quad(depth + 0.2, depth + 0.8)[0],
    )
    const { positions, indices } = buildMesh([flatTriangle(0), ...faces])
    const colors = faceColors(positions, indices, 1, strataStarts, new Set())
    const { strata } = PALETTE
    const expected = [0, 1, 2, 3, 4, 0, 1, strata.length - 1]
    expected.forEach((band, stratum) => {
      expectColor(colorOf(colors, stratum + 1), strata[band])
    })
  })

  it('gives a flat top low grass instead of dividing by zero', () => {
    const { positions, indices } = buildMesh([
      flatTriangle(0),
      flatTriangle(0),
      flatTriangle(-2),
    ])
    const colors = faceColors(positions, indices, 2, [], new Set())
    expectColor(colorOf(colors, 0), PALETTE.grassLow)
    expectColor(colorOf(colors, 1), PALETTE.grassLow)
  })

  it('colors faces on a riverbed and the faces touching it', () => {
    const { positions, indices } = buildMesh([
      flatTriangle(0),
      flatTriangle(0),
      flatTriangle(0),
      flatTriangle(0),
    ])
    // all of the first triangle's corners, two of the second's, one of the
    // third's
    const riverbed = new Set([0, 1, 2, 3, 4, 6])
    const colors = faceColors(positions, indices, 4, [], riverbed)
    expectColor(colorOf(colors, 0), PALETTE.riverbed)
    expectColor(colorOf(colors, 1), PALETTE.riverBank)
    expectColor(colorOf(colors, 2), PALETTE.riverBank)
    expectColor(colorOf(colors, 3), PALETTE.grassLow)
  })
})

describe('island colors', () => {
  it('gives every face a color inside 0 to 1', () => {
    for (const plateauHeight of [0, DEFAULT_PARAMS.plateauHeight]) {
      for (let seed = 0; seed < 5; seed++) {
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

  it('has riverbed faces only where there is a river', () => {
    function riverbedFaces(riverCount: number) {
      const { faceColors, terrain } = generateIsland(42, {
        ...DEFAULT_PARAMS,
        riverCount,
      })
      let count = 0
      for (let face = 0; face < terrain.topTriangleCount; face++) {
        const color = colorOf(faceColors, face)
        if (
          color.every(
            (channel, index) =>
              channel === Math.fround(PALETTE.riverbed[index]),
          )
        ) {
          count++
        }
      }
      return count
    }
    expect(riverbedFaces(1)).toBeGreaterThan(0)
    expect(riverbedFaces(0)).toBe(0)
  })
})
