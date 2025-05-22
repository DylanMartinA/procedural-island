import {
  BufferAttribute,
  BufferGeometry,
  Color,
  Mesh,
  MeshStandardMaterial,
  SRGBColorSpace,
} from 'three'
import { generateIsland, type IslandMesh } from '../generator/island'
import type { IslandParams } from '../generator/params'

// flatShading works out face normals in the shader for the faceted look, so
// the vertex normals only show if it gets turned off
export function createIslandMaterial() {
  return new MeshStandardMaterial({ vertexColors: true, flatShading: true })
}

export function createIslandMesh(
  seed: number,
  params: IslandParams,
  material: MeshStandardMaterial,
) {
  return new Mesh(islandGeometry(generateIsland(seed, params)), material)
}

// the material stays, only the geometry is rebuilt. the old one's buffers sit
// on the gpu until disposed, and a slider drag regenerates on every tick.
// hands back what was generated, for anything that goes on top of it
export function regenerateIsland(
  island: Mesh,
  seed: number,
  params: IslandParams,
) {
  const generated = generateIsland(seed, params)
  island.geometry.dispose()
  island.geometry = islandGeometry(generated)
  return generated
}

function islandGeometry(island: IslandMesh) {
  const indexed = new BufferGeometry()
  indexed.setAttribute('position', new BufferAttribute(island.positions, 3))
  indexed.setAttribute('normal', new BufferAttribute(island.normals, 3))
  indexed.setIndex(new BufferAttribute(island.indices, 1))
  // every face gets its own three corners, so a face's color stops at its
  // edges instead of blending into the neighbors it shares vertices with
  const geometry = indexed.toNonIndexed()
  geometry.setAttribute(
    'color',
    new BufferAttribute(cornerColors(island.faceColors), 3),
  )
  return geometry
}

// each face's color on all three of its corners. three reads vertex colors as
// linear and the generator's are srgb, so they get converted on the way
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
