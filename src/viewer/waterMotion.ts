import type { Water } from '../generator/water'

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
