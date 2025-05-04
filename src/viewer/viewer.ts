import {
  AmbientLight,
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

  // the fill does most of the work. with a dark ground color and a strong key,
  // faces turned away from the sun or down went close to black, and the
  // ledges between strata read as black lines. a lighter warm ground plus a
  // little flat ambient keeps them at around half brightness instead
  scene.add(new HemisphereLight('#e6f0ff', '#9c8a76', 1.6))
  scene.add(new AmbientLight('#f4efe8', 0.6))

  const sun = new DirectionalLight('#fff1de', 1.7)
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
