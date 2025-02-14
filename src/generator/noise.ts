// 2d simplex noise, following Stefan Gustavson's public domain reference
// from "Simplex noise demystified"

import type { Rng } from './random'

const F2 = 0.5 * (Math.sqrt(3) - 1)
const G2 = (3 - Math.sqrt(3)) / 6

// x and y of the reference's 12 grad3 vectors with z dropped, so the axis
// directions show up twice, same as the reference
const GRAD_X = [1, -1, 1, -1, 1, -1, 1, -1, 0, 0, 0, 0]
const GRAD_Y = [1, 1, -1, -1, 0, 0, 0, 0, 1, -1, 1, -1]

// tables live in the closure so separately seeded noises never share state
export function createNoise2D(rng: Rng) {
  const permutation = new Uint8Array(256)
  for (let i = 0; i < 256; i++) permutation[i] = i

  // fisher-yates
  for (let i = 255; i > 0; i--) {
    const swapIndex = rng.int(0, i)
    const held = permutation[i]
    permutation[i] = permutation[swapIndex]
    permutation[swapIndex] = held
  }

  // doubled so corner lookups never need to wrap
  const perm = new Uint8Array(512)
  const permMod12 = new Uint8Array(512)
  for (let i = 0; i < 512; i++) {
    perm[i] = permutation[i & 255]
    permMod12[i] = perm[i] % 12
  }

  return function noise2D(x: number, y: number) {
    // skew into lattice space to find the cell, then unskew its origin back
    const skew = (x + y) * F2
    const i = Math.floor(x + skew)
    const j = Math.floor(y + skew)
    const unskew = (i + j) * G2
    const x0 = x - (i - unskew)
    const y0 = y - (j - unskew)

    // each cell is two triangles, this picks which one the point is in
    const i1 = x0 > y0 ? 1 : 0
    const j1 = 1 - i1

    const x1 = x0 - i1 + G2
    const y1 = y0 - j1 + G2
    const x2 = x0 - 1 + 2 * G2
    const y2 = y0 - 1 + 2 * G2

    const ii = i & 255
    const jj = j & 255
    const gradient0 = permMod12[ii + perm[jj]]
    const gradient1 = permMod12[ii + i1 + perm[jj + j1]]
    const gradient2 = permMod12[ii + 1 + perm[jj + 1]]

    // the reference's scale. peaks land around +-0.998, so [-1, 1] holds
    return (
      70 *
      (corner(gradient0, x0, y0) +
        corner(gradient1, x1, y1) +
        corner(gradient2, x2, y2))
    )
  }
}

function corner(gradient: number, x: number, y: number) {
  const falloff = 0.5 - x * x - y * y
  if (falloff < 0) return 0
  const falloffSquared = falloff * falloff
  return (
    falloffSquared *
    falloffSquared *
    (GRAD_X[gradient] * x + GRAD_Y[gradient] * y)
  )
}
