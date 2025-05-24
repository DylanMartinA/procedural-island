import { mix } from './colors'
import { PALETTE } from './palette'
import { createMeshBuilder, type PropMesh } from './propMesh'
import type { Rng } from './random'

// how far each point can move in or out, as a share of its ring's radius,
// and up or down, as a share of the rock's height. kept small enough that
// neighboring rings can't fold over each other
const RADIUS_JITTER = 0.15
const HEIGHT_JITTER = 0.06

// a lumpy boulder: three rings of points closing to a point on top, with a
// flat base so it sits flush on whatever face it's put on. roughly 0.4 to 0.8
// across the long way, and a little narrower the other
export function generateRock(rng: Rng): PropMesh {
  const builder = createMeshBuilder()
  const sides = rng.int(5, 7)
  const radius = rng.range(0.2, 0.3)
  const height = radius * rng.range(0.8, 1.2)
  const stretch = rng.range(1, 1.35)
  const turn = rng.range(0, (Math.PI * 2) / sides)
  // the base, the widest point and the shoulder under the top, each as a
  // share of the height and of the radius
  const levels = [
    { height: 0, radius: 0.85 },
    { height: rng.range(0.3, 0.45), radius: 1 },
    { height: rng.range(0.7, 0.85), radius: rng.range(0.45, 0.65) },
  ]
  const rings = levels.map((level, index) => {
    const points: number[] = []
    for (let side = 0; side < sides; side++) {
      const angle = turn + (side / sides) * Math.PI * 2
      const pointRadius =
        radius * level.radius * (1 + rng.range(-RADIUS_JITTER, RADIUS_JITTER))
      // the base stays level
      const lift = index === 0 ? 0 : rng.range(-HEIGHT_JITTER, HEIGHT_JITTER)
      points.push(
        builder.vertex(
          Math.cos(angle) * pointRadius * stretch,
          height * (level.height + lift),
          (Math.sin(angle) * pointRadius) / stretch,
        ),
      )
    }
    return points
  })
  const top = builder.vertex(
    rng.range(-0.15, 0.15) * radius,
    height,
    rng.range(-0.15, 0.15) * radius,
  )

  // a shade of its own for every face is what makes it read as chipped stone
  function shade() {
    return mix(PALETTE.rockDark, PALETTE.rockLight, rng.next())
  }
  for (let level = 0; level < rings.length - 1; level++) {
    const lower = rings[level]
    const upper = rings[level + 1]
    for (let side = 0; side < sides; side++) {
      const next = (side + 1) % sides
      builder.triangle(lower[side], upper[side], lower[next], shade())
      builder.triangle(lower[next], upper[side], upper[next], shade())
    }
  }
  const crown = rings[rings.length - 1]
  for (let side = 0; side < sides; side++) {
    builder.triangle(crown[side], top, crown[(side + 1) % sides], shade())
  }
  const base = rings[0]
  for (let side = 1; side < sides - 1; side++) {
    builder.triangle(base[0], base[side], base[side + 1], shade())
  }
  return builder.build()
}
