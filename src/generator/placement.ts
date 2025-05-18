import type { Point2 } from './footprint'
import type { IslandMesh } from './island'
import { poissonDisk } from './poisson'
import { createRng } from './random'

// closest two placements can be, in world units. fixed rather than scaled
// with the island, since whatever goes on them stays the same size
const PLACEMENT_SPACING = 1

// spots on the top for things to go, in footprint space. kept out of
// generateIsland, so what sits on an island can change without rebuilding it
export function placeOnIsland(island: IslandMesh) {
  const { positions, terrain } = island
  const outline: Point2[] = []
  for (let vertex = 0; vertex < terrain.rimVertexCount; vertex++) {
    outline.push({ x: positions[vertex * 3], y: positions[vertex * 3 + 2] })
  }
  const rng = createRng(island.rngState)
  return poissonDisk(outline, rng, PLACEMENT_SPACING)
}
