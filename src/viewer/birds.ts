import {
  BufferAttribute,
  Group,
  InstancedBufferAttribute,
  InstancedMesh,
  Matrix4,
  Vector2,
  Vector3,
} from 'three'
import { FLAP_ANGLE, FLAP_RATE, generateBird } from '../generator/bird'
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

// steps the flock can catch up on in one frame. a longer gap, like the tab
// being hidden, just slows the flock down for it
const MAX_STEPS_PER_FRAME = 5

const UP = new Vector3(0, 1, 0)

// the flock round the island, one instanced mesh for all of it. seeded from
// the island's seed, so the same island always starts with the same birds in
// the same places
export function createBirdsLayer() {
  const group = new Group()
  const time = { value: 0 }
  const hinge = { value: new Vector2() }
  const material = createIslandMaterial()
  // the same turn about the hinge as flapBird, done on the gpu so every bird
  // can share the one mesh and still flap on its own phase
  material.onBeforeCompile = (shader) => {
    shader.uniforms.time = time
    shader.uniforms.hinge = hinge
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        attribute float wing;
        attribute float phase;
        uniform float time;
        uniform vec2 hinge;`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        float flapTurn = ${FLAP_ANGLE.toFixed(4)} *
          sin((time * ${FLAP_RATE.toFixed(4)} + phase) * 6.2831853);
        vec2 fromHinge = vec2(transformed.x - wing * hinge.x, transformed.y - hinge.y);
        transformed.x = wing * hinge.x + fromHinge.x * cos(flapTurn) -
          wing * fromHinge.y * sin(flapTurn);
        transformed.y = hinge.y + wing * fromHinge.x * sin(flapTurn) +
          fromHinge.y * cos(flapTurn);`,
      )
  }
  let flock: Flock
  let birds: InstancedMesh | undefined
  let behind = 0

  // like treeDensity and the water's flow, count is a hook for Elaris's
  // growth stages: an island could draw more birds as it grows
  function reset(
    island: IslandMesh,
    seed: number,
    waterfalls: Waterfalls | undefined,
    count: number,
  ) {
    if (birds !== undefined) {
      birds.geometry.dispose()
      birds.dispose()
      group.remove(birds)
    }
    const rng = createRng(streamSeed(seed, RNG_STREAMS.birds))
    const bird = generateBird(rng)
    flock = createFlock(
      rng,
      count,
      aroundIsland(island),
      measureObstacles(island, waterfalls, island.rivers.length),
    )
    hinge.value.set(bird.hinge.x, bird.hinge.y)
    const geometry = faceColoredGeometry(bird)
    // the geometry has three corners of its own per face, so each corner
    // takes its vertex's wing
    const wings = Float32Array.from(
      bird.indices,
      (vertex) => bird.wings[vertex],
    )
    geometry.setAttribute('wing', new BufferAttribute(wings, 1))
    geometry.setAttribute(
      'phase',
      new InstancedBufferAttribute(flock.phases, 1),
    )
    birds = new InstancedMesh(geometry, material, flock.count)
    // the bounds are one bird's at the origin, nowhere near the flock
    birds.frustumCulled = false
    group.add(birds)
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
  const matrix = new Matrix4()

  function animate(seconds: number, elapsed: number) {
    if (birds === undefined) return
    behind = Math.min(behind + elapsed, MAX_STEPS_PER_FRAME * FLOCK_STEP)
    while (behind >= FLOCK_STEP) {
      stepFlock(flock)
      behind -= FLOCK_STEP
    }
    time.value = seconds
    const { positions, velocities } = flock
    for (let bird = 0; bird < flock.count; bird++) {
      // beak along the way it's flying, wings level with the ground
      forward.fromArray(velocities, bird * 3).normalize()
      right.crossVectors(UP, forward).normalize()
      up.crossVectors(forward, right)
      matrix.makeBasis(right, up, forward)
      matrix.setPosition(
        positions[bird * 3],
        positions[bird * 3 + 1],
        positions[bird * 3 + 2],
      )
      birds.setMatrixAt(bird, matrix)
    }
    birds.instanceMatrix.needsUpdate = true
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
