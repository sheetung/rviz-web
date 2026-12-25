// Release shared resources at most once within a scene subtree.
export const disposeSceneObject = object => {
  const resources = new Set()
  object.traverse(child => {
    if (child.isInstancedMesh) resources.add(child)
    if (child.geometry) resources.add(child.geometry)
    if (child.shadow) resources.add(child.shadow)
    const materials = Array.isArray(child.material) ? child.material : [child.material]
    for (const material of materials) {
      if (!material) continue
      if (material.map) resources.add(material.map)
      resources.add(material)
    }
  })
  resources.forEach(resource => resource.dispose?.())
}
