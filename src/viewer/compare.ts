import { Group, Raycaster, type Camera, type Mesh, type Vector2 } from 'three'
import type { IslandParams } from '../generator/params'
import {
  createIslandMaterial,
  createIslandMesh,
  regenerateIsland,
} from './island'
import { MAX_SEED } from './seed'

// at about 5ms an island, 16 still regenerate quickly enough to drag sliders
// at the defaults
const GRID_SIDE = 4
// sized for the default radius, where the furthest any of 200 seeds reached
// from its axis was about 11.5. they spin, so two of those side by side need
// close to 24 to stay clear of each other
const CELL_SIZE = 24

// islands on the same params, counting up from the first seed along +x a row
// at a time, from -z to +z. read like a page from the viewer's grid camera
export function createCompareGrid() {
  const group = new Group()
  const islands: Mesh[] = []
  const seeds: number[] = []
  const raycaster = new Raycaster()
  // they all look the same, so one does for the whole grid. clear leaves it
  // be for the next time the grid opens
  const material = createIslandMaterial()

  // builds the islands if the grid is empty and regenerates them in place
  // otherwise
  function update(firstSeed: number, params: IslandParams) {
    const middle = (GRID_SIDE - 1) / 2
    for (let index = 0; index < GRID_SIDE * GRID_SIDE; index++) {
      const seed = gridSeed(firstSeed, index)
      seeds[index] = seed
      if (index < islands.length) {
        regenerateIsland(islands[index], seed, params)
        continue
      }
      const island = createIslandMesh(seed, params, material)
      const row = Math.floor(index / GRID_SIDE)
      const column = index % GRID_SIDE
      island.position.set(
        (column - middle) * CELL_SIZE,
        0,
        (row - middle) * CELL_SIZE,
      )
      group.add(island)
      islands.push(island)
    }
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

  return { group, islands, update, clear, seedAt }
}

// wraps round to 0 past the last seed
function gridSeed(firstSeed: number, index: number) {
  return (firstSeed + index) % (MAX_SEED + 1)
}
