import {
  BufferAttribute,
  BufferGeometry,
  Mesh,
  MeshStandardMaterial,
} from 'three'
import { generateIsland } from '../generator/island'
import type { IslandParams } from '../generator/params'

export function createIslandMesh(seed: number, params: IslandParams) {
  // flatShading works out face normals in the shader for the faceted look, so
  // the vertex normals only show if it gets turned off
  const material = new MeshStandardMaterial({
    color: '#7fb069',
    flatShading: true,
  })
  return new Mesh(createIslandGeometry(seed, params), material)
}

// the material stays, only the geometry is rebuilt. the old one's buffers sit
// on the gpu until disposed, and a slider drag regenerates on every tick
export function regenerateIsland(
  island: Mesh,
  seed: number,
  params: IslandParams,
) {
  island.geometry.dispose()
  island.geometry = createIslandGeometry(seed, params)
}

function createIslandGeometry(seed: number, params: IslandParams) {
  const island = generateIsland(seed, params)
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new BufferAttribute(island.positions, 3))
  geometry.setAttribute('normal', new BufferAttribute(island.normals, 3))
  geometry.setIndex(new BufferAttribute(island.indices, 1))
  return geometry
}
