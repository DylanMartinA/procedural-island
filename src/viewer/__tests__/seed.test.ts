import { describe, expect, it } from 'vitest'
import { DEFAULT_SEED, seedFromQuery } from '../seed'

describe('seedFromQuery', () => {
  it('reads the seed param', () => {
    expect(seedFromQuery('?seed=1234')).toBe(1234)
    expect(seedFromQuery('?view=top&seed=7')).toBe(7)
  })

  it('takes the whole uint32 range', () => {
    expect(seedFromQuery('?seed=0')).toBe(0)
    expect(seedFromQuery('?seed=4294967295')).toBe(4294967295)
  })

  it('falls back to the default when missing or invalid', () => {
    for (const query of [
      '',
      '?seed=',
      '?seed=abc',
      '?seed=-5',
      '?seed=1.5',
      '?seed=1e3',
      '?seed=4294967296',
    ]) {
      expect(seedFromQuery(query), query).toBe(DEFAULT_SEED)
    }
  })
})
