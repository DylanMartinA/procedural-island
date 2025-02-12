// 2d simplex noise, following Stefan Gustavson's public domain reference
// from "Simplex noise demystified"

const F2 = 0.5 * (Math.sqrt(3) - 1)
const G2 = (3 - Math.sqrt(3)) / 6

// x and y of the reference's 12 grad3 vectors with z dropped, so the axis
// directions show up twice, same as the reference
const GRAD_X = [1, -1, 1, -1, 1, -1, 1, -1, 0, 0, 0, 0]
const GRAD_Y = [1, 1, -1, -1, 0, 0, 0, 0, 1, -1, 1, -1]

// Ken Perlin's permutation from the reference, fixed for every caller until
// it gets seeded
const PERMUTATION = [
  151, 160, 137, 91, 90, 15, 131, 13, 201, 95, 96, 53, 194, 233, 7, 225, 140,
  36, 103, 30, 69, 142, 8, 99, 37, 240, 21, 10, 23, 190, 6, 148, 247, 120, 234,
  75, 0, 26, 197, 62, 94, 252, 219, 203, 117, 35, 11, 32, 57, 177, 33, 88, 237,
  149, 56, 87, 174, 20, 125, 136, 171, 168, 68, 175, 74, 165, 71, 134, 139, 48,
  27, 166, 77, 146, 158, 231, 83, 111, 229, 122, 60, 211, 133, 230, 220, 105,
  92, 41, 55, 46, 245, 40, 244, 102, 143, 54, 65, 25, 63, 161, 1, 216, 80, 73,
  209, 76, 132, 187, 208, 89, 18, 169, 200, 196, 135, 130, 116, 188, 159, 86,
  164, 100, 109, 198, 173, 186, 3, 64, 52, 217, 226, 250, 124, 123, 5, 202, 38,
  147, 118, 126, 255, 82, 85, 212, 207, 206, 59, 227, 47, 16, 58, 17, 182, 189,
  28, 42, 223, 183, 170, 213, 119, 248, 152, 2, 44, 154, 163, 70, 221, 153, 101,
  155, 167, 43, 172, 9, 129, 22, 39, 253, 19, 98, 108, 110, 79, 113, 224, 232,
  178, 185, 112, 104, 218, 246, 97, 228, 251, 34, 242, 193, 238, 210, 144, 12,
  191, 179, 162, 241, 81, 51, 145, 235, 249, 14, 239, 107, 49, 192, 214, 31,
  181, 199, 106, 157, 184, 84, 204, 176, 115, 121, 50, 45, 127, 4, 150, 254,
  138, 236, 205, 93, 222, 114, 67, 29, 24, 72, 243, 141, 128, 195, 78, 66, 215,
  61, 156, 180,
]

// doubled so corner lookups never need to wrap
const perm = new Uint8Array(512)
const permMod12 = new Uint8Array(512)
for (let i = 0; i < 512; i++) {
  perm[i] = PERMUTATION[i & 255]
  permMod12[i] = perm[i] % 12
}

export function simplex2(x: number, y: number) {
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

  // 70 is the reference's scale to bring the sum into [-1, 1]
  return (
    70 *
    (corner(gradient0, x0, y0) +
      corner(gradient1, x1, y1) +
      corner(gradient2, x2, y2))
  )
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
