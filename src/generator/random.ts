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

  return { next }
}
