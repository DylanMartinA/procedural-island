// seeds are uint32s
export const MAX_SEED = 0xffffffff

// mulberry32. Math.imul and >>> keep every step in 32-bit integer math,
// so a Dart port just masks with 0xffffffff where JS wraps implicitly
export function createRng(seed: number) {
  let state = seed >>> 0

  function next() {
    // wrapped every call so state never grows into a float
    state = (state + 0x6d2b79f5) >>> 0
    let t = state
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }

  function range(min: number, max: number) {
    return min + next() * (max - min)
  }

  // inclusive of both ends, unlike range
  function int(min: number, max: number) {
    return min + Math.floor(next() * (max - min + 1))
  }

  return { next, range, int }
}

// the seed itself drives the terrain. these steps get streams of their own,
// so drawing more or less in one never moves what another draws
export const RNG_STREAMS = {
  placement: 1,
  props: 2,
  river: 3,
  mist: 4,
  birds: 5,
}

// murmur3's finalizer over the seed and the stream, so neighboring seeds and
// streams start far apart in mulberry32's sequence
export function streamSeed(seed: number, stream: number) {
  let hash = (seed ^ Math.imul(stream, 0x9e3779b9)) >>> 0
  hash = Math.imul(hash ^ (hash >>> 16), 0x85ebca6b)
  hash = Math.imul(hash ^ (hash >>> 13), 0xc2b2ae35)
  return (hash ^ (hash >>> 16)) >>> 0
}

export type Rng = ReturnType<typeof createRng>
