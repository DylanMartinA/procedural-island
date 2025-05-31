import { MAX_SEED } from '../generator/random'

export const DEFAULT_SEED = 42

// the rng turns seeds into uint32s, so anything that isn't one would quietly
// round or wrap onto some other seed. those get the default instead
export function seedFromQuery(query: string) {
  const param = new URLSearchParams(query).get('seed')
  // a plain Number('') is 0, so empty has to fail here rather than parse
  if (param === null || !/^\d+$/.test(param)) return DEFAULT_SEED
  const seed = Number(param)
  return seed <= MAX_SEED ? seed : DEFAULT_SEED
}

// replace rather than push, so scrubbing through seeds doesn't leave every one
// of them in the back button
export function writeSeedToUrl(seed: number) {
  const url = new URL(window.location.href)
  url.searchParams.set('seed', String(seed))
  history.replaceState(history.state, '', url)
}

// the viewer picking a seed is the one place randomness isn't seeded. the
// island it leads to still is
export function randomSeed() {
  return crypto.getRandomValues(new Uint32Array(1))[0]
}
