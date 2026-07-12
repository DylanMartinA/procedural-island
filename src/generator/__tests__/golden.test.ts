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
  maxRivers: 0,
  riverWidth: 0.16,
  riverDepth: 0.3,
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
  base: ['1f70bf7e', '636fd8e8', '7498d0a0', '0c3e1619', '1ccccc93'],
  small: ['fc687118', 'fa58be9e', 'fe7a227f', '3bc7a021', '305d24d4'],
  large: ['b0d5829f', 'b5d67618', '5f07dbfe', 'a4d75dbf', 'defa93e0'],
  terraced: ['64d67ae0', '434be4e5', 'f8eecfe1', 'd595acfb', 'e5a320a8'],
  dense: ['689f2140', 'e14f4222', 'b77a371a', 'd21afa32', '2bbc9a8a'],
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
        Object.entries(params).filter(
          ([key]) => !['maxRivers', 'riverWidth', 'riverDepth'].includes(key),
        ),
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

    it(`match for the ${name} params with rivers`, () => {
      const withRiver = { ...params, maxRivers: 2 }
      const hashes = SEEDS.map((seed) =>
        hashMesh(generateIsland(seed, withRiver)),
      )
      expect(hashes).toEqual(RIVER_HASHES[name])
    })
  }
})
