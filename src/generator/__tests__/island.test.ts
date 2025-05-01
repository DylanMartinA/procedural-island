import { describe, expect, it } from 'vitest'
import { generateIsland } from '../island'

describe('generateIsland', () => {
  it('gives the same island for the same seed', () => {
    const first = generateIsland(42)
    const second = generateIsland(42)
    expect(second.positions).toEqual(first.positions)
    expect(second.normals).toEqual(first.normals)
    expect(second.indices).toEqual(first.indices)
    expect(second.faceColors).toEqual(first.faceColors)
  })

  it('gives different islands for different seeds', () => {
    expect(generateIsland(2).positions).not.toEqual(generateIsland(1).positions)
  })
})
