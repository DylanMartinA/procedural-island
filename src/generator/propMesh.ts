import type { MeshArrays } from './mesh'
import { computeVertexNormals } from './normals'
import type { Rgb } from './palette'

// the same layout as an island, y up, with the base at y = 0 round the origin
export type PropMesh = MeshArrays & { faceColors: Float32Array }

// triangles go counter-clockwise seen from outside, like the island's
export function createMeshBuilder() {
  const positions: number[] = []
  const indices: number[] = []
  const colors: number[] = []

  function vertex(x: number, y: number, z: number) {
    positions.push(x, y, z)
    return positions.length / 3 - 1
  }

  function triangle(a: number, b: number, c: number, color: Rgb) {
    indices.push(a, b, c)
    colors.push(...color)
  }

  function build(): PropMesh {
    const positionArray = new Float32Array(positions)
    const indexArray = new Uint32Array(indices)
    return {
      positions: positionArray,
      normals: computeVertexNormals(positionArray, indexArray),
      indices: indexArray,
      faceColors: new Float32Array(colors),
    }
  }

  return { vertex, triangle, build }
}

export type MeshBuilder = ReturnType<typeof createMeshBuilder>
