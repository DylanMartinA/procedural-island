import {
  AmbientLight,
  BufferGeometry,
  CanvasTexture,
  DirectionalLight,
  FogExp2,
  Group,
  HemisphereLight,
  Mesh,
  PerspectiveCamera,
  Scene,
  SRGBColorSpace,
  WebGLRenderer,
} from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { generateIsland, type IslandMesh } from '../generator/island'
import { DEFAULT_PARAMS } from '../generator/params'
import {
  placeOnIsland,
  type Placement,
  type Vec3,
} from '../generator/placement'
import { scatterProps } from '../generator/props'
import { buildWater } from '../generator/water'
import { buildWaterfalls, type Waterfalls } from '../generator/waterfall'
import { createBirdsLayer } from './birds'
import { createCompareGrid } from './compare'
import { frameBox } from './framing'
import { createPanel } from './gui'
import { createIslandMaterial, replaceIslandGeometry } from './island'
import { createPropsLayer } from './props'
import { seedFromQuery, writeSeedToUrl } from './seed'
import { createStatsPanel } from './stats'
import { createViewSwitcher, pickGridIslands } from './views'
import { createWaterLayer } from './water'
import { createZoneOverlay } from './zoneOverlay'

// blue overhead into a warm haze below. style.css has the same pair
const SKY_TOP = '#9fc3e4'
const SKY_BOTTOM = '#f0e4d4'
// halfway between the two, which is about what's behind the island
const FOG_COLOR = '#c8d4dc'
// about 3% at the starting distance, so it's mostly a big island's far side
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
  const fog = new FogExp2(FOG_COLOR, FOG_DENSITY)
  scene.fog = fog

  const view = {
    seed: seedFromQuery(window.location.search),
    compare: false,
    zones: false,
    props: true,
    water: true,
    birds: true,
  }
  const params = { ...DEFAULT_PARAMS }
  const propParams = { treeDensity: 1 }
  const waterParams = { flow: 1 }
  const birdParams = { population: 12, activity: 1 }
  // kept from the last single view regenerate, so props can be rebuilt alone
  let generated: IslandMesh
  let placements: Placement[]
  let waterfalls: Waterfalls | undefined
  let perches: Vec3[]
  let terrainTime: number
  let placementTime: number
  // the island and what sits on it, bobbing and turning together
  const single = new Group()
  scene.add(single)
  const island = new Mesh(new BufferGeometry(), createIslandMaterial())
  single.add(island)
  const propsLayer = createPropsLayer()
  propsLayer.group.visible = view.props
  single.add(propsLayer.group)
  const zoneOverlay = createZoneOverlay()
  zoneOverlay.points.visible = view.zones
  single.add(zoneOverlay.points)
  const waterLayer = createWaterLayer()
  single.add(waterLayer.group)
  const birdsLayer = createBirdsLayer()
  single.add(birdsLayer.group)
  const grid = createCompareGrid()
  scene.add(grid.group)
  const statsPanel = createStatsPanel()

  // fires for the seed, the view toggle and every param alike
  const panel = createPanel(view, params, propParams, waterParams, birdParams)
  panel.onChange(({ property }) => {
    // already built along with the island, so these only need showing
    if (property === 'zones') {
      zoneOverlay.points.visible = view.zones
      return
    }
    if (property === 'props') {
      propsLayer.group.visible = view.props
      return
    }
    if (property === 'water') {
      waterLayer.group.visible = view.water
      return
    }
    if (property === 'birds') {
      birdsLayer.group.visible = view.birds
      return
    }
    if (property === 'population') {
      if (!view.compare) birdsLayer.setPopulation(birdParams.population)
      return
    }
    if (property === 'activity') {
      if (!view.compare) birdsLayer.setActivity(birdParams.activity)
      return
    }
    // the island stays as it is, only its water gets rebuilt
    if (property === 'flow') {
      if (view.compare) return
      rebuildWater()
      birdsLayer.avoid(generated, waterfalls)
      return
    }
    // only the single view's props. the island, placements and birds stay
    if (property === 'treeDensity') {
      if (view.compare) return
      rebuildProps()
      birdsLayer.perchOn(perches)
      return
    }
    // so a reload or shared link gets the seed. params aren't in the url yet
    if (property === 'seed') writeSeedToUrl(view.seed)
    if (property === 'compare') switchView(view.compare)
    regenerate()
  })

  // only the showing view rebuilds, the other catches up when switched to
  function regenerate() {
    if (!view.compare) {
      const started = performance.now()
      generated = generateIsland(view.seed, params)
      const islandDone = performance.now()
      placements = placeOnIsland(generated, view.seed)
      terrainTime = islandDone - started
      placementTime = performance.now() - islandDone
      replaceIslandGeometry(island, generated)
      rebuildWater()
      zoneOverlay.update(placements)
      rebuildProps()
      resetBirds()
      return
    }
    statsPanel.hide()
    grid.update(view.seed, params)
    // the grid's size changes with params and seeds, so it's framed every time
    frameBox(camera, controls.target, grid.bounds)
  }

  // the falls are kept for the birds to fly round
  function rebuildWater() {
    waterfalls = buildWaterfalls(generated, view.seed, waterParams.flow)
    waterLayer.update(buildWater(generated, waterParams.flow), waterfalls)
  }

  function resetBirds() {
    birdsLayer.reset(generated, view.seed, waterfalls, birdParams, perches)
  }

  function rebuildProps() {
    const { treeDensity } = propParams
    const started = performance.now()
    const propSet = scatterProps(generated, placements, view.seed, treeDensity)
    const propsTime = performance.now() - started
    perches = propSet.perches
    propsLayer.update(propSet)
    statsPanel.show(generated, propSet, {
      terrain: terrainTime,
      placement: placementTime,
      props: propsTime,
    })
  }

  // a light warm ground and some ambient keep faces turned away from black
  scene.add(new HemisphereLight('#e6f0ff', '#9c8a76', 1.6))
  scene.add(new AmbientLight('#f4efe8', 0.6))

  const sun = new DirectionalLight('#fff1de', 1.7)
  sun.position.set(8, 14, 6)
  scene.add(sun)

  const camera = new PerspectiveCamera(45, 1, 0.1, 1000)
  camera.position.set(14, 10, 14)

  const controls = new OrbitControls(camera, canvas)
  controls.enableDamping = true

  const switchView = createViewSwitcher({
    scene,
    camera,
    controls,
    fog,
    single,
    grid,
  })

  // opens a grid island alone, like typing its seed and turning compare off
  function openIsland(seed: number) {
    view.seed = seed
    view.compare = false
    for (const controller of panel.controllers) controller.updateDisplay()
    writeSeedToUrl(seed)
    switchView(false)
    regenerate()
  }

  pickGridIslands(canvas, camera, grid, view, openIsland)

  regenerate()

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

  let lastSeconds = 0
  renderer.setAnimationLoop((time) => {
    // the island moves, not the camera, so the orbit controls keep the view
    const seconds = time / 1000
    const elapsed = seconds - lastSeconds
    lastSeconds = seconds
    const bobAngle = (seconds / BOB_PERIOD) * Math.PI * 2
    const bob = BOB_HEIGHT * Math.sin(bobAngle)
    const spin = seconds * SPIN_SPEED
    single.position.y = bob
    single.rotation.y = spin
    waterLayer.animate(seconds)
    birdsLayer.animate(seconds, elapsed, camera.position)
    // the grid bobs as one, and each island spins in its own cell
    grid.group.position.y = bob
    for (const gridIsland of grid.islands) gridIsland.rotation.y = spin
    // damping only eases out if update runs every frame
    controls.update()
    renderer.render(scene, camera)
  })
}

// the background stretches to fill the screen, so a pixel-wide strip does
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
