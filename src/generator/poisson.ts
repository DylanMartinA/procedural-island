import { footprintRadiusAt, type Point2 } from './footprint'
import type { Rng } from './random'

// candidates per sample before it's retired, the number from Bridson's paper
const ATTEMPTS = 30

// bridson's poisson disk sampling. the outline must be one radius per angle
export function poissonDisk(outline: Point2[], rng: Rng, spacing: number) {
  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  for (const point of outline) {
    minX = Math.min(minX, point.x)
    minY = Math.min(minY, point.y)
    maxX = Math.max(maxX, point.x)
    maxY = Math.max(maxY, point.y)
  }
  // a cell's diagonal is the spacing, so no cell can hold two samples
  const cellSize = spacing / Math.SQRT2
  const columns = Math.floor((maxX - minX) / cellSize) + 1
  const rows = Math.floor((maxY - minY) / cellSize) + 1
  const cells = new Int32Array(columns * rows).fill(-1)
  const samples: Point2[] = []
  // samples that might still have room around them
  const active: number[] = []

  function inside(point: Point2) {
    if (point.x < minX || point.x > maxX) return false
    if (point.y < minY || point.y > maxY) return false
    const distance = Math.sqrt(point.x * point.x + point.y * point.y)
    return distance < footprintRadiusAt(outline, point)
  }

  // a sample spacing away can be up to two cells over
  function clearOfOthers(point: Point2) {
    const column = Math.floor((point.x - minX) / cellSize)
    const row = Math.floor((point.y - minY) / cellSize)
    for (let y = Math.max(row - 2, 0); y <= Math.min(row + 2, rows - 1); y++) {
      for (
        let x = Math.max(column - 2, 0);
        x <= Math.min(column + 2, columns - 1);
        x++
      ) {
        const other = cells[y * columns + x]
        if (other === -1) continue
        const offsetX = samples[other].x - point.x
        const offsetY = samples[other].y - point.y
        if (offsetX * offsetX + offsetY * offsetY < spacing * spacing) {
          return false
        }
      }
    }
    return true
  }

  function add(point: Point2) {
    const column = Math.floor((point.x - minX) / cellSize)
    const row = Math.floor((point.y - minY) / cellSize)
    cells[row * columns + column] = samples.length
    active.push(samples.length)
    samples.push(point)
  }

  let first: Point2
  do {
    first = { x: rng.range(minX, maxX), y: rng.range(minY, maxY) }
  } while (!inside(first))
  add(first)

  while (active.length > 0) {
    const slot = rng.int(0, active.length - 1)
    const origin = samples[active[slot]]
    let placed = false
    for (let attempt = 0; attempt < ATTEMPTS && !placed; attempt++) {
      const angle = rng.range(0, Math.PI * 2)
      // even over the ring's area, since even in distance bunches them inward
      const distance = Math.sqrt(
        rng.range(spacing * spacing, 4 * spacing * spacing),
      )
      const candidate = {
        x: origin.x + Math.cos(angle) * distance,
        y: origin.y + Math.sin(angle) * distance,
      }
      if (!inside(candidate) || !clearOfOthers(candidate)) continue
      add(candidate)
      placed = true
    }
    if (placed) continue
    // swap-remove. fine for the algorithm, but a port has to match it exactly
    active[slot] = active[active.length - 1]
    active.pop()
  }
  return samples
}
