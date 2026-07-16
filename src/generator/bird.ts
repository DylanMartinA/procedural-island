import { PALETTE, type Rgb } from './palette'
import { createMeshBuilder, type MeshBuilder, type PropMesh } from './propMesh'
import type { Rng } from './random'

type Corner = [x: number, y: number, z: number]

// a small low poly gull: a stretched diamond of a body with its beak along +z,
// a thin wedge of a wing either side along x and one for a tail. about 0.6 to
// 0.8 units wingtip to wingtip, centered on the origin with y up. each part is
// closed on its own
export function generateBird(rng: Rng): PropMesh {
  const builder = createMeshBuilder()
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
  return builder.build()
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
