import {
  BufferAttribute,
  BufferGeometry,
  Mesh,
  MeshStandardMaterial,
} from 'three'
import { generateIsland } from '../generator/island'

export function createIslandMesh(seed: number) {
  const island = generateIsland(seed)

  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new BufferAttribute(island.positions, 3))
  geometry.setAttribute('normal', new BufferAttribute(island.normals, 3))
  geometry.setIndex(new BufferAttribute(island.indices, 1))

  // flatShading works out face normals in the shader for the faceted look, so
  // the vertex normals above only show if it gets turned off
  const material = new MeshStandardMaterial({
    color: '#7fb069',
    flatShading: true,
  })
  return new Mesh(geometry, material)
}
