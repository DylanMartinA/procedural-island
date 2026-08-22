import type { MeshArrays } from './mesh'

const FNV_OFFSET = 0x811c9dc5
const FNV_PRIME = 0x01000193
// 1e-4 steps, above engines' last-bit differences and below any real change
const HASH_PRECISION = 10000

// 32-bit fnv-1a. normals are left out since they follow from the positions
export function hashMesh(mesh: MeshArrays & { faceColors: Float32Array }) {
  let hash = FNV_OFFSET

  function addInteger(value: number) {
    for (let shift = 0; shift < 32; shift += 8) {
      hash ^= (value >>> shift) & 0xff
      hash = Math.imul(hash, FNV_PRIME) >>> 0
    }
  }

  function addRounded(values: Float32Array) {
    addInteger(values.length)
    // floor(x + 0.5), since Dart's round takes negative halves away from zero
    for (const value of values) {
      addInteger(Math.floor(value * HASH_PRECISION + 0.5))
    }
  }

  addInteger(mesh.indices.length)
  for (const index of mesh.indices) addInteger(index)
  addRounded(mesh.positions)
  addRounded(mesh.faceColors)
  return hash.toString(16).padStart(8, '0')
}
