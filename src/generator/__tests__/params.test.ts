import { describe, expect, it } from 'vitest'
import {
  clampParams,
  DEFAULT_PARAMS,
  PARAM_RANGES,
  type IslandParams,
} from '../params'

const KEYS = Object.keys(PARAM_RANGES) as (keyof IslandParams)[]

// a tall plateau keeps the height noise cap out of the way of the range checks
const TALL = {
  ...DEFAULT_PARAMS,
  plateauHeight: PARAM_RANGES.plateauHeight.max,
}

describe('clampParams', () => {
  it('leaves the defaults unchanged', () => {
    expect(clampParams(DEFAULT_PARAMS)).toEqual(DEFAULT_PARAMS)
  })

  it('has a range for every param', () => {
    expect([...KEYS].sort()).toEqual(Object.keys(DEFAULT_PARAMS).sort())
  })

  it('pulls each field back to the nearest end of its range', () => {
    for (const key of KEYS) {
      const { min, max } = PARAM_RANGES[key]
      expect(clampParams({ ...TALL, [key]: min - 1 })[key], key).toBe(min)
      expect(clampParams({ ...TALL, [key]: max + 1 })[key], key).toBe(max)
      expect(clampParams({ ...TALL, [key]: -Infinity })[key], key).toBe(min)
      expect(clampParams({ ...TALL, [key]: Infinity })[key], key).toBe(max)
    }
  })

  it('keeps values that are already inside their range', () => {
    for (const key of KEYS) {
      const { min, max } = PARAM_RANGES[key]
      expect(clampParams({ ...TALL, [key]: min })[key], key).toBe(min)
      expect(clampParams({ ...TALL, [key]: max })[key], key).toBe(max)
    }
  })

  it('rounds counts to whole numbers and leaves the rest alone', () => {
    const clamped = clampParams({
      ...DEFAULT_PARAMS,
      footprintPoints: 63.6,
      topRingCount: 15.4,
      undersideRingCount: 8.5,
      heightNoiseOctaves: 3.6,
      footprintRadius: 6.4,
    })
    expect(clamped.footprintPoints).toBe(64)
    expect(clamped.topRingCount).toBe(15)
    expect(clamped.undersideRingCount).toBe(9)
    expect(clamped.heightNoiseOctaves).toBe(4)
    expect(clamped.footprintRadius).toBe(6.4)
  })

  it('caps the height noise at the plateau height', () => {
    const clamped = clampParams({
      ...DEFAULT_PARAMS,
      plateauHeight: 1,
      heightNoiseAmplitude: 3,
    })
    expect(clamped.heightNoiseAmplitude).toBe(1)
  })

  it('replaces NaN with the default', () => {
    for (const key of KEYS) {
      const clamped = clampParams({ ...DEFAULT_PARAMS, [key]: NaN })
      expect(clamped[key], key).toBe(DEFAULT_PARAMS[key])
    }
  })

  it('leaves the params passed in untouched', () => {
    const params = { ...DEFAULT_PARAMS, footprintPoints: 1000 }
    clampParams(params)
    expect(params.footprintPoints).toBe(1000)
  })
})
