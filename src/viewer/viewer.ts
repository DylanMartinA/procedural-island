import {
  AmbientLight,
  CanvasTexture,
  DirectionalLight,
  FogExp2,
  GridHelper,
  HemisphereLight,
  PerspectiveCamera,
  Scene,
  SRGBColorSpace,
  WebGLRenderer,
} from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { DEFAULT_PARAMS } from '../generator/params'
import { createPanel } from './gui'
import { createIslandMesh, regenerateIsland } from './island'
import { seedFromQuery, writeSeedToUrl } from './seed'

// soft blue overhead easing into a warm haze below, light enough that the
// greens and browns stand out against it. style.css has the same pair
const SKY_TOP = '#9fc3e4'
const SKY_BOTTOM = '#f0e4d4'
// halfway between the two, which is about what's behind the island
const FOG_COLOR = '#c8d4dc'
// about 3% at the starting camera distance and a fifth by 60 units out, so
// it's mostly the far side of a big island that fades
const FOG_DENSITY = 0.008

// up and down by this much over a period in seconds
const BOB_HEIGHT = 0.15
const BOB_PERIOD = 6
// radians per second, a full turn in a bit under two minutes
const SPIN_SPEED = 0.06

export function startViewer() {
  const canvas = document.querySelector<HTMLCanvasElement>('#viewport')!
  const renderer = new WebGLRenderer({ canvas, antialias: true })

  const scene = new Scene()
  scene.background = skyGradient()
  scene.fog = new FogExp2(FOG_COLOR, FOG_DENSITY)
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

  renderer.setAnimationLoop((time) => {
    // the island moves rather than the camera, so the orbit controls keep the
    // view to themselves
    const seconds = time / 1000
    const bobAngle = (seconds / BOB_PERIOD) * Math.PI * 2
    island.position.y = BOB_HEIGHT * Math.sin(bobAngle)
    island.rotation.y = seconds * SPIN_SPEED
    // damping only eases out if update runs every frame
    controls.update()
    renderer.render(scene, camera)
  })
}

// a background texture gets stretched to fill the screen, so a strip one pixel
// wide is enough
function skyGradient() {
  const canvas = document.createElement('canvas')
  canvas.width = 1
  canvas.height = 256
  const context = canvas.getContext('2d')!
  const gradient = context.createLinearGradient(0, 0, 0, canvas.height)
  gradient.addColorStop(0, SKY_TOP)
  gradient.addColorStop(1, SKY_BOTTOM)
  context.fillStyle = gradient
  context.fillRect(0, 0, canvas.width, canvas.height)
  const texture = new CanvasTexture(canvas)
  texture.colorSpace = SRGBColorSpace
  return texture
}
