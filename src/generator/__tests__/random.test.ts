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
