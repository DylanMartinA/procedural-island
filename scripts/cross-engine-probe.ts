import { generateIsland } from '../src/generator/island'
import {
  DEFAULT_PARAMS,
  PARAM_RANGES,
  type IslandParams,
} from '../src/generator/params'
import { placeOnIsland } from '../src/generator/placement'
import { scatterProps } from '../src/generator/props'
import { createRng, type Rng } from '../src/generator/random'

// bundled by cross-engine.ts and run under both engines, so nothing in here
// can touch node. the JavaScriptCore shell has print but no console
declare const print: ((text: string) => void) | undefined

const ISLAND_COUNT = 300
const RANDOM_PARAMS_SEED = 5

const PARAM_KEYS = Object.keys(PARAM_RANGES) as (keyof IslandParams)[]

export type IslandReport = {
  seed: number
  // fnv-1a over each array's raw bytes, so even a last bit difference shows
  arrays: Record<string, string>
  // every placement's zone, then every prop's kind and variant
  labels: string[]
  // placements and props are doubles, so they're compared value by value
  values: number[]
}

function main() {
  const output = typeof print === 'function' ? print : console.log
  const pick = createRng(RANDOM_PARAMS_SEED)
  for (let seed = 0; seed < ISLAND_COUNT; seed++) {
    const params = seed < ISLAND_COUNT / 2 ? DEFAULT_PARAMS : randomParams(pick)
    output(JSON.stringify(reportIsland(seed, params)))
  }
}

function reportIsland(seed: number, params: IslandParams): IslandReport {
  const island = generateIsland(seed, params)
  const placements = placeOnIsland(island, seed)
  const { meshes, props } = scatterProps(island, placements, seed, 1)
  const { terrain } = island
  const terrainCounts = Uint32Array.of(
    terrain.topVertexCount,
    terrain.topTriangleCount,
    terrain.rimVertexCount,
  )
  const propMeshArrays = [...meshes.tree, ...meshes.rock].flatMap((mesh) => [
    mesh.positions,
    mesh.normals,
    mesh.indices,
    mesh.faceColors,
  ])
  return {
    seed,
    arrays: {
      positions: hashBytes([island.positions]),
      normals: hashBytes([island.normals]),
      indices: hashBytes([island.indices]),
      'face colors': hashBytes([island.faceColors]),
      'terrain metadata': hashBytes([
        terrainCounts,
        terrain.heights,
        terrain.slopes,
        terrain.edgeDistances,
      ]),
      'prop meshes': hashBytes(propMeshArrays),
    },
    labels: [
      ...placements.map((placement) => placement.zone),
      ...props.map((prop) => `${prop.kind} ${prop.variant}`),
    ],
    values: [
      ...placements.flatMap(({ position, normal }) => [
        position.x,
        position.y,
        position.z,
        normal.x,
        normal.y,
        normal.z,
      ]),
      ...props.flatMap(({ position, up, yaw, scale }) => [
        position.x,
        position.y,
        position.z,
        up.x,
        up.y,
        up.z,
        yaw,
        scale,
      ]),
    ],
  }
}

function hashBytes(arrays: (Float32Array | Uint32Array)[]) {
  let hash = 0x811c9dc5
  for (const array of arrays) {
    const bytes = new Uint8Array(
      array.buffer,
      array.byteOffset,
      array.byteLength,
    )
    for (const byte of bytes) hash = Math.imul(hash ^ byte, 0x01000193)
  }
  return (hash >>> 0).toString(16).padStart(8, '0')
}

function randomParams(rng: Rng) {
  const params = { ...DEFAULT_PARAMS }
  for (const key of PARAM_KEYS) {
    const { min, max, integer } = PARAM_RANGES[key]
    params[key] = integer ? rng.int(min, max) : rng.range(min, max)
  }
  return params
}

main()
