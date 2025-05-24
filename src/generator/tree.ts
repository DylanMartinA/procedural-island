import { mix } from './colors'
import { PALETTE, type Rgb } from './palette'
import { createMeshBuilder, type MeshBuilder, type PropMesh } from './propMesh'
import type { Rng } from './random'

// how far each ring point can move in or out, as a share of the radius, so
// the facets come out uneven instead of a perfect polygon
const RING_JITTER = 0.12
// each canopy tier this much narrower than the one under it
const TIER_TAPER = 0.72
// how far up the tier below the next one starts, as a share of its height.
// under 1 so they overlap and read as one tree
const TIER_STEP = 0.45
// how much lighter each tier gets than the one under it, toward leavesLight
const TIER_LIGHTEN = 0.2

// a stubby low poly pine: a tapered trunk with two or three stacked cones of
// leaves on it. 1 to 1.4 units tall and under 1 across, so two at the
// placement spacing don't run into each other
export function generateTree(rng: Rng): PropMesh {
  const builder = createMeshBuilder()
  const sides = rng.int(5, 7)
  const trunkHeight = rng.range(0.3, 0.45)
  const trunkRadius = rng.range(0.07, 0.1)
  const tierCount = rng.int(2, 3)
  let tierRadius = rng.range(0.34, 0.44)
  let tierHeight = rng.range(0.6, 0.75)
  let leaves = mix(PALETTE.leavesDark, PALETTE.leavesLight, rng.range(0, 0.5))

  // the trunk runs up into the bottom tier so no gap shows between them
  const bottom = ring(builder, rng, sides, trunkRadius, 0)
  const top = ring(builder, rng, sides, trunkRadius * 0.7, trunkHeight * 1.2)
  for (let side = 0; side < sides; side++) {
    const next = (side + 1) % sides
    builder.triangle(bottom[side], top[side], bottom[next], PALETTE.bark)
    builder.triangle(bottom[next], top[side], top[next], PALETTE.bark)
  }
  for (let side = 1; side < sides - 1; side++) {
    builder.triangle(bottom[0], bottom[side], bottom[side + 1], PALETTE.bark)
    builder.triangle(top[0], top[side + 1], top[side], PALETTE.bark)
  }

  let tierBase = trunkHeight
  for (let tier = 0; tier < tierCount; tier++) {
    cone(builder, rng, sides, tierRadius, tierBase, tierHeight, leaves)
    tierBase += tierHeight * TIER_STEP
    tierRadius *= TIER_TAPER
    tierHeight *= TIER_TAPER
    leaves = mix(leaves, PALETTE.leavesLight, TIER_LIGHTEN)
  }
  return builder.build()
}

// points round a level circle, going from +x toward +z. turned a random amount
// so neighboring rings' facets don't line up
function ring(
  builder: MeshBuilder,
  rng: Rng,
  sides: number,
  radius: number,
  height: number,
) {
  const turn = rng.range(0, (Math.PI * 2) / sides)
  const points: number[] = []
  for (let side = 0; side < sides; side++) {
    const angle = turn + (side / sides) * Math.PI * 2
    const pointRadius = radius * (1 + rng.range(-RING_JITTER, RING_JITTER))
    points.push(
      builder.vertex(
        Math.cos(angle) * pointRadius,
        height,
        Math.sin(angle) * pointRadius,
      ),
    )
  }
  return points
}

// closed underneath, so each tier is a shell of its own
function cone(
  builder: MeshBuilder,
  rng: Rng,
  sides: number,
  radius: number,
  base: number,
  height: number,
  color: Rgb,
) {
  const rim = ring(builder, rng, sides, radius, base)
  const apex = builder.vertex(0, base + height, 0)
  for (let side = 0; side < sides; side++) {
    builder.triangle(rim[side], apex, rim[(side + 1) % sides], color)
  }
  for (let side = 1; side < sides - 1; side++) {
    builder.triangle(rim[0], rim[side], rim[side + 1], color)
  }
}
