import * as THREE from 'three';
import { Reflector } from 'three/addons/objects/Reflector.js';
import type { SceneThemeId } from '../types';
import { createStudioEnvironment } from './environment';
import { concreteTexture, floorTexture, travertineTexture, turntableTexture } from './textures';

interface ThemeLighting {
  bg: string; fog: string; exposure: number;
  keyColor: string; keyIntensity: number; keyPos: [number, number, number];
  hemiSky: string; hemiGround: string; hemiIntensity: number;
  rimColor: string; rimIntensity: number;
  fillColor: string; fillIntensity: number;
  ringGlow: THREE.Color; envIntensity: number; headlightBase: number;
}

const LIGHTING: Record<SceneThemeId, ThemeLighting> = {
  halo: {
    bg: '#12161E', fog: '#1E2633', exposure: 1.02,
    keyColor: '#FFE5C8', keyIntensity: 2.25, keyPos: [-5.5, 9.5, 5.5],
    hemiSky: '#8EB4D8', hemiGround: '#1E1B19', hemiIntensity: 0.55,
    rimColor: '#B9D3EF', rimIntensity: 18, fillColor: '#FFD5AE', fillIntensity: 11,
    ringGlow: new THREE.Color(3.6, 2.5, 1.5), envIntensity: 1.0, headlightBase: 1.5,
  },
  atelier: {
    bg: '#DCD3C4', fog: '#DCD3C4', exposure: 1.02,
    keyColor: '#FFF5E8', keyIntensity: 2.05, keyPos: [5.5, 13, 6],
    hemiSky: '#FFF9F0', hemiGround: '#A99C88', hemiIntensity: 0.85,
    rimColor: '#E8F2FF', rimIntensity: 16, fillColor: '#FFEED8', fillIntensity: 9,
    ringGlow: new THREE.Color(2.4, 2.32, 2.2), envIntensity: 1.0, headlightBase: 0.7,
  },
  coast: {
    bg: '#132746', fog: '#1C3B60', exposure: 0.98,
    keyColor: '#9EC8FF', keyIntensity: 1.55, keyPos: [-7, 8, -6],
    hemiSky: '#4E86C4', hemiGround: '#1D2230', hemiIntensity: 0.75,
    rimColor: '#FFD0A0', rimIntensity: 52, fillColor: '#FFB87A', fillIntensity: 22,
    ringGlow: new THREE.Color(4.4, 2.7, 1.5), envIntensity: 1.0, headlightBase: 2.4,
  },
};

export class Showroom {
  readonly group = new THREE.Group();
  private groups: Record<SceneThemeId, THREE.Group> = { halo: new THREE.Group(), atelier: new THREE.Group(), coast: new THREE.Group() };
  private envMaps: Record<SceneThemeId, THREE.Texture>;
  private currentTheme: SceneThemeId = 'halo';
  private qualityLevel: 'high' | 'medium' | 'low' = 'high';

  // Lights
  private keyLight: THREE.DirectionalLight;
  private hemiLight: THREE.HemisphereLight;
  private rimLight: THREE.SpotLight;
  private fillLight: THREE.PointLight;
  private ringMeshes: THREE.Mesh[] = [];
  private perimeterGlows: THREE.Mesh[] = [];
  private reflectors: { halo?: Reflector; coast?: Reflector } = {};
  private floorOverlays: { halo?: THREE.Mesh; coast?: THREE.Mesh } = {};
  private oceanMesh: THREE.Mesh | null = null;

  // Transition state
  private transT = -1;
  private transDur = 1.6;
  private transFromTheme: SceneThemeId = 'halo';
  private transToTheme: SceneThemeId = 'halo';
  private swapped = false;
  private fromExposure = 1.06;
  private toExposure = 1.06;
  private onThemeMid?: (theme: SceneThemeId) => void;

