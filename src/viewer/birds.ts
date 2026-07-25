import { Group, Matrix4, Mesh, Vector3, type BufferAttribute } from 'three'
import {
  flapBird,
  generateBird,
  wingAngle,
  type BirdMesh,
} from '../generator/bird'
import type { IslandMesh } from '../generator/island'
import { createRng, RNG_STREAMS, streamSeed } from '../generator/random'
import type { Waterfalls } from '../generator/waterfall'
import {
  createFlock,
  FLOCK_STEP,
  measureObstacles,
  stepFlock,
  type Flock,
} from './flock'
import { createIslandMaterial, faceColoredGeometry } from './island'

const BIRD_COUNT = 24
// steps the flock can catch up on in one frame. a longer gap, like the tab
// being hidden, just slows the flock down for it
const MAX_STEPS_PER_FRAME = 5

const UP = new Vector3(0, 1, 0)

// the flock round the island. seeded from the island's seed, so the same
// island always starts with the same birds in the same places
export function createBirdsLayer() {
  const group = new Group()
  const material = createIslandMaterial()
  let bird: BirdMesh
  let flock: Flock
  let meshes: Mesh[] = []
  let behind = 0

  function reset(
    island: IslandMesh,
    seed: number,
    waterfalls: Waterfalls | undefined,
  ) {
    for (const mesh of meshes) mesh.geometry.dispose()
    group.clear()
    const rng = createRng(streamSeed(seed, RNG_STREAMS.birds))
    bird = generateBird(rng)
    flock = createFlock(
      rng,
      BIRD_COUNT,
      aroundIsland(island),
      measureObstacles(island, waterfalls, island.rivers.length),
    )
    meshes = Array.from({ length: BIRD_COUNT }, () => {
      const mesh = new Mesh(faceColoredGeometry(bird), material)
      group.add(mesh)
      return mesh
    })
    behind = 0
  }

  // the falls change with the flow, the birds carry on round whatever's
  // there now
  function avoid(island: IslandMesh, waterfalls: Waterfalls | undefined) {
    flock.obstacles = measureObstacles(island, waterfalls, island.rivers.length)
  }

  const forward = new Vector3()
  const right = new Vector3()
  const up = new Vector3()
  const basis = new Matrix4()

  function animate(seconds: number, elapsed: number) {
    behind = Math.min(behind + elapsed, MAX_STEPS_PER_FRAME * FLOCK_STEP)
    while (behind >= FLOCK_STEP) {
      stepFlock(flock)
      behind -= FLOCK_STEP
    }
    meshes.forEach((mesh, index) => {
      const { positions, velocities, phases } = flock
      mesh.position.fromArray(positions, index * 3)
      // beak along the way it's flying, wings level with the ground
      forward.fromArray(velocities, index * 3).normalize()
      right.crossVectors(UP, forward).normalize()
      up.crossVectors(forward, right)
      mesh.quaternion.setFromRotationMatrix(basis.makeBasis(right, up, forward))
      const posed = flapBird(bird, wingAngle(seconds, phases[index]))
      const corners = mesh.geometry.getAttribute('position') as BufferAttribute
      bird.indices.forEach((vertex, corner) => {
        corners.setXYZ(
          corner,
          posed[vertex * 3],
          posed[vertex * 3 + 1],
          posed[vertex * 3 + 2],
        )
      })
      corners.needsUpdate = true
    })
  }

  return { group, reset, avoid, animate }
}

// how far out the rim reaches and how high the top gets
function aroundIsland({ positions, terrain }: IslandMesh) {
  let radius = 0
  for (let vertex = 0; vertex < terrain.rimVertexCount; vertex++) {
    radius = Math.max(
      radius,
      Math.hypot(positions[vertex * 3], positions[vertex * 3 + 2]),
    )
  }
  return { radius, height: Math.max(...terrain.heights) }
}
