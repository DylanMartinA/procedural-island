import type { Placement, Vec3 } from './placement'
import type { PropMesh } from './propMesh'
import { createRng, RNG_STREAMS, streamSeed } from './random'
import { generateRock } from './rock'
import { generateTree } from './tree'
import type { Zone } from './zones'

// meshes made per kind, shared out over the placements. enough that the same
// one rarely ends up next to itself, and each is one instanced draw
const VARIANT_COUNT = 3
// a uniform scale on top of the variant's own size
const TREE_SCALE = { min: 0.8, max: 1.2 }
const ROCK_SCALE = { min: 0.7, max: 1.4 }

export type PropKind = 'tree' | 'rock'

// what each zone takes. steep and rim ground take nothing
const ZONE_PROPS: Partial<Record<Zone, PropKind>> = {
  open: 'tree',
  rocky: 'rock',
}

const STRAIGHT_UP: Vec3 = { x: 0, y: 1, z: 0 }

export type Prop = {
  kind: PropKind
  // which of its kind's meshes
  variant: number
  position: Vec3
  // where the mesh's own +y ends up pointing. trees grow straight up whatever
  // the slope, rocks lie along it
  up: Vec3
  // radians round up, turned before it's tipped over onto up
  yaw: number
  scale: number
}

export type PropSet = {
  meshes: Record<PropKind, PropMesh[]>
  props: Prop[]
}

// seed is the island's. on a stream of its own, so the props can be rebuilt
// without going back through placement or the terrain. density runs from 0,
// nothing at all, to 1, a prop on every placement whose zone takes one. it's
// the hook for the barren to lush progression in Elaris: an island would start
// low and climb as its owner recycles
export function scatterProps(
  placements: Placement[],
  seed: number,
  density: number,
): PropSet {
  const rng = createRng(streamSeed(seed, RNG_STREAMS.props))
  const meshes = {
    tree: Array.from({ length: VARIANT_COUNT }, () => generateTree(rng)),
    rock: Array.from({ length: VARIANT_COUNT }, () => generateRock(rng)),
  }
  const props: Prop[] = []
  for (const placement of placements) {
    // drawn for every placement, prop or not, so one changing zone doesn't
    // reshuffle the props on all the others after it
    const variant = rng.int(0, VARIANT_COUNT - 1)
    const yaw = rng.range(0, Math.PI * 2)
    const scaleRoll = rng.next()
    // each placement's roll stays the same whatever the density, so raising
    // it only ever adds props and never moves or swaps the ones already there
    const growthRoll = rng.next()
    const kind = ZONE_PROPS[placement.zone]
    if (kind === undefined || growthRoll >= density) continue
    const { min, max } = kind === 'tree' ? TREE_SCALE : ROCK_SCALE
    props.push({
      kind,
      variant,
      position: placement.position,
      up: kind === 'tree' ? STRAIGHT_UP : placement.normal,
      yaw,
      scale: min + scaleRoll * (max - min),
    })
  }
  return { meshes, props }
}
