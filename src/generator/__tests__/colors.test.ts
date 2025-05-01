import { describe, expect, it } from 'vitest'
import { vertexColors } from '../colors'
import { generateIsland } from '../island'
import { DEFAULT_PARAMS } from '../params'
import { PALETTE, type Rgb } from '../palette'

function colorAt(colors: Float32Array, vertex: number) {
  return Array.from(colors.subarray(vertex * 3, vertex * 3 + 3))
}

function expectColor(actual: number[], expected: Rgb) {
  actual.forEach((channel, index) => {
    expect(channel).toBeCloseTo(expected[index], 6)
  })
}

function upNormals(vertexCount: number) {
  const normals = new Float32Array(vertexCount * 3)
  for (let vertex = 0; vertex < vertexCount; vertex++) {
    normals[vertex * 3 + 1] = 1
  }
  return normals
}

function halfway(from: Rgb, to: Rgb) {
  return from.map((channel, index) => (channel + to[index]) / 2) as Rgb
}

describe('vertexColors', () => {
  it('blends flat ground from low to high grass over its height range', () => {
    // three top vertices at heights 0, 1 and 2, then two underside ones
    const positions = new Float32Array([
      0, 0, 0, 1, 1, 0, 2, 2, 0, 0, -3, 0, 1, -4, 0,
    ])
    const colors = vertexColors(positions, upNormals(5), 3)
    expectColor(colorAt(colors, 0), PALETTE.grassLow)
    expectColor(colorAt(colors, 2), PALETTE.grassHigh)
    expectColor(
      colorAt(colors, 1),
      halfway(PALETTE.grassLow, PALETTE.grassHigh),
    )
  })

  it('turns steep ground on the top to dirt', () => {
    const positions = new Float32Array([0, 0, 0, 1, 0, 0, 2, 0, 0, 3, 0, 0])
    const normals = upNormals(4)
    // about 30, 44 and 60 degrees. the middle one's cosine sits right
    // between the two limits, where smoothstep gives half
    const slopes = [0.87, 0.725, 0.5]
    slopes.forEach((normalY, index) => {
      const vertex = index + 1
      normals[vertex * 3] = Math.sqrt(1 - normalY * normalY)
      normals[vertex * 3 + 1] = normalY
    })
    const colors = vertexColors(positions, normals, 4)
    expectColor(colorAt(colors, 1), PALETTE.grassLow)
    expectColor(colorAt(colors, 2), halfway(PALETTE.grassLow, PALETTE.dirt))
    expectColor(colorAt(colors, 3), PALETTE.dirt)
  })

  it('bands the underside by depth, the deepest point in the last band', () => {
    const bandCount = PALETTE.strata.length
    // one top vertex, then one underside vertex in the middle of each band,
    // then the deepest point at depth 1
    const positions = new Float32Array((bandCount + 2) * 3)
    for (let band = 0; band < bandCount; band++) {
      positions[(band + 1) * 3 + 1] = -(band + 0.5) / bandCount
    }
    positions[(bandCount + 1) * 3 + 1] = -1
    const colors = vertexColors(positions, upNormals(bandCount + 2), 1)
    for (let band = 0; band < bandCount; band++) {
      expectColor(colorAt(colors, band + 1), PALETTE.strata[band])
    }
    expectColor(colorAt(colors, bandCount + 1), PALETTE.strata[bandCount - 1])
  })

  it('gives a flat top low grass instead of dividing by zero', () => {
    const positions = new Float32Array([0, 0, 0, 1, 0, 0, 0, -2, 0])
    const colors = vertexColors(positions, upNormals(3), 2)
    expectColor(colorAt(colors, 0), PALETTE.grassLow)
    expectColor(colorAt(colors, 1), PALETTE.grassLow)
  })
})

describe('island colors', () => {
  it('gives every vertex a color inside 0 to 1', () => {
    for (const plateauHeight of [0, DEFAULT_PARAMS.plateauHeight]) {
      for (let seed = 0; seed < 20; seed++) {
        const island = generateIsland(seed, {
          ...DEFAULT_PARAMS,
          plateauHeight,
        })
        expect(island.colors.length).toBe(island.positions.length)
        for (const channel of island.colors) {
          expect(channel).toBeGreaterThanOrEqual(0)
          expect(channel).toBeLessThanOrEqual(1)
        }
      }
    }
  })
})
