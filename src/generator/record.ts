import { clampParams, DEFAULT_PARAMS, type IslandParams } from './params'
import { GENERATOR_VERSION } from './version'

// what Elaris would store per user. the island gets rebuilt from it
export type IslandRecord = {
  seed: number
  generatorVersion: number
  params: IslandParams
}

// the seed and params the generator will actually use, so the record matches
// what got built
export function createIslandRecord(
  seed: number,
  params: IslandParams = DEFAULT_PARAMS,
): IslandRecord {
  return {
    seed: seed >>> 0,
    generatorVersion: GENERATOR_VERSION,
    params: clampParams(params),
  }
}
