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

describe('vertexColors', () => {
  it('blends the top from low to high grass over its height range', () => {
    // three top vertices at heights 0, 1 and 2, then two underside ones
    const positions = new Float32Array([
      0, 0, 0, 1, 1, 0, 2, 2, 0, 0, -3, 0, 1, -4, 0,
    ])
    const colors = vertexColors(positions, 3)
    expectColor(colorAt(colors, 0), PALETTE.grassLow)
    expectColor(colorAt(colors, 2), PALETTE.grassHigh)
    const halfway = PALETTE.grassLow.map(
      (channel, index) => (channel + PALETTE.grassHigh[index]) / 2,
    ) as Rgb
    expectColor(colorAt(colors, 1), halfway)
    expectColor(colorAt(colors, 3), PALETTE.earth)
    expectColor(colorAt(colors, 4), PALETTE.earth)
  })

  it('gives a flat top low grass instead of dividing by zero', () => {
    const positions = new Float32Array([0, 0, 0, 1, 0, 0, 0, -2, 0])
    const colors = vertexColors(positions, 2)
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
