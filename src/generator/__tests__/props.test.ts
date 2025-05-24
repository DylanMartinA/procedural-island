import { describe, expect, it } from 'vitest'
import { generateIsland } from '../island'
import { placeOnIsland } from '../placement'
import { scatterProps } from '../props'
import { createRng } from '../random'

const SEEDS = [1, 2, 3, 42, 1000]

// placement then props down one rng, the same as the viewer does
function populate(seed: number) {
  const island = generateIsland(seed)
  const rng = createRng(island.rngState)
  const placements = placeOnIsland(island, rng)
  return { placements, propSet: scatterProps(placements, rng) }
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
})
