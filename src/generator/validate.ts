import type { MeshArrays } from './mesh'

// the smallest real triangles across 1000 seeds were about 0.003, so this
// only catches ones that have actually collapsed
const MIN_TRIANGLE_AREA = 1e-6

// empty means the mesh passed every check
export function validateMesh(mesh: MeshArrays): string[] {
  const vertexCount = mesh.positions.length / 3
  return [
    ...findDegenerateTriangles(mesh.positions, mesh.indices),
    ...findUnpairedEdges(mesh.indices, vertexCount),
  ]
}

function findDegenerateTriangles(
  positions: Float32Array,
  indices: Uint32Array,
) {
  const problems: string[] = []
  for (let start = 0; start < indices.length; start += 3) {
    const triangle = start / 3
    const a = indices[start]
    const b = indices[start + 1]
    const c = indices[start + 2]
    if (a === b || b === c || c === a) {
      problems.push(`triangle ${triangle} repeats a vertex`)
      continue
    }
    const abX = positions[b * 3] - positions[a * 3]
    const abY = positions[b * 3 + 1] - positions[a * 3 + 1]
    const abZ = positions[b * 3 + 2] - positions[a * 3 + 2]
    const acX = positions[c * 3] - positions[a * 3]
    const acY = positions[c * 3 + 1] - positions[a * 3 + 1]
    const acZ = positions[c * 3 + 2] - positions[a * 3 + 2]
    const normalX = abY * acZ - abZ * acY
    const normalY = abZ * acX - abX * acZ
    const normalZ = abX * acY - abY * acX
    // a cross product's length is twice the triangle's area
    const area =
      Math.sqrt(normalX * normalX + normalY * normalY + normalZ * normalZ) / 2
    if (area < MIN_TRIANGLE_AREA) {
      problems.push(`triangle ${triangle} has near-zero area (${area})`)
    }
  }
  return problems
}

// a closed surface has every edge on exactly two triangles. one means a hole
// along that edge, more than two means surfaces pinched together on it
function findUnpairedEdges(indices: Uint32Array, vertexCount: number) {
  // keyed lower vertex first, so both directions land on the same entry
  const triangleCounts = new Map<number, number>()
  for (let start = 0; start < indices.length; start += 3) {
    for (let corner = 0; corner < 3; corner++) {
      const from = indices[start + corner]
      const to = indices[start + ((corner + 1) % 3)]
      const key = Math.min(from, to) * vertexCount + Math.max(from, to)
      triangleCounts.set(key, (triangleCounts.get(key) ?? 0) + 1)
    }
  }

  const problems: string[] = []
  for (const [key, count] of triangleCounts) {
    if (count === 2) continue
    const edge = `edge ${Math.floor(key / vertexCount)}-${key % vertexCount}`
    if (count === 1) problems.push(`${edge} is open`)
    else problems.push(`${edge} is shared by ${count} triangles`)
  }
  return problems
}
