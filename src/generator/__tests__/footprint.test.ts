import { describe, expect, it } from 'vitest'
import { generateFootprint, MIN_RADIUS_FRACTION } from '../footprint'
import { createRng } from '../random'

const BASE_RADIUS = 6
const SEEDS = [1, 2, 3, 42, 1000]

function radii(seed: number, irregularity: number) {
  const outline = generateFootprint(
    createRng(seed),
    BASE_RADIUS,
    irregularity,
    64,
  )
  return outline.map((point) => Math.hypot(point.x, point.y))
}

describe('generateFootprint', () => {
  it('returns the requested number of points', () => {
    for (const count of [3, 16, 64, 200]) {
      const outline = generateFootprint(createRng(1), BASE_RADIUS, 0.35, count)
      expect(outline).toHaveLength(count)
    }
  })

  it('spaces points evenly by angle, starting at 0', () => {
    const count = 48
    const outline = generateFootprint(createRng(1), BASE_RADIUS, 0.35, count)
    outline.forEach((point, index) => {
      const angle = (index / count) * Math.PI * 2
      const radius = Math.hypot(point.x, point.y)
      expect(point.x / radius).toBeCloseTo(Math.cos(angle), 9)
      expect(point.y / radius).toBeCloseTo(Math.sin(angle), 9)
    })
  })

  it('keeps radii within base * (1 +- irregularity)', () => {
    const all = SEEDS.flatMap((seed) => radii(seed, 0.35))
    expect(Math.min(...all)).toBeGreaterThanOrEqual(BASE_RADIUS * 0.65 - 1e-9)
    expect(Math.max(...all)).toBeLessThanOrEqual(BASE_RADIUS * 1.35 + 1e-9)
  })

  it('floors radii at the minimum when irregularity is high', () => {
    const all = SEEDS.flatMap((seed) => radii(seed, 3))
    // lands on the floor rather than just above it, so the clamp is what's
    // being tested here
    expect(Math.min(...all)).toBeCloseTo(BASE_RADIUS * MIN_RADIUS_FRACTION, 9)
    expect(Math.max(...all)).toBeLessThanOrEqual(BASE_RADIUS * 4 + 1e-9)
  })

  it('gives the same outline for the same seed', () => {
    const first = generateFootprint(createRng(42), BASE_RADIUS, 0.35, 64)
    const second = generateFootprint(createRng(42), BASE_RADIUS, 0.35, 64)
    expect(second).toEqual(first)
  })
})
