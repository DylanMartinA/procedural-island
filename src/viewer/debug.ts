// temporary debug views, removed once the island mesh renders

import {
  BufferAttribute,
  BufferGeometry,
  DataTexture,
  DoubleSide,
  LineBasicMaterial,
  LineLoop,
  Mesh,
  MeshBasicMaterial,
  PlaneGeometry,
  SRGBColorSpace,
} from 'three'
import { generateFootprint } from '../generator/footprint'
import { createNoise2D } from '../generator/noise'
import { createRng } from '../generator/random'

const PLANE_SIZE = 20
const TEXTURE_SIZE = 256
// about 8 noise units across the plane, enough to see a handful of features
const PLANE_NOISE_FREQUENCY = 0.4

export function createNoisePlane(seed: number) {
  const noise = createNoise2D(createRng(seed))
  const step = (PLANE_SIZE * PLANE_NOISE_FREQUENCY) / TEXTURE_SIZE
  const pixels = new Uint8Array(TEXTURE_SIZE * TEXTURE_SIZE * 4)
  for (let row = 0; row < TEXTURE_SIZE; row++) {
    for (let column = 0; column < TEXTURE_SIZE; column++) {
      const gray = Math.round((noise(column * step, row * step) + 1) * 127.5)
      const offset = (row * TEXTURE_SIZE + column) * 4
      pixels[offset] = gray
      pixels[offset + 1] = gray
      pixels[offset + 2] = gray
      pixels[offset + 3] = 255
    }
  }

  const texture = new DataTexture(pixels, TEXTURE_SIZE, TEXTURE_SIZE)
  // otherwise the bytes are read as linear and come out brightened
  texture.colorSpace = SRGBColorSpace
  texture.needsUpdate = true

  const plane = new Mesh(
    new PlaneGeometry(PLANE_SIZE, PLANE_SIZE),
    new MeshBasicMaterial({ map: texture, side: DoubleSide }),
  )
  plane.rotation.x = -Math.PI / 2
  // just under the grid so the two don't z-fight
  plane.position.y = -0.01
  return plane
}

const FOOTPRINT_RADIUS = 6
const FOOTPRINT_IRREGULARITY = 0.35
const FOOTPRINT_POINTS = 64

export function createFootprintLine(seed: number) {
  const outline = generateFootprint(
    createRng(seed),
    FOOTPRINT_RADIUS,
    FOOTPRINT_IRREGULARITY,
    FOOTPRINT_POINTS,
  )

  // footprint x/y lie on the ground plane, which is x/z in three. lifted a
  // little so it doesn't z-fight with the grid
  const positions = new Float32Array(outline.length * 3)
  outline.forEach((point, index) => {
    positions[index * 3] = point.x
    positions[index * 3 + 1] = 0.02
    positions[index * 3 + 2] = point.y
  })

  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new BufferAttribute(positions, 3))
  return new LineLoop(geometry, new LineBasicMaterial({ color: '#ff8a3d' }))
}
