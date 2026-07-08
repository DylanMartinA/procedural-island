import {
  BufferAttribute,
  BufferGeometry,
  DoubleSide,
  Group,
  Mesh,
  MeshStandardMaterial,
  Points,
  PointsMaterial,
} from 'three'
import type { MeshArrays } from '../generator/mesh'
import type { Waterfalls } from '../generator/waterfall'

const WATER_COLOR = '#5f9ec4'
const FALLS_COLOR = '#cfe6f5'
const MIST_COLOR = '#f2f7fb'
// world units
const MIST_SIZE = 0.2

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
  // seen from behind too, through the gap between it and the cliff. the
  // vertex colors are white with the falls' alpha, which three picks up from
  // their fourth channel
  const fallsMaterial = new MeshStandardMaterial({
    color: FALLS_COLOR,
    transparent: true,
    opacity: 0.7,
    side: DoubleSide,
    vertexColors: true,
  })
  const falls = new Mesh(new BufferGeometry(), fallsMaterial)
  group.add(falls)
  const mistMaterial = new PointsMaterial({
    color: MIST_COLOR,
    size: MIST_SIZE,
    transparent: true,
    opacity: 0.5,
    depthWrite: false,
  })
  const mist = new Points(new BufferGeometry(), mistMaterial)
  group.add(mist)

  function update(
    water: MeshArrays | undefined,
    waterfalls: Waterfalls | undefined,
  ) {
    surface.geometry.dispose()
    surface.geometry =
      water === undefined ? new BufferGeometry() : meshGeometry(water)
    falls.geometry.dispose()
    mist.geometry.dispose()
    falls.geometry = new BufferGeometry()
    mist.geometry = new BufferGeometry()
    if (waterfalls === undefined) return
    falls.geometry = fadingGeometry(waterfalls)
    mist.geometry.setAttribute(
      'position',
      new BufferAttribute(waterfalls.mist, 3),
    )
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

function fadingGeometry(waterfalls: Waterfalls) {
  const geometry = meshGeometry(waterfalls)
  const colors = new Float32Array(waterfalls.alphas.length * 4).fill(1)
  waterfalls.alphas.forEach((alpha, vertex) => {
    colors[vertex * 4 + 3] = alpha
  })
  geometry.setAttribute('color', new BufferAttribute(colors, 4))
  return geometry
}
