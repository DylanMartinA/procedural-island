import { describe, expect, it } from 'vitest'
import { generateIsland } from '../island'
import { DEFAULT_PARAMS } from '../params'
import { placeOnIsland } from '../placement'
import { scatterProps } from '../props'

const SEEDS = [1, 2, 3, 42, 1000]

function populate(seed: number, params = DEFAULT_PARAMS, density = 1) {
  const placements = placeOnIsland(generateIsland(seed, params), seed)
  return { placements, propSet: scatterProps(placements, seed, density) }
}

describe('scatterProps', () => {
  it('puts trees on open ground, rocks on rocky ground and nothing else', () => {
    for (const seed of SEEDS) {
      const { placements, propSet } = populate(seed)
      const trees = propSet.props.filter((prop) => prop.kind === 'tree')
      const rocks = propSet.props.filter((prop) => prop.kind === 'rock')
      const open = placements.filter((placement) => placement.zone === 'open')
      const rocky = placements.filter((placement) => placement.zone === 'rocky')
      expect(trees.map((tree) => tree.position)).toEqual(
        open.map((placement) => placement.position),
      )
      expect(rocks.map((rock) => rock.position)).toEqual(
        rocky.map((placement) => placement.position),
      )
    }
  })

  it('stands trees straight up and lays rocks along the ground', () => {
    for (const seed of SEEDS) {
      const { placements, propSet } = populate(seed)
      const normals = new Map(
        placements.map((placement) => [placement.position, placement.normal]),
      )
      for (const prop of propSet.props) {
        const expected =
          prop.kind === 'tree'
            ? { x: 0, y: 1, z: 0 }
            : normals.get(prop.position)
        expect(prop.up).toEqual(expected)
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

  it('puts nothing down at no density', () => {
    for (const seed of SEEDS) {
      expect(populate(seed, DEFAULT_PARAMS, 0).propSet.props).toEqual([])
    }
  })

  it('only adds props as the density goes up', () => {
    for (const seed of SEEDS) {
      const sparse = populate(seed, DEFAULT_PARAMS, 0.3).propSet.props
      const denser = populate(seed, DEFAULT_PARAMS, 0.6).propSet.props
      const full = populate(seed, DEFAULT_PARAMS, 1).propSet.props
      expect(sparse.length).toBeLessThan(denser.length)
      expect(denser.length).toBeLessThan(full.length)
      for (const prop of sparse) expect(denser).toContainEqual(prop)
      for (const prop of denser) expect(full).toContainEqual(prop)
    }
  })
})
