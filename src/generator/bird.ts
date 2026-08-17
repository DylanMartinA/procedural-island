import { PALETTE, type Rgb } from './palette'
import { createMeshBuilder, type MeshBuilder, type PropMesh } from './propMesh'
import type { Rng } from './random'

type Corner = [x: number, y: number, z: number]

// radians the wings sweep up and down from level, and flaps a second
export const FLAP_ANGLE = 0.6
export const FLAP_RATE = 2.5
// folded all the way, how far each point of a wing pulls in toward the hinge
// and back along the body, as shares of how far out from the hinge it was
export const FOLD_IN = 0.85
export const FOLD_BACK = 0.8

export type BirdMesh = PropMesh & {
  // per vertex, which wing it's on: -1 or 1 for the side, 0 for the body and
  // tail
  wings: Float32Array
  // the line along z each wing turns about, at x = side * hinge.x
  hinge: { x: number; y: number }
}

// a small low poly gull: a stretched diamond of a body with its beak along +z,
// a thin wedge of a wing either side along x and one for a tail. about 0.6 to
// 0.8 units wingtip to wingtip, centered on the origin with y up. each part is
// closed on its own
export function generateBird(rng: Rng): BirdMesh {
  const builder = createMeshBuilder()
  const wings: number[] = []
  const length = rng.range(0.32, 0.4)
  const span = rng.range(0.6, 0.8)
  const width = length * 0.25
  const height = length * 0.22
  const chord = length * 0.45

  part(
    builder,
    [
      [0, 0, length * 0.55],
      [0, height * 0.1, -length * 0.45],
      [0, height / 2, length * 0.05],
      [0, -height / 2, length * 0.05],
      [-width / 2, 0, length * 0.05],
      [width / 2, 0, length * 0.05],
    ],
    [
      [0, 2, 4],
      [0, 5, 2],
      [0, 3, 5],
      [0, 4, 3],
      [1, 4, 2],
      [1, 2, 5],
      [1, 5, 3],
      [1, 3, 4],
    ],
    PALETTE.birdBody,
  )
  wings.push(0, 0, 0, 0, 0, 0)
  for (const side of [-1, 1]) {
    part(
      builder,
      [
        [(side * width) / 3, height * 0.2, chord / 2],
        [(side * width) / 3, height * 0.2, -chord / 2],
        // swept back a little at the tip
        [(side * span) / 2, height * 0.2, -chord * rng.range(0.15, 0.3)],
        [(side * width) / 2, 0, 0],
      ],
      [
        [0, 1, 2],
        [0, 2, 3],
        [1, 3, 2],
        [0, 3, 1],
      ],
      PALETTE.birdWing,
    )
    wings.push(side, side, side, side)
  }
  part(
    builder,
    [
      [0, height * 0.15, -length * 0.3],
      [-width * 0.6, height * 0.1, -length * 0.7],
      [width * 0.6, height * 0.1, -length * 0.7],
      [0, 0, -length * 0.45],
    ],
    [
      [0, 1, 2],
      [0, 2, 3],
      [0, 3, 1],
      [1, 3, 2],
    ],
    PALETTE.birdWing,
  )
  wings.push(0, 0, 0, 0)
  return {
    ...builder.build(),
    wings: new Float32Array(wings),
    hinge: { x: width / 3, y: height * 0.2 },
  }
}

// how far up the wings are, in radians. phase is a share of a flap, so birds
// given different ones don't flap in step
export function wingAngle(seconds: number, phase: number) {
  return FLAP_ANGLE * Math.sin((seconds * FLAP_RATE + phase) * Math.PI * 2)
}

// the bird's positions with its wings folded by fold, from 0 spread out to 1
// tucked along its sides, then each turned up by angle about its hinge, both
// tips rising together. the flap dies away as the wings fold
export function poseBird(bird: BirdMesh, angle: number, fold: number) {
  const positions = new Float32Array(bird.positions)
  const cos = Math.cos(angle * (1 - fold))
  const sin = Math.sin(angle * (1 - fold))
  bird.wings.forEach((side, vertex) => {
    if (side === 0) return
    const outward = side * positions[vertex * 3] - bird.hinge.x
    const spread = outward * (1 - FOLD_IN * fold)
    const upY = positions[vertex * 3 + 1] - bird.hinge.y
    positions[vertex * 3] = side * (bird.hinge.x + spread * cos - upY * sin)
    positions[vertex * 3 + 1] = bird.hinge.y + spread * sin + upY * cos
    positions[vertex * 3 + 2] -= outward * FOLD_BACK * fold
  })
  return positions
}

// corners and the triangles between them, each turned to face away from the
// part's middle, whichever way round it was listed
function part(
  builder: MeshBuilder,
  corners: Corner[],
  triangles: [number, number, number][],
  color: Rgb,
) {
  const middle = [0, 1, 2].map(
    (axis) =>
      corners.reduce((total, corner) => total + corner[axis], 0) /
      corners.length,
  )
  const vertices = corners.map(([x, y, z]) => builder.vertex(x, y, z))
  for (const [a, b, c] of triangles) {
    const [pa, pb, pc] = [corners[a], corners[b], corners[c]]
    const ab = [0, 1, 2].map((axis) => pb[axis] - pa[axis])
    const ac = [0, 1, 2].map((axis) => pc[axis] - pa[axis])
    const normal = [
      ab[1] * ac[2] - ab[2] * ac[1],
      ab[2] * ac[0] - ab[0] * ac[2],
      ab[0] * ac[1] - ab[1] * ac[0],
    ]
    const outward = [0, 1, 2].reduce(
      (total, axis) => total + normal[axis] * (pa[axis] - middle[axis]),
      0,
    )
    const [second, third] = outward > 0 ? [b, c] : [c, b]
    builder.triangle(vertices[a], vertices[second], vertices[third], color)
  }
}
