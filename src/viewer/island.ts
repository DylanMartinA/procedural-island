import {
  BufferAttribute,
  BufferGeometry,
  Mesh,
  MeshStandardMaterial,
} from 'three'
import { generateFootprint } from '../generator/footprint'
import { buildIslandMesh } from '../generator/mesh'
import { createRng } from '../generator/random'
import { buildRingLayout, topSurfaceHeights } from '../generator/topSurface'
import { buildUnderside } from '../generator/underside'

const FOOTPRINT_RADIUS = 6
const FOOTPRINT_IRREGULARITY = 0.35
const FOOTPRINT_POINTS = 64
const RING_COUNT = 16
const UNDERSIDE_RING_COUNT = 8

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
  const heights = topSurfaceHeights(layout, rng)
  const underside = buildUnderside(footprint, UNDERSIDE_RING_COUNT, rng)
  const island = buildIslandMesh(layout, heights, underside)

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
