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
  Vector2,
  Vector3,
  WebGLRenderer,
} from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { DEFAULT_PARAMS } from '../generator/params'
import { createCompareGrid } from './compare'
import { frameBox } from './framing'
import { createPanel } from './gui'
import {
  createIslandMaterial,
  createIslandMesh,
  regenerateIsland,
} from './island'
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

// looking down the grid's columns about 30 degrees from level
const COMPARE_DIRECTION = new Vector3(0, 0.6, 1)
// in css pixels. a press that moves further than this was an orbit drag
const CLICK_SLOP = 4

export function startViewer() {
  const canvas = document.querySelector<HTMLCanvasElement>('#viewport')!
  const renderer = new WebGLRenderer({ canvas, antialias: true })

  const scene = new Scene()
  scene.background = skyGradient()
  const fog = new FogExp2(FOG_COLOR, FOG_DENSITY)
  scene.fog = fog
  const ground = new GridHelper(20, 20)
  scene.add(ground)

  const view = { seed: seedFromQuery(window.location.search), compare: false }
  const params = { ...DEFAULT_PARAMS }
  const island = createIslandMesh(view.seed, params, createIslandMaterial())
  scene.add(island)
  const grid = createCompareGrid()
  scene.add(grid.group)

  // fires for the seed, the view toggle and every param alike
  const panel = createPanel(view, params)
  panel.onChange(({ property }) => {
    // so a reload or a shared link comes back to the same seed. params stay
    // out of the url for now, so those reset
    if (property === 'seed') writeSeedToUrl(view.seed)
    if (property === 'compare') switchView()
    regenerate()
  })

  // only the view that's showing gets rebuilt, the other catches up when it's
  // switched back to
  function regenerate() {
    if (!view.compare) {
      regenerateIsland(island, view.seed, params)
      return
    }
    grid.update(view.seed, params)
    // the grid's size changes with the params and the seeds, so it gets
    // framed again every time
    frameBox(camera, controls.target, grid.bounds)
  }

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

  // where the single view's camera was, so coming back from the grid lands
  // there again
  const singleCamera = { position: new Vector3(), target: new Vector3() }

  function switchView() {
    island.visible = !view.compare
    if (!view.compare) grid.clear()
    // the ground grid would just sit in the gap between the middle islands,
    // and at the grid camera's distance the fog washes out the back rows
    ground.visible = !view.compare
    scene.fog = view.compare ? null : fog
    if (view.compare) {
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

  // clicking an island in the grid opens it on its own, the same as typing its
  // seed in and switching compare off
  function openIsland(seed: number) {
    view.seed = seed
    view.compare = false
    for (const controller of panel.controllers) controller.updateDisplay()
    writeSeedToUrl(seed)
    switchView()
    regenerate()
  }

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
    if (seed !== undefined) openIsland(seed)
  })

  function resize() {
    // 3x phone screens cost a lot of fill rate and look about the same as 2x
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
    // false so the stylesheet keeps control of the canvas display size
    renderer.setSize(window.innerWidth, window.innerHeight, false)
    camera.aspect = window.innerWidth / window.innerHeight
    camera.updateProjectionMatrix()
    // a narrower screen needs the camera further back to fit the grid
    if (view.compare) frameBox(camera, controls.target, grid.bounds)
  }

  resize()
  window.addEventListener('resize', resize)

  renderer.setAnimationLoop((time) => {
    // the island moves rather than the camera, so the orbit controls keep the
    // view to themselves
    const seconds = time / 1000
    const bobAngle = (seconds / BOB_PERIOD) * Math.PI * 2
    const bob = BOB_HEIGHT * Math.sin(bobAngle)
    const spin = seconds * SPIN_SPEED
    island.position.y = bob
    island.rotation.y = spin
    // the grid bobs as one, and each island spins in its own cell
    grid.group.position.y = bob
    for (const gridIsland of grid.islands) gridIsland.rotation.y = spin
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
