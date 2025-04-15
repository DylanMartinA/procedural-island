import { describe, expect, it } from 'vitest'
import {
  footprintRadiusAt,
  generateFootprint,
  MIN_RADIUS_FRACTION,
  type Point2,
} from '../footprint'
import { DEFAULT_PARAMS, PARAM_RANGES, type IslandParams } from '../params'
import { createRng, type Rng } from '../random'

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
  return outline.map(radiusOf)
}

function radiusOf(point: Point2) {
  return Math.hypot(point.x, point.y)
}

function shapeFor(seed: number, shape: Partial<IslandParams>) {
  return generateFootprint(createRng(seed), { ...DEFAULT_PARAMS, ...shape })
}

function area(outline: Point2[]) {
  let twiceArea = 0
  outline.forEach((point, index) => {
    const next = outline[(index + 1) % outline.length]
    twiceArea += point.x * next.y - next.x * point.y
  })
  return twiceArea / 2
}

function orientation(a: Point2, b: Point2, c: Point2) {
  return Math.sign((b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x))
}

// touching counts, edges that aren't neighbors shouldn't even meet
function segmentsMeet(a: Point2, b: Point2, c: Point2, d: Point2) {
  return (
    orientation(a, b, c) !== orientation(a, b, d) &&
    orientation(c, d, a) !== orientation(c, d, b)
  )
}

const SHAPE_KEYS = [
  'footprintIrregularity',
  'footprintNoiseFrequency',
  'footprintWarp',
  'footprintElongation',
  'footprintLobeChance',
  'footprintLobeSize',
] as const

