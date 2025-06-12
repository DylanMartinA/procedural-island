import type { MeshArrays } from './mesh'

const FNV_OFFSET = 0x811c9dc5
const FNV_PRIME = 0x01000193
// steps of 1e-4. much finer than any real change moves a vertex or a color,
// much coarser than the last bits Math.sin and Math.cos can differ by between
// engines
const HASH_PRECISION = 10000

// 32-bit fnv-1a over the indices, then the positions and face colors rounded
// to HASH_PRECISION, each array led by its length and every number fed in as
// four little-endian bytes. normals follow from the positions, so they're
// left out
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
    // spelled out so a port doesn't reach for dart's round, which takes
    // negative halves away from zero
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
