import {
  BufferAttribute,
  BufferGeometry,
  Mesh,
  MeshStandardMaterial,
} from 'three'
import { generateFootprint } from '../generator/footprint'
import { buildTopSurfaceMesh } from '../generator/mesh'
import { createRng } from '../generator/random'
import { buildRingLayout, topSurfaceHeights } from '../generator/topSurface'

const FOOTPRINT_RADIUS = 6
const FOOTPRINT_IRREGULARITY = 0.35
const FOOTPRINT_POINTS = 64
const RING_COUNT = 16

export function createIslandMesh(seed: number) {
  // one rng shared down the steps, so their order is part of the output
  const rng = createRng(seed)
  const footprint = generateFootprint(
    rng,
    FOOTPRINT_RADIUS,
    FOOTPRINT_IRREGULARITY,
    FOOTPRINT_POINTS,
  )
  const layout = buildRingLayout(footprint, RING_COUNT)
  const island = buildTopSurfaceMesh(layout, topSurfaceHeights(layout, rng))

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
