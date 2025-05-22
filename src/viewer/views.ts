import {
  Vector2,
  Vector3,
  type Camera,
  type FogExp2,
  type Object3D,
  type PerspectiveCamera,
  type Scene,
} from 'three'
import type { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import type { CompareGrid } from './compare'

// looking down the grid's columns about 30 degrees from level
const COMPARE_DIRECTION = new Vector3(0, 0.6, 1)
// in css pixels. a press that moves further than this was an orbit drag
const CLICK_SLOP = 4

type Stage = {
  scene: Scene
  camera: PerspectiveCamera
  controls: OrbitControls
  fog: FogExp2
  // everything that only shows in the single view
  single: Object3D[]
  grid: CompareGrid
}

// shows either the single island or the compare grid. the single view's camera
// is kept, so coming back from the grid lands where it was
export function createViewSwitcher(stage: Stage) {
  const { scene, camera, controls, fog, single, grid } = stage
  const singleCamera = { position: new Vector3(), target: new Vector3() }

  return function switchView(compare: boolean) {
    for (const object of single) object.visible = !compare
    if (!compare) grid.clear()
    // at the grid camera's distance the fog washes out the back rows
    scene.fog = compare ? null : fog
    if (compare) {
      singleCamera.position.copy(camera.position)
      singleCamera.target.copy(controls.target)
      // just the direction, the grid gets framed once it's built
      camera.position.copy(COMPARE_DIRECTION)
      controls.target.set(0, 0, 0)
    } else {
      camera.position.copy(singleCamera.position)
      controls.target.copy(singleCamera.target)
    }
  }
}

// a click on an island in the grid hands its seed to onPick. the end of an
// orbit drag doesn't count
export function pickGridIslands(
  canvas: HTMLCanvasElement,
  camera: Camera,
  grid: CompareGrid,
  view: { compare: boolean },
  onPick: (seed: number) => void,
) {
  const press = new Vector2()
  canvas.addEventListener('pointerdown', (event) => {
    press.set(event.clientX, event.clientY)
  })
  canvas.addEventListener('pointerup', (event) => {
    if (!view.compare || event.button !== 0) return
    const moved = Math.hypot(event.clientX - press.x, event.clientY - press.y)
    if (moved > CLICK_SLOP) return
    const pointer = new Vector2(
      (event.offsetX / canvas.clientWidth) * 2 - 1,
      1 - (event.offsetY / canvas.clientHeight) * 2,
    )
    const seed = grid.seedAt(pointer, camera)
    if (seed !== undefined) onPick(seed)
  })
}
