import { describe, expect, it } from 'vitest'
import { classifyGround, ZONE_LIMITS } from '../zones'

// flat, low and well in from the edge
const OPEN = { slope: 5, heightFraction: 0.5, edgeDistance: 3 }

describe('classifyGround', () => {
  it('calls gentle ground away from the edge open', () => {
    expect(classifyGround(OPEN)).toBe('open')
  })

  it('makes ground rocky past any one of its limits', () => {
    const { rockySlope, rockyEdgeDistance, rockyHeight } = ZONE_LIMITS
    expect(classifyGround({ ...OPEN, slope: rockySlope + 1 })).toBe('rocky')
    expect(
      classifyGround({ ...OPEN, edgeDistance: rockyEdgeDistance - 0.1 }),
    ).toBe('rocky')
    expect(
      classifyGround({ ...OPEN, heightFraction: rockyHeight + 0.05 }),
    ).toBe('rocky')
  })

  it('puts steep ground ahead of rocky', () => {
    const steep = { ...OPEN, slope: ZONE_LIMITS.steepSlope + 1 }
    expect(classifyGround(steep)).toBe('steep')
    expect(classifyGround({ ...steep, heightFraction: 1 })).toBe('steep')
  })

  it('puts the rim ahead of everything', () => {
    const rim = { ...OPEN, edgeDistance: ZONE_LIMITS.rimDistance - 0.1 }
    expect(classifyGround(rim)).toBe('rim')
    expect(classifyGround({ ...rim, slope: 60 })).toBe('rim')
  })
})
