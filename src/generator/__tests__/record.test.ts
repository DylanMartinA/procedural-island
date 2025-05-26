import { describe, expect, it } from 'vitest'
import { DEFAULT_PARAMS, PARAM_RANGES } from '../params'
import { createIslandRecord } from '../record'
import { GENERATOR_VERSION } from '../version'

describe('createIslandRecord', () => {
  it('stamps the current generator version', () => {
    expect(createIslandRecord(42)).toEqual({
      seed: 42,
      generatorVersion: GENERATOR_VERSION,
      params: DEFAULT_PARAMS,
    })
  })

  it('stores the params as clamped', () => {
    const params = { ...DEFAULT_PARAMS, footprintRadius: 100 }
    const record = createIslandRecord(42, params)
    expect(record.params.footprintRadius).toBe(PARAM_RANGES.footprintRadius.max)
    expect(params.footprintRadius).toBe(100)
  })

  it('stores the seed the rng sees', () => {
    expect(createIslandRecord(-1).seed).toBe(0xffffffff)
    expect(createIslandRecord(2 ** 32 + 5).seed).toBe(5)
  })
})
