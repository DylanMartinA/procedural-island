import {
  Box3,
  Group,
  Raycaster,
  Vector3,
  type BufferGeometry,
  type Camera,
  type Mesh,
  type Vector2,
} from 'three'
import type { IslandParams } from '../generator/params'
import { MAX_SEED } from '../generator/random'
import {
  createIslandMaterial,
  createIslandMesh,
  regenerateIsland,
} from './island'

// at about 5ms an island, 16 still regenerate quickly enough to drag sliders
// at the defaults
const GRID_SIDE = 4
// room around each island as a share of how far it reaches from its axis
const CELL_PADDING = 0.15

// islands on the same params, counting up from the first seed along +x a row
// at a time, from -z to +z. read like a page from the viewer's grid camera
export function createCompareGrid() {
  const group = new Group()
  const islands: Mesh[] = []
  const seeds: number[] = []
  const raycaster = new Raycaster()
  // everything the islands sweep through as they spin, for framing the camera
  const bounds = new Box3()
  // they all look the same, so one does for the whole grid. clear leaves it
  // be for the next time the grid opens
  const material = createIslandMaterial()

  // builds the islands if the grid is empty and regenerates them in place
  // otherwise
  function update(firstSeed: number, params: IslandParams) {
    for (let index = 0; index < GRID_SIDE * GRID_SIDE; index++) {
      const seed = gridSeed(firstSeed, index)
      seeds[index] = seed
      if (index < islands.length) {
        regenerateIsland(islands[index], seed, params)
        continue
      }
      const island = createIslandMesh(seed, params, material)
      group.add(island)
      islands.push(island)
    }
    layOut()
  }

  // each column as wide as the widest island in it sweeps as it spins, and
  // each row as deep. cells sized for one radius either overlapped or left
  // the islands far apart at the others
  function layOut() {
    const spans = islands.map((island) => islandSpan(island.geometry))
    const columnWidths = new Array<number>(GRID_SIDE).fill(0)
    const rowDepths = new Array<number>(GRID_SIDE).fill(0)
    spans.forEach(({ reach }, index) => {
      const size = 2 * reach * (1 + CELL_PADDING)
      const column = index % GRID_SIDE
      const row = Math.floor(index / GRID_SIDE)
      columnWidths[column] = Math.max(columnWidths[column], size)
      rowDepths[row] = Math.max(rowDepths[row], size)
    })
    const columnCenters = spanCenters(columnWidths)
    const rowCenters = spanCenters(rowDepths)
    bounds.makeEmpty()
    islands.forEach((island, index) => {
      const { reach, bottom, top } = spans[index]
      const x = columnCenters[index % GRID_SIDE]
      const z = rowCenters[Math.floor(index / GRID_SIDE)]
      island.position.set(x, 0, z)
      bounds.expandByPoint(new Vector3(x - reach, bottom, z - reach))
      bounds.expandByPoint(new Vector3(x + reach, top, z + reach))
    })
  }

  // frees the islands' buffers on the gpu while the grid isn't showing. the
  // next update builds them again
  function clear() {
    for (const island of islands) island.geometry.dispose()
    group.clear()
    islands.length = 0
    seeds.length = 0
  }

  // pointer is in normalized device coordinates, -1 to 1 across the canvas
  function seedAt(pointer: Vector2, camera: Camera) {
    raycaster.setFromCamera(pointer, camera)
    const [hit] = raycaster.intersectObjects(islands, false)
    if (!hit) return undefined
    return seeds[islands.findIndex((island) => island === hit.object)]
  }

  return { group, islands, bounds, update, clear, seedAt }
}

export type CompareGrid = ReturnType<typeof createCompareGrid>

// wraps round to 0 past the last seed
function gridSeed(firstSeed: number, index: number) {
  return (firstSeed + index) % (MAX_SEED + 1)
}

// how far the island reaches from the axis it spins around, and its lowest and
// highest points
function islandSpan(geometry: BufferGeometry) {
  const positions = geometry.getAttribute('position')
  let reach = 0
  let bottom = Infinity
  let top = -Infinity
  for (let vertex = 0; vertex < positions.count; vertex++) {
    const x = positions.getX(vertex)
    const z = positions.getZ(vertex)
    reach = Math.max(reach, Math.hypot(x, z))
    bottom = Math.min(bottom, positions.getY(vertex))
    top = Math.max(top, positions.getY(vertex))
  }
  return { reach, bottom, top }
}

// the middles of spans laid end to end, with the whole run centered on 0
function spanCenters(sizes: number[]) {
  const total = sizes.reduce((sum, size) => sum + size, 0)
  let start = -total / 2
  return sizes.map((size) => {
    const center = start + size / 2
    start += size
    return center
  })
}
