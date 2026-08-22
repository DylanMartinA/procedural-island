import { Group, InstancedMesh, Matrix4, Quaternion, Vector3 } from 'three'
import type { Prop, PropKind, PropSet } from '../generator/props'
import { createIslandMaterial, faceColoredGeometry } from './island'

const UP = new Vector3(0, 1, 0)

// one instanced mesh per variant, apart from the island so it rebuilds alone
export function createPropsLayer() {
  const group = new Group()
  // the same flat shaded face colors as the island
  const material = createIslandMaterial()

  function update(propSet: PropSet) {
    for (const child of group.children as InstancedMesh[]) {
      child.geometry.dispose()
      child.dispose()
    }
    group.clear()
    for (const kind of Object.keys(propSet.meshes) as PropKind[]) {
      propSet.meshes[kind].forEach((mesh, variant) => {
        const props = propSet.props.filter(
          (prop) => prop.kind === kind && prop.variant === variant,
        )
        const instanced = new InstancedMesh(
          faceColoredGeometry(mesh),
          material,
          props.length,
        )
        const matrix = new Matrix4()
        props.forEach((prop, index) => {
          instanced.setMatrixAt(index, propMatrix(prop, matrix))
        })
        group.add(instanced)
      })
    }
  }

  return { group, update }
}

// turned round its own axis first, then tipped over onto up
function propMatrix(prop: Prop, matrix: Matrix4) {
  const up = new Vector3(prop.up.x, prop.up.y, prop.up.z)
  const rotation = new Quaternion()
    .setFromUnitVectors(UP, up)
    .multiply(new Quaternion().setFromAxisAngle(UP, prop.yaw))
  const { x, y, z } = prop.position
  const scale = new Vector3().setScalar(prop.scale)
  return matrix.compose(new Vector3(x, y, z), rotation, scale)
}
