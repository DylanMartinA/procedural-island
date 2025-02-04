import {
  Color,
  GridHelper,
  PerspectiveCamera,
  Scene,
  WebGLRenderer,
} from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'

export function startViewer() {
  const canvas = document.querySelector<HTMLCanvasElement>('#viewport')!

  const renderer = new WebGLRenderer({ canvas, antialias: true })
  renderer.setPixelRatio(window.devicePixelRatio)
  // false so the stylesheet keeps control of the canvas display size
  renderer.setSize(window.innerWidth, window.innerHeight, false)

  const scene = new Scene()
  scene.background = new Color('#1b1f27')
  scene.add(new GridHelper(20, 20))

  const camera = new PerspectiveCamera(
    45,
    window.innerWidth / window.innerHeight,
    0.1,
    1000,
  )
  camera.position.set(14, 10, 14)

  const controls = new OrbitControls(camera, canvas)
  controls.enableDamping = true

  renderer.setAnimationLoop(() => {
    // damping only eases out if update runs every frame
    controls.update()
    renderer.render(scene, camera)
  })
}
