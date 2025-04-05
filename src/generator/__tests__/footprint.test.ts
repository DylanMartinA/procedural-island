import { describe, expect, it } from 'vitest'
import { generateFootprint, MIN_RADIUS_FRACTION } from '../footprint'
import { DEFAULT_PARAMS } from '../params'
import { createRng } from '../random'

const BASE_RADIUS = DEFAULT_PARAMS.footprintRadius
const SEEDS = [1, 2, 3, 42, 1000]

// unstretched and without lobes, so the radius at each angle comes from the
// noise alone
function outlineFor(seed: number, irregularity: number, pointCount: number) {
  return generateFootprint(createRng(seed), {
    ...DEFAULT_PARAMS,
    footprintIrregularity: irregularity,
    footprintPoints: pointCount,
    footprintElongation: 1,
    footprintLobeChance: 0,
  })
}

function radii(seed: number, irregularity: number) {
  const outline = outlineFor(seed, irregularity, 64)
  return outline.map((point) => Math.hypot(point.x, point.y))
}

describe('generateFootprint', () => {
  it('returns the requested number of points', () => {
    for (const count of [3, 16, 64, 200]) {
      const outline = outlineFor(1, 0.35, count)
      expect(outline).toHaveLength(count)
    }
  })

  it('spaces points evenly by angle, starting at 0', () => {
    const count = 48
    const outline = outlineFor(1, 0.35, count)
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
    const first = outlineFor(42, 0.35, 64)
    const second = outlineFor(42, 0.35, 64)
    expect(second).toEqual(first)
  })
})