  // Roaming nodes (visible glowing ground rings in showroom roam mode)
  private roamNodesGroup = new THREE.Group();
  readonly roamNodes: { id: string; label: string; sub: string; cam: [number, number, number]; target: [number, number, number]; theme?: SceneThemeId }[] = [
    { id: 'C1', label: '光环主环', sub: '策展起点 · 雕塑全貌', cam: [6.4, 1.65, 7.6], target: [0, 0.62, 0] },
    { id: 'C2', label: '灯影长廊', sub: '侧颜流线与环光灯带', cam: [10.2, 1.65, 2.2], target: [0, 0.66, 0.2] },
    { id: 'C3', label: '光环近赏', sub: '近距欣赏车漆与灯组', cam: [4.2, 1.5, 4.6], target: [0, 0.64, 0] },
    { id: 'C4', label: '幕墙观景位', sub: '冷蓝玻璃幕墙与剪影', cam: [-9.2, 1.65, 5.6], target: [0, 0.68, 0] },
    { id: 'C5', label: '海岸露台', sub: '蓝调时刻与尾灯点亮', cam: [6.8, 1.65, -7.4], target: [0, 0.72, 0], theme: 'coast' },
  ];
  private nodeRingMeshes: THREE.Mesh[] = [];

  constructor(private scene: THREE.Scene, private renderer: THREE.WebGLRenderer) {
    // Shared lights
    this.keyLight = new THREE.DirectionalLight('#FFE5C8', 2.7);
    this.keyLight.position.set(-5.5, 9.5, 5.5);
    this.keyLight.castShadow = true;
    this.keyLight.shadow.mapSize.set(2048, 2048);
    const sc = this.keyLight.shadow.camera;
    sc.left = -6.5; sc.right = 6.5; sc.top = 6.5; sc.bottom = -6.5; sc.near = 1; sc.far = 28;
    this.keyLight.shadow.bias = -0.00035;
    this.keyLight.shadow.normalBias = 0.022;
    this.keyLight.shadow.radius = 3.5;
    this.group.add(this.keyLight);

    this.hemiLight = new THREE.HemisphereLight('#8EB4D8', '#1E1B19', 0.5);
    this.group.add(this.hemiLight);

    this.rimLight = new THREE.SpotLight('#8FD4FF', 24, 30, 0.75, 0.85, 1.5);
    this.rimLight.position.set(-6.5, 4.2, -9.5);
    this.rimLight.target.position.set(0, 0.6, 0);
    this.group.add(this.rimLight, this.rimLight.target);

    this.fillLight = new THREE.PointLight('#FFD5AE', 16, 22, 1.8);
    this.fillLight.position.set(5.5, 3.6, -3.5);
    this.group.add(this.fillLight);

    // Environments (generated once, switched without reload)
    this.envMaps = {
      halo: createStudioEnvironment(renderer, 'halo'),
      atelier: createStudioEnvironment(renderer, 'atelier'),
      coast: createStudioEnvironment(renderer, 'coast'),
    };

    // Build shared turntable + all three shells
    this.buildTurntable();
    this.buildHaloShell(this.groups.halo);
    this.buildAtelierShell(this.groups.atelier);
    this.buildCoastShell(this.groups.coast);
    this.buildRoamNodes();

    this.scene.add(this.group);
    this.group.add(this.groups.halo, this.groups.atelier, this.groups.coast);
    this.groups.atelier.visible = false;
    this.groups.coast.visible = false;
    this.applyLightingImmediate('halo');
  }

