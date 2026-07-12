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
import type { Water } from '../generator/water'
import type { Waterfalls } from '../generator/waterfall'
import { createDriftingMist, createRipples, createStreaks } from './waterMotion'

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
    flatShading: true,
  })
  const surface = new Mesh(new BufferGeometry(), material)
  group.add(surface)
  let ripples: ReturnType<typeof createRipples> | undefined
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
    vertexColors: true,
  })
  const mist = new Points(new BufferGeometry(), mistMaterial)
  group.add(mist)
  let streaks: ReturnType<typeof createStreaks> | undefined
  let drifting: ReturnType<typeof createDriftingMist> | undefined

  function update(
    water: Water | undefined,
    waterfalls: Waterfalls | undefined,
  ) {
    surface.geometry.dispose()
    surface.geometry = new BufferGeometry()
    ripples = undefined
    if (water !== undefined) {
      ripples = createRipples(water)
      surface.geometry = meshGeometry({
        ...water,
        positions: ripples.positions,
      })
    }
    falls.geometry.dispose()
    mist.geometry.dispose()
    falls.geometry = new BufferGeometry()
    mist.geometry = new BufferGeometry()
    streaks = undefined
    drifting = undefined
    if (waterfalls === undefined) return
    streaks = createStreaks(waterfalls)
    falls.geometry = meshGeometry(waterfalls)
    falls.geometry.setAttribute('color', new BufferAttribute(streaks.colors, 4))
    drifting = createDriftingMist(waterfalls.mist)
    mist.geometry.setAttribute(
      'position',
      new BufferAttribute(drifting.positions, 3),
    )
    mist.geometry.setAttribute('color', new BufferAttribute(drifting.colors, 4))
  }

  function animate(seconds: number) {
    if (ripples !== undefined) {
      ripples.at(seconds)
      surface.geometry.getAttribute('position').needsUpdate = true
    }
    if (streaks !== undefined) {
      streaks.at(seconds)
      falls.geometry.getAttribute('color').needsUpdate = true
    }
    if (drifting !== undefined) {
      drifting.at(seconds)
      mist.geometry.getAttribute('position').needsUpdate = true
      mist.geometry.getAttribute('color').needsUpdate = true
    }
  }

  return { group, update, animate }
}

function meshGeometry(mesh: MeshArrays) {
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new BufferAttribute(mesh.positions, 3))
  geometry.setAttribute('normal', new BufferAttribute(mesh.normals, 3))
  geometry.setIndex(new BufferAttribute(mesh.indices, 1))
  return geometry
}
