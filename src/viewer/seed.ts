import { MAX_SEED } from '../generator/random'

export const DEFAULT_SEED = 42

// anything that isn't a uint32 would round or wrap onto another seed
export function seedFromQuery(query: string) {
  const param = new URLSearchParams(query).get('seed')
  // a plain Number('') is 0, so empty has to fail here rather than parse
  if (param === null || !/^\d+$/.test(param)) return DEFAULT_SEED
  const seed = Number(param)
  return seed <= MAX_SEED ? seed : DEFAULT_SEED
}

// replace, not push, so scrubbing seeds doesn't fill the back button
export function writeSeedToUrl(seed: number) {
  const url = new URL(window.location.href)
  url.searchParams.set('seed', String(seed))
  history.replaceState(history.state, '', url)
}

// the one unseeded randomness. the island it leads to is still seeded
export function randomSeed() {
  return crypto.getRandomValues(new Uint32Array(1))[0]
}