function randomShape(rng: Rng) {
  const shape: Partial<IslandParams> = {}
  for (const key of SHAPE_KEYS) {
    shape[key] = rng.range(PARAM_RANGES[key].min, PARAM_RANGES[key].max)
  }
  return shape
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

describe('footprint shapes', () => {
  it('draws the same amount from the rng whatever the shape params', () => {
    const plain = {
      footprintWarp: 0,
      footprintElongation: 1,
      footprintLobeChance: 0,
    }
    const shaped = {
      footprintWarp: 2,
      footprintElongation: 3,
      footprintLobeChance: 1,
    }
    for (const seed of SEEDS) {
      const [afterPlain, afterShaped] = [plain, shaped].map((shape) => {
        const rng = createRng(seed)
        generateFootprint(rng, { ...DEFAULT_PARAMS, ...shape })
        return rng.next()
      })
      expect(afterShaped).toBe(afterPlain)
    }
  })

  it('warps the outline but keeps radii within base * (1 +- irregularity)', () => {
    const shape = {
      footprintIrregularity: 0.35,
      footprintElongation: 1,
      footprintLobeChance: 0,
    }
    for (const seed of SEEDS) {
      const unwarped = shapeFor(seed, { ...shape, footprintWarp: 0 })
      const warped = shapeFor(seed, { ...shape, footprintWarp: 2 })
      expect(warped).not.toEqual(unwarped)
      for (const radius of warped.map(radiusOf)) {
        expect(radius).toBeGreaterThanOrEqual(BASE_RADIUS * 0.65 - 1e-9)
        expect(radius).toBeLessThanOrEqual(BASE_RADIUS * 1.35 + 1e-9)
      }
    }
  })

  it('stretches a circle into an ellipse of the given length over width', () => {
    for (const elongation of [1.5, 3]) {
      const radii = shapeFor(1, {
        footprintIrregularity: 0,
        footprintLobeChance: 0,
        footprintElongation: elongation,
        footprintPoints: 256,
      }).map(radiusOf)
      const longest = Math.max(...radii)
      const shortest = Math.min(...radii)
      expect(longest / shortest).toBeCloseTo(elongation, 2)
      expect(longest * shortest).toBeCloseTo(BASE_RADIUS * BASE_RADIUS, 1)
    }
  })

  it('keeps the area the same when stretching', () => {
    for (const seed of SEEDS) {
      const round = area(shapeFor(seed, { footprintElongation: 1 }))
      const stretched = area(shapeFor(seed, { footprintElongation: 2.5 }))
      expect(stretched / round).toBeCloseTo(1, 9)
    }
  })

  it('only pushes the outline out, by up to the lobe size, near the lobes', () => {
    const shape = {
      footprintIrregularity: 0.35,
      footprintElongation: 1,
      footprintLobeSize: 0.5,
    }
    for (let seed = 0; seed < 50; seed++) {
      const plain = shapeFor(seed, { ...shape, footprintLobeChance: 0 })
      const lobed = shapeFor(seed, { ...shape, footprintLobeChance: 1 })
      const growth = lobed.map(
        (point, i) => radiusOf(point) - radiusOf(plain[i]),
      )
      expect(Math.min(...growth)).toBeGreaterThan(-1e-9)
      // the nearest point to a lobe's center is at most half a step off it
      expect(Math.max(...growth)).toBeGreaterThan(BASE_RADIUS * 0.5 * 0.95)
      expect(Math.max(...growth)).toBeLessThanOrEqual(BASE_RADIUS * 0.5 + 1e-9)
      const moved = growth.filter((amount) => amount > 1e-9)
      expect(moved.length).toBeLessThan(plain.length / 2)
    }
  })

  it('gives lobes to about the chance share of seeds', () => {
    let lobed = 0
    for (let seed = 0; seed < 1000; seed++) {
      const plain = shapeFor(seed, { footprintLobeChance: 0 })
      const maybe = shapeFor(seed, { footprintLobeChance: 0.3 })
      if (maybe.some((point, i) => point.x !== plain[i].x)) lobed++
    }
    expect(lobed).toBeGreaterThan(250)
    expect(lobed).toBeLessThan(350)
  })

  it('stays one radius per angle with any mix of shape params', () => {
    const pick = createRng(2025)
    const shapes = Array.from({ length: 200 }, () => randomShape(pick))
    // and every one of them at its max at once
    shapes.push(
      Object.fromEntries(SHAPE_KEYS.map((key) => [key, PARAM_RANGES[key].max])),
    )
    shapes.forEach((shape, seed) => {
      const outline = shapeFor(seed, shape)
      const count = outline.length
      let turned = 0
      outline.forEach((point, index) => {
        const next = outline[(index + 1) % count]
        const cross = point.x * next.y - point.y * next.x
        const step = Math.atan2(cross, point.x * next.x + point.y * next.y)
        // strictly increasing, and less than half a turn so the fans built
        // on it wind the right way
        expect(step, `seed ${seed}`).toBeGreaterThan(0)
        expect(step, `seed ${seed}`).toBeLessThan(Math.PI)
        turned += step
      })
      expect(turned, `seed ${seed}`).toBeCloseTo(Math.PI * 2, 9)
      for (let first = 0; first < count; first++) {
        // neighbors share a point, so they're skipped, last to first included
        for (let second = first + 2; second < count; second++) {
          if (first === 0 && second === count - 1) continue
          const meets = segmentsMeet(
            outline[first],
            outline[first + 1],
            outline[second],
            outline[(second + 1) % count],
          )
          expect(meets, `seed ${seed} edges ${first} ${second}`).toBe(false)
        }
      }
    })
  })
})

describe('footprintRadiusAt', () => {
  it('reaches the outline in any direction', () => {
    const pick = createRng(7)
    for (let seed = 0; seed < 20; seed++) {
      const outline = shapeFor(seed, randomShape(pick))
      outline.forEach((point, index) => {
        const next = outline[(index + 1) % outline.length]
        const middle = { x: (point.x + next.x) / 2, y: (point.y + next.y) / 2 }
        // on the outline itself, and halfway along one of its edges
        for (const onOutline of [point, middle]) {
          expect(footprintRadiusAt(outline, onOutline)).toBeCloseTo(
            radiusOf(onOutline),
            9,
          )
          // and the same from anywhere further in along the ray
          const inward = { x: onOutline.x * 0.3, y: onOutline.y * 0.3 }
          expect(footprintRadiusAt(outline, inward)).toBeCloseTo(
            radiusOf(onOutline),
            9,
          )
        }
      })
    }
  })
})
