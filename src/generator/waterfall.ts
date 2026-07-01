import type { IslandMesh } from './island'
import type { MeshArrays } from './mesh'
import { computeVertexNormals } from './normals'
import type { River } from './river'
import { riverLevels } from './water'

// world units under the rim where the falls have faded out, and down them
// between rows of vertices
const FALL_DISTANCE = 6
const ROW_SPACING = 0.25
// shares of the way down where it starts fading, and of its width it's lost
// by the bottom
const FADE_START = 0.4
const THINNING = 0.6
// world units it runs down the cliff before leaving it, and how far off the
// cliff it keeps while on it
const WALL_DROP = 0.75
const WALL_GAP = 0.05
// world units it swings out from the cliff after leaving it, and how far it
// drops while it does
const SWING_OUT = 0.8
const SWING_DROP = 1.5

export type Waterfalls = MeshArrays & {
  // one per vertex, from 1 where it leaves the rim to 0 where it's gone
  alphas: Float32Array
}

// a ribbon hanging off the rim where each river runs out over it, as wide as
// the river there, or undefined with no river or no flow
export function buildWaterfalls(
  island: IslandMesh,
  flow: number,
): Waterfalls | undefined {
  if (island.rivers.length === 0 || flow <= 0) return undefined
  const positions: number[] = []
  const alphas: number[] = []
  const indices: number[] = []
  for (const river of island.rivers) {
    addFall(island, river, flow, { positions, alphas, indices })
  }
  const positionArray = new Float32Array(positions)
  const indexArray = new Uint32Array(indices)
  return {
    positions: positionArray,
    normals: computeVertexNormals(positionArray, indexArray),
    indices: indexArray,
    alphas: new Float32Array(alphas),
  }
}

// a pair of vertices per row, either side of the middle along the rim. wound
// to face out from the island
function addFall(
  island: IslandMesh,
  river: River,
  flow: number,
  arrays: { positions: number[]; alphas: number[]; indices: number[] },
) {
  const { positions, alphas, indices } = arrays
  const rimCount = island.terrain.rimVertexCount
  const outlet = river.path[river.path.length - 1]
  const before = (outlet + rimCount - 1) % rimCount
  const after = (outlet + 1) % rimCount
  const p = island.positions
  const acrossX = p[after * 3] - p[before * 3]
  const acrossZ = p[after * 3 + 2] - p[before * 3 + 2]
  const acrossLength = Math.sqrt(acrossX * acrossX + acrossZ * acrossZ)
  const acrossUnitX = acrossX / acrossLength
  const acrossUnitZ = acrossZ / acrossLength
  const levels = riverLevels(island, river, flow)
  const top = levels[levels.length - 1]
  const cliff = cliffUnder(island, outlet)
  const rows = Math.round(FALL_DISTANCE / ROW_SPACING)
  const first = positions.length / 3
  for (let row = 0; row <= rows; row++) {
    const share = row / rows
    const drop = share * (FALL_DISTANCE + top)
    const out =
      drop <= WALL_DROP
        ? cliff.outAt(top - drop) + WALL_GAP
        : cliff.outAt(top - WALL_DROP) + WALL_GAP + swing(drop - WALL_DROP)
    const x = cliff.outwardX * out
    const z = cliff.outwardZ * out
    const y = top - drop
    const halfWidth = (river.width / 2) * (1 - THINNING * share)
    const offsetX = acrossUnitX * halfWidth
    const offsetZ = acrossUnitZ * halfWidth
    positions.push(x - offsetX, y, z - offsetZ, x + offsetX, y, z + offsetZ)
    const fade = Math.max((share - FADE_START) / (1 - FADE_START), 0)
    const alpha = 1 - fade * fade * (3 - 2 * fade)
    alphas.push(alpha, alpha)
  }
  for (let row = 0; row < rows; row++) {
    const left = first + row * 2
    indices.push(left, left + 1, left + 2, left + 1, left + 3, left + 2)
  }
}

// the side wall straight down from a rim vertex, through the same point of
// each underside ring, which all lie out along one direction from the
// center. outAt gives how far out along it the wall is at a height
function cliffUnder(island: IslandMesh, rimVertex: number) {
  const { positions, terrain } = island
  const rimCount = terrain.rimVertexCount
  // the tips and the hub after the rings never add up to a whole ring more
  const ringCount = Math.floor(
    (positions.length / 3 - terrain.topVertexCount) / rimCount,
  )
  const profile: { out: number; height: number }[] = []
  for (let level = 0; level <= ringCount; level++) {
    const vertex =
      level === 0
        ? rimVertex
        : terrain.topVertexCount + (level - 1) * rimCount + rimVertex
    const x = positions[vertex * 3]
    const z = positions[vertex * 3 + 2]
    profile.push({
      out: Math.sqrt(x * x + z * z),
      height: positions[vertex * 3 + 1],
    })
  }
  const rimX = positions[rimVertex * 3]
  const rimZ = positions[rimVertex * 3 + 2]

  function outAt(height: number) {
    if (height >= profile[0].height) return profile[0].out
    for (let level = 1; level < profile.length; level++) {
      const upper = profile[level - 1]
      const lower = profile[level]
      if (height < lower.height) continue
      const share = (upper.height - height) / (upper.height - lower.height)
      return upper.out + (lower.out - upper.out) * share
    }
    return profile[profile.length - 1].out
  }

  return {
    outwardX: rimX / profile[0].out,
    outwardZ: rimZ / profile[0].out,
    outAt,
  }
}

// how far out from where it left the cliff it's swung by the time it's
// dropped this much further. it leaves heading straight down and ends up
// falling straight down again, so there's no kink at either end
function swing(drop: number) {
  const share = Math.min(drop / SWING_DROP, 1)
  return SWING_OUT * share * share * (3 - 2 * share)
}
