import { describe, expect, it } from 'vitest'
import { generateIsland, type IslandMesh } from '../island'
import { DEFAULT_PARAMS } from '../params'
import { placeOnIsland, type Vec3 } from '../placement'
import { scatterProps, type Prop } from '../props'

const SEEDS = [1, 2, 3, 42, 1000]

function populate(seed: number, params = DEFAULT_PARAMS, treeDensity = 1) {
  const island = generateIsland(seed, params)
  const placements = placeOnIsland(island, seed)
  const propSet = scatterProps(island, placements, seed, treeDensity)
  return { island, placements, propSet }
}

function spot({ x, z }: Vec3) {
  return `${x},${z}`
}

// the top's height under a point, from whichever top triangle it's in
function groundUnder(island: IslandMesh, x: number, z: number) {
  const { positions, indices, terrain } = island
  for (let start = 0; start < terrain.topTriangleCount * 3; start += 3) {
    const corners = [...indices.subarray(start, start + 3)].map((vertex) => ({
      x: positions[vertex * 3] - x,
      y: positions[vertex * 3 + 1],
      z: positions[vertex * 3 + 2] - z,
    }))
    const weights = corners.map((_, index) => {
      const b = corners[(index + 1) % 3]
      const c = corners[(index + 2) % 3]
      return b.x * c.z - b.z * c.x
    })
    const area = weights[0] + weights[1] + weights[2]
    if (weights.some((weight) => weight / area < -1e-9)) continue
    return corners.reduce(
      (height, corner, index) => height + (corner.y * weights[index]) / area,
      0,
    )
  }
  return undefined
}

// where a mesh point lands, built up as a matrix: scale, yaw round y, then the
// turn about y cross up that takes y onto up
function placePoint(point: Vec3, prop: Prop) {
  const cos = Math.cos(prop.yaw)
  const sin = Math.sin(prop.yaw)
  const turned = [
    (point.x * cos + point.z * sin) * prop.scale,
    point.y * prop.scale,
    (point.z * cos - point.x * sin) * prop.scale,
  ]
  const { x, y, z } = prop.up
  // an upright prop has no axis to turn about, and comes out unturned
  const s = Math.hypot(x, z)
  const [u, w] = s === 0 ? [0, 0] : [z / s, -x / s]
  const c = y
  const rotation = [
    [c + u * u * (1 - c), -w * s, u * w * (1 - c)],
    [w * s, c, -u * s],
    [u * w * (1 - c), u * s, c + w * w * (1 - c)],
  ]
  const origin = [prop.position.x, prop.position.y, prop.position.z]
  return rotation.map(
    (row, axis) =>
      origin[axis] +
      row[0] * turned[0] +
      row[1] * turned[1] +
      row[2] * turned[2],
  )
}

