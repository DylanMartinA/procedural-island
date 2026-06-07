type Entry = { value: number; key: number; order: number }

// binary heap. pops the smallest key, and among equal keys the one pushed
// first
export function createMinQueue() {
  const entries: Entry[] = []
  let pushed = 0

  function before(a: number, b: number) {
    const first = entries[a]
    const second = entries[b]
    if (first.key !== second.key) return first.key < second.key
    return first.order < second.order
  }

  function swap(a: number, b: number) {
    const held = entries[a]
    entries[a] = entries[b]
    entries[b] = held
  }

  function push(value: number, key: number) {
    entries.push({ value, key, order: pushed++ })
    let child = entries.length - 1
    while (child > 0) {
      const parent = (child - 1) >> 1
      if (!before(child, parent)) break
      swap(child, parent)
      child = parent
    }
  }

  function pop() {
    const smallest = entries[0].value
    swap(0, entries.length - 1)
    entries.pop()
    let parent = 0
    for (;;) {
      const left = parent * 2 + 1
      const right = left + 1
      let first = parent
      if (left < entries.length && before(left, first)) first = left
      if (right < entries.length && before(right, first)) first = right
      if (first === parent) break
      swap(parent, first)
      parent = first
    }
    return smallest
  }

  function isEmpty() {
    return entries.length === 0
  }

  return { push, pop, isEmpty }
}
