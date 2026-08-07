import {
  BufferAttribute,
  Euler,
  Group,
  InstancedBufferAttribute,
  InstancedMesh,
  Matrix4,
  Vector2,
} from 'three'
import {
  FLAP_ANGLE,
  FLAP_RATE,
  FOLD_BACK,
  FOLD_IN,
  generateBird,
} from '../generator/bird'
import type { IslandMesh } from '../generator/island'
import type { Vec3 } from '../generator/placement'
import { createRng, RNG_STREAMS, streamSeed } from '../generator/random'
import type { Waterfalls } from '../generator/waterfall'
import {
  createFlock,
  FLOCK_STEP,
  measureObstacles,
  MODES,
  stepFlock,
  type Flock,
} from './flock'
import { createIslandMaterial, faceColoredGeometry } from './island'
import { createPerching, type Perching } from './perching'

// steps the flock can catch up on in one frame. a longer gap, like the tab
// being hidden, just slows the flock down for it
const MAX_STEPS_PER_FRAME = 5
// radians a perched bird's beak tips up
const PERCHED_PITCH = 0.45

// the flock round the island, one instanced mesh for all of it. seeded from
// the island's seed, so the same island always starts with the same birds in
// the same places
export function createBirdsLayer() {
  const group = new Group()
  const time = { value: 0 }
  const hinge = { value: new Vector2() }
  const material = createIslandMaterial()
  // the same as poseBird, done on the gpu so every bird can share the one
  // mesh and still flap on its own phase
  material.onBeforeCompile = (shader) => {
    shader.uniforms.time = time
    shader.uniforms.hinge = hinge
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        attribute float wing;
        attribute float phase;
        attribute float fold;
        uniform float time;
        uniform vec2 hinge;`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        if (wing != 0.0) {
          float flapTurn = ${FLAP_ANGLE.toFixed(4)} * (1.0 - fold) *
            sin((time * ${FLAP_RATE.toFixed(4)} + phase) * 6.2831853);
          float outward = wing * transformed.x - hinge.x;
          float spread = outward * (1.0 - ${FOLD_IN.toFixed(4)} * fold);
          float upY = transformed.y - hinge.y;
          transformed.x = wing *
            (hinge.x + spread * cos(flapTurn) - upY * sin(flapTurn));
          transformed.y = hinge.y + spread * sin(flapTurn) + upY * cos(flapTurn);
          transformed.z -= outward * ${FOLD_BACK.toFixed(4)} * fold;
        }`,
      )
  }
  let flock: Flock
  let perching: Perching
  let birds: InstancedMesh | undefined
  let behind = 0

  // like treeDensity and the water's flow, count is a hook for Elaris's
  // growth stages: an island could draw more birds as it grows
  function reset(
    island: IslandMesh,
    seed: number,
    waterfalls: Waterfalls | undefined,
    count: number,
    perches: Vec3[],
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
    perching = createPerching(flock, perches, rng)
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
    const folds = Float32Array.from(flock.modes, (mode) =>
      mode === MODES.perched ? 1 : 0,
    )
    geometry.setAttribute('fold', new InstancedBufferAttribute(folds, 1))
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

  const turn = new Euler(0, 0, 0, 'YXZ')
  const matrix = new Matrix4()

  function animate(seconds: number, elapsed: number) {
    if (birds === undefined) return
    behind = Math.min(behind + elapsed, MAX_STEPS_PER_FRAME * FLOCK_STEP)
    while (behind >= FLOCK_STEP) {
      stepFlock(flock)
      behind -= FLOCK_STEP
    }
    time.value = seconds
    const { positions, velocities, modes } = flock
    for (let bird = 0; bird < flock.count; bird++) {
      // beak along the way it's flying, wings level with the ground. a turn
      // about x the positive way tips the beak down
      if (modes[bird] === MODES.perched) {
        turn.set(-PERCHED_PITCH, perching.headings[bird], 0)
      } else {
        const x = velocities[bird * 3]
        const y = velocities[bird * 3 + 1]
        const z = velocities[bird * 3 + 2]
        turn.set(-Math.atan2(y, Math.hypot(x, z)), Math.atan2(x, z), 0)
      }
      matrix.makeRotationFromEuler(turn)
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
