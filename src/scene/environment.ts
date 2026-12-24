import * as THREE from 'three';
import type { SceneThemeId } from '../types';

/**
 * 构建汽车摄影棚级 HDRI 环境贴图：
 * 长条形柔光箱 + 顶环光源为清漆、玻璃与轮毂切面提供连续锐利的条形高光。
 */
export function createStudioEnvironment(renderer: THREE.WebGLRenderer, theme: SceneThemeId): THREE.Texture {
  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileCubemapShader();

  const envScene = new THREE.Scene();
  const boxGeo = new THREE.BoxGeometry(40, 24, 40);
  const wallColor = theme === 'halo' ? '#151A22' : theme === 'atelier' ? '#5E574E' : '#16243A';
  const room = new THREE.Mesh(boxGeo, new THREE.MeshBasicMaterial({ color: wallColor, side: THREE.BackSide }));
  room.position.y = 8;
  envScene.add(room);

  const addPanel = (w: number, h: number, pos: [number, number, number], look: [number, number, number], color: THREE.ColorRepresentation, intensity: number) => {
    const col = new THREE.Color(color).multiplyScalar(intensity);
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: col, side: THREE.DoubleSide }));
    m.position.set(...pos);
    m.lookAt(...look);
    envScene.add(m);
  };

  if (theme === 'halo') {
    // Overhead warm halo ring (slender so glass reflects a crisp line rather than a milky patch)
    const ring = new THREE.Mesh(new THREE.TorusGeometry(4.4, 0.16, 12, 96), new THREE.MeshBasicMaterial({ color: new THREE.Color(4.2, 2.9, 1.8) }));
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 10.5;
    envScene.add(ring);
    // Automotive studio long narrow light strips for crisp clearcoat ribbon reflections
    addPanel(26, 0.55, [15, 6.8, 2], [0, 1, 0], '#FFE8D0', 2.6);
    addPanel(24, 0.5, [-15, 6.0, -4], [0, 1, 0], '#BFE2FF', 2.9);
    addPanel(20, 0.6, [4, 6.6, -16], [0, 1, 0], '#D8ECFF', 2.2);
    addPanel(18, 0.45, [-4, 5.2, 16], [0, 1, 0], '#FFE2C4', 2.1);
    // Lower soft fill band so lower door body doesn't go pitch black
    addPanel(24, 2.2, [16, 1.8, 8], [0, 0.8, 0], '#8FA3BD', 0.55);
    addPanel(24, 2.0, [-16, 1.8, -8], [0, 0.8, 0], '#7C90AC', 0.5);
  } else if (theme === 'atelier') {
    // Large diffused skylight + soft daylight walls
    const skyDisc = new THREE.Mesh(new THREE.RingGeometry(4.2, 8.2, 64), new THREE.MeshBasicMaterial({ color: new THREE.Color(3.2, 3.16, 3.05), side: THREE.DoubleSide }));
    skyDisc.rotation.x = Math.PI / 2;
    skyDisc.position.y = 11.5;
    envScene.add(skyDisc);
    addPanel(26, 3.0, [17, 8, 4], [0, 1, 0], '#FFF7EC', 2.4);
    addPanel(26, 2.4, [-17, 7, -3], [0, 1, 0], '#F2F6FF', 2.0);
    addPanel(18, 2.4, [0, 6.5, 17], [0, 1, 0], '#FFF4E6', 2.2);
    addPanel(18, 2.2, [0, 6.5, -17], [0, 1, 0], '#EEF4FF', 1.9);
    // Gentle floor bounce
    const bounce = new THREE.Mesh(new THREE.CircleGeometry(18, 32), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.65, 0.6, 0.54) }));
    bounce.rotation.x = -Math.PI / 2; bounce.position.y = -4;
    envScene.add(bounce);
  } else {
    // Coastal blue-hour sky gradient sphere + warm architectural strips
    const geo = new THREE.SphereGeometry(38, 48, 32);
    const pos = geo.attributes.position;
    const colors = new Float32Array(pos.count * 3);
    const top = new THREE.Color('#0A1833'), mid = new THREE.Color('#1F4C7A'), hor = new THREE.Color('#E9A27E'), ground = new THREE.Color('#101824');
    const c = new THREE.Color();
    for (let i = 0; i < pos.count; i++) {
      const y = pos.getY(i) / 38;
      if (y >= 0.25) c.copy(mid).lerp(top, Math.min(1, (y - 0.25) / 0.75));
      else if (y >= 0) c.copy(hor).lerp(mid, y / 0.25);
      else c.copy(ground);
      colors[i * 3] = c.r; colors[i * 3 + 1] = c.g; colors[i * 3 + 2] = c.b;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    envScene.add(new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide })));
    addPanel(28, 1.6, [-14, 8.5, -12], [0, 1, 0], '#FFCA8A', 4.2);
    addPanel(22, 1.2, [15, 5.5, 8], [0, 1, 0], '#8FD4FF', 3.0);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(4.8, 0.2, 10, 80), new THREE.MeshBasicMaterial({ color: new THREE.Color(3.8, 2.6, 1.6) }));
    ring.rotation.x = Math.PI / 2; ring.position.y = 10;
    envScene.add(ring);
  }

  const target = pmrem.fromScene(envScene, 0.022, 0.1, 100);
  // Clean temporary scene meshes/geometries
  envScene.traverse((o) => {
    const m = o as THREE.Mesh;
    if (m.isMesh) { m.geometry.dispose(); (Array.isArray(m.material) ? m.material.forEach(x => x.dispose()) : m.material.dispose()); }
  });
  pmrem.dispose();
  return target.texture;
}
