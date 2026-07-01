import type { IslandMesh } from './island'
import type { MeshArrays } from './mesh'
import { computeVertexNormals } from './normals'
import type { River } from './river'
import { riverLevels } from './water'

// world units the falls drop, and down them between rows of vertices
const FALL_DISTANCE = 6
const ROW_SPACING = 0.25

// a ribbon hanging off the rim where each river runs out over it, as wide as
// the river, or undefined with no river or no flow
export function buildWaterfalls(
  island: IslandMesh,
  flow: number,
): MeshArrays | undefined {
  if (island.rivers.length === 0 || flow <= 0) return undefined
  const positions: number[] = []
  const indices: number[] = []
  for (const river of island.rivers) {
    addFall(island, river, flow, positions, indices)
  }
  const positionArray = new Float32Array(positions)
  const indexArray = new Uint32Array(indices)
  return {
    positions: positionArray,
    normals: computeVertexNormals(positionArray, indexArray),
    indices: indexArray,
  }
}

// a pair of vertices per row, either side of the middle along the rim. wound
// to face out from the island
function addFall(
  island: IslandMesh,
  river: River,
  flow: number,
  positions: number[],
  indices: number[],
) {
  const rimCount = island.terrain.rimVertexCount
  const outlet = river.path[river.path.length - 1]
  const before = (outlet + rimCount - 1) % rimCount
  const after = (outlet + 1) % rimCount
  const p = island.positions
  const acrossX = p[after * 3] - p[before * 3]
  const acrossZ = p[after * 3 + 2] - p[before * 3 + 2]
  const acrossLength = Math.sqrt(acrossX * acrossX + acrossZ * acrossZ)
  const halfWidth = river.width / 2
  const offsetX = (acrossX / acrossLength) * halfWidth
  const offsetZ = (acrossZ / acrossLength) * halfWidth
  const levels = riverLevels(island, river, flow)
  const top = levels[levels.length - 1]
  const rows = Math.round(FALL_DISTANCE / ROW_SPACING)
  const first = positions.length / 3
  for (let row = 0; row <= rows; row++) {
    const x = p[outlet * 3]
    const y = top - (row / rows) * FALL_DISTANCE
    const z = p[outlet * 3 + 2]
    positions.push(x - offsetX, y, z - offsetZ, x + offsetX, y, z + offsetZ)
  }
  for (let row = 0; row < rows; row++) {
    const left = first + row * 2
    indices.push(left, left + 1, left + 2, left + 1, left + 3, left + 2)
  }
}
