import * as THREE from 'three';
import { loadNormalizedGlb } from './modelLoader.ts';
import { fbm2D, makePerm, makeRandom } from './proceduralTextures.ts';

// Relative arrangement after the MPI EVA in-situ photograph, not survey coordinates.
export const IRHOUD_FINDS = [
  { name: 'Irhoud 10 · Schädeldach', note: 'Die Schädeldecke lag zerdrückt im Sediment. Hier siehst du die Bruchstücke in angenäherter Wölbung (Blender-Rekonstruktion nach MPI-EVA).', x: -3.12, z: -.48, lift: .028 },
  { name: 'Irhoud 11 · Unterkiefer', note: 'Fast vollständiger Unterkiefer eines Erwachsenen (~315.000 Jahre) mit gut erhaltenen Zähnen. 3D-Scan: CC-BY 4.0 Adrian Evans / MPI-EVA CT.', x: -3.44, z: -.18, lift: .035 },
  { name: 'Irhoud 13 · Oberschenkel', note: 'Teil eines menschlichen Oberschenkelknochens (Diaphyse mit Linea aspera), hinter dem Schädeldach an der Rückwand gefunden (Blender-Rekonstruktion).', x: -4.16, z: -.55, lift: .020 },
  { name: 'Levallois-Kern', note: 'Vorbereiteter Feuersteinkern der Levallois-Technik zur gezielten Abschlag-Herstellung. 3D-Scan: CC-BY 4.0 Dr. C. S. Hoggard / Univ. Southampton.', x: -3.05, z: .62, lift: .028 },
] as const;

export function sedimentTop(level: number, row: number): number {
  return .24 + level * .29 + .055 * Math.sin(row);
}

function mineralSurface() {
  const rnd = makeRandom(312);
  const perm = makePerm(739);
  const texels = new Uint8Array(256 * 256 * 4);
  for (let i = 0; i < texels.length; i += 4) {
    const n = fbm2D((i / 4 % 256) / 256, Math.floor(i / 1024) / 256, perm, 6, 7);
    const shade = THREE.MathUtils.clamp(158 + 142 * n + 60 * (rnd() - .5), 45, 255);
    texels.set([shade, shade, shade, 255], i);
  }
  const map = new THREE.DataTexture(texels, 256, 256);
  map.magFilter = THREE.LinearFilter;
  map.minFilter = THREE.LinearMipmapLinearFilter;
  map.generateMipmaps = map.needsUpdate = true;
  return map;
}

