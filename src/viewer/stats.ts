import type { IslandMesh } from '../generator/island'
import type { PropSet } from '../generator/props'

// milliseconds for each generator step, split the same way as the benchmark
export type Timings = { terrain: number; placement: number; props: number }

export function createStatsPanel() {
  const element = document.createElement('pre')
  element.className = 'stats'
  document.body.append(element)

  function show(island: IslandMesh, propSet: PropSet, timings: Timings) {
    let propTriangles = 0
    for (const prop of propSet.props) {
      propTriangles +=
        propSet.meshes[prop.kind][prop.variant].indices.length / 3
    }
    element.textContent = [
      `island  ${island.indices.length / 3} triangles`,
      `props   ${propSet.props.length}, ${propTriangles} triangles`,
      `time    terrain ${milliseconds(timings.terrain)}, ` +
        `placement ${milliseconds(timings.placement)}, ` +
        `props ${milliseconds(timings.props)}`,
    ].join('\n')
    element.hidden = false
  }

  function hide() {
    element.hidden = true
  }

  return { show, hide }
}

function milliseconds(value: number) {
  return `${value.toFixed(1)} ms`
}
