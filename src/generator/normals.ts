// summing the raw cross products weights each face by its area, since a cross
// product's length is twice the triangle's area. sums stay in doubles until
// the final normalize
export function computeVertexNormals(
  positions: Float32Array,
  indices: Uint32Array,
) {
  const sums = new Float64Array(positions.length)
  for (let triangle = 0; triangle < indices.length; triangle += 3) {
    const a = indices[triangle] * 3
    const b = indices[triangle + 1] * 3
    const c = indices[triangle + 2] * 3
    const abX = positions[b] - positions[a]
    const abY = positions[b + 1] - positions[a + 1]
    const abZ = positions[b + 2] - positions[a + 2]
    const acX = positions[c] - positions[a]
    const acY = positions[c + 1] - positions[a + 1]
    const acZ = positions[c + 2] - positions[a + 2]
    const normalX = abY * acZ - abZ * acY
    const normalY = abZ * acX - abX * acZ
    const normalZ = abX * acY - abY * acX
    for (const vertex of [a, b, c]) {
      sums[vertex] += normalX
      sums[vertex + 1] += normalY
      sums[vertex + 2] += normalZ
    }
  }

  // sqrt rather than Math.hypot: sqrt is exactly rounded everywhere, hypot
  // isn't, and a port should land on the same bits
  const normals = new Float32Array(positions.length)
  for (let vertex = 0; vertex < sums.length; vertex += 3) {
    const x = sums[vertex]
    const y = sums[vertex + 1]
    const z = sums[vertex + 2]
    const length = Math.sqrt(x * x + y * y + z * z)
    normals[vertex] = x / length
    normals[vertex + 1] = y / length
    normals[vertex + 2] = z / length
  }
  return normals
}
