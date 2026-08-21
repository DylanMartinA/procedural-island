import {
  BufferAttribute,
  DynamicDrawUsage,
  Euler,
  Group,
  InstancedBufferAttribute,
  InstancedMesh,
  Matrix4,
  Vector2,
  Vector3,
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
import { createBirdSim, stepBirdSim, type BirdSim } from './birdSim'
import { aroundIsland, FLOCK_STEP, measureObstacles, MODES } from './flock'
import { createIslandMaterial, faceColoredGeometry } from './island'
import { movePerches } from './perching'

// steps the flock can catch up on in one frame. a longer gap, like the tab
// being hidden, just slows the flock down for it
const MAX_STEPS_PER_FRAME = 5
const HIDDEN = new Matrix4().makeScale(0, 0, 0)
// radians a perched bird's beak tips up, and the most a flying one's tips up
// or down
const PERCHED_PITCH = 0.45
const MOST_PITCH = 0.8
// how much of the way the wings fold or spread in a second
const FOLD_RATE = 4

// the flock round the island, one instanced mesh for all of it. seeded from
// the island's seed, so the same island always starts with the same birds in
// the same places
export function createBirdsLayer() {
  const group = new Group()
  const time = { value: 0 }
  const hinge = { value: new Vector2() }
  const material = createIslandMaterial()
  // so birds far out can fade into the haze
  material.transparent = true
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
        attribute float fade;
        uniform float time;
        uniform vec2 hinge;
        varying float vFade;`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vFade = fade;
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
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        varying float vFade;`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        diffuseColor.a *= vFade;`,
      )
  }
  let sim: BirdSim
  let folds: InstancedBufferAttribute
  let fades: InstancedBufferAttribute
  let birds: InstancedMesh | undefined
  let behind = 0

  function reset(
    island: IslandMesh,
    seed: number,
    waterfalls: Waterfalls | undefined,
    { population, activity }: { population: number; activity: number },
    perches: Vec3[],
  ) {
    if (birds !== undefined) {
      birds.geometry.dispose()
      birds.dispose()
      group.remove(birds)
    }
    const rng = createRng(streamSeed(seed, RNG_STREAMS.birds))
    const bird = generateBird(rng)
    sim = createBirdSim(
      rng,
      population,
      activity,
      aroundIsland(island),
      measureObstacles(island, waterfalls, island.rivers.length),
      perches,
    )
    const { flock } = sim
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
    folds = new InstancedBufferAttribute(
      Float32Array.from(flock.modes, (mode) =>
        mode === MODES.perched ? 1 : 0,
      ),
      1,
    )
    folds.setUsage(DynamicDrawUsage)
    geometry.setAttribute('fold', folds)
    fades = new InstancedBufferAttribute(sim.arrivals.fades, 1)
    fades.setUsage(DynamicDrawUsage)
    geometry.setAttribute('fade', fades)
    birds = new InstancedMesh(geometry, material, flock.count)
    // the bounds are one bird's at the origin, nowhere near the flock
    birds.frustumCulled = false
    // ahead of the water and falls, which are see through too. a bird behind
    // a fall then shows through it, and one in front hides what's behind
    birds.renderOrder = -1
    group.add(birds)
    behind = 0
  }

  // the falls change with the flow, the birds carry on round whatever's
  // there now
  function avoid(island: IslandMesh, waterfalls: Waterfalls | undefined) {
    sim.flock.obstacles = measureObstacles(
      island,
      waterfalls,
      island.rivers.length,
    )
  }

  function perchOn(perches: Vec3[]) {
    movePerches(sim.flock, sim.perching, perches)
  }

  // nobody's sent off or brought in on the spot, the comings and goings just
  // drift toward it
  function setPopulation(population: number) {
    sim.arrivals.population = population
  }

  function setActivity(activity: number) {
    sim.arrivals.activity = activity
  }

  const eye = new Vector3()
  const turn = new Euler(0, 0, 0, 'YXZ')
  const matrix = new Matrix4()

  function animate(seconds: number, elapsed: number, camera: Vector3) {
    if (birds === undefined) return
    // the island turns and bobs under the camera, so it's somewhere new in
    // the flock's space every frame
    group.updateWorldMatrix(true, false)
    group.worldToLocal(eye.copy(camera))
    sim.arrivals.viewer = { x: eye.x, y: eye.y, z: eye.z }
    behind = Math.min(behind + elapsed, MAX_STEPS_PER_FRAME * FLOCK_STEP)
    while (behind >= FLOCK_STEP) {
      stepBirdSim(sim)
      behind -= FLOCK_STEP
    }
    time.value = seconds
    const { count, positions, velocities, modes } = sim.flock
    const folding = FOLD_RATE * elapsed
    for (let bird = 0; bird < count; bird++) {
      if (modes[bird] === MODES.gone) {
        birds.setMatrixAt(bird, HIDDEN)
        continue
      }
      const perched = modes[bird] === MODES.perched
      const fold = folds.array[bird] + (perched ? folding : -folding)
      folds.array[bird] = Math.min(Math.max(fold, 0), 1)
      // beak along the way it's flying, wings level with the ground. a turn
      // about x the positive way tips the beak down. off the perch but not
      // yet in the flock, a bird can be going too slowly for its velocity to
      // say which way it faces, so it keeps the heading the sim gives it
      const heading = sim.perching.headings[bird]
      if (perched) {
        turn.set(-PERCHED_PITCH, heading, 0)
      } else {
        const x = velocities[bird * 3]
        const y = velocities[bird * 3 + 1]
        const z = velocities[bird * 3 + 2]
        const pitch = Math.atan2(y, Math.hypot(x, z))
        const slow =
          modes[bird] === MODES.takingOff || modes[bird] === MODES.landing
        turn.set(
          -Math.min(Math.max(pitch, -MOST_PITCH), MOST_PITCH),
          slow ? heading : Math.atan2(x, z),
          0,
        )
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
    folds.needsUpdate = true
    fades.needsUpdate = true
  }

  return {
    group,
    reset,
    avoid,
    perchOn,
    setPopulation,
    setActivity,
    animate,
  }
}
