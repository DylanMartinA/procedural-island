import { Box3, PerspectiveCamera, Vector3 } from 'three'
import { describe, expect, it } from 'vitest'
import { frameBox } from '../framing'

const BOX = new Box3(new Vector3(-40, -10, -30), new Vector3(60, 2, 50))

function cameraLookingFrom(direction: Vector3, aspect: number) {
  const camera = new PerspectiveCamera(45, aspect, 0.1, 1000)
  const target = new Vector3(5, 0, 0)
  camera.position.copy(target).add(direction)
  return { camera, target }
}

function boxCorners(box: Box3) {
  const corners: Vector3[] = []
  for (const x of [box.min.x, box.max.x]) {
    for (const y of [box.min.y, box.max.y]) {
      for (const z of [box.min.z, box.max.z]) corners.push(new Vector3(x, y, z))
    }
  }
  return corners
}

describe('frameBox', () => {
  it('fits the whole box on screen, close to its edges', () => {
    const directions = [
      new Vector3(0, 0.6, 1),
      new Vector3(1, 1, 1),
      new Vector3(-0.3, -0.5, 1),
    ]
    for (const aspect of [0.5, 1, 1.8]) {
      for (const direction of directions) {
        const { camera, target } = cameraLookingFrom(direction, aspect)
        frameBox(camera, target, BOX)
        camera.updateMatrixWorld()
        let furthest = 0
        for (const corner of boxCorners(BOX)) {
          const { x, y, z } = corner.project(camera)
          expect(Math.abs(x)).toBeLessThanOrEqual(1)
          expect(Math.abs(y)).toBeLessThanOrEqual(1)
          expect(z).toBeLessThan(1)
          furthest = Math.max(furthest, Math.abs(x), Math.abs(y))
        }
        expect(furthest).toBeGreaterThan(0.9)
      }
    }
  })

  it('keeps the direction and looks at the middle of the box', () => {
    const direction = new Vector3(1, 1, 1)
    const { camera, target } = cameraLookingFrom(direction, 1.5)
    frameBox(camera, target, BOX)
    expect(target).toEqual(BOX.getCenter(new Vector3()))
    const looking = camera.position.clone().sub(target).normalize()
    expect(looking.distanceTo(direction.normalize())).toBeLessThan(1e-9)
  })

  it('pushes the far plane out for a box that would reach past it', () => {
    const huge = new Box3(
      new Vector3(-500, -100, -500),
      new Vector3(500, 10, 500),
    )
    const { camera, target } = cameraLookingFrom(new Vector3(0, 0.6, 1), 1.6)
    frameBox(camera, target, huge)
    camera.updateMatrixWorld()
    for (const corner of boxCorners(huge)) {
      expect(corner.project(camera).z).toBeLessThan(1)
    }
  })
})