function replica(index: number, grain: THREE.DataTexture): THREE.Group {
  const group = new THREE.Group();
  const rnd = makeRandom(172 + index);
  const bone = new THREE.MeshStandardMaterial({
    color: 0xd4a576, roughness: .93, side: THREE.DoubleSide, map: grain, bumpMap: grain, bumpScale: .0008,
  });
  const enamel = new THREE.MeshStandardMaterial({ color: 0xecd4a2, roughness: .62 });
  const piece = (geo: THREE.BufferGeometry, x: number, y: number, z: number, material = bone) => {
    const mesh = new THREE.Mesh(geo, material);
    mesh.position.set(x, y, z);
    mesh.castShadow = mesh.receiveShadow = true;
    group.add(mesh);
    return mesh;
  };
  if (index === 0) {
    for (let i = 0; i < 7; i++) {
      const shell = new THREE.SphereGeometry(.091, 16, 22, i * .898, .875, .055, 1.17 + rnd() * .29);
      const p = shell.attributes.position;
      for (let j = 0; j < p.count; j++) {
        const y = p.getY(j);
        const turn = .19 * Math.sin(y * 100) + .036 * Math.sin(y * 540);
        const x = p.getX(j), z = p.getZ(j);
        p.setXYZ(j, (x * Math.cos(turn) - z * Math.sin(turn)) * .84,
          y * .82 + (rnd() - .5) * (j >= p.count - 17 ? .012 : .001), z * Math.cos(turn) + x * Math.sin(turn));
      }
      shell.computeVertexNormals();
      piece(shell, 0, -.034 + rnd() * .006, 0).rotation.z = (rnd() - .5) * .11;
    }
  } else if (index === 1) {
    const arch = [];
    for (let i = -12; i <= 12; i++) {
      const a = i * Math.PI / 24;
      arch.push(new THREE.Vector3(.052 * Math.sin(a), -.005, .078 * Math.cos(a) - .035));
    }
    const jaw = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(arch), 36, .012, 10);
    jaw.scale(1, 1.48, 1);
    const p = jaw.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const front = THREE.MathUtils.smoothstep(p.getZ(i), -.02, .04);
      p.setY(i, p.getY(i) - .003 * front + .001 * rnd());
      p.setZ(i, p.getZ(i) - .004 * front * Math.cos(p.getX(i) * 60));
    }
    jaw.computeVertexNormals();
    piece(jaw, 0, 0, 0);
    const outline = new THREE.Shape();
    outline.moveTo(.008, -.018);
    outline.quadraticCurveTo(.049, -.026, .058, .001);
    outline.lineTo(.068, .045);
    outline.quadraticCurveTo(.058, .058, .054, .042);
    outline.quadraticCurveTo(.042, .026, .032, .048);
    outline.quadraticCurveTo(.027, .024, .012, .009);
    outline.lineTo(.008, -.018);
    const branch = new THREE.ExtrudeGeometry(outline, {
      depth: .006, bevelSegments: 3, bevelSize: .0028, bevelThickness: .0025,
    });
    branch.center();
    const tooth = new THREE.SphereGeometry(1, 12, 10);
    const crown = tooth.attributes.position;
    for (let i = 0; i < crown.count; i++) {
      const x = crown.getX(i), z = crown.getZ(i);
      crown.setY(i, Math.min(.68, crown.getY(i)) - .14 * Math.cos(x*5) * Math.cos(z*5));
    }
    tooth.computeVertexNormals();
    for (const sign of [-1, 1]) {
      const ramus = piece(branch, sign * .053, .014, -.041);
      ramus.rotation.set(0, Math.PI / 2, 0);
      const joint = piece(tooth, sign * .055, .045, -.064);
      joint.scale.set(.01, .005, .006);
      for (let i = 0; i < 8; i++) {
        const a = (i + .5) * .156;
        const molar = i >= 4;
        const tab = piece(tooth, sign * .051 * Math.sin(a), .009 + .003*i/8, .074 * Math.cos(a) - .035, enamel);
        tab.scale.set(molar ? .0063 : .0043, .009 + .002 * rnd(), molar ? .0059 : .0034);
        tab.rotation.set(.05, sign * a, .14 * (rnd() - .5));
      }
    }
  } else if (index === 2) {
    const shaft = new THREE.CylinderGeometry(.017, .012, .23, 24, 18, true);
    const p = shaft.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const t = p.getY(i) / .115;
      const edge = Math.max(0, Math.abs(t) - .72);
      const ridge = Math.max(0, p.getZ(i) * 70);
      p.setX(i, p.getX(i) * (1 + edge) + .011 * t*t);
      p.setZ(i, p.getZ(i) * (.91 + edge + .22 * ridge**8));
      if (Math.abs(t) > .99) p.setY(i, p.getY(i) + rnd() * .012);
    }
    shaft.computeVertexNormals();
    piece(shaft, 0, 0, 0).rotation.x = Math.PI / 2;
    const marrow = bone.clone();
    marrow.color.setHex(0x62432d);
    for (const sign of [-1, 1]) {
      const end = piece(new THREE.SphereGeometry(.012, 14, 8), .009, 0, sign * .108, marrow);
      end.scale.set(sign > 0 ? 1.54 : 1.16, 1.1, .48);
    }
  } else {
    const flint = new THREE.IcosahedronGeometry(1, 1);
    const p = flint.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const z = p.getZ(i);
      p.setXYZ(i, p.getX(i) * .023 * (1 + .85*z), p.getY(i) * .009 * (1 + .5*z), z * .055);
    }
    flint.computeVertexNormals();
    piece(flint, 0, 0, 0, new THREE.MeshStandardMaterial({ color: 0x786d64, roughness: .36, flatShading: true, map: grain }));
  }
  return group;
}

export class IrhoudFinds {
  readonly group = new THREE.Group();
  private readonly models: THREE.Group[];
  private readonly hand = new THREE.Group();
  private readonly anchors: THREE.Group[];
  private held = -1;

