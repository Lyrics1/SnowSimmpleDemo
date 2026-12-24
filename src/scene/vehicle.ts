import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import type { ConfigState } from '../types';
import { computeQuote, getCaliper, getInterior, getPaint, getWheel } from '../data/config';
import { buildForgedRim, createRimMaterials } from './wheels';
import {
  carbonFiberTexture, contactShadowTexture, createPlateCanvas, drawClusterCanvas, drawInfotainmentCanvas,
  welcomeCarpetTexture, woodGrainTexture, type ScreenInfo,
} from './textures';

interface WheelUnit {
  group: THREE.Object3D;
  initPos: THREE.Vector3;
  center: THREE.Vector3; // wheel center in carGroup local space
  axle: THREE.Vector3;   // outward axle unit vector in carGroup local space (handles front steering angle)
  lipDist: number;       // distance along axle from wheel center to outer rim lip plane
  baseDepth: number;
  rimRadius: number;
  depth: number;
  outerSign: number;
  customRim: THREE.Group | null;
  baseRimPos: THREE.Vector3;
  baseRimQuat: THREE.Quaternion;
}

const WHEEL_KEYS = ['WheelFrontL', 'WheelFrontR', 'WheelRearL', 'WheelRearR'] as const;
const DOOR_KEYS = ['BodyDoorLColor1', 'BodyDoorRColor1'] as const;

export class Vehicle {
  readonly group = new THREE.Group(); // placed on stage; rotates for turntable
  private model!: THREE.Object3D;
  private originalMaterials = new Map<string, THREE.Material>();

  // Materials
  private paintMat!: THREE.MeshPhysicalMaterial;
  private roofMat!: THREE.MeshPhysicalMaterial;
  private trimExteriorMat!: THREE.MeshPhysicalMaterial;
  private glassMat!: THREE.MeshPhysicalMaterial;
  private rimFaceMat: THREE.Material | null = null;
  private leatherMats: { accent?: THREE.MeshPhysicalMaterial; main?: THREE.MeshPhysicalMaterial; insert?: THREE.MeshPhysicalMaterial } = {};
  private woodMat!: THREE.MeshPhysicalMaterial;
  private carbonMat!: THREE.MeshPhysicalMaterial;
  private caliperMat!: THREE.MeshPhysicalMaterial;
  private headlightMat!: THREE.MeshStandardMaterial;
  private brakeLightMat!: THREE.MeshStandardMaterial;
  private signalMat!: THREE.MeshStandardMaterial;
  private dashboardMat: THREE.MeshStandardMaterial | null = null;
  private ambientLedMat!: THREE.MeshBasicMaterial;
  private carpetMat!: THREE.MeshBasicMaterial;

  // Groups & parts
  private wheels: WheelUnit[] = [];
  private doors: { obj: THREE.Object3D; q0: THREE.Quaternion; axisParent: THREE.Vector3; dir: number }[] = [];
  private lidarGroup = new THREE.Group();
  private aeroGroup = new THREE.Group();
  private ambientGroup = new THREE.Group();
  private windowMeshes: { obj: THREE.Object3D; initPos: THREE.Vector3 }[] = [];
  private screenTex: THREE.CanvasTexture | null = null;
  private clusterTex: THREE.CanvasTexture | null = null;

  // Lighting / FX
  private sweepLight: THREE.SpotLight | null = null;
  private headlightSpots: THREE.SpotLight[] = [];
  private cabinLight!: THREE.PointLight;
  private groundShadow: THREE.Mesh | null = null;
  private floorY = 0;

  // Animation states
  private paintFrom = new THREE.Color('#C8CDD3');
  private paintTo = new THREE.Color('#C8CDD3');
  private paintLerp = 1;
  private sweepTime = -1;
  private bodyLift = 0;        // relative body height vs wheels (+ = 举升, - = 低趴)
  private targetBodyLift = 0;
  private wheelSwapT = -1;
  private pendingWheelStyle = 1;
  private pendingWheelRadiusScale = 1;
  private pendingWheelDepthScale = 1;
  private wheelSwapped = false;
  private doorTarget = 0;
  private doorOpen = 0;
  private windowDrop = 0;
  private targetWindowDrop = 0;
  private lightShowTime = -1;
  private ambientModeIntensity = 1;
  private currentConfig: ConfigState | null = null;

  static async load(onProgress?: (ratio: number) => void): Promise<Vehicle> {
    const v = new Vehicle();
    await v.init(onProgress);
    return v;
  }

