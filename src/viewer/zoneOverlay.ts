import {
  BufferAttribute,
  BufferGeometry,
  Color,
  Points,
  PointsMaterial,
} from 'three'
import type { Placement } from '../generator/placement'
import type { Zone } from '../generator/zones'

// loud enough not to get lost against any of the palette's colors
const ZONE_COLORS: Record<Zone, string> = {
  open: '#28d7ff',
  rocky: '#ffd23f',
  steep: '#ff8a1f',
  rim: '#ff2d8a',
  river: '#3d5bff',
}
// world units. a quarter of the placement spacing keeps neighbors apart
const DOT_SIZE = 0.25
// up off the ground, or the slope cuts through the lower half of each dot
const LIFT = 0.05

// a dot on every placement in its zone's color, for checking the zones
// against the terrain under them
export function createZoneOverlay() {
  const material = new PointsMaterial({ size: DOT_SIZE, vertexColors: true })
  const points = new Points(new BufferGeometry(), material)

  function update(placements: Placement[]) {
    const positions = new Float32Array(placements.length * 3)
    const colors = new Float32Array(placements.length * 3)
    const color = new Color()
    placements.forEach(({ position, zone }, index) => {
      positions.set([position.x, position.y + LIFT, position.z], index * 3)
      // set converts the hex from srgb, so these come out linear like three
      // expects vertex colors to be
      color.set(ZONE_COLORS[zone]).toArray(colors, index * 3)
    })
    points.geometry.dispose()
    points.geometry = new BufferGeometry()
    points.geometry.setAttribute('position', new BufferAttribute(positions, 3))
    points.geometry.setAttribute('color', new BufferAttribute(colors, 3))
  }

  return { points, update }
}