describe('scatterProps', () => {
  it('puts trees on open ground, rocks on rocky ground and nothing else', () => {
    for (const seed of SEEDS) {
      const { placements, propSet } = populate(seed)
      const trees = propSet.props.filter((prop) => prop.kind === 'tree')
      const rocks = propSet.props.filter((prop) => prop.kind === 'rock')
      const open = placements.filter((placement) => placement.zone === 'open')
      const rocky = placements.filter((placement) => placement.zone === 'rocky')
      expect(trees.map((tree) => spot(tree.position))).toEqual(
        open.map((placement) => spot(placement.position)),
      )
      expect(rocks.map((rock) => spot(rock.position))).toEqual(
        rocky.map((placement) => spot(placement.position)),
      )
    }
  })

  it('stands trees straight up and lays rocks along the ground', () => {
    for (const seed of SEEDS) {
      const { placements, propSet } = populate(seed)
      const normals = new Map(
        placements.map((placement) => [
          spot(placement.position),
          placement.normal,
        ]),
      )
      for (const prop of propSet.props) {
        const expected =
          prop.kind === 'tree'
            ? { x: 0, y: 1, z: 0 }
            : normals.get(spot(prop.position))
        expect(prop.up).toEqual(expected)
      }
    }
  })

  it('leaves no corner of a base above the ground', () => {
    for (const seed of SEEDS) {
      for (const terraceSteps of [0, 4]) {
        const params = { ...DEFAULT_PARAMS, terraceSteps }
        const { island, placements, propSet } = populate(seed, params)
        const surface = new Map(
          placements.map((placement) => [
            spot(placement.position),
            placement.position.y,
          ]),
        )
        for (const prop of propSet.props) {
          // never raised off the spot it was given
          expect(prop.position.y).toBeLessThanOrEqual(
            surface.get(spot(prop.position))!,
          )
          const { positions } = propSet.meshes[prop.kind][prop.variant]
          for (let vertex = 0; vertex < positions.length; vertex += 3) {
            if (positions[vertex + 1] !== 0) continue
            const [x, y, z] = placePoint(
              { x: positions[vertex], y: 0, z: positions[vertex + 2] },
              prop,
            )
            const ground = groundUnder(island, x, z)
            if (ground === undefined) continue
            expect(y).toBeLessThanOrEqual(ground + 1e-6)
          }
        }
      }
    }
  })

  it('puts a perch on the top of every tree', () => {
    for (const seed of SEEDS) {
      for (const treeDensity of [0, 0.5, 1]) {
        const { propSet } = populate(seed, DEFAULT_PARAMS, treeDensity)
        const trees = propSet.props.filter((prop) => prop.kind === 'tree')
        expect(propSet.perches).toHaveLength(trees.length)
        trees.forEach((tree, index) => {
          const { positions } = propSet.meshes.tree[tree.variant]
          let top = [0, -Infinity, 0]
          for (let vertex = 0; vertex < positions.length; vertex += 3) {
            const [x, y, z] = positions.subarray(vertex, vertex + 3)
            const placed = placePoint({ x, y, z }, tree)
            if (placed[1] > top[1]) top = placed
          }
          const { x, y, z } = propSet.perches[index]
          expect([x, y, z].map((value, axis) => value - top[axis])).toEqual([
            expect.closeTo(0, 9),
            expect.closeTo(0, 9),
            expect.closeTo(0, 9),
          ])
        })
      }
    }
  })

  it('picks variants, turns and scales in range', () => {
    for (const seed of SEEDS) {
      const { propSet } = populate(seed)
      for (const prop of propSet.props) {
        const variants = propSet.meshes[prop.kind]
        expect(prop.variant).toBeGreaterThanOrEqual(0)
        expect(prop.variant).toBeLessThan(variants.length)
        expect(prop.yaw).toBeGreaterThanOrEqual(0)
        expect(prop.yaw).toBeLessThan(Math.PI * 2)
        expect(prop.scale).toBeGreaterThanOrEqual(0.7)
        expect(prop.scale).toBeLessThanOrEqual(1.4)
      }
    }
  })

  it('gives the same props for the same seed', () => {
    for (const seed of SEEDS) {
      expect(populate(seed).propSet).toEqual(populate(seed).propSet)
    }
  })

  it("keeps each spot's prop when the terrain under the others changes", () => {
    // moves the heights, and with them some of the zones, but not the outline
    const flatter = { ...DEFAULT_PARAMS, heightNoiseAmplitude: 0.4 }
    for (const seed of SEEDS) {
      const before = populate(seed).propSet.props
      const after = populate(seed, flatter).propSet.props
      let kept = 0
      for (const prop of after) {
        const match = before.find(
          ({ position, kind }) =>
            position.x === prop.position.x &&
            position.z === prop.position.z &&
            kind === prop.kind,
        )
        if (match === undefined) continue
        kept++
        expect([prop.variant, prop.yaw, prop.scale]).toEqual([
          match.variant,
          match.yaw,
          match.scale,
        ])
      }
      expect(kept).toBeGreaterThan(0)
    }
  })

  it('still puts a rock on every rocky placement at no tree density', () => {
    for (const seed of SEEDS) {
      const { placements, propSet } = populate(seed, DEFAULT_PARAMS, 0)
      const rocky = placements.filter((placement) => placement.zone === 'rocky')
      expect(rocky.length).toBeGreaterThan(0)
      expect(propSet.props.map((prop) => prop.kind)).toEqual(
        rocky.map(() => 'rock'),
      )
    }
  })

  it('only adds trees as the tree density goes up', () => {
    function ofKind(props: Prop[], kind: Prop['kind']) {
      return props.filter((prop) => prop.kind === kind)
    }
    for (const seed of SEEDS) {
      const sparse = populate(seed, DEFAULT_PARAMS, 0.3).propSet.props
      const denser = populate(seed, DEFAULT_PARAMS, 0.6).propSet.props
      const full = populate(seed, DEFAULT_PARAMS, 1).propSet.props
      expect(ofKind(sparse, 'tree').length).toBeLessThan(
        ofKind(denser, 'tree').length,
      )
      expect(ofKind(denser, 'tree').length).toBeLessThan(
        ofKind(full, 'tree').length,
      )
      expect(ofKind(sparse, 'rock')).toEqual(ofKind(full, 'rock'))
      expect(ofKind(denser, 'rock')).toEqual(ofKind(full, 'rock'))
      for (const prop of sparse) expect(denser).toContainEqual(prop)
      for (const prop of denser) expect(full).toContainEqual(prop)
    }
  })
})
