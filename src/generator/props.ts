import type { IslandMesh } from './island'
import {
  createSurfaceLookup,
  type Placement,
  type SurfaceLookup,
  type Vec3,
} from './placement'
import type { PropMesh } from './propMesh'
import { createRng, RNG_STREAMS, streamSeed } from './random'
import { generateRock } from './rock'
import { generateTree } from './tree'
import type { Zone } from './zones'

// per kind. enough that one rarely sits next to itself, each one draw
const VARIANT_COUNT = 3
// a uniform scale on top of the variant's own size
const TREE_SCALE = { min: 0.8, max: 1.2 }
const ROCK_SCALE = { min: 0.7, max: 1.4 }

export type PropKind = 'tree' | 'rock'

// what each zone takes. steep, rim and river ground take nothing
const ZONE_PROPS: Partial<Record<Zone, PropKind>> = {
  open: 'tree',
  rocky: 'rock',
}

const STRAIGHT_UP: Vec3 = { x: 0, y: 1, z: 0 }

export type Prop = {
  kind: PropKind
  // which of its kind's meshes
  variant: number
  // middle of its base, sunk a little on uneven ground so no edge floats
  position: Vec3
  // where the mesh's +y ends up. trees stay upright, rocks lie along the slope
  up: Vec3
  // radians round up, turned before it's tipped over onto up
  yaw: number
  scale: number
}

export type PropSet = {
  meshes: Record<PropKind, PropMesh[]>
  props: Prop[]
  // the top of each tree, in the same order as the trees in props
  perches: Vec3[]
}

// own stream, so props rebuild alone. treeDensity is the barren-to-lush hook
export function scatterProps(
  island: IslandMesh,
  placements: Placement[],
  seed: number,
  treeDensity: number,
): PropSet {
  const rng = createRng(streamSeed(seed, RNG_STREAMS.props))
  const surface = createSurfaceLookup(island)
  const meshes = {
    tree: Array.from({ length: VARIANT_COUNT }, () => generateTree(rng)),
    rock: Array.from({ length: VARIANT_COUNT }, () => generateRock(rng)),
  }
  const bases = {
    tree: meshes.tree.map(baseCorners),
    rock: meshes.rock.map(baseCorners),
  }
  const tops = meshes.tree.map(highestPoint)
  const props: Prop[] = []
  const perches: Vec3[] = []
  for (const placement of placements) {
    // drawn for every placement, so a changed zone doesn't reshuffle the rest
    const variant = rng.int(0, VARIANT_COUNT - 1)
    const yaw = rng.range(0, Math.PI * 2)
    const scaleRoll = rng.next()
    // the roll ignores density, so raising it only ever adds trees
    const growthRoll = rng.next()
    const kind = ZONE_PROPS[placement.zone]
    if (kind === undefined) continue
    // rocks don't grow, so a barren island still has them
    if (kind === 'tree' && growthRoll >= treeDensity) continue
    const { min, max } = kind === 'tree' ? TREE_SCALE : ROCK_SCALE
    const prop = {
      kind,
      variant,
      position: placement.position,
      up: kind === 'tree' ? STRAIGHT_UP : placement.normal,
      yaw,
      scale: min + scaleRoll * (max - min),
    }
    const sink = sinkDepth(surface, prop, bases[kind][variant])
    const position = { ...prop.position, y: prop.position.y - sink }
    props.push({ ...prop, position })
    if (kind !== 'tree') continue
    const top = orient(tops[variant], prop)
    perches.push({
      x: position.x + top.x,
      y: position.y + top.y,
      z: position.z + top.z,
    })
  }
  return { meshes, props, perches }
}

function highestPoint({ positions }: PropMesh): Vec3 {
  let highest = 0
  for (let vertex = 3; vertex < positions.length; vertex += 3) {
    if (positions[vertex + 1] > positions[highest + 1]) highest = vertex
  }
  const [x, y, z] = positions.subarray(highest, highest + 3)
  return { x, y, z }
}

// the corners of the mesh's flat base, the ones sitting on y = 0
function baseCorners(mesh: PropMesh) {
  const corners: Vec3[] = []
  for (let vertex = 0; vertex < mesh.positions.length; vertex += 3) {
    if (mesh.positions[vertex + 1] !== 0) continue
    const [x, , z] = mesh.positions.subarray(vertex, vertex + 3)
    corners.push({ x, y: 0, z })
  }
  return corners
}

// sunk by the worst gap under any base corner, so no edge hangs in the air
function sinkDepth(surface: SurfaceLookup, prop: Prop, base: Vec3[]) {
  let sink = 0
  for (const corner of base) {
    const offset = orient(corner, prop)
    const ground = surface.heightAt({
      x: prop.position.x + offset.x,
      y: prop.position.z + offset.z,
    })
    sink = Math.max(sink, prop.position.y + offset.y - ground)
  }
  return sink
}

// scaled, turned by yaw, then tipped y onto up, the same order as the viewer
function orient(point: Vec3, prop: Prop): Vec3 {
  const { yaw, scale, up } = prop
  const turned = {
    x: (point.x * Math.cos(yaw) + point.z * Math.sin(yaw)) * scale,
    y: point.y * scale,
    z: (point.z * Math.cos(yaw) - point.x * Math.sin(yaw)) * scale,
  }
  // y cross up, as long as the sine of the tip
  const axisX = up.z
  const axisZ = -up.x
  const sineSquared = axisX * axisX + axisZ * axisZ
  if (sineSquared === 0) return turned
  // rodrigues, with the axis left unnormalized and the sines folded in
  const along = axisX * turned.x + axisZ * turned.z
  const fold = (along * (1 - up.y)) / sineSquared
  return {
    x: turned.x * up.y + axisX * fold - axisZ * turned.y,
    y: turned.y * up.y + (axisZ * turned.x - axisX * turned.z),
    z: turned.z * up.y + axisZ * fold + axisX * turned.y,
  }
}
