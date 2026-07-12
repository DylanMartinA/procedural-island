import type { Water } from '../generator/water'
import type { Waterfalls } from '../generator/waterfall'

// world units. the deepest a ripple dips the surface, one ripple to the next
// down the river, and how far down it they run each second
const RIPPLE_DEPTH = 0.04
const RIPPLE_LENGTH = 0.9
const RIPPLE_SPEED = 0.5

// ripples running downstream. every vertex dips on a wave that travels down
// the river by its distance along it, and with flat shading the tilted faces
// catch the light as the ripples pass. they only ever dip, so the water never
// rises over the level it was built at
export function createRipples(water: Water) {
  // its own copy to move about, the water's positions stay where they were
  // built
  const moving = new Float32Array(water.positions)

  function at(seconds: number) {
    const { positions, distances } = water
    for (let vertex = 0; vertex < distances.length; vertex++) {
      const x = positions[vertex * 3]
      const z = positions[vertex * 3 + 2]
      // a little sideways wobble, so a ripple isn't one straight line across
      const wobble = Math.sin(x * 2.3) * Math.cos(z * 1.9)
      const travel =
        (distances[vertex] - RIPPLE_SPEED * seconds) / RIPPLE_LENGTH
      const wave = Math.sin((travel + wobble * 0.3) * Math.PI * 2)
      moving[vertex * 3 + 1] =
        positions[vertex * 3 + 1] - (RIPPLE_DEPTH * (1 + wave)) / 2
    }
  }

  return { positions: moving, at }
}

// world units from one streak down the falls to the next, how fast they
// fall, and the share of the falls' alpha a streak takes out
const STREAK_LENGTH = 1.2
const STREAK_SPEED = 2.5
const STREAK_STRENGTH = 0.35

// fainter bands sliding down the falls. only the alpha moves, the ribbon
// stays put. white vertex colors with the alpha in the fourth channel
export function createStreaks(waterfalls: Waterfalls) {
  const { positions, alphas } = waterfalls
  const colors = new Float32Array(alphas.length * 4).fill(1)

  function at(seconds: number) {
    for (let vertex = 0; vertex < alphas.length; vertex++) {
      const travel =
        (positions[vertex * 3 + 1] + STREAK_SPEED * seconds) / STREAK_LENGTH
      const band = (1 + Math.sin(travel * Math.PI * 2)) / 2
      colors[vertex * 4 + 3] = alphas[vertex] * (1 - STREAK_STRENGTH * band)
    }
  }

  at(0)
  return { colors, at }
}

// seconds for a puff of mist to come and go, and world units it rises and
// spreads while it does
const MIST_PERIOD = 4
const MIST_RISE = 0.4
const MIST_SPREAD = 0.3
// spread the points' phases and directions round evenly without any two
// lining up
const GOLDEN_RATIO = 0.6180339887
const GOLDEN_ANGLE = 2.3999632297

// each point drifts up and out from where it was put and fades in and back
// out, over and over, all of them out of step
export function createDriftingMist(mist: Float32Array) {
  const count = mist.length / 3
  const positions = new Float32Array(mist)
  const colors = new Float32Array(count * 4).fill(1)

  function at(seconds: number) {
    for (let point = 0; point < count; point++) {
      const cycle = seconds / MIST_PERIOD + point * GOLDEN_RATIO
      const progress = cycle - Math.floor(cycle)
      const angle = point * GOLDEN_ANGLE
      const spread = MIST_SPREAD * progress
      positions[point * 3] = mist[point * 3] + Math.cos(angle) * spread
      positions[point * 3 + 1] = mist[point * 3 + 1] + MIST_RISE * progress
      positions[point * 3 + 2] = mist[point * 3 + 2] + Math.sin(angle) * spread
      colors[point * 4 + 3] = Math.sin(Math.PI * progress)
    }
  }

  at(0)
  return { positions, colors, at }
}
