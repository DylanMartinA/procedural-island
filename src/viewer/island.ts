import {
  BufferAttribute,
  BufferGeometry,
  Color,
  Mesh,
  MeshStandardMaterial,
  SRGBColorSpace,
} from 'three'
import { generateIsland, type IslandMesh } from '../generator/island'
import type { MeshArrays } from '../generator/mesh'
import type { IslandParams } from '../generator/params'

// flatShading facets in the shader, so vertex normals only show without it
export function createIslandMaterial() {
  return new MeshStandardMaterial({ vertexColors: true, flatShading: true })
}

export function createIslandMesh(
  seed: number,
  params: IslandParams,
  material: MeshStandardMaterial,
) {
  return new Mesh(faceColoredGeometry(generateIsland(seed, params)), material)
}

export function regenerateIsland(
  island: Mesh,
  seed: number,
  params: IslandParams,
) {
  replaceIslandGeometry(island, generateIsland(seed, params))
}

// old buffers stay on the gpu until disposed, and a drag regenerates every tick
export function replaceIslandGeometry(island: Mesh, generated: IslandMesh) {
  island.geometry.dispose()
  island.geometry = faceColoredGeometry(generated)
}

// for anything the generator builds with a color per face, props included
export function faceColoredGeometry(
  mesh: MeshArrays & { faceColors: Float32Array },
) {
  const indexed = new BufferGeometry()
  indexed.setAttribute('position', new BufferAttribute(mesh.positions, 3))
  indexed.setAttribute('normal', new BufferAttribute(mesh.normals, 3))
  indexed.setIndex(new BufferAttribute(mesh.indices, 1))
  // every face gets its own corners, so its color stops at its edges
  const geometry = indexed.toNonIndexed()
  geometry.setAttribute(
    'color',
    new BufferAttribute(cornerColors(mesh.faceColors), 3),
  )
  return geometry
}

// three reads vertex colors as linear, and the generator's are srgb
function cornerColors(faceColors: Float32Array) {
  const color = new Color()
  const corners = new Float32Array(faceColors.length * 3)
  for (let face = 0; face < faceColors.length / 3; face++) {
    const start = face * 3
    color.setRGB(
      faceColors[start],
      faceColors[start + 1],
      faceColors[start + 2],
      SRGBColorSpace,
    )
    for (let corner = 0; corner < 3; corner++) {
      color.toArray(corners, (start + corner) * 3)
    }
  }
  return corners
}
