import { describe, expect, it } from 'vitest'
import { createMinQueue } from '../minQueue'
import { createRng } from '../random'

describe('createMinQueue', () => {
  it('pops the smallest key first', () => {
    const rng = createRng(3)
    const queue = createMinQueue()
    const keys = Array.from({ length: 200 }, () => rng.range(-10, 10))
    keys.forEach((key, value) => queue.push(value, key))
    const popped: number[] = []
    while (!queue.isEmpty()) popped.push(keys[queue.pop()])
    expect(popped).toEqual([...keys].sort((a, b) => a - b))
  })

  it('pops equal keys in the order they were pushed', () => {
    const queue = createMinQueue()
    for (const value of [5, 3, 9, 1, 7]) queue.push(value, 2)
    queue.push(0, 1)
    const popped: number[] = []
    while (!queue.isEmpty()) popped.push(queue.pop())
    expect(popped).toEqual([0, 5, 3, 9, 1, 7])
  })

  it('keeps its order with pushes between pops', () => {
    const queue = createMinQueue()
    queue.push(1, 4)
    queue.push(2, 1)
    expect(queue.pop()).toBe(2)
    queue.push(3, 2)
    queue.push(4, 4)
    expect([queue.pop(), queue.pop(), queue.pop()]).toEqual([3, 1, 4])
    expect(queue.isEmpty()).toBe(true)
  })
})
