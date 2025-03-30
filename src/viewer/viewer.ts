import {
  Color,
  DirectionalLight,
  GridHelper,
  HemisphereLight,
  PerspectiveCamera,
  Scene,
  WebGLRenderer,
} from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { DEFAULT_PARAMS } from '../generator/params'
import { createPanel } from './gui'
import { createIslandMesh, regenerateIsland } from './island'
import { seedFromQuery, writeSeedToUrl } from './seed'

export function startViewer() {
  const canvas = document.querySelector<HTMLCanvasElement>('#viewport')!
  const renderer = new WebGLRenderer({ canvas, antialias: true })

  const scene = new Scene()
  scene.background = new Color('#1b1f27')
  scene.add(new GridHelper(20, 20))

  const view = { seed: seedFromQuery(window.location.search) }
  const params = { ...DEFAULT_PARAMS }
  const island = createIslandMesh(view.seed, params)
  scene.add(island)

  // fires for the seed and every param alike
  const panel = createPanel(view, params)
  panel.onChange(({ property }) => {
    // so a reload or a shared link comes back to the same seed. params stay
    // out of the url for now, so those reset
    if (property === 'seed') writeSeedToUrl(view.seed)
    regenerateIsland(island, view.seed, params)
  })

  // warm ground color so the underside reads as earth instead of going flat grey
  scene.add(new HemisphereLight('#dcecff', '#6b5844', 1.5))

  const sun = new DirectionalLight('#fff3e0', 2.5)
  sun.position.set(8, 14, 6)
  scene.add(sun)

  const camera = new PerspectiveCamera(45, 1, 0.1, 1000)
  camera.position.set(14, 10, 14)

  const controls = new OrbitControls(camera, canvas)
  controls.enableDamping = true

  function resize() {
    // 3x phone screens cost a lot of fill rate and look about the same as 2x
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
    // false so the stylesheet keeps control of the canvas display size
    renderer.setSize(window.innerWidth, window.innerHeight, false)
    camera.aspect = window.innerWidth / window.innerHeight
    camera.updateProjectionMatrix()
  }

  resize()
  window.addEventListener('resize', resize)

  renderer.setAnimationLoop(() => {
    // damping only eases out if update runs every frame
    controls.update()
    renderer.render(scene, camera)
  })
}
