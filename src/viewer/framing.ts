import {
  MathUtils,
  Sphere,
  Vector3,
  type Box3,
  type PerspectiveCamera,
} from 'three'

// a little room so the box doesn't run right up to the edges of the screen
const MARGIN = 1.05

// keeps the direction the camera looks at target from, and moves it in or out
// along that until every corner of the box is on screen. target moves to the
// box's center
export function frameBox(
  camera: PerspectiveCamera,
  target: Vector3,
  box: Box3,
) {
  const center = box.getCenter(new Vector3())
  const back = camera.position.clone().sub(target).normalize()
  // turned the same from anywhere along that line, so one unit out is enough
  // to find which way is right and up on screen
  camera.position.copy(center).add(back)
  camera.lookAt(center)
  const toView = camera.quaternion.clone().invert()
  const tanVertical = Math.tan(MathUtils.degToRad(camera.fov / 2))
  const tanHorizontal = tanVertical * camera.aspect
  let distance = 0
  for (const corner of boxCorners(box)) {
    // x right, y up and z toward the camera, all from the center
    const offset = corner.sub(center).applyQuaternion(toView)
    distance = Math.max(
      distance,
      offset.z + Math.abs(offset.x) / tanHorizontal,
      offset.z + Math.abs(offset.y) / tanVertical,
    )
  }
  distance *= MARGIN
  camera.position.copy(center).addScaledVector(back, distance)
  target.copy(center)
  // a grid of the biggest islands the params allow reaches past the starting
  // far plane, which would cut off its back rows
  const farthest = distance + box.getBoundingSphere(new Sphere()).radius
  if (farthest > camera.far) {
    camera.far = farthest
    camera.updateProjectionMatrix()
  }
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
