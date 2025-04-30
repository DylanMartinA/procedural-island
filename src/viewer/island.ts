import {
  BufferAttribute,
  BufferGeometry,
  Color,
  Mesh,
  MeshStandardMaterial,
  SRGBColorSpace,
} from 'three'
import { generateIsland } from '../generator/island'
import type { IslandParams } from '../generator/params'

export function createIslandMesh(seed: number, params: IslandParams) {
  // flatShading works out face normals in the shader for the faceted look, so
  // the vertex normals only show if it gets turned off
  const material = new MeshStandardMaterial({
    vertexColors: true,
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
  geometry.setAttribute(
    'color',
    new BufferAttribute(linearColors(island.colors), 3),
  )
  geometry.setIndex(new BufferAttribute(island.indices, 1))
  return geometry
}

// three reads vertex colors as linear, and the generator's are srgb. passing
// them straight through washes everything out
function linearColors(srgb: Float32Array) {
  const color = new Color()
  const linear = new Float32Array(srgb.length)
  for (let start = 0; start < srgb.length; start += 3) {
    color.setRGB(srgb[start], srgb[start + 1], srgb[start + 2], SRGBColorSpace)
    color.toArray(linear, start)
  }
  return linear
}
