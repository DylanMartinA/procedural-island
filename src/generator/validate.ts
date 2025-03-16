import type { MeshArrays } from './mesh'

// the smallest real triangles across 1000 seeds were about 0.003, so this
// only catches ones that have actually collapsed
const MIN_TRIANGLE_AREA = 1e-6

// empty means the mesh passed every check
export function validateMesh(mesh: MeshArrays): string[] {
  const vertexCount = mesh.positions.length / 3
  const problems = [
    ...findNonFiniteVertices('position', mesh.positions),
    ...findNonFiniteVertices('normal', mesh.normals),
    ...findDegenerateTriangles(mesh.positions, mesh.indices),
    ...findEdgeProblems(mesh.indices, vertexCount),
  ]
  // consistent winding alone also passes a mesh that's inside out. faces
  // pointing outward are what make the enclosed volume come out positive
  const volume = signedVolume(mesh.positions, mesh.indices)
  if (volume <= 0) problems.push(`signed volume is ${volume}, not positive`)
  return problems
}

// a vertex no triangle uses gets a 0/0 normal, and NaN slips past the area and
// volume checks since every comparison with it is false
function findNonFiniteVertices(label: string, vectors: Float32Array) {
  const problems: string[] = []
  for (let start = 0; start < vectors.length; start += 3) {
    const vector = vectors.subarray(start, start + 3)
    if (vector.every(Number.isFinite)) continue
    const values = vector.join(', ')
    problems.push(`vertex ${start / 3} has a non-finite ${label} (${values})`)
  }
  return problems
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
// along that edge, more than two means surfaces pinched together on it. and if
// the two agree on which side is out, they run along the edge in opposite
// directions
function findEdgeProblems(indices: Uint32Array, vertexCount: number) {
  // keyed lower vertex first, so both directions land on the same entry
  const triangleCounts = new Map<number, number>()
  const lowToHighCounts = new Map<number, number>()
  for (let start = 0; start < indices.length; start += 3) {
    for (let corner = 0; corner < 3; corner++) {
      const from = indices[start + corner]
      const to = indices[start + ((corner + 1) % 3)]
      const key = Math.min(from, to) * vertexCount + Math.max(from, to)
      triangleCounts.set(key, (triangleCounts.get(key) ?? 0) + 1)
      if (from < to) {
        lowToHighCounts.set(key, (lowToHighCounts.get(key) ?? 0) + 1)
      }
    }
  }

  const problems: string[] = []
  for (const [key, count] of triangleCounts) {
    const edge = `edge ${Math.floor(key / vertexCount)}-${key % vertexCount}`
    if (count === 1) problems.push(`${edge} is open`)
    else if (count > 2) problems.push(`${edge} is shared by ${count} triangles`)
    else if (lowToHighCounts.get(key) !== 1) {
      problems.push(`${edge} runs the same way in both its triangles`)
    }
  }
  return problems
}

function signedVolume(positions: Float32Array, indices: Uint32Array) {
  let sixTimesVolume = 0
  for (let start = 0; start < indices.length; start += 3) {
    const a = indices[start] * 3
    const b = indices[start + 1] * 3
    const c = indices[start + 2] * 3
    const [aX, aY, aZ] = positions.subarray(a, a + 3)
    const [bX, bY, bZ] = positions.subarray(b, b + 3)
    const [cX, cY, cZ] = positions.subarray(c, c + 3)
    // a . (b x c) is six times the volume of the tetrahedron from the origin
    // to the triangle, negative when the triangle faces the origin. over a
    // closed mesh the parts outside the surface cancel
    sixTimesVolume +=
      aX * (bY * cZ - bZ * cY) +
      aY * (bZ * cX - bX * cZ) +
      aZ * (bX * cY - bY * cX)
  }
  return sixTimesVolume / 6
}
