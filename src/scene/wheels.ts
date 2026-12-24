import * as THREE from 'three';
import { createPlateCanvas } from './textures';

let emblemMat: THREE.MeshStandardMaterial | null = null;

function getEmblemMaterial(): THREE.MeshStandardMaterial {
  if (emblemMat) return emblemMat;
  const plate = createPlateCanvas();
  const c = document.createElement('canvas');
  c.width = 256; c.height = 256;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#151920'; ctx.fillRect(0, 0, 256, 256);
  ctx.strokeStyle = '#D8DEE8'; ctx.lineWidth = 9;
  ctx.beginPath(); ctx.arc(128, 128, 96, 0, Math.PI * 2); ctx.stroke();
  ctx.strokeStyle = '#D4683A'; ctx.lineWidth = 5;
  ctx.beginPath(); ctx.arc(128, 128, 74, -Math.PI * 0.75, Math.PI * 0.55); ctx.stroke();
  ctx.fillStyle = '#E8ECF2'; ctx.font = '700 34px Inter, Arial'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText('V', 128, 128);
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  void plate;
  emblemMat = new THREE.MeshStandardMaterial({ map: tex, metalness: 0.6, roughness: 0.25 });
  return emblemMat;
}

function taperedSpokeGeometry(r0: number, r1: number, w0: number, w1: number, depth: number, sweep = 0): THREE.BufferGeometry {
  const s = new THREE.Shape();
  s.moveTo(-w0 / 2, r0);
  s.lineTo(w0 / 2, r0);
  s.lineTo(w1 / 2 + sweep, r1);
  s.lineTo(-w1 / 2 + sweep, r1);
  s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: true, bevelThickness: 0.006, bevelSize: 0.005, bevelSegments: 2, curveSegments: 6 });
  return g;
}

function petalSpokeGeometry(R: number, depth: number): THREE.BufferGeometry {
  // Sculpted Y / petal branch: one wide stem splitting into two graceful arms
  const s = new THREE.Shape();
  const r0 = 0.19 * R, rMid = 0.5 * R, r1 = 0.93 * R;
  s.moveTo(-0.055 * R, r0);
  s.bezierCurveTo(-0.06 * R, rMid * 0.85, -0.11 * R, rMid, -0.17 * R, r1);
  s.quadraticCurveTo(-0.15 * R, r1 + 0.02 * R, -0.115 * R, r1);
  s.bezierCurveTo(-0.05 * R, rMid + 0.02 * R, -0.03 * R, rMid + 0.03 * R, 0, rMid - 0.02 * R);
  s.bezierCurveTo(0.03 * R, rMid + 0.03 * R, 0.05 * R, rMid + 0.02 * R, 0.115 * R, r1);
  s.quadraticCurveTo(0.15 * R, r1 + 0.02 * R, 0.17 * R, r1);
  s.bezierCurveTo(0.11 * R, rMid, 0.06 * R, rMid * 0.85, 0.055 * R, r0);
  s.quadraticCurveTo(0, r0 - 0.02 * R, -0.055 * R, r0);
  return new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: true, bevelThickness: 0.008, bevelSize: 0.006, bevelSegments: 3, curveSegments: 14 });
}

export interface RimSetMaterials {
  face: THREE.MeshPhysicalMaterial;
  inner: THREE.MeshStandardMaterial;
  lip: THREE.MeshStandardMaterial;
  darkTrim: THREE.MeshStandardMaterial;
}

