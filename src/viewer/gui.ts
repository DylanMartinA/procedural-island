import GUI from 'lil-gui'
import { PARAM_RANGES, type IslandParams } from '../generator/params'
import { MAX_SEED } from '../generator/random'
import { MAX_POPULATION } from './arrivals'
import { randomSeed } from './seed'

type Field = [key: keyof IslandParams, label: string]

// grouped in the order the generator runs them
const FOLDERS: { title: string; fields: Field[] }[] = [
  {
    title: 'footprint',
    fields: [
      ['footprintRadius', 'radius'],
      ['footprintIrregularity', 'irregularity'],
      ['footprintNoiseFrequency', 'noise frequency'],
      ['footprintWarp', 'warp'],
      ['footprintElongation', 'elongation'],
      ['footprintLobeChance', 'lobe chance'],
      ['footprintLobeSize', 'lobe size'],
      ['footprintPoints', 'points'],
    ],
  },
  {
    title: 'top surface',
    fields: [
      ['topPointSpacing', 'point spacing'],
      ['plateauHeight', 'plateau height'],
      ['edgeBand', 'edge band'],
      ['heightNoiseFrequency', 'noise frequency'],
      ['heightNoiseAmplitude', 'noise amplitude'],
      ['heightNoiseOctaves', 'noise octaves'],
      ['heightNoisePersistence', 'noise persistence'],
      ['terraceSteps', 'terrace steps'],
    ],
  },
  {
    title: 'underside',
    fields: [
      ['undersideRingCount', 'rings'],
      ['undersideDepthRatio', 'depth ratio'],
      ['undersideNoiseFrequency', 'noise frequency'],
      ['undersideNoiseShare', 'noise share'],
    ],
  },
  {
    title: 'river',
    fields: [
      ['maxRivers', 'most rivers'],
      ['riverWidth', 'width'],
      ['riverDepth', 'depth'],
    ],
  },
]

export function createPanel(
  view: {
    seed: number
    compare: boolean
    zones: boolean
    props: boolean
    water: boolean
    birds: boolean
  },
  params: IslandParams,
  propParams: { treeDensity: number },
  waterParams: { flow: number },
  birdParams: { population: number; activity: number },
) {
  const gui = new GUI({ title: 'island' })

  // only a min, since lil-gui makes anything with both ends a slider and four
  // billion steps doesn't work as one. the top end gets enforced here instead
  const seedField = gui.add(view, 'seed').min(0).step(1)
  seedField.onChange((seed: number) => {
    if (seed > MAX_SEED) seedField.setValue(MAX_SEED)
  })
  const actions = { randomSeed: () => seedField.setValue(randomSeed()) }
  gui.add(actions, 'randomSeed').name('random seed')
  // the grid starts at the seed above, so the seed field and random seed page
  // through it
  gui.add(view, 'compare').name('compare seeds')

  // sliders run over the same ranges clampParams enforces
  for (const { title, fields } of FOLDERS) {
    const folder = gui.addFolder(title)
    for (const [key, label] of fields) {
      const { min, max, integer } = PARAM_RANGES[key]
      const controller = folder.add(params, key, min, max).name(label)
      if (integer) controller.step(1)
    }
  }

  const placement = gui.addFolder('placement')
  placement.add(view, 'zones').name('show zones')

  const props = gui.addFolder('props')
  props.add(view, 'props').name('show props')
  props.add(propParams, 'treeDensity', 0, 1).name('tree density')

  const water = gui.addFolder('water')
  water.add(view, 'water').name('show water')
  water.add(waterParams, 'flow', 0, 1).name('flow')

  const birds = gui.addFolder('birds')
  birds.add(view, 'birds').name('show birds')
  // the population is a hook for Elaris's growth stages
  birds.add(birdParams, 'population', 0, MAX_POPULATION, 1)
  birds.add(birdParams, 'activity', 0, 2)
  return gui
}
