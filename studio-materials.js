import { MeshStandardMaterial } from 'three';

// Keep the source maps' alpha, face culling and draw order. Only replace RGB lighting inputs.
export function createClayView() {
  const materials = new Map();
  function clay(source) {
    if (!materials.has(source)) {
      const material = new MeshStandardMaterial({ color: '#b2aeb5', map: source.map ?? null,
        alphaMap: source.alphaMap ?? null, alphaTest: source.alphaTest, opacity: source.opacity,
        transparent: source.transparent, depthWrite: source.depthWrite, depthTest: source.depthTest,
        side: source.side, roughness: .8 });
      material.onBeforeCompile = shader => {
        shader.fragmentShader = shader.fragmentShader.replace('#include <color_fragment>',
          '#include <color_fragment>\n diffuseColor.rgb = vec3(0.43, 0.41, 0.46);');
      };
      materials.set(source, material);
    }
    return materials.get(source);
  }
  return {
    draw(object, render) {
      const original = [];
      try {
        object.traverseVisible(node => {
          if (!node.isMesh || !node.material) return;
          const material = node.material;
          original.push([node, material]);
          node.material = Array.isArray(material) ? material.map(clay) : clay(material);
        });
        render();
      } finally {
        for (const [mesh, material] of original) mesh.material = material;
      }
    },
    clear() {
      for (const material of materials.values()) material.dispose();
      materials.clear();
    }
  };
}