export function createRimMaterials(style: number, darkFinish = false): RimSetMaterials {
  const lip = new THREE.MeshStandardMaterial({ color: '#C9D0D8', metalness: 0.96, roughness: 0.2 });
  const darkTrim = new THREE.MeshStandardMaterial({ color: '#20252D', metalness: 0.8, roughness: 0.3 });
  const inner = new THREE.MeshStandardMaterial({ color: '#252A32', metalness: 0.85, roughness: 0.34, side: THREE.DoubleSide });
  let face: THREE.MeshPhysicalMaterial;
  if (style === 0) {
    face = new THREE.MeshPhysicalMaterial({ color: darkFinish ? '#6B7482' : '#A9B3C0', metalness: 0.78, roughness: 0.32, clearcoat: 0.45, clearcoatRoughness: 0.2 });
  } else if (style === 1) {
    face = new THREE.MeshPhysicalMaterial({ color: '#CFD6DF', metalness: 0.88, roughness: 0.24, clearcoat: 0.5, clearcoatRoughness: 0.12 });
  } else {
    face = new THREE.MeshPhysicalMaterial({ color: '#D4DBE4', metalness: 0.86, roughness: 0.24, clearcoat: 0.6, clearcoatRoughness: 0.1 });
  }
  return { face, inner, lip, darkTrim };
}

