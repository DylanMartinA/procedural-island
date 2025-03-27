import GUI from 'lil-gui'
import { PARAM_RANGES, type IslandParams } from '../generator/params'

type Field = [key: keyof IslandParams, label: string]

// grouped in the order the generator runs them
const FOLDERS: { title: string; fields: Field[] }[] = [
  {
    title: 'footprint',
    fields: [
      ['footprintRadius', 'radius'],
      ['footprintIrregularity', 'irregularity'],
      ['footprintNoiseFrequency', 'noise frequency'],
      ['footprintPoints', 'points'],
    ],
  },
  {
    title: 'top surface',
    fields: [
      ['topRingCount', 'rings'],
      ['plateauHeight', 'plateau height'],
      ['edgeBand', 'edge band'],
      ['heightNoiseFrequency', 'noise frequency'],
      ['heightNoiseAmplitude', 'noise amplitude'],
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
]

// sliders run over the same ranges clampParams enforces
export function createParamsPanel(params: IslandParams) {
  const gui = new GUI({ title: 'island' })
  for (const { title, fields } of FOLDERS) {
    const folder = gui.addFolder(title)
    for (const [key, label] of fields) {
      const { min, max, integer } = PARAM_RANGES[key]
      const controller = folder.add(params, key, min, max).name(label)
      if (integer) controller.step(1)
    }
  }
  return gui
}
