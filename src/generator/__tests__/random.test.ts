import { describe, expect, it } from 'vitest'
import { createRng } from '../random'

function sequence(seed: number, count: number) {
  const rng = createRng(seed)
  return Array.from({ length: count }, () => rng.next())
}

describe('createRng', () => {
  it('gives the same sequence for the same seed', () => {
    expect(sequence(1234, 1000)).toEqual(sequence(1234, 1000))
  })

  it('matches reference mulberry32 output', () => {
    // pinned so an algorithm change fails loudly, and a port has values to match
    expect(sequence(42, 3)).toEqual([
      0.6011037519201636, 0.44829055899754167, 0.8524657934904099,
    ])
  })

  it('diverges for different seeds', () => {
    const base = sequence(1, 100)
    for (const seed of [0, 2, 3, 1000, 0xffffffff]) {
      const other = sequence(seed, 100)
      const shared = other.filter((value, index) => value === base[index])
      expect(shared).toHaveLength(0)
    }
  })

  it('normalizes seeds to unsigned 32-bit', () => {
    expect(sequence(-1, 10)).toEqual(sequence(0xffffffff, 10))
    expect(sequence(2 ** 32 + 7, 10)).toEqual(sequence(7, 10))
  })

  it('stays in [0, 1)', () => {
    for (const seed of [0, 1, 42, 0xffffffff]) {
      const values = sequence(seed, 10000)
      expect(Math.min(...values)).toBeGreaterThanOrEqual(0)
      expect(Math.max(...values)).toBeLessThan(1)
    }
  })
})

describe('getState', () => {
  it('starts a new rng where the old one is', () => {
    const rng = createRng(1234)
    for (let i = 0; i < 50; i++) rng.next()
    const resumed = createRng(rng.getState())
    const expected = Array.from({ length: 50 }, () => rng.next())
    expect(Array.from({ length: 50 }, () => resumed.next())).toEqual(expected)
  })
})

describe('range', () => {
  it('stays in [min, max) and covers the span', () => {
    const rng = createRng(7)
    const values = Array.from({ length: 10000 }, () => rng.range(-5, 3))
    expect(Math.min(...values)).toBeGreaterThanOrEqual(-5)
    expect(Math.max(...values)).toBeLessThan(3)
    expect(Math.min(...values)).toBeLessThan(-4.9)
    expect(Math.max(...values)).toBeGreaterThan(2.9)
  })
})

describe('int', () => {
  it('returns integers including both ends', () => {
    const rng = createRng(7)
    const values = Array.from({ length: 1000 }, () => rng.int(-2, 2))
    expect(new Set(values)).toEqual(new Set([-2, -1, 0, 1, 2]))
  })

  it('returns min when min equals max', () => {
    const rng = createRng(7)
    for (let i = 0; i < 100; i++) expect(rng.int(4, 4)).toBe(4)
  })
})
