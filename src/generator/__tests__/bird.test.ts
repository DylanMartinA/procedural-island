import { describe, expect, it } from 'vitest'
import { generateBird, poseBird, wingAngle } from '../bird'
import { createRng } from '../random'
import { validateMesh } from '../validate'

describe('generateBird', () => {
  it('gives closed meshes facing out', () => {
    for (let seed = 0; seed < 100; seed++) {
      expect(validateMesh(generateBird(createRng(seed)))).toEqual([])
    }
  })

  it('spreads its wings along x, beak toward +z, round the origin', () => {
    for (let seed = 0; seed < 100; seed++) {
      const { positions } = generateBird(createRng(seed))
      const corners: number[][] = []
      for (let vertex = 0; vertex < positions.length; vertex += 3) {
        corners.push([...positions.subarray(vertex, vertex + 3)])
      }
      const furthest = (axis: number, sign: number) =>
        corners.reduce((best, corner) =>
          sign * corner[axis] > sign * best[axis] ? corner : best,
        )
      const beak = furthest(2, 1)
      const [left, right] = [furthest(0, -1), furthest(0, 1)]
      const span = right[0] - left[0]
      expect(beak[0]).toBe(0)
      expect(span).toBeGreaterThanOrEqual(0.6)
      expect(span).toBeLessThanOrEqual(0.8)
      expect(right[0]).toBeCloseTo(-left[0], 6)
      expect(right[2]).toBeLessThan(beak[2])
      const heights = corners.map((corner) => corner[1])
      expect(Math.max(...heights) - Math.min(...heights)).toBeLessThan(0.1)
    }
  })

  it('gives every face a color', () => {
    const bird = generateBird(createRng(1))
    expect(bird.faceColors).toHaveLength(bird.indices.length)
    for (const channel of bird.faceColors) {
      expect(channel).toBeGreaterThanOrEqual(0)
      expect(channel).toBeLessThanOrEqual(1)
    }
  })

  it('gives the same bird for the same seed and a different one otherwise', () => {
    const first = generateBird(createRng(42))
    expect(generateBird(createRng(42))).toEqual(first)
    expect(generateBird(createRng(43)).positions).not.toEqual(first.positions)
  })
})

describe('poseBird', () => {
  const bird = generateBird(createRng(7))

  function corner(positions: Float32Array, vertex: number) {
    return [...positions.subarray(vertex * 3, vertex * 3 + 3)]
  }

  it('leaves the bird as it was with its wings level', () => {
    expect(poseBird(bird, 0, 0)).toEqual(bird.positions)
  })

  it('only moves the wings, and keeps them their own shape', () => {
    const flapped = poseBird(bird, 0.5, 0)
    bird.wings.forEach((side, vertex) => {
      const before = corner(bird.positions, vertex)
      const after = corner(flapped, vertex)
      if (side === 0) {
        expect(after).toEqual(before)
        expect(corner(poseBird(bird, 0.5, 0.6), vertex)).toEqual(before)
        return
      }
      // the same distance from the hinge, and the same distance along it
      const fromHinge = ([x, y]: number[]) =>
        Math.hypot(x - side * bird.hinge.x, y - bird.hinge.y)
      expect(fromHinge(after)).toBeCloseTo(fromHinge(before), 5)
      expect(after[2]).toBe(before[2])
    })
  })

  it('raises both tips together for an angle up and lowers them for one down', () => {
    const tips = [-1, 1].map((side) =>
      bird.wings.reduce(
        (best, wing, vertex) =>
          wing === side &&
          Math.abs(bird.positions[vertex * 3]) >
            Math.abs(bird.positions[best * 3])
            ? vertex
            : best,
        bird.wings.indexOf(side),
      ),
    )
    for (const tip of tips) {
      const level = bird.positions[tip * 3 + 1]
      expect(poseBird(bird, 0.5, 0)[tip * 3 + 1]).toBeGreaterThan(level + 0.1)
      expect(poseBird(bird, -0.5, 0)[tip * 3 + 1]).toBeLessThan(level - 0.1)
    }
  })

  it('tucks the wings back along the body when folded, and stops the flap', () => {
    const widest = (positions: Float32Array) =>
      Math.max(...positions.filter((_, index) => index % 3 === 0))
    const folded = poseBird(bird, 0, 1)
    expect(widest(folded)).toBeLessThan(widest(bird.positions) * 0.3)
    bird.wings.forEach((side, vertex) => {
      if (side === 0) return
      expect(folded[vertex * 3 + 2]).toBeLessThanOrEqual(
        bird.positions[vertex * 3 + 2],
      )
    })
    expect(poseBird(bird, 0.5, 1)).toEqual(folded)
  })
})

describe('wingAngle', () => {
  it('sweeps the same way every flap, within its range', () => {
    for (let step = 0; step < 100; step++) {
      const seconds = step * 0.037
      const angle = wingAngle(seconds, 0.3)
      expect(Math.abs(angle)).toBeLessThanOrEqual(0.6)
      expect(wingAngle(seconds + 0.4, 0.3)).toBeCloseTo(angle, 10)
    }
  })

  it('puts birds with different phases at different points of the flap', () => {
    expect(wingAngle(1, 0)).not.toBeCloseTo(wingAngle(1, 0.25), 3)
    expect(wingAngle(1, 0.25)).toBeCloseTo(wingAngle(1.4, 0.25), 10)
  })
})
