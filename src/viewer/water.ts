import {
  BufferAttribute,
  BufferGeometry,
  Group,
  Mesh,
  MeshStandardMaterial,
} from 'three'
import type { MeshArrays } from '../generator/mesh'

const WATER_COLOR = '#5f9ec4'

// everything water on the island, kept off the island's own mesh. see through
// enough that the bed shows under it
export function createWaterLayer() {
  const group = new Group()
  const material = new MeshStandardMaterial({
    color: WATER_COLOR,
    transparent: true,
    opacity: 0.6,
    roughness: 0.3,
  })
  const surface = new Mesh(new BufferGeometry(), material)
  group.add(surface)

  function update(water: MeshArrays | undefined) {
    surface.geometry.dispose()
    surface.geometry =
      water === undefined ? new BufferGeometry() : meshGeometry(water)
  }

  return { group, update }
}

function meshGeometry(mesh: MeshArrays) {
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new BufferAttribute(mesh.positions, 3))
  geometry.setAttribute('normal', new BufferAttribute(mesh.normals, 3))
  geometry.setIndex(new BufferAttribute(mesh.indices, 1))
  return geometry
}