/** 在 XY 平面构建、朝 +Z 外凸的定制锻造轮毂（不含轮胎/刹车盘/卡钳） */
export function buildForgedRim(style: number, R: number, depth: number, spinSign: number, mats: RimSetMaterials): THREE.Group {
  const group = new THREE.Group();
  const halfD = depth / 2;

  // Rim barrel using Lathe around Y then rotate to Z axis
  const pts = [
    new THREE.Vector2(R * 0.84, -halfD),
    new THREE.Vector2(R * 0.95, -halfD + 0.02),
    new THREE.Vector2(R * 0.955, halfD - 0.04),
    new THREE.Vector2(R * 1.0, halfD - 0.012),
    new THREE.Vector2(R * 1.012, halfD + 0.004),
    new THREE.Vector2(R * 0.965, halfD + 0.006),
    new THREE.Vector2(R * 0.93, halfD - 0.03),
  ];
  const barrelGeo = new THREE.LatheGeometry(pts, 72);
  barrelGeo.rotateX(Math.PI / 2);
  const barrel = new THREE.Mesh(barrelGeo, mats.inner);
  barrel.castShadow = true; barrel.receiveShadow = true;
  group.add(barrel);

  // Machined outer lip highlight ring
  const lipRing = new THREE.Mesh(new THREE.TorusGeometry(R * 0.985, R * 0.016, 12, 96), style === 2 ? mats.face : mats.lip);
  lipRing.position.z = halfD;
  group.add(lipRing);

  // Dark inner recess behind spokes for depth contrast
  const recess = new THREE.Mesh(new THREE.RingGeometry(R * 0.2, R * 0.95, 64), mats.darkTrim);
  recess.position.z = -halfD * 0.35;
  group.add(recess);

  const faceZ = halfD - 0.028;
  if (style === 0) {
    // 10 slim twin-spokes (5 pairs) + aero accents
    for (let i = 0; i < 5; i++) {
      const baseA = (i / 5) * Math.PI * 2;
      for (const offset of [-0.095, 0.095]) {
        const a = baseA + offset;
        const spoke = new THREE.Mesh(taperedSpokeGeometry(R * 0.18, R * 0.95, R * 0.065, R * 0.048, 0.026, 0.012), mats.face);
        spoke.rotation.z = a;
        spoke.position.z = faceZ - 0.015;
        spoke.castShadow = true;
        group.add(spoke);
        // Silver chamfer accent strip along outer edge
        const accent = new THREE.Mesh(new THREE.BoxGeometry(R * 0.012, R * 0.32, 0.006), mats.lip);
        accent.position.set(Math.sin(a + 0.07) * R * 0.72, Math.cos(a + 0.07) * R * 0.72, faceZ + 0.02);
        accent.rotation.z = -(a + 0.06);
        group.add(accent);
      }
      // Partial aero bridge arc near rim
      const arcShape = new THREE.Shape();
      const a0 = baseA - 0.28, a1 = baseA + 0.28;
      arcShape.absarc(0, 0, R * 0.93, a0, a1, false);
      arcShape.absarc(0, 0, R * 0.84, a1, a0, true);
      const bridge = new THREE.Mesh(new THREE.ExtrudeGeometry(arcShape, { depth: 0.016, bevelEnabled: false, curveSegments: 16 }), mats.darkTrim);
      bridge.position.z = faceZ + 0.008;
      group.add(bridge);
    }
  } else if (style === 1) {
    // 15 directional turbine diamond-cut blades
    const count = 15;
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2;
      const blade = new THREE.Shape();
      blade.moveTo(0, R * 0.2);
      blade.quadraticCurveTo(R * 0.36 * spinSign, R * 0.48, R * 0.2 * spinSign, R * 0.94);
      blade.lineTo(R * 0.31 * spinSign, R * 0.94);
      blade.quadraticCurveTo(R * 0.46 * spinSign, R * 0.5, R * 0.34 * spinSign, R * 0.21);
      blade.quadraticCurveTo(R * 0.16 * spinSign, R * 0.17, 0, R * 0.2);
      const geo = new THREE.ExtrudeGeometry(blade, { depth: 0.034, bevelEnabled: true, bevelSize: 0.004, bevelThickness: 0.005, bevelSegments: 2, curveSegments: 12 });
      const mesh = new THREE.Mesh(geo, mats.face);
      mesh.rotation.z = a;
      mesh.position.z = faceZ - 0.02;
      mesh.castShadow = true;
      group.add(mesh);
    }
  } else {
    // 5 wide sculpted petal arms (Y split)
    for (let i = 0; i < 5; i++) {
      const mesh = new THREE.Mesh(petalSpokeGeometry(R, 0.044), mats.face);
      mesh.rotation.z = (i / 5) * Math.PI * 2;
      mesh.position.z = faceZ - 0.022;
      mesh.castShadow = true;
      group.add(mesh);
      // Machined edge line on outer petals
      const inlay = new THREE.Mesh(new THREE.BoxGeometry(R * 0.018, R * 0.34, 0.006), mats.lip);
      const a = (i / 5) * Math.PI * 2;
      inlay.position.set(Math.sin(a) * R * 0.66, Math.cos(a) * R * 0.66, faceZ + 0.031);
      inlay.rotation.z = -a;
      inlay.material = mats.face;
      group.add(inlay);
    }
  }

  // Center hub boss + lug nuts + VELORA emblem cap + valve stem
  const hubGeo = new THREE.CylinderGeometry(R * 0.2, R * 0.22, 0.07, 40);
  hubGeo.rotateX(Math.PI / 2);
  const hub = new THREE.Mesh(hubGeo, mats.face);
  hub.position.z = faceZ + 0.012;
  group.add(hub);

  const nutGeo = new THREE.CylinderGeometry(R * 0.022, R * 0.022, 0.028, 6);
  nutGeo.rotateX(Math.PI / 2);
  const nutMat = new THREE.MeshStandardMaterial({ color: '#8E96A3', metalness: 0.95, roughness: 0.22 });
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2 + 0.3;
    const nut = new THREE.Mesh(nutGeo, nutMat);
    nut.position.set(Math.cos(a) * R * 0.135, Math.sin(a) * R * 0.135, faceZ + 0.054);
    group.add(nut);
  }
  const capGeo = new THREE.CylinderGeometry(R * 0.075, R * 0.075, 0.016, 32);
  capGeo.rotateX(Math.PI / 2);
  const capSide = new THREE.Mesh(capGeo, mats.lip);
  capSide.position.z = faceZ + 0.06;
  group.add(capSide);
  const capFace = new THREE.Mesh(new THREE.CircleGeometry(R * 0.068, 32), getEmblemMaterial());
  capFace.position.z = faceZ + 0.07;
  group.add(capFace);

  const valveGeo = new THREE.CylinderGeometry(0.008, 0.008, 0.04, 8);
  valveGeo.rotateX(Math.PI / 2);
  const valve = new THREE.Mesh(valveGeo, nutMat);
  const va = 1.1;
  valve.position.set(Math.cos(va) * R * 0.82, Math.sin(va) * R * 0.82, faceZ + 0.01);
  valve.rotation.z = -0.5;
  group.add(valve);

  return group;
}
