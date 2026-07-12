import { describe, expect, it } from 'vitest'
import { hashMesh } from '../hash'
import { generateIsland } from '../island'
import { DEFAULT_PARAMS, PARAM_RANGES } from '../params'
import {
  createIslandRecord,
  loadIslandRecord,
  saveIslandRecord,
} from '../record'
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

// a saved default record with some of its fields swapped out
function recordJson(fields: Record<string, unknown>) {
  const saved = JSON.parse(saveIslandRecord(createIslandRecord(42)))
  return JSON.stringify({ ...saved, ...fields })
}

function paramsJson(fields: Record<string, unknown>) {
  return recordJson({ params: { ...DEFAULT_PARAMS, ...fields } })
}

const RIVER_KEYS = ['maxRivers', 'riverWidth', 'riverDepth']

// the default params as version 2 knew them, from before rivers
function riverlessJson(fields: Record<string, unknown> = {}) {
  const params = Object.fromEntries(
    Object.entries(DEFAULT_PARAMS).filter(([key]) => !RIVER_KEYS.includes(key)),
  )
  return recordJson({ generatorVersion: 2, params: { ...params, ...fields } })
}

describe('saving and loading island records', () => {
  it('loads what was saved', () => {
    const record = createIslandRecord(1234, {
      ...DEFAULT_PARAMS,
      footprintRadius: 9.5,
      terraceSteps: 3,
    })
    expect(loadIslandRecord(saveIslandRecord(record))).toEqual(record)
  })

  it('clamps params that are out of range', () => {
    const json = paramsJson({ footprintRadius: 100, undersideRingCount: 7.6 })
    const { params } = loadIslandRecord(json)
    expect(params.footprintRadius).toBe(PARAM_RANGES.footprintRadius.max)
    expect(params.undersideRingCount).toBe(8)
  })

  it('rejects anything that is not a json object', () => {
    expect(() => loadIslandRecord('{"seed": 4')).toThrow(/isn't valid json/)
    expect(() => loadIslandRecord('')).toThrow(/isn't valid json/)
    for (const json of ['null', '[]', '42', '"island"']) {
      expect(() => loadIslandRecord(json), json).toThrow(
        'island record should be a json object',
      )
    }
  })

  it('rejects records from another generator version', () => {
    expect(() =>
      loadIslandRecord(recordJson({ generatorVersion: GENERATOR_VERSION + 1 })),
    ).toThrow(`from generator version ${GENERATOR_VERSION + 1}`)
    expect(() =>
      loadIslandRecord(recordJson({ generatorVersion: undefined })),
    ).toThrow('island record has no generator version')
    expect(() =>
      loadIslandRecord(recordJson({ generatorVersion: '1' })),
    ).toThrow('island record has no generator version')
    expect(() => loadIslandRecord(recordJson({ generatorVersion: 1 }))).toThrow(
      'from generator version 1',
    )
  })

  it('loads version 2 records with rivers off, as the current version', () => {
    expect(loadIslandRecord(riverlessJson())).toEqual({
      seed: 42,
      generatorVersion: GENERATOR_VERSION,
      params: { ...DEFAULT_PARAMS, maxRivers: 0 },
    })
  })

  it('reads version 2 params as version 2 had them', () => {
    for (const key of RIVER_KEYS) {
      expect(() => loadIslandRecord(riverlessJson({ [key]: 1 }))).toThrow(
        `island record has an unknown param ${key}`,
      )
    }
    expect(() =>
      loadIslandRecord(riverlessJson({ footprintRadius: undefined })),
    ).toThrow('island record is missing param footprintRadius')
    const { params } = loadIslandRecord(riverlessJson({ footprintRadius: 100 }))
    expect(params.footprintRadius).toBe(PARAM_RANGES.footprintRadius.max)
  })

  it('rejects seeds the generator would not use as they are', () => {
    for (const seed of [-1, 1.5, 2 ** 32, '42', null, undefined]) {
      expect(
        () => loadIslandRecord(recordJson({ seed })),
        String(seed),
      ).toThrow(/island record seed/)
    }
  })

  it('rejects params that are missing, unknown or not numbers', () => {
    expect(() => loadIslandRecord(recordJson({ params: [] }))).toThrow(
      'island record params should be a json object',
    )
    expect(() =>
      loadIslandRecord(paramsJson({ footprintRadius: undefined })),
    ).toThrow('island record is missing param footprintRadius')
    expect(() =>
      loadIslandRecord(paramsJson({ footprintRadius: '6' })),
    ).toThrow('island record param footprintRadius should be a number, not "6"')
    expect(() => loadIslandRecord(paramsJson({ treeCount: 3 }))).toThrow(
      'island record has an unknown param treeCount',
    )
    expect(() => loadIslandRecord(paramsJson({ toString: 3 }))).toThrow(
      'island record has an unknown param toString',
    )
  })
})

describe('island record round trip', () => {
  it('rebuilds the same island from a saved and loaded record', () => {
    const params = {
      ...DEFAULT_PARAMS,
      footprintRadius: 9.5,
      footprintIrregularity: 0.1 + 0.2,
      footprintLobeChance: 1,
      terraceSteps: 3,
    }
    for (const seed of [7, 42, 4294967295]) {
      const original = hashMesh(generateIsland(seed, params))
      const json = saveIslandRecord(createIslandRecord(seed, params))
      const loaded = loadIslandRecord(json)
      const rebuilt = hashMesh(generateIsland(loaded.seed, loaded.params))
      expect(rebuilt, `seed ${seed}`).toBe(original)
    }
  })
})