  constructor(groundY: number) {
    const grain = mineralSurface();
    this.models = IRHOUD_FINDS.map((_, i) => replica(i, grain));
    this.anchors = this.models.map((model, i) => {
      const { name, x, z, lift } = IRHOUD_FINDS[i];
      const anchor = new THREE.Group();
      const level = Math.floor(-x - 1.75);
      const top = sedimentTop(level, Math.floor(z + 4));
      anchor.position.set(x, groundY + top + lift, z);
      anchor.rotation.y = i * .28;
      anchor.name = name;
      anchor.add(model);
      this.group.add(anchor);
      return anchor;
    });

    // Progressively swap synchronous fallbacks with real Zenodo CC-BY-4.0 scans + Blender-sculpted finds
    if (typeof window !== 'undefined' && typeof fetch === 'function') {
      const meshNames = ['Find0_Irhoud10', 'Find1_Irhoud11', 'Find2_Irhoud13', 'Find3_Levallois'];
      loadNormalizedGlb('/models/irhoud_finds.glb', {
        targetMaxDim: 0.24,
        groundBase: false,
        castShadow: true,
        receiveShadow: true,
        envMapIntensity: 0.85,
      })
        .then((group) => {
          const inner = group.children[0] ?? group;
          inner.position.set(0, 0, 0);
          inner.scale.set(1, 1, 1);
          inner.updateMatrixWorld(true);
          meshNames.forEach((mName, idx) => {
            const matched: THREE.Mesh[] = [];
            inner.traverse((obj) => {
              const mesh = obj as THREE.Mesh;
              if (mesh.isMesh && ((mesh.name || '').startsWith(mName) || (mesh.parent?.name || '').startsWith(mName))) {
                matched.push(mesh);
              }
            });
            if (!matched.length) return;
            const modelGroup = this.models[idx];
            while (modelGroup.children.length > 0) modelGroup.remove(modelGroup.children[0]);
            for (const src of matched) {
              const geo = src.geometry.clone();
              geo.applyMatrix4(src.matrixWorld);
              const mat = Array.isArray(src.material) ? src.material[0] : src.material;
              if (mat && 'isMeshStandardMaterial' in mat) {
                const std = mat as THREE.MeshStandardMaterial;
                std.transparent = false;
                std.alphaTest = 0;
                std.depthWrite = true;
                std.side = THREE.DoubleSide;
                std.needsUpdate = true;
              }
              const hiMesh = new THREE.Mesh(geo, mat);
              hiMesh.name = src.name || mName;
              hiMesh.castShadow = true;
              hiMesh.receiveShadow = true;
              modelGroup.add(hiMesh);
            }
          });
        })
        .catch(() => {});
    }
  }

  get selection() { return this.held; }

  pick(ray: THREE.Ray): number {
    let best = -1, nearest = Infinity;
    const point = new THREE.Vector3();
    for (const [i, anchor] of this.anchors.entries()) {
      anchor.getWorldPosition(point);
      const distance = ray.distanceToPoint(point);
      if (point.distanceToSquared(ray.origin) <= 36 && distance < Math.min(.135, nearest)) {
        best = i;
        nearest = distance;
      }
    }
    return best;
  }

  take(index: number, source: THREE.Object3D, desktop: boolean): void {
    this.release();
    if (!this.models[index]) throw new RangeError('Unbekannter Fund');
    this.held = index;
    source.add(this.hand);
    this.hand.position.set(0, desktop ? .02 : .035, desktop ? -.48 : -.1);
    this.hand.rotation.set(index === 3 ? 1.2 : .69, -.38, .08);
    this.hand.scale.setScalar(desktop ? (index === 3 ? 2.6 : 1.45) : 1);
    this.hand.add(this.models[index]);
  }

  rotate(dx: number, dy: number): void {
    this.hand.rotateOnWorldAxis(X_AXIS, dy * .012);
    this.hand.rotateOnWorldAxis(Y_AXIS, dx * .012);
  }

  release(source?: THREE.Object3D): void {
    if (this.held < 0 || (source && this.hand.parent !== source)) return;
    this.anchors[this.held].add(this.models[this.held]);
    this.hand.removeFromParent();
    this.held = -1;
  }
}

const X_AXIS = new THREE.Vector3(1, 0, 0);
const Y_AXIS = new THREE.Vector3(0, 1, 0);
