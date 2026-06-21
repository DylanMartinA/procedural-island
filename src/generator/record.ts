import {
  clampParams,
  DEFAULT_PARAMS,
  PARAM_RANGES,
  type IslandParams,
} from './params'
import { MAX_SEED } from './random'
import { GENERATOR_VERSION } from './version'

// what Elaris would store per user. the island gets rebuilt from it
export type IslandRecord = {
  seed: number
  generatorVersion: number
  params: IslandParams
}

const PARAM_KEYS = Object.keys(PARAM_RANGES) as (keyof IslandParams)[]

// version 2 came before rivers. its islands are what this version builds with
// them off
const RIVERLESS_VERSION = 2
const RIVERS_OFF: Partial<IslandParams> = {
  riverCount: 0,
  riverWidth: DEFAULT_PARAMS.riverWidth,
  riverDepth: DEFAULT_PARAMS.riverDepth,
}
const RIVERLESS_KEYS = PARAM_KEYS.filter(
  (key) => !Object.hasOwn(RIVERS_OFF, key),
)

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

export function saveIslandRecord(record: IslandRecord) {
  return JSON.stringify(record)
}

// throws on anything that wouldn't rebuild the island that was saved
export function loadIslandRecord(json: string): IslandRecord {
  let parsed: unknown
  try {
    parsed = JSON.parse(json)
  } catch (error) {
    throw new Error(`island record isn't valid json (${error})`)
  }
  if (!isPlainObject(parsed)) {
    throw new Error('island record should be a json object')
  }
  const { seed, generatorVersion, params } = parsed
  if (typeof generatorVersion !== 'number') {
    throw new Error('island record has no generator version')
  }
  if (
    generatorVersion !== GENERATOR_VERSION &&
    generatorVersion !== RIVERLESS_VERSION
  ) {
    throw new Error(
      `island record is from generator version ${generatorVersion}, ` +
        `this is version ${GENERATOR_VERSION}`,
    )
  }
  if (typeof seed !== 'number' || !Number.isInteger(seed)) {
    throw new Error(
      `island record seed should be a whole number, not ${JSON.stringify(seed)}`,
    )
  }
  if (seed < 0 || seed > MAX_SEED) {
    throw new Error(`island record seed ${seed} is outside 0 to ${MAX_SEED}`)
  }
  // loads as the current version, since that builds the same island from it
  const read =
    generatorVersion === RIVERLESS_VERSION
      ? { ...readParams(params, RIVERLESS_KEYS), ...RIVERS_OFF }
      : readParams(params, PARAM_KEYS)
  return {
    seed,
    generatorVersion: GENERATOR_VERSION,
    params: clampParams(read as IslandParams),
  }
}

function readParams(value: unknown, keys: (keyof IslandParams)[]) {
  if (!isPlainObject(value)) {
    throw new Error('island record params should be a json object')
  }
  const unknownKey = Object.keys(value).find(
    (key) => !keys.includes(key as keyof IslandParams),
  )
  if (unknownKey !== undefined) {
    throw new Error(`island record has an unknown param ${unknownKey}`)
  }
  const entries = keys.map((key) => {
    const field = value[key]
    if (field === undefined) {
      throw new Error(`island record is missing param ${key}`)
    }
    if (typeof field !== 'number') {
      throw new Error(
        `island record param ${key} should be a number, not ${JSON.stringify(field)}`,
      )
    }
    return [key, field]
  })
  return Object.fromEntries(entries) as Partial<IslandParams>
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}