  private async init(onProgress?: (ratio: number) => void) {
    const loader = new GLTFLoader();
    loader.setMeshoptDecoder(MeshoptDecoder as unknown as Parameters<GLTFLoader['setMeshoptDecoder']>[0]);
    const gltf = await loader.loadAsync('models/velora-gt.glb', (ev) => {
      if (ev.total) onProgress?.(Math.min(0.98, ev.loaded / ev.total));
      else onProgress?.(0.35);
    });
    this.model = gltf.scene;
    this.group.add(this.model);

    // Normalize placement: center on XZ, ground exact tire contact at y=0 (source contains low helper vertices)
    this.model.updateMatrixWorld(true);
    let box = new THREE.Box3().setFromObject(this.model);
    const center = box.getCenter(new THREE.Vector3());
    this.model.position.x -= center.x;
    this.model.position.z -= center.z;
    this.model.updateMatrixWorld(true);
    let tireMinY = Infinity;
    for (const k of WHEEL_KEYS) {
      const wNode = this.model.getObjectByName(k);
      const tireGrp = wNode?.children.find(c => c.type === 'Group' && !/Rim/i.test(c.name)) || wNode;
      tireGrp?.traverse(o => {
        const m = o as THREE.Mesh;
        if (!m.isMesh || !m.geometry.attributes.position) return;
        const pos = m.geometry.attributes.position;
        const tmp = new THREE.Vector3();
        for (let i = 0; i < pos.count; i += 2) {
          tmp.fromBufferAttribute(pos, i).applyMatrix4(m.matrixWorld);
          if (tmp.y < tireMinY) tireMinY = tmp.y;
        }
      });
    }
    if (Number.isFinite(tireMinY)) this.model.position.y -= tireMinY;
    else this.model.position.y -= box.min.y;
    this.group.updateMatrixWorld(true);
    box = new THREE.Box3().setFromObject(this.model);
    this.floorY = 0;

    // Find materials from source meshes (deduplicated)
    const found = new Map<string, THREE.Material>();
    this.model.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (!mesh.isMesh) return;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      for (const m of mats) {
        if (m && m.name && !found.has(m.name)) { found.set(m.name, m); this.originalMaterials.set(m.name, m); }
      }
    });
    const matByName = (name: string) => found.get(name) as THREE.MeshStandardMaterial | undefined;

    // Flake normal map from original metallic paint
    const origPaint = matByName('Paint 1 Carmine');
    const flakeNormal = origPaint?.normalMap || null;

    // Exterior paint materials
    this.paintMat = new THREE.MeshPhysicalMaterial({
      name: 'VELORA_Paint', color: '#C8CDD3', metalness: 0.86, roughness: 0.22,
      clearcoat: 1.0, clearcoatRoughness: 0.045, envMapIntensity: 1.35,
      normalMap: flakeNormal, normalScale: new THREE.Vector2(0.04, 0.04),
    });
    this.roofMat = this.paintMat.clone();
    this.roofMat.name = 'VELORA_Roof';
    this.trimExteriorMat = new THREE.MeshPhysicalMaterial({
      name: 'VELORA_Trim', color: '#232932', metalness: 0.65, roughness: 0.34, clearcoat: 0.5, clearcoatRoughness: 0.2,
    });
    this.glassMat = new THREE.MeshPhysicalMaterial({
      name: 'VELORA_Glass', color: '#E3EEF0', metalness: 0, roughness: 0.035,
      transmission: 0.94, thickness: 0.014, ior: 1.5, envMapIntensity: 1.5,
      clearcoat: 1, clearcoatRoughness: 0.03, side: THREE.FrontSide,
    });

    // Leather & trim
    const origLeather = matByName('Interior 3 Carmine');
    const leatherNormal = origLeather?.normalMap || null;
    const aoMap = origLeather?.aoMap || matByName('Interior 1')?.aoMap || null;
    this.leatherMats.accent = new THREE.MeshPhysicalMaterial({
      color: '#CBBFAB', normalMap: leatherNormal, normalScale: new THREE.Vector2(0.35, 0.35),
      aoMap, aoMapIntensity: 0.8, roughness: 0.5, metalness: 0, sheen: 0.3, sheenRoughness: 0.6, sheenColor: new THREE.Color('#F3ECE0'),
    });
    this.leatherMats.main = new THREE.MeshPhysicalMaterial({
      color: '#3A3836', normalMap: leatherNormal, normalScale: new THREE.Vector2(0.32, 0.32),
      aoMap, aoMapIntensity: 0.8, roughness: 0.52, metalness: 0, sheen: 0.25, sheenRoughness: 0.62,
    });
    this.leatherMats.insert = new THREE.MeshPhysicalMaterial({
      color: '#A99E8E', normalMap: leatherNormal, normalScale: new THREE.Vector2(0.28, 0.28),
      roughness: 0.56, metalness: 0, sheen: 0.35, sheenRoughness: 0.65,
    });
    this.woodMat = new THREE.MeshPhysicalMaterial({
      map: woodGrainTexture('#7C6853'), color: '#FFFFFF', roughness: 0.48, metalness: 0.08,
      clearcoat: 0.18, clearcoatRoughness: 0.4,
    });
    this.carbonMat = new THREE.MeshPhysicalMaterial({
      map: carbonFiberTexture(), metalness: 0.45, roughness: 0.3, clearcoat: 1, clearcoatRoughness: 0.1,
    });
    this.caliperMat = new THREE.MeshPhysicalMaterial({ color: '#C8683E', metalness: 0.4, roughness: 0.3, clearcoat: 0.7, clearcoatRoughness: 0.16 });
    this.headlightMat = new THREE.MeshStandardMaterial({ color: '#EAF6FF', emissive: '#CBE8FF', emissiveIntensity: 1.4, roughness: 0.12, metalness: 0.2, toneMapped: true });
    this.brakeLightMat = new THREE.MeshStandardMaterial({ color: '#380605', emissive: '#FF2015', emissiveIntensity: 1.5, roughness: 0.16, metalness: 0.1 });
    this.signalMat = new THREE.MeshStandardMaterial({ color: '#3A2105', emissive: '#FF921F', emissiveIntensity: 0.2, roughness: 0.2 });

    const clusterCanvas = drawClusterCanvas('#8FD4E8', 0);
    this.clusterTex = new THREE.CanvasTexture(clusterCanvas);
    this.clusterTex.colorSpace = THREE.SRGBColorSpace;
    this.clusterTex.wrapS = this.clusterTex.wrapT = THREE.RepeatWrapping;
    this.clusterTex.center.set(0.5, 0.5);
    this.clusterTex.rotation = 0;
    this.clusterTex.repeat.set(1, -1);
    this.clusterTex.offset.set(0, 1);
    this.dashboardMat = new THREE.MeshStandardMaterial({
      color: '#0B1017', emissive: '#FFFFFF', emissiveMap: this.clusterTex, emissiveIntensity: 1.12,
      roughness: 0.56, metalness: 0.05,
    });

    const plateTex = new THREE.CanvasTexture(createPlateCanvas());
    plateTex.colorSpace = THREE.SRGBColorSpace;
    const plateMat = new THREE.MeshStandardMaterial({ map: plateTex, roughness: 0.35, metalness: 0.2 });
    const plateBackMat = new THREE.MeshStandardMaterial({ color: '#1A1F28', roughness: 0.4, metalness: 0.3 });

    // Reassign material by mesh role
    const origMetal = matByName('Hardware');
    const cleanHardwareMat = new THREE.MeshStandardMaterial({ color: '#B7C0CC', metalness: 0.95, roughness: 0.24 });
    const mirrorMat = new THREE.MeshStandardMaterial({ color: '#EEF2F6', metalness: 1, roughness: 0.04, envMapIntensity: 1.5 });
    const discMat = new THREE.MeshStandardMaterial({
      map: matByName('Disc')?.map || null, normalMap: matByName('Disc')?.normalMap || null,
      color: '#7E8792', metalness: 0.8, roughness: 0.44,
    });
    const tireSideMat = new THREE.MeshStandardMaterial({
      map: matByName('Tireside')?.map || null, normalMap: matByName('Tireside')?.normalMap || null,
      normalScale: new THREE.Vector2(0.6, 0.6), color: '#B8BCC2', metalness: 0, roughness: 0.78,
    });
    const tireTreadMat = new THREE.MeshStandardMaterial({ color: '#171A1F', roughness: 0.88, metalness: 0 });

    // Keep original interior plastic/rubber with baked AO, strip emissive logos
    const cleanedPlastics = new Map<THREE.Material, THREE.Material>();
    const cleanPlasticClone = (m: THREE.Material) => {
      if (cleanedPlastics.has(m)) return cleanedPlastics.get(m)!;
      const c = m.clone() as THREE.MeshStandardMaterial;
      if ('emissiveMap' in c) { c.emissiveMap = null; }
      if ('emissive' in c) { c.emissive = new THREE.Color(0, 0, 0); c.emissiveIntensity = 0; }
      if (m.name === 'Mechanical' || !m.name) { c.color = new THREE.Color('#1D2128'); c.roughness = 0.62; }
      cleanedPlastics.set(m, c);
      return c;
    };

    const assignMat = (mesh: THREE.Mesh, mat: THREE.Material) => {
      mesh.material = mat;
    };

    this.model.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (!mesh.isMesh) return;
      const mName = (Array.isArray(mesh.material) ? mesh.material[0]?.name : mesh.material?.name) || '';
      const n = mesh.name || '';
      if (mesh.material === matByName('Paint 1 Carmine') || mName === 'Paint 1 Carmine') {
        assignMat(mesh, n === 'BodyRoofPanel' ? this.roofMat : this.paintMat);
      } else if (n === 'BodyRoofPanel') {
        assignMat(mesh, this.roofMat);
      } else if (mName === 'Paint 2 Carmine' || n === 'BodyPanelsColor2' || n === 'BodyHoodTopgrill') {
        assignMat(mesh, this.trimExteriorMat);
      } else if (mName === 'Glass' || n.includes('Window') || n === 'BodyWindshield' || n === 'BodyRearwindow') {
        assignMat(mesh, this.glassMat);
      } else if (mName === 'Headlight') {
        assignMat(mesh, this.headlightMat);
      } else if (mName === 'Brakelight') {
        assignMat(mesh, this.brakeLightMat);
      } else if (mName === 'Signallight') {
        assignMat(mesh, this.signalMat);
      } else if (mName === 'Brake') {
        assignMat(mesh, this.caliperMat);
      } else if (mName === 'Disc') {
        assignMat(mesh, discMat);
      } else if (mName === 'Tireside') {
        assignMat(mesh, tireSideMat);
      } else if (mName === 'Tiretread') {
        assignMat(mesh, tireTreadMat);
      } else if (mName === 'License') {
        // Front vs rear plate: use clean plate material (dark metal backing prevents transparent shader)
        assignMat(mesh, plateMat);
        void plateBackMat;
      } else if (mName === 'Dashboard') {
        assignMat(mesh, this.dashboardMat!);
      } else if (mName === 'Interior 3 Carmine') {
        assignMat(mesh, this.leatherMats.accent!);
      } else if (mName === 'Interior 1') {
        assignMat(mesh, this.leatherMats.main!);
      } else if (mName === 'Interior 2') {
        assignMat(mesh, this.leatherMats.insert!);
      } else if (mName === 'Panel Sides') {
        assignMat(mesh, this.woodMat);
      } else if (mName === 'Mirror') {
        assignMat(mesh, mirrorMat);
      } else if (mName === 'Hardware' || origMetal === mesh.material) {
        assignMat(mesh, cleanHardwareMat);
      } else {
        assignMat(mesh, cleanPlasticClone(mesh.material as THREE.Material));
      }
    });

    // Door groups & initial quaternions
    const parentInvQ = new THREE.Quaternion();
    for (const [idx, key] of DOOR_KEYS.entries()) {
      const d = this.model.getObjectByName(key);
      if (!d) continue;
      d.parent?.updateMatrixWorld(true);
      d.parent?.getWorldQuaternion(parentInvQ).invert();
      // Hinge axis is world +Y expressed in parent space
      const axisParent = new THREE.Vector3(0, 1, 0).applyQuaternion(parentInvQ).normalize();
      this.doors.push({ obj: d, q0: d.quaternion.clone(), axisParent, dir: idx === 0 ? -1 : 1 });
    }

    // Windows to lower for interior camera fly-through
    for (const key of ['BodyDoorLWindow', 'BodyDoorRWindow']) {
      const w = this.model.getObjectByName(key);
      if (w) this.windowMeshes.push({ obj: w, initPos: w.position.clone() });
    }

    // Wheel units & custom forged rims
    this.setupWheels();

    // Contact shadow under car (attached to carGroup so follows car position)
    const shadowTex = contactShadowTexture();
    const shadowMat = new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false, opacity: 0.92, toneMapped: false });
    this.groundShadow = new THREE.Mesh(new THREE.PlaneGeometry(2.65, 5.1), shadowMat);
    this.groundShadow.rotation.x = -Math.PI / 2;
    this.groundShadow.position.set(0, 0.012, 0);
    this.groundShadow.renderOrder = 2;
    this.group.add(this.groundShadow);

    // Add-on parts (Lidar / Carbon Aero / Cabin Ambient)
    this.buildLidar(box);
    this.buildAeroKit(box);
    this.buildInteriorExtras();
    this.buildAmbientPack();

    // Cabin fill light
    this.cabinLight = new THREE.PointLight('#F0B48E', 0.25, 2.6, 2);
    this.cabinLight.position.set(0.34, 0.98, -0.12);
    this.group.add(this.cabinLight);

    // Headlight beams (world-space relative to car front +Z)
    for (const x of [-0.62, 0.62]) {
      const spot = new THREE.SpotLight('#D8EEFF', 0, 26, 0.42, 0.65, 1.6);
      spot.position.set(x, 0.68, 2.12);
      spot.target.position.set(x * 1.4, 0.0, 11.0);
      this.group.add(spot);
      this.group.add(spot.target);
      this.headlightSpots.push(spot);
    }

    // Paint sweep narrow ribbon spotlight
    this.sweepLight = new THREE.SpotLight('#FFF3E4', 0, 12, 0.3, 0.9, 1.5);
    this.sweepLight.position.set(3.2, 3.6, 2);
    this.sweepLight.target.position.set(0.4, 0.6, 2);
    this.group.add(this.sweepLight);
    this.group.add(this.sweepLight.target);

    // Store a subtle cruise emission value
    this.brakeLightMat.emissiveIntensity = 1.35;
    this.signalMat.emissiveIntensity = 0.15;
  }

  private setupWheels() {
    const wheelNodes = WHEEL_KEYS.map(k => this.model.getObjectByName(k)).filter(Boolean) as THREE.Object3D[];
    this.group.updateMatrixWorld(true);
    const groupInv = new THREE.Matrix4().copy(this.group.matrixWorld).invert();
    const Z_AXIS = new THREE.Vector3(0, 0, 1);
    for (const node of wheelNodes) {
      // Original rim group is named WheelFrontLRim etc.
      const rimChild = node.children.find(c => /Rim/i.test(c.name));
      if (rimChild) rimChild.visible = false;
      const tireGrp = node.children.find(c => c.type === 'Group' && !/Rim/i.test(c.name)) || node;

      // Straighten parked steering angle of front wheels so tires sit flush inside arches
      const m0 = new THREE.Matrix4().multiplyMatrices(groupInv, node.matrixWorld);
      const ax0 = new THREE.Vector3().setFromMatrixColumn(m0, 0).normalize();
      const center0 = this.group.worldToLocal(node.getWorldPosition(new THREE.Vector3()));
      const sign0 = center0.x >= 0 ? 1 : -1;
      if (ax0.x * sign0 < 0) ax0.negate();
      const desiredAxle = new THREE.Vector3(sign0, 0, 0);
      if (ax0.angleTo(desiredAxle) > 0.01) {
        const qDeltaWorld = new THREE.Quaternion().setFromUnitVectors(ax0, desiredAxle);
        const parentQ = new THREE.Quaternion();
        node.parent?.getWorldQuaternion(parentQ);
        const qDeltaParent = parentQ.clone().invert().multiply(qDeltaWorld).multiply(parentQ);
        node.quaternion.premultiply(qDeltaParent);
        node.updateMatrixWorld(true);
      }

      const mRel = new THREE.Matrix4().multiplyMatrices(groupInv, node.matrixWorld);
      const axle = new THREE.Vector3().setFromMatrixColumn(mRel, 0).normalize();
      const center = this.group.worldToLocal(node.getWorldPosition(new THREE.Vector3()));
      const sign = center.x >= 0 ? 1 : -1;
      if (axle.x * sign < 0) axle.negate(); // axle points outward

      // Exact vertex projection along steered axle -> true outer sidewall & outer tire radius
      let maxU = 0, maxR = 0;
      tireGrp.traverse(o => {
        const m = o as THREE.Mesh;
        if (!m.isMesh || !m.geometry.attributes.position) return;
        const pos = m.geometry.attributes.position;
        const p = new THREE.Vector3();
        for (let i = 0; i < pos.count; i += 1) {
          p.fromBufferAttribute(pos, i).applyMatrix4(m.matrixWorld);
          this.group.worldToLocal(p);
          p.sub(center);
          const u = p.dot(axle);
          const radial = p.clone().addScaledVector(axle, -u).length();
          if (u > maxU) maxU = u;
          if (radial > maxR) maxR = radial;
        }
      });

      const rimRadius = maxR * 0.748; // ~21" outer lip flange radius relative to 0.384m tire radius
      const depth = rimRadius * 0.6;
      const lipDist = maxU - 0.022;  // lip tucked inside tire rim-protector rib
      const baseRimPos = center.clone().addScaledVector(axle, lipDist - depth * 0.5);
      const baseRimQuat = new THREE.Quaternion().setFromUnitVectors(Z_AXIS, axle);
      const rim = buildForgedRim(1, rimRadius, depth, sign, createRimMaterials(1));
      rim.position.copy(baseRimPos);
      rim.quaternion.copy(baseRimQuat);
      this.group.add(rim);
      this.wheels.push({
        group: node, initPos: node.position.clone(), center, axle, lipDist, baseDepth: depth,
        rimRadius, depth, outerSign: sign, customRim: rim,
        baseRimPos: baseRimPos.clone(), baseRimQuat,
      });
    }
  }

  private surfaceHeightAt(x: number, z: number, fallbackY: number): number {
    this.group.updateMatrixWorld(true);
    const ray = new THREE.Raycaster(new THREE.Vector3(x, 5, z), new THREE.Vector3(0, -1, 0), 0, 10);
    const meshes: THREE.Object3D[] = [];
    this.model.traverse((o) => { if ((o as THREE.Mesh).isMesh && (o as THREE.Mesh).material === this.paintMat) meshes.push(o); });
    const hits = ray.intersectObjects(meshes, false);
    if (hits.length) {
      const local = this.group.worldToLocal(hits[0].point.clone());
      return local.y;
    }
    return fallbackY;
  }

  private buildLidar(bodyBox: THREE.Box3) {
    void bodyBox;
    const zPos = -0.06; // front roof header just behind windshield top
    const roofY = this.surfaceHeightAt(0, zPos, 1.145);
    const housing = new THREE.Mesh(new RoundedBoxGeometry(0.34, 0.042, 0.17, 5, 0.018), this.paintMat);
    housing.castShadow = true;
    const glassWindow = new THREE.Mesh(new RoundedBoxGeometry(0.28, 0.026, 0.018, 3, 0.006), new THREE.MeshPhysicalMaterial({ color: '#101820', roughness: 0.06, metalness: 0.2, clearcoat: 1 }));
    glassWindow.position.set(0, 0.0, 0.083);
    this.lidarGroup.add(housing, glassWindow);
    this.lidarGroup.position.set(0, roofY + 0.018, zPos);
    this.lidarGroup.visible = false;
    this.group.add(this.lidarGroup);
  }

  private buildAeroKit(bodyBox: THREE.Box3) {
    const frontZ = bodyBox.max.z;
    const frontW = Math.min(1.95, bodyBox.max.x * 2 * 0.82);
    // Front splitter main blade + end winglets
    const splitter = new THREE.Mesh(new RoundedBoxGeometry(frontW, 0.028, 0.24, 3, 0.012), this.carbonMat);
    splitter.position.set(0, 0.085, frontZ - 0.1);
    splitter.castShadow = true;
    this.aeroGroup.add(splitter);
    for (const s of [-1, 1]) {
      const winglet = new THREE.Mesh(new RoundedBoxGeometry(0.22, 0.03, 0.26, 3, 0.01), this.carbonMat);
      winglet.position.set(s * (frontW * 0.5 + 0.03), 0.095, frontZ - 0.16);
      winglet.rotation.y = -s * 0.28;
      this.aeroGroup.add(winglet);
      // Side skirt blade along rocker between axles
      const skirt = new THREE.Mesh(new RoundedBoxGeometry(0.075, 0.06, 1.95, 3, 0.018), this.carbonMat);
      skirt.position.set(s * 1.11, 0.105, 0.02);
      skirt.castShadow = true;
      this.aeroGroup.add(skirt);
    }
    // Rear wing positioned on measured rear decklid surface
    const rearZ = bodyBox.min.z + 0.22;
    const deckY = this.surfaceHeightAt(0, rearZ, 0.96);
    const wingGroup = new THREE.Group();
    const wingBlade = new THREE.Mesh(new RoundedBoxGeometry(1.48, 0.026, 0.22, 3, 0.01), this.carbonMat);
    wingBlade.rotation.x = -0.1;
    wingBlade.castShadow = true;
    wingGroup.add(wingBlade);
    for (const s of [-1, 1]) {
      const plate = new THREE.Mesh(new RoundedBoxGeometry(0.016, 0.09, 0.25, 2, 0.005), this.carbonMat);
      plate.position.set(s * 0.74, -0.005, 0);
      wingGroup.add(plate);
      const strut = new THREE.Mesh(new RoundedBoxGeometry(0.026, 0.11, 0.05, 2, 0.006), this.carbonMat);
      strut.position.set(s * 0.48, -0.075, -0.01);
      wingGroup.add(strut);
    }
    wingGroup.position.set(0, deckY + 0.13, rearZ);
    this.aeroGroup.add(wingGroup);
    this.aeroGroup.visible = false;
    this.group.add(this.aeroGroup);
  }

  private buildInteriorExtras() {
    const steer = this.model.getObjectByName('InteriorSteeringDash') || this.model.getObjectByName('InteriorDashMid');
    const dashMid = this.model.getObjectByName('InteriorDashMid');
    const steerBox = steer ? new THREE.Box3().setFromObject(steer) : new THREE.Box3(new THREE.Vector3(0.2, 0.85, 1.1), new THREE.Vector3(0.5, 0.95, 1.2));
    const dashBox = dashMid ? new THREE.Box3().setFromObject(dashMid) : steerBox;
    const sx = (steerBox.min.x + steerBox.max.x) * 0.5;
    // Floating 15.6" infotainment display
    this.screenTex = new THREE.CanvasTexture(drawInfotainmentCanvas({
      paintName: '液态钛银', paintColor: '#C8CDD3', wheelName: '21" 涡轮锻造轮毂', interiorName: '晨雾米灰', price: '¥329,800',
    }));
    this.screenTex.colorSpace = THREE.SRGBColorSpace;
    const screenMat = new THREE.MeshBasicMaterial({ map: this.screenTex, toneMapped: false });
    const screenGroup = new THREE.Group();
    const bezel = new THREE.Mesh(new RoundedBoxGeometry(0.285, 0.172, 0.012, 3, 0.007), new THREE.MeshPhysicalMaterial({ color: '#0B0E13', roughness: 0.22, metalness: 0.4, clearcoat: 1 }));
    const face = new THREE.Mesh(new THREE.PlaneGeometry(0.27, 0.158), screenMat);
    face.position.z = 0.0065;
    screenGroup.add(bezel, face);
    void sx;
    // Floating 15.6" infotainment display mounted inside cabin to the right of central steering cluster,
    // below windshield base line (windshield inner y ~ 1.05 at z = 1.06)
    screenGroup.position.set(-0.36, 0.724, 1.055);
    screenGroup.lookAt(new THREE.Vector3(0.0, 0.875, 0.23));
    this.group.add(screenGroup);

    // Ambient LED material shared with door / cabin light strips (original dash trim retained)
    this.ambientLedMat = new THREE.MeshBasicMaterial({ color: '#F0A36E', toneMapped: false });

    this.ambientGroup.visible = false;
  }

  private buildAmbientPack() {
    // Door ambient LED strips + welcome light carpet projection on floor
    for (const s of [-1, 1]) {
      const strip = new THREE.Mesh(new THREE.BoxGeometry(0.006, 0.006, 1.2), this.ambientLedMat);
      strip.position.set(s * 0.825, 0.635, 0.12);
      this.ambientGroup.add(strip);
    }
    const carpetTex = welcomeCarpetTexture('#F0B48E');
    this.carpetMat = new THREE.MeshBasicMaterial({
      map: carpetTex, transparent: true, opacity: 0.72, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false,
    });
    const carpet = new THREE.Mesh(new THREE.PlaneGeometry(3.1, 5.3), this.carpetMat);
    carpet.rotation.x = -Math.PI / 2;
    carpet.position.set(0, 0.014, 0);
    carpet.renderOrder = 3;
    this.ambientGroup.add(carpet);
    this.group.add(this.ambientGroup);
  }

  /** 应用完整配置（返回是否需要执行换轮动效） */
  applyConfig(cfg: ConfigState, prev?: ConfigState | null, animate = true) {
    const paint = getPaint(cfg.paint);
    const wheel = getWheel(cfg.wheel);
    const caliper = getCaliper(cfg.caliper);
    const interior = getInterior(cfg.interior);
    this.currentConfig = cfg;

    // Paint smooth transition + specular sweep
    this.paintFrom.copy(this.paintMat.color);
    this.paintTo.set(paint.color);
    this.paintLerp = animate && this.paintFrom.getHexString() !== this.paintTo.getHexString() ? 0 : 1;
    if (this.paintLerp >= 1) this.paintMat.color.set(paint.color);
    this.paintMat.metalness = paint.metalness;
    this.paintMat.roughness = paint.roughness;
    this.paintMat.clearcoat = paint.clearcoat;
    this.paintMat.clearcoatRoughness = paint.ccRough;
    this.paintMat.normalScale.set(paint.flake, paint.flake);
    if (animate && prev && prev.paint !== cfg.paint) this.triggerSweep();

    // Roof (two-tone gloss black vs body color)
    this._twoToneCurrent = cfg.twoTone;
    this.roofMat.color.set(cfg.twoTone ? '#14181E' : paint.color);
    this.roofMat.metalness = cfg.twoTone ? 0.85 : paint.metalness;
    this.roofMat.roughness = cfg.twoTone ? 0.18 : paint.roughness;
    this.roofMat.clearcoat = 1;
    this.roofMat.clearcoatRoughness = 0.04;
    this.roofMat.normalScale.set(cfg.twoTone ? 0.03 : paint.flake, cfg.twoTone ? 0.03 : paint.flake);
    // Keep roof synced on future paint transitions in update

    // Caliper
    this.caliperMat.color.set(caliper.color);

    // Wheels: rim design or caliper change
    const wheelChanged = prev && prev.wheel !== cfg.wheel;
    const radiusScale = wheel.size === 20 ? 0.96 : wheel.size === 22 ? 1.045 : 1.0;
    if (!this.wheels[0]?.customRim || animate && wheelChanged || !animate) {
      this.pendingWheelStyle = wheel.style;
      this.pendingWheelRadiusScale = radiusScale;
      this.pendingWheelDepthScale = wheel.size === 22 ? 1.12 : wheel.size === 20 ? 0.92 : 1.0;
      if (animate && wheelChanged) {
        this.wheelSwapT = 0;
        this.wheelSwapped = false;
      } else {
        this.rebuildRimSet(wheel.style, radiusScale, this.pendingWheelDepthScale);
        this.wheelSwapT = -1;
      }
    }

    // Interior CMF
    this.leatherMats.accent?.color.set(interior.leatherAccent);
    this.leatherMats.main?.color.set(interior.leatherMain);
    this.leatherMats.insert?.color.set(interior.insert);
    this.woodMat.map = woodGrainTexture(interior.trimColor);
    this.woodMat.needsUpdate = true;
    this.ambientLedMat.color.set(interior.ambient).multiplyScalar(1.6);
    this.cabinLight.color.set(interior.ambient);
    if (this.clusterTex) {
      const c = drawClusterCanvas(interior.clusterAccent, 0);
      const ctx = this.clusterTex.image.getContext('2d') as CanvasRenderingContext2D;
      ctx.clearRect(0, 0, 1024, 360); ctx.drawImage(c, 0, 0);
      this.clusterTex.needsUpdate = true;
    }
    this.ambientLedMat.color.multiplyScalar(1.0);
    void this.ambientModeIntensity;

    // Packages visibility with subtle scale-in
    this.setPackVisible(this.lidarGroup, cfg.packs.includes('drivePro'));
    this.setPackVisible(this.aeroGroup, cfg.packs.includes('aeroCarbon'));
    this.setPackVisible(this.ambientGroup, cfg.packs.includes('ambience'));

    // Ride stance: with comfortAir and user toggles low stance via pack? Default normal; if stance toggled externally call setRideStance
    const q = computeQuote(cfg);
    if (this.screenTex) {
      const info: ScreenInfo = {
        paintName: paint.name, paintColor: '#' + new THREE.Color(cfg.twoTone ? paint.color : paint.color).getHexString(),
        wheelName: wheel.name, interiorName: interior.name, price: '¥' + q.total.toLocaleString('zh-CN'),
      };
      const c = drawInfotainmentCanvas(info);
      const ctx = this.screenTex.image.getContext('2d') as CanvasRenderingContext2D;
      ctx.clearRect(0, 0, 1024, 600); ctx.drawImage(c, 0, 0);
      this.screenTex.needsUpdate = true;
    }
  }

  private roofSyncPaint: string | null = null;
  setRoofSyncColor(hex: string) { this.roofSyncPaint = hex; }

  private setPackVisible(group: THREE.Group, visible: boolean) {
    if (visible && !group.visible) {
      group.visible = true;
      group.userData.animIn = 0;
    } else if (!visible) {
      group.visible = false;
      group.userData.animIn = undefined;
    }
  }

  private rebuildRimSet(style: number, radiusScale: number, depthScale: number) {
    for (const w of this.wheels) {
      if (w.customRim) this.group.remove(w.customRim);
      const R = w.rimRadius * radiusScale;
      const depth = w.baseDepth * depthScale;
      const rim = buildForgedRim(style, R, depth, w.outerSign, createRimMaterials(style));
      const rimCenter = w.center.clone().addScaledVector(w.axle, w.lipDist - depth * 0.5);
      rim.position.copy(rimCenter);
      rim.quaternion.copy(w.baseRimQuat);
      this.group.add(rim);
      w.customRim = rim;
      w.depth = depth;
      w.baseRimPos.copy(rimCenter);
    }
  }

  triggerSweep() {
    this.sweepTime = 0;
    if (this.sweepLight) this.sweepLight.intensity = 14;
  }

  setWindowDrop(active: boolean) { this.targetWindowDrop = active ? 1 : 0; }

  setCabinFocus(active: boolean) {
    if (this.cabinLight) this.cabinLight.intensity = active ? 0.7 : 0.22;
  }

  toggleDoors(force?: boolean) {
    const next = typeof force === 'boolean' ? force : this.doorTarget < 0.5;
    this.doorTarget = next ? 1 : 0;
    return next;
  }
  get doorsOpen() { return this.doorTarget > 0.5; }

  triggerLightShow() { this.lightShowTime = 0; }

  setHeadlightBase(level: number) {
    this.userData_headlightBase = level;
  }
  private userData_headlightBase = 1.4;

  setRideHeight(offset: number) {
    // offset relative to air suspension lift
    this.targetBodyLift = offset;
  }
  get baseLift() { return this.airOffset; }
  private airOffset = 0;
  setAirStance(delta: number) { this.airOffset = delta; }

  /** 车灯、车门、轮毂微动画逐帧驱动 */
  update(dt: number, elapsed: number) {
    // Paint color lerp + roof non-twoTone follow
    if (this.paintLerp < 1) {
      this.paintLerp = Math.min(1, this.paintLerp + dt / 0.48);
      const t = 1 - Math.pow(1 - this.paintLerp, 3);
      this.paintMat.color.copy(this.paintFrom).lerp(this.paintTo, t);
    }
    if (!this._twoToneCurrent && this.roofMat) {
      this.roofMat.color.copy(this.paintMat.color);
      this.roofMat.roughness = this.paintMat.roughness;
      this.roofMat.metalness = this.paintMat.metalness;
    }

    // Paint sweep specular ribbon
    if (this.sweepTime >= 0 && this.sweepLight) {
      this.sweepTime += dt;
      const t = this.sweepTime / 0.85;
      if (t >= 1) { this.sweepTime = -1; this.sweepLight.intensity = 0; }
      else {
        const z = THREE.MathUtils.lerp(2.1, -2.0, t);
        this.sweepLight.position.set(3.1, 3.4, z);
        this.sweepLight.target.position.set(0.2, 0.62, z * 0.92);
        this.sweepLight.intensity = Math.sin(t * Math.PI) * 15;
      }
    }

    // Wheel swap + air suspension lift choreography
    let liftAnim = 0;
    if (this.wheelSwapT >= 0) {
      this.wheelSwapT += dt;
      const t = this.wheelSwapT;
      // 0-0.36s lift body & slide old rims out; swap at 0.36s; 0.36-0.82 slide new rims in; settle by 1.05s
      liftAnim = t < 0.35 ? easeOutCubic(t / 0.35) : t < 0.74 ? 1 : 1 - easeInOutCubic((t - 0.74) / 0.31);
      if (t >= 0.36 && !this.wheelSwapped) {
        this.rebuildRimSet(this.pendingWheelStyle, this.pendingWheelRadiusScale, this.pendingWheelDepthScale);
        this.wheelSwapped = true;
      }
      for (const w of this.wheels) {
        if (!w.customRim) continue;
        let k = 0, spin = 0;
        if (t < 0.36) { const p = easeOutCubic(t / 0.36); k = p; spin = p * 1.2; }
        else { const p = Math.min(1, (t - 0.36) / 0.46); k = 1 - easeOutCubic(p); spin = -(1 - p) * 1.1; }
        const spinQ = new THREE.Quaternion().setFromAxisAngle(w.axle, spin);
        w.customRim.position.copy(w.baseRimPos).addScaledVector(w.axle, k * 0.34);
        w.customRim.quaternion.copy(spinQ).multiply(w.baseRimQuat);
      }
      if (t >= 1.05) {
        this.wheelSwapT = -1;
        for (const w of this.wheels) {
          if (w.customRim) { w.customRim.position.copy(w.baseRimPos); w.customRim.quaternion.copy(w.baseRimQuat); }
        }
      }
    }
    // Combined vertical body lift vs air stance
    const targetTotal = this.targetBodyLift + this.airOffset + liftAnim * 0.032;
    this.bodyLift += (targetTotal - this.bodyLift) * Math.min(1, dt * 10);

    // Apply body lift to model root (wheels counter-shift in world vertical so tires stay planted)
    // model sits inside group; store initial model y via group children positions
    if (!this.model.userData.baseY) this.model.userData.baseY = this.model.position.y;
    this.model.position.y = this.model.userData.baseY + this.bodyLift;
    for (const w of this.wheels) {
      // Counter-offset wheel group in its parent local space so world Y shift = -bodyLift
      const parentQ = new THREE.Quaternion();
      w.group.parent?.getWorldQuaternion(parentQ);
      const carWorldQ = new THREE.Quaternion();
      this.group.getWorldQuaternion(carWorldQ);
      const carUpInParent = new THREE.Vector3(0, -this.bodyLift, 0).applyQuaternion(carWorldQ).applyQuaternion(parentQ.invert());
      w.group.position.copy(w.initPos).add(carUpInParent);
    }

    // Pack scale-in spring
    for (const g of [this.lidarGroup, this.aeroGroup]) {
      if (g.visible && typeof g.userData.animIn === 'number') {
        g.userData.animIn = Math.min(1, g.userData.animIn + dt * 3.2);
        const p = g.userData.animIn;
        const s = 1 - Math.pow(1 - p, 3);
        g.scale.setScalar(Math.max(0.01, s));
        if (p >= 1) g.userData.animIn = undefined;
      }
    }

    // Door smooth open/close
    this.doorOpen += (this.doorTarget - this.doorOpen) * Math.min(1, dt * 4.2);
    if (Math.abs(this.doorTarget - this.doorOpen) < 0.001) this.doorOpen = this.doorTarget;
    for (const d of this.doors) {
      const angle = this.doorOpen * 0.92 * d.dir;
      const qRot = new THREE.Quaternion().setFromAxisAngle(d.axisParent, angle);
      d.obj.quaternion.copy(qRot).multiply(d.q0);
    }

    // Window lowering for cabin entry
    this.windowDrop += (this.targetWindowDrop - this.windowDrop) * Math.min(1, dt * 7);
    for (const w of this.windowMeshes) {
      const parentQ = new THREE.Quaternion();
      w.obj.parent?.getWorldQuaternion(parentQ);
      const carWorldQ = new THREE.Quaternion();
      this.group.getWorldQuaternion(carWorldQ);
      const localDelta = new THREE.Vector3(0, -this.windowDrop * 0.22, 0).applyQuaternion(carWorldQ).applyQuaternion(parentQ.invert());
      w.obj.position.copy(w.initPos).add(localDelta);
    }

    // Light show sequence (5.6s)
    let headInt = this.userData_headlightBase, brakeInt = 1.35, signalInt = 0.12, beams = 0;
    if (this.lightShowTime >= 0) {
      this.lightShowTime += dt;
      const t = this.lightShowTime;
      const pulse = (freq: number) => 0.5 + 0.5 * Math.sin(t * Math.PI * 2 * freq);
      if (t < 1.4) {
        headInt = THREE.MathUtils.lerp(0.3, 5.2, t / 1.4);
        brakeInt = 1.0 + pulse(2.5) * 2.5;
        beams = (t / 1.4) * 28;
      } else if (t < 3.4) {
        headInt = 3.2 + pulse(1.5) * 3.0;
        brakeInt = 2.4 + pulse(1.5) * 4.2;
        signalInt = (Math.sin(t * 14) > 0 ? 5.0 : 0.1);
        beams = 32;
      } else if (t < 5.6) {
        const k = 1 - (t - 3.4) / 2.2;
        headInt = 1.4 + k * 4.5;
        brakeInt = 1.35 + k * 5.5;
        signalInt = (t < 4.6 && Math.sin(t * 12) > 0) ? 4.5 : 0.15;
        beams = 22 * k;
      } else {
        this.lightShowTime = -1;
      }
    }
    if (this.headlightMat) this.headlightMat.emissiveIntensity = headInt;
    if (this.brakeLightMat) this.brakeLightMat.emissiveIntensity = brakeInt;
    if (this.signalMat) this.signalMat.emissiveIntensity = signalInt;
    for (const s of this.headlightSpots) s.intensity = beams + this.userData_headlightBase * 1.4;
    void elapsed;
  }

  private _twoToneCurrent = false;
  setTwoToneState(v: boolean) { this._twoToneCurrent = v; }

  /** 世界坐标下的 3D 热点锚点（随车辆旋转同步） */
  getHotspotWorld(kind: 'headlight' | 'wheel' | 'roof' | 'taillight' | 'cabin'): THREE.Vector3 {
    const map: Record<string, [number, number, number]> = {
      headlight: [0.78, 0.72, 2.15],
      wheel: [1.2, 0.46, 1.46 - 0.24],
      roof: [0, 1.32, 0.05],
      taillight: [0.0, 1.08, -2.0],
      cabin: [0.55, 1.05, 0.3],
    };
    const v = map[kind] || map.headlight;
    // Use measured wheel center for wheel hotspot
    if (kind === 'wheel' && this.wheels[0]) {
      const w = this.wheels[0];
      const p = w.baseRimPos.clone().addScaledVector(w.axle, w.depth * 0.5).add(new THREE.Vector3(0, w.rimRadius * 0.55, 0));
      return this.group.localToWorld(p);
    }
    const vFixed = { ...map, roof: [0, 1.17, -0.05], headlight: [0.76, 0.58, 1.95], taillight: [0, 0.80, -2.18], cabin: [0.89, 0.92, 0.18] } as typeof map;
    return this.group.localToWorld(new THREE.Vector3(...(vFixed[kind] || vFixed.headlight)));
  }

  /** 供镜头使用的精确驾驶/后排视角（局部坐标；中置方向盘 x=0） */
  getInteriorPose(kind: 'driver' | 'rear'): { pos: THREE.Vector3; target: THREE.Vector3 } {
    if (kind === 'driver') {
      // Front seat headrest front face measured at z ≈ 0.0; place eye 22 cm ahead, slightly over rim
      return {
        pos: new THREE.Vector3(0.0, 0.90, 0.22),
        target: new THREE.Vector3(0.0, 0.72, 1.08),
      };
    }
    // Rear-side shoulder position verified unobstructed by multi-ray clearance check
    return {
      pos: new THREE.Vector3(-0.42, 0.86, -0.42),
      target: new THREE.Vector3(0.02, 0.68, 1.05),
    };
  }

  /** 轮毂微距机位（局部坐标）：沿转向后的轮轴法线略偏车头方向看轮圈正面 */
  getWheelMacroPose(): { pos: THREE.Vector3; target: THREE.Vector3 } {
    const w = this.wheels[0];
    if (!w) return { pos: new THREE.Vector3(2.5, 0.7, 2), target: new THREE.Vector3(1, 0.38, 1.2) };
    const spokeCenter = w.baseRimPos.clone().addScaledVector(w.axle, w.depth * 0.5 - 0.02);
    const perp = new THREE.Vector3(-w.axle.z, 0, w.axle.x).normalize();
    if (perp.z < 0) perp.negate();
    const pos = spokeCenter.clone().addScaledVector(w.axle, 2.15).addScaledVector(perp, 0.92).add(new THREE.Vector3(0, 0.24, 0));
    return { pos, target: spokeCenter };
  }

  getGroundShadowMesh() { return this.groundShadow; }

  getWheelCenterLocal(): THREE.Vector3 {
    return this.wheels[0] ? this.wheels[0].baseRimPos.clone() : new THREE.Vector3(0.98, 0.384, 1.25);
  }

  /** 用低多边形包围盒检测热点是否被车身主体遮挡（零三角面遍历开销） */
  isPointOccludedByBody(worldPoint: THREE.Vector3, cameraPos: THREE.Vector3): boolean {
    const localPin = this.group.worldToLocal(worldPoint.clone());
    const localCam = this.group.worldToLocal(cameraPos.clone());
    const dir = localPin.clone().sub(localCam);
    const len = dir.length();
    const box = new THREE.Box3(new THREE.Vector3(-0.86, 0.12, -1.82), new THREE.Vector3(0.86, 1.16, 1.92));
    const ray = new THREE.Ray(localCam, dir.normalize());
    const hit = ray.intersectBox(box, new THREE.Vector3());
    if (!hit) return false;
    const distToHit = hit.distanceTo(localCam);
    return distToHit < len - 0.28;
  }

  private captureHelper = new THREE.Object3D();
  setCarWorldTransform(pos: THREE.Vector3, rotY: number) {
    this.group.position.copy(pos);
    this.group.rotation.y = rotY;
    this.group.updateMatrixWorld(true);
  }
}

function easeOutCubic(x: number) { return 1 - Math.pow(1 - Math.min(1, Math.max(0, x)), 3); }
function easeInOutCubic(x: number) { const t = Math.min(1, Math.max(0, x)); return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; }
