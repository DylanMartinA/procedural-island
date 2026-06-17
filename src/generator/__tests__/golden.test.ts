import { describe, expect, it } from 'vitest'
import { hashMesh } from '../hash'
import { generateIsland } from '../island'
import type { IslandParams } from '../params'
import { loadIslandRecord } from '../record'
import { GENERATOR_VERSION } from '../version'

// these hashes only ever change together with a GENERATOR_VERSION bump, and
// HASHED_AT_VERSION moves along with it. one failing without a bump means
// stored islands would rebuild differently
const HASHED_AT_VERSION = 3

// written out rather than taken from DEFAULT_PARAMS, which can change without
// a bump since a stored record keeps its own params
const BASE: IslandParams = {
  footprintRadius: 6,
  footprintIrregularity: 0.35,
  footprintNoiseFrequency: 0.65,
  footprintWarp: 0.5,
  footprintElongation: 1.3,
  footprintLobeChance: 0.5,
  footprintLobeSize: 0.4,
  footprintPoints: 64,
  topPointSpacing: 0.08,
  plateauHeight: 1.2,
  edgeBand: 0.45,
  heightNoiseFrequency: 0.25,
  heightNoiseAmplitude: 0.75,
  heightNoiseOctaves: 4,
  heightNoisePersistence: 0.5,
  terraceSteps: 0,
  undersideRingCount: 8,
  undersideDepthRatio: 1.32,
  undersideNoiseFrequency: 0.5,
  undersideNoiseShare: 0.4,
  riverCount: 0,
}

const PARAM_SETS: Record<string, IslandParams> = {
  base: BASE,
  small: {
    ...BASE,
    footprintRadius: 2,
    footprintIrregularity: 0,
    heightNoiseOctaves: 1,
    undersideRingCount: 1,
  },
  large: {
    ...BASE,
    footprintRadius: 14,
    footprintElongation: 2,
    footprintLobeChance: 1,
  },
  terraced: {
    ...BASE,
    plateauHeight: 2,
    heightNoiseAmplitude: 1.5,
    terraceSteps: 4,
  },
  dense: {
    ...BASE,
    footprintPoints: 128,
    topPointSpacing: 0.04,
    undersideRingCount: 32,
  },
}

const SEEDS = [0, 1, 42, 1234, 4294967295]

// the ones from version 2, before rivers. these shouldn't ever change
const GOLDEN_HASHES: Record<string, string[]> = {
  base: ['9b6886fd', 'faf613aa', '5e6056b1', '0c3e1619', 'f2f8f823'],
  small: ['595e00c7', 'f4d23e55', '02363b35', '3bc7a021', '1f207841'],
  large: ['2c12b13f', 'fbb9e786', 'ba9e72d8', 'a4d75dbf', '57cd0902'],
  terraced: ['3496cf40', 'd0849170', 'de9418c2', 'd595acfb', 'fc6db1ed'],
  dense: ['3d149ca0', '579f7fbb', 'c13a8b0f', 'd21afa32', 'b0514a6a'],
}

const RIVER_HASHES: Record<string, string[]> = {
  base: ['2b3365cb', '3aa98543', 'c5507036', '4a9c0c5a', '0d601a01'],
  small: ['fe18f900', 'd03c41b8', '4d1d1875', '0832a67c', '957db705'],
  large: ['dba2589b', 'ceb63b0f', 'f1116b61', 'eb16ad1b', '4954c85a'],
  terraced: ['7270d5f9', '9a410c8a', '64b7888c', 'fa8d65da', '331e7718'],
  dense: ['e3544316', '5665b0f9', '39c93a14', '33c6b406', '720a3b7f'],
}

describe('golden hashes', () => {
  it('were taken at the current generator version', () => {
    expect(GENERATOR_VERSION).toBe(HASHED_AT_VERSION)
  })

  for (const [name, params] of Object.entries(PARAM_SETS)) {
    it(`still match for the ${name} params`, () => {
      const hashes = SEEDS.map((seed) => hashMesh(generateIsland(seed, params)))
      expect(hashes).toEqual(GOLDEN_HASHES[name])
    })

    it(`still match for the ${name} params from a version 2 record`, () => {
      const riverless = Object.fromEntries(
        Object.entries(params).filter(([key]) => key !== 'riverCount'),
      )
      const hashes = SEEDS.map((seed) => {
        const json = JSON.stringify({
          seed,
          generatorVersion: 2,
          params: riverless,
        })
        const record = loadIslandRecord(json)
        return hashMesh(generateIsland(record.seed, record.params))
      })
      expect(hashes).toEqual(GOLDEN_HASHES[name])
    })

    it(`match for the ${name} params with a river`, () => {
      const withRiver = { ...params, riverCount: 1 }
      const hashes = SEEDS.map((seed) =>
        hashMesh(generateIsland(seed, withRiver)),
      )
      expect(hashes).toEqual(RIVER_HASHES[name])
    })
  }
})