  private buildTurntable() {
    const topTex = turntableTexture();
    const stage = new THREE.Mesh(
      new THREE.CylinderGeometry(3.65, 3.72, 0.08, 128),
      new THREE.MeshStandardMaterial({ map: topTex, roughness: 0.3, metalness: 0.65, envMapIntensity: 0.9 }),
    );
    stage.position.y = -0.042; // top surface at y = -0.002, car tires touch ground
    stage.receiveShadow = true;
    this.group.add(stage);

    const glowMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.2, 1.3, 0.7), toneMapped: false });
    const ring = new THREE.Mesh(new THREE.TorusGeometry(3.64, 0.012, 10, 160), glowMat);
    ring.rotation.x = Math.PI / 2; ring.position.y = 0.003;
    this.group.add(ring);
    this.perimeterGlows.push(ring);
  }

  private buildRingLuminaire(parent: THREE.Group, radius: number, y: number, intensityScale = 1) {
    // Housing torus (metallic graphite) + emissive inner diffuser
    const housing = new THREE.Mesh(
      new THREE.TorusGeometry(radius, 0.095, 16, 160),
      new THREE.MeshStandardMaterial({ color: '#232830', metalness: 0.85, roughness: 0.3 }),
    );
    housing.rotation.x = Math.PI / 2; housing.position.y = y;
    parent.add(housing);
    const glowMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(5, 3.4, 2.0).multiplyScalar(intensityScale), toneMapped: false });
    const glow = new THREE.Mesh(new THREE.TorusGeometry(radius - 0.02, 0.072, 14, 160), glowMat);
    glow.rotation.x = Math.PI / 2; glow.position.y = y - 0.045;
    parent.add(glow);
    this.ringMeshes.push(glow);
    // Suspension cables
    const cableMat = new THREE.MeshStandardMaterial({ color: '#3A424E', metalness: 0.8, roughness: 0.35 });
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const h = 11.5 - y;
      const cable = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, h, 6), cableMat);
      cable.position.set(Math.cos(a) * radius, y + h / 2, Math.sin(a) * radius);
      parent.add(cable);
    }
  }

  private buildHaloShell(g: THREE.Group) {
    // Dark basalt floor + subtle real planar reflection underneath semi-transparent floor
    const refl = new Reflector(new THREE.CircleGeometry(24, 96), {
      textureWidth: 1024, textureHeight: 1024, color: 0x2b3038, clipBias: 0.003,
    });
    refl.rotation.x = -Math.PI / 2; refl.position.y = -0.012;
    g.add(refl);
    this.reflectors.halo = refl;

    const floorMat = new THREE.MeshStandardMaterial({
      map: floorTexture('basalt'), roughness: 0.36, metalness: 0.18,
      transparent: true, opacity: 0.78, depthWrite: true, envMapIntensity: 0.7,
    });
    const floor = new THREE.Mesh(new THREE.CircleGeometry(24, 96), floorMat);
    floor.rotation.x = -Math.PI / 2; floor.position.y = -0.003;
    floor.receiveShadow = true;
    g.add(floor);
    this.floorOverlays.halo = floor;

    // Cylindrical concrete panel wall with glass curtain opening on -Z/+X arc
    const { map: concMap, rough: concRough } = concreteTexture();
    concMap.repeat.set(1, 1); concRough.repeat.set(1, 1);
    const wallMat = new THREE.MeshStandardMaterial({ map: concMap, roughnessMap: concRough, roughness: 0.86, metalness: 0.06, color: '#B4BAC4', envMapIntensity: 0.45, side: THREE.DoubleSide });
    const mullionMat = new THREE.MeshStandardMaterial({ color: '#161A21', metalness: 0.85, roughness: 0.28 });
    const R = 15.5, segments = 60, height = 11;
    const slotGlow = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.8, 1.85, 1.0), toneMapped: false });
    const panelW = 2 * R * Math.sin(Math.PI / segments) + 0.04;

    for (let i = 0; i < segments; i++) {
      const theta = (i / segments) * Math.PI * 2; // 0 = +X
      const deg = THREE.MathUtils.radToDeg(theta);
      // Glass curtain arc facing hero camera view direction (camera looks toward -X,-Z ≈ theta 225°)
      const isGlass = deg >= 190 && deg <= 282;
      const x = Math.cos(theta) * R, z = Math.sin(theta) * R;
      const seg = new THREE.Group();
      seg.position.set(x, 0, z);
      seg.lookAt(0, 0, 0);
      if (isGlass) {
        const glass = new THREE.Mesh(new THREE.PlaneGeometry(panelW - 0.08, height), new THREE.MeshPhysicalMaterial({
          color: '#7FA9C4', transparent: true, opacity: 0.16, roughness: 0.06, metalness: 0.15, depthWrite: false, side: THREE.DoubleSide,
        }));
        glass.position.y = height / 2;
        seg.add(glass);
        const mullion = new THREE.Mesh(new THREE.BoxGeometry(0.11, height, 0.16), mullionMat);
        mullion.position.set(-panelW / 2, height / 2, 0);
        seg.add(mullion);
        const transom = new THREE.Mesh(new THREE.BoxGeometry(panelW, 0.09, 0.12), mullionMat);
        transom.position.set(0, 5.4, 0);
        seg.add(transom);
      } else {
        const wall = new THREE.Mesh(new THREE.BoxGeometry(panelW, height, 0.45), wallMat);
        wall.position.y = height / 2;
        wall.receiveShadow = true;
        seg.add(wall);
        // Warm recessed linear light slot in eye-line band + vertical reveal seam
        if (i % 2 === 0) {
          const slot = new THREE.Mesh(new THREE.BoxGeometry(panelW * 0.92, 0.032, 0.04), slotGlow);
          slot.position.set(0, 3.45, 0.24);
          seg.add(slot);
        }
        if (i % 5 === 0) {
          const pilaster = new THREE.Mesh(new THREE.BoxGeometry(0.22, 5.6, 0.34), new THREE.MeshStandardMaterial({ color: '#3C434F', metalness: 0.6, roughness: 0.42 }));
          pilaster.position.set(-panelW * 0.5, 2.8, 0.2);
          pilaster.receiveShadow = true;
          seg.add(pilaster);
          const strip = new THREE.Mesh(new THREE.BoxGeometry(0.018, 4.2, 0.02), slotGlow);
          strip.position.set(-panelW * 0.5 + 0.125, 2.5, 0.375);
          seg.add(strip);
        }
      }
      g.add(seg);
    }

    // Cool twilight exterior backdrop behind glass (visible through glazing)
    const extCanvas = document.createElement('canvas'); extCanvas.width = 1024; extCanvas.height = 512;
    const ctx = extCanvas.getContext('2d')!;
    const grad = ctx.createLinearGradient(0, 0, 0, 512);
    grad.addColorStop(0, '#1C3552'); grad.addColorStop(0.55, '#3F6585'); grad.addColorStop(1, '#162230');
    ctx.fillStyle = grad; ctx.fillRect(0, 0, 1024, 512);
    // Distant architectural silhouettes & warm city lights
    ctx.fillStyle = '#1B2B3D';
    for (let i = 0; i < 22; i++) {
      const bw = 35 + (i * 37) % 60, bh = 90 + (i * 71) % 160, x = i * 48;
      ctx.fillRect(x, 512 - bh - 40, bw, bh + 40);
    }
    ctx.fillStyle = 'rgba(255,206,140,0.55)';
    for (let i = 0; i < 180; i++) ctx.fillRect((i * 53) % 1024, 330 + (i * 29) % 140, 3, 2);
    const extTex = new THREE.CanvasTexture(extCanvas); extTex.colorSpace = THREE.SRGBColorSpace;
    const ext = new THREE.Mesh(new THREE.CylinderGeometry(19.5, 19.5, 14, 64, 1, true), new THREE.MeshBasicMaterial({ map: extTex, side: THREE.BackSide, fog: false }));
    ext.position.y = 5; ext.rotation.y = -1.3;
    g.add(ext);

    // Dark rotunda ceiling cap + warm cove ring
    const ceil = new THREE.Mesh(new THREE.RingGeometry(4.6, 16.2, 96), new THREE.MeshStandardMaterial({ color: '#222832', roughness: 0.9, side: THREE.DoubleSide }));
    ceil.rotation.x = Math.PI / 2; ceil.position.y = 10.8;
    g.add(ceil);
    const cove = new THREE.Mesh(new THREE.TorusGeometry(15.1, 0.06, 8, 160), slotGlow);
    cove.rotation.x = Math.PI / 2; cove.position.y = 8.4;
    g.add(cove);

    // Concentric halo rings visible in hero frame and reflected in roof/hood
    this.buildRingLuminaire(g, 4.4, 3.12, 0.9);
    this.buildRingLuminaire(g, 2.8, 4.25, 0.8);

    // Perimeter warm floor wash ring along curved wall base
    const wash = new THREE.Mesh(new THREE.TorusGeometry(R - 0.55, 0.022, 8, 160), slotGlow);
    wash.rotation.x = Math.PI / 2; wash.position.y = 0.09;
    g.add(wash);

    // Soft upward wall-wash point lights so concrete curvature reads in dark hall
    for (const deg of [15, 55, 125, 160, 295, 335]) {
      const a = THREE.MathUtils.degToRad(deg);
      const wl = new THREE.PointLight('#FFCE9E', 11, 15, 1.7);
      wl.position.set(Math.cos(a) * (R - 2.4), 2.3, Math.sin(a) * (R - 2.4));
      g.add(wl);
    }

    // Minimal gallery plinths / wall niches (4 sculptural totems)
    const plinthMat = new THREE.MeshStandardMaterial({ color: '#262B33', roughness: 0.45, metalness: 0.4 });
    for (const deg of [35, 95, 165, 220]) {
      const a = THREE.MathUtils.degToRad(deg);
      const px = Math.cos(a) * 12.5, pz = Math.sin(a) * 12.5;
      const plinth = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.62, 1.05, 32), plinthMat);
      plinth.position.set(px, 0.52, pz); plinth.castShadow = true; plinth.receiveShadow = true;
      const sculpture = new THREE.Mesh(new THREE.TorusKnotGeometry(0.26, 0.075, 120, 16), new THREE.MeshStandardMaterial({ color: '#B8C2CE', metalness: 1, roughness: 0.16 }));
      sculpture.position.set(px, 1.52, pz);
      g.add(plinth, sculpture);
    }
  }

  private buildAtelierShell(g: THREE.Group) {
    const { map: travMap, rough: travRough } = travertineTexture();
    const floorMat = new THREE.MeshStandardMaterial({ map: floorTexture('limestone'), roughness: 0.56, metalness: 0.04, envMapIntensity: 0.55 });
    const floor = new THREE.Mesh(new THREE.CircleGeometry(24, 96), floorMat);
    floor.rotation.x = -Math.PI / 2; floor.position.y = -0.003;
    floor.receiveShadow = true;
    g.add(floor);

    const wallMat = new THREE.MeshStandardMaterial({ map: travMap, roughnessMap: travRough, roughness: 0.8, color: '#F2EBE0', side: THREE.DoubleSide });
    const R = 15.5, segments = 36, height = 9.2;
    const panelW = 2 * R * Math.sin(Math.PI / segments) + 0.06;
    for (let i = 0; i < segments; i++) {
      const theta = (i / segments) * Math.PI * 2;
      const x = Math.cos(theta) * R, z = Math.sin(theta) * R;
      const seg = new THREE.Mesh(new THREE.BoxGeometry(panelW, height, 0.5), wallMat);
      seg.position.set(x, height / 2, z);
      seg.lookAt(0, height / 2, 0);
      seg.receiveShadow = true;
      g.add(seg);
    }
    // Travertine pilasters & warm recessed window panels
    const pilasterMat = new THREE.MeshStandardMaterial({ map: travMap, roughness: 0.78, color: '#E5DCCB' });
    const windowGlow = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.22, 1.17, 1.09) });
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      const px = Math.cos(a) * 14.7, pz = Math.sin(a) * 14.7;
      const col = new THREE.Mesh(new THREE.BoxGeometry(0.85, height, 0.85), pilasterMat);
      col.position.set(px, height / 2, pz); col.rotation.y = -a; col.castShadow = true; col.receiveShadow = true;
      g.add(col);
      if (i % 2 === 1) {
        const panel = new THREE.Mesh(new THREE.PlaneGeometry(4.6, 5.2), windowGlow);
        panel.position.set(Math.cos(a + 0.26) * 15.1, 4.4, Math.sin(a + 0.26) * 15.1);
        panel.lookAt(0, 4.4, 0);
        g.add(panel);
      }
    }
    // Ceiling + Ø9m diffused skylight
    const ceil = new THREE.Mesh(new THREE.RingGeometry(4.55, 16, 96), new THREE.MeshStandardMaterial({ color: '#EAE2D5', roughness: 0.9, side: THREE.DoubleSide }));
    ceil.rotation.x = Math.PI / 2; ceil.position.y = 9.0;
    g.add(ceil);
    this.buildRingLuminaire(g, 4.5, 8.95, 0.62);
    const skylight = new THREE.Mesh(new THREE.CircleGeometry(4.45, 64), new THREE.MeshBasicMaterial({ color: new THREE.Color(2.6, 2.55, 2.42), side: THREE.DoubleSide }));
    skylight.rotation.x = Math.PI / 2; skylight.position.y = 8.92;
    g.add(skylight);
    this.ringMeshes.push(skylight);
  }

  private buildCoastShell(g: THREE.Group) {
    const refl = new Reflector(new THREE.CircleGeometry(22, 96), { textureWidth: 1024, textureHeight: 1024, color: 0x364454, clipBias: 0.003 });
    refl.rotation.x = -Math.PI / 2; refl.position.y = -0.012;
    g.add(refl);
    this.reflectors.coast = refl;

    const slate = new THREE.Mesh(
      new THREE.CircleGeometry(20, 96),
      new THREE.MeshStandardMaterial({ map: floorTexture('slate'), roughness: 0.28, metalness: 0.28, transparent: true, opacity: 0.76, envMapIntensity: 0.85 }),
    );
    slate.rotation.x = -Math.PI / 2; slate.position.y = -0.003;
    slate.receiveShadow = true;
    g.add(slate);
    this.floorOverlays.coast = slate;

    // Ocean plane beyond terrace
    const oceanMat = new THREE.MeshStandardMaterial({ color: '#15324F', metalness: 0.72, roughness: 0.24, envMapIntensity: 1.2 });
    this.oceanMesh = new THREE.Mesh(new THREE.PlaneGeometry(900, 900, 1, 1), oceanMat);
    this.oceanMesh.rotation.x = -Math.PI / 2; this.oceanMesh.position.y = -1.4;
    g.add(this.oceanMesh);

    // Distant coastline silhouette ring
    const pts: number[] = [];
    const idx: number[] = [];
    const N = 160;
    for (let i = 0; i <= N; i++) {
      const a = (i / N) * Math.PI * 2;
      const h = 3 + Math.sin(a * 5) * 2.5 + Math.sin(a * 13) * 1.8 + Math.cos(a * 3) * 3.5;
      const r = 230;
      pts.push(Math.cos(a) * r, -1.4, Math.sin(a) * r);
      pts.push(Math.cos(a) * r, Math.max(0.5, h), Math.sin(a) * r);
      if (i < N) { const b = i * 2; idx.push(b, b + 1, b + 2, b + 1, b + 3, b + 2); }
    }
    const hillGeo = new THREE.BufferGeometry();
    hillGeo.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    hillGeo.setIndex(idx); hillGeo.computeVertexNormals();
    g.add(new THREE.Mesh(hillGeo, new THREE.MeshBasicMaterial({ color: '#13253D', side: THREE.DoubleSide, fog: false })));

    // Blue-hour sky dome
    const skyGeo = new THREE.SphereGeometry(420, 48, 32);
    const pos = skyGeo.attributes.position;
    const cols = new Float32Array(pos.count * 3);
    const top = new THREE.Color('#0A1733'), mid = new THREE.Color('#23588C'), hor = new THREE.Color('#E7A382');
    const c = new THREE.Color();
    for (let i = 0; i < pos.count; i++) {
      const y = pos.getY(i) / 420;
      if (y >= 0.32) c.copy(mid).lerp(top, Math.min(1, (y - 0.32) / 0.68));
      else if (y >= 0) c.copy(hor).lerp(mid, Math.pow(y / 0.32, 0.72));
      else c.copy(new THREE.Color('#172B45'));
      cols[i * 3] = c.r; cols[i * 3 + 1] = c.g; cols[i * 3 + 2] = c.b;
    }
    skyGeo.setAttribute('color', new THREE.BufferAttribute(cols, 3));
    const sky = new THREE.Mesh(skyGeo, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, fog: false }));
    g.add(sky);

    // Cantilevered architectural concrete roof on one side (leaves sea horizon open)
    const conc = concreteTexture();
    const roofMat = new THREE.MeshStandardMaterial({ map: conc.map, roughness: 0.82, color: '#8C9098' });
    const roof = new THREE.Mesh(new THREE.BoxGeometry(22, 0.7, 13), roofMat);
    roof.position.set(-2, 6.3, -7.5);
    roof.rotation.y = 0.22;
    roof.castShadow = true;
    g.add(roof);
    // Warm linear soffit strips
    const soffitGlow = new THREE.MeshBasicMaterial({ color: new THREE.Color(4.5, 3.0, 1.5), toneMapped: false });
    for (const off of [-3.2, 2.8]) {
      const strip = new THREE.Mesh(new THREE.BoxGeometry(18, 0.04, 0.07), soffitGlow);
      strip.position.set(-2, 5.92, -7.5 + off);
      strip.rotation.y = 0.22;
      g.add(strip);
    }
    // Columns supporting cantilever
    for (const x of [-9, 4]) {
      const col = new THREE.Mesh(new THREE.BoxGeometry(0.8, 6.3, 0.8), roofMat);
      col.position.set(x, 3.15, -11.5);
      col.castShadow = true;
      g.add(col);
    }

    // Glass balustrade around perimeter (open toward sea)
    const railGlass = new THREE.Mesh(new THREE.CylinderGeometry(14.8, 14.8, 1.08, 96, 1, true), new THREE.MeshPhysicalMaterial({
      color: '#A8CFE8', transparent: true, opacity: 0.16, roughness: 0.06, metalness: 0.1, depthWrite: false, side: THREE.DoubleSide,
    }));
    railGlass.position.y = 0.54;
    g.add(railGlass);
    const handrail = new THREE.Mesh(new THREE.TorusGeometry(14.8, 0.035, 10, 160), new THREE.MeshStandardMaterial({ color: '#B9C2CC', metalness: 0.95, roughness: 0.2 }));
    handrail.rotation.x = Math.PI / 2; handrail.position.y = 1.08;
    g.add(handrail);
  }

  private buildRoamNodes() {
    for (const n of this.roamNodes) {
      const a = THREE.MathUtils.degToRad(parseInt(n.id.slice(1)) * 72);
      const x = Math.cos(a) * 6.4, z = Math.sin(a) * 6.4;
      // Place ground ring along a clean circle radius 6.4m (avoid blocking car)
      const g = new THREE.Group();
      g.position.set(x, 0.015, z);
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.022, 10, 48), new THREE.MeshBasicMaterial({ color: new THREE.Color(2.5, 1.5, 0.8), toneMapped: false }));
      ring.rotation.x = Math.PI / 2;
      const inner = new THREE.Mesh(new THREE.CircleGeometry(0.36, 32), new THREE.MeshBasicMaterial({ color: '#F0B48E', transparent: true, opacity: 0.14, depthWrite: false }));
      inner.rotation.x = -Math.PI / 2; inner.position.y = 0.004;
      g.add(ring, inner);
      ring.userData.nodeId = n.id;
      inner.userData.nodeId = n.id;
      this.roamNodesGroup.add(g);
      this.nodeRingMeshes.push(ring);
    }
    this.roamNodesGroup.visible = false;
    this.group.add(this.roamNodesGroup);
  }

  setRoamNodesVisible(v: boolean) { this.roamNodesGroup.visible = v; }

  getNodeScreenPositions(camera: THREE.Camera, width: number, height: number) {
    this.group.updateMatrixWorld(true);
    return this.roamNodesGroup.children.map((g, i) => {
      const v = g.position.clone().applyMatrix4(this.group.matrixWorld).project(camera);
      return {
        id: this.roamNodes[i].id, label: this.roamNodes[i].label, sub: this.roamNodes[i].sub,
        x: (v.x * 0.5 + 0.5) * width, y: (-v.y * 0.5 + 0.5) * height,
        visible: v.z < 1 && v.z > -1 && (v.x * 0.5 + 0.5) * width > 110 && (v.x * 0.5 + 0.5) * width < width - 110 && (-v.y * 0.5 + 0.5) * height > 108 && (-v.y * 0.5 + 0.5) * height < height - 120,
        node: this.roamNodes[i],
      };
    });
  }

  get theme() { return this.currentTheme; }

  applyQuality(level: 'high' | 'medium' | 'low') {
    this.qualityLevel = level;
    const high = level === 'high';
    if (this.reflectors.halo) this.reflectors.halo.visible = high && this.currentTheme === 'halo';
    if (this.reflectors.coast) this.reflectors.coast.visible = high && this.currentTheme === 'coast';
    if (this.floorOverlays.halo) (this.floorOverlays.halo.material as THREE.Material).opacity = high ? 0.78 : 1.0;
    if (this.floorOverlays.coast) (this.floorOverlays.coast.material as THREE.Material).opacity = high ? 0.76 : 1.0;
    const shadowSize = high ? 2048 : 1024;
    if (this.keyLight.shadow.mapSize.x !== shadowSize) {
      this.keyLight.shadow.mapSize.set(shadowSize, shadowSize);
      this.keyLight.shadow.map?.dispose();
      this.keyLight.shadow.map = null;
    }
  }

  setTheme(theme: SceneThemeId, immediate = false) {
    if (theme === this.currentTheme && this.transT < 0) return;
    if (immediate) {
      this.transT = -1;
      this.currentTheme = theme;
      for (const k of Object.keys(this.groups) as SceneThemeId[]) this.groups[k].visible = k === theme;
      this.scene.environment = this.envMaps[theme];
      this.applyLightingImmediate(theme);
      return;
    }
    this.transFromTheme = this.currentTheme;
    this.transToTheme = theme;
    this.currentTheme = theme;
    this.transT = 0;
    this.transDur = 1.6;
    this.swapped = false;
    this.fromExposure = this.renderer.toneMappingExposure;
    this.toExposure = LIGHTING[theme].exposure;
  }

  private applyLightingImmediate(theme: SceneThemeId) {
    const L = LIGHTING[theme];
    this.scene.background = new THREE.Color(L.bg);
    this.scene.fog = new THREE.Fog(L.fog, 28, 68);
    this.renderer.toneMappingExposure = L.exposure;
    this.keyLight.color.set(L.keyColor); this.keyLight.intensity = L.keyIntensity; this.keyLight.position.set(...L.keyPos);
    this.hemiLight.color.set(L.hemiSky); this.hemiLight.groundColor.set(L.hemiGround); this.hemiLight.intensity = L.hemiIntensity;
    this.rimLight.color.set(L.rimColor); this.rimLight.intensity = L.rimIntensity;
    this.fillLight.color.set(L.fillColor); this.fillLight.intensity = L.fillIntensity;
    for (const m of this.ringMeshes) (m.material as THREE.MeshBasicMaterial).color.copy(L.ringGlow);
    this.scene.environment = this.envMaps[theme];
    this.scene.environmentIntensity = L.envIntensity;
    this.applyQuality(this.qualityLevel);
  }

  get targetHeadlightBase() { return LIGHTING[this.currentTheme].headlightBase; }

  update(dt: number, elapsed: number) {
    if (this.oceanMesh && this.oceanMesh.parent?.visible) {
      const mat = this.oceanMesh.material as THREE.MeshStandardMaterial;
      mat.roughness = 0.22 + Math.sin(elapsed * 0.8) * 0.03;
    }
    if (this.transT >= 0) {
      this.transT += dt;
      const p = Math.min(1, this.transT / this.transDur);
      const ease = p < 0.5 ? 2 * p * p : 1 - Math.pow(-2 * p + 2, 2) / 2;
      // Midpoint mist swap: car distance (~7-10m) remains < fog near (11.5m) so car never fogged
      const bell = Math.sin(p * Math.PI);
      const fog = this.scene.fog as THREE.Fog;
      if (fog) { fog.near = THREE.MathUtils.lerp(28, 11.5, bell); fog.far = THREE.MathUtils.lerp(68, 24, bell); }
      if (p >= 0.5 && !this.swapped) {
        this.swapped = true;
        for (const k of Object.keys(this.groups) as SceneThemeId[]) this.groups[k].visible = k === this.transToTheme;
        this.scene.environment = this.envMaps[this.transToTheme];
        this.scene.background = new THREE.Color(LIGHTING[this.transToTheme].bg);
        fog.color.set(LIGHTING[this.transToTheme].fog);
        this.onThemeMid?.(this.transToTheme);
      }
      const fromL = LIGHTING[this.transFromTheme], toL = LIGHTING[this.transToTheme];
      this.keyLight.color.set(fromL.keyColor).lerp(new THREE.Color(toL.keyColor), ease);
      this.keyLight.intensity = THREE.MathUtils.lerp(fromL.keyIntensity, toL.keyIntensity, ease);
      this.hemiLight.intensity = THREE.MathUtils.lerp(fromL.hemiIntensity, toL.hemiIntensity, ease);
      this.rimLight.intensity = THREE.MathUtils.lerp(fromL.rimIntensity, toL.rimIntensity, ease);
      this.fillLight.intensity = THREE.MathUtils.lerp(fromL.fillIntensity, toL.fillIntensity, ease);
      this.renderer.toneMappingExposure = THREE.MathUtils.lerp(this.fromExposure, this.toExposure, ease);
      if (this.reflectors.halo) this.reflectors.halo.visible = false;
      if (this.reflectors.coast) this.reflectors.coast.visible = false;
      if (p >= 1) {
        this.transT = -1;
        if (fog) { fog.near = 28; fog.far = 68; }
        this.applyLightingImmediate(this.transToTheme);
      }
    }
  }
}
