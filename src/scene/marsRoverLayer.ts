import * as THREE from 'three';
import { textureCache } from '../core/textureCache.ts';
import { latLonToSphereLocal } from './earthTileMath.ts';
import { createSolidDataTexture } from './proceduralTextures.ts';

export const MARS_DISP_SCALE = 0.024;

export interface MarsRoverSite {
  id: 'perseverance' | 'curiosity';
  roverName: string;
  craterName: string;
  latDeg: number;
  lonDeg: number;
  lonMinDeg: number;
  lonMaxDeg: number;
  latMinDeg: number;
  latMaxDeg: number;
  colorUrl: string;
  hdColorUrl?: string;
  demUrl: string;
  accentHex: number;
}

export const MARS_ROVER_SITES: readonly MarsRoverSite[] = [
  {
    id: 'perseverance',
    roverName: 'Perseverance & Ingenuity',
    craterName: 'Jezero-Krater',
    latDeg: 18.38,
    lonDeg: 77.58,
    lonMinDeg: 73.125,
    lonMaxDeg: 84.375,
    latMinDeg: 11.25,
    latMaxDeg: 22.5,
    colorUrl: '/textures/mars_jezero_color.jpg',
    hdColorUrl: '/textures/mars_jezero_2k.jpg',
    demUrl: '/textures/mars_jezero_dem.png',
    accentHex: 0x6ce5ff,
  },
  {
    id: 'curiosity',
    roverName: 'Curiosity',
    craterName: 'Gale-Krater (Mount Sharp)',
    latDeg: -5.45,
    lonDeg: 137.84,
    lonMinDeg: 135.0,
    lonMaxDeg: 146.25,
    latMinDeg: -11.25,
    latMaxDeg: 0.0,
    colorUrl: '/textures/mars_gale_color.jpg',
    demUrl: '/textures/mars_gale_dem.png',
    accentHex: 0xffc66e,
  },
];

function createPatchShader(colorMap: THREE.Texture, demMap: THREE.Texture): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uColorMap: { value: colorMap },
      uDemMap: { value: demMap },
      uDispScale: { value: MARS_DISP_SCALE },
      uSunPos: { value: new THREE.Vector3(0, 0, 0) },
      uOpacity: { value: 0.0 },
    },
    vertexShader: /* glsl */ `
      #include <common>
      #include <logdepthbuf_pars_vertex>
      uniform sampler2D uDemMap;
      uniform float uDispScale;
      varying vec2 vUv;
      varying vec3 vWorldPos;
      varying vec3 vWorldNormal;

      void main() {
        vUv = uv;
        float h = texture2D(uDemMap, uv).r;
        // Slight +0.0012 lift prevents z-fighting with the global Mars sphere while blending seams smoothly
        vec3 displaced = position + normal * ((h - 0.5) * uDispScale + 0.0012);
        vec4 wp = modelMatrix * vec4(displaced, 1.0);
        vWorldPos = wp.xyz;
        vWorldNormal = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * viewMatrix * wp;
        #include <logdepthbuf_vertex>
      }
    `,
    fragmentShader: /* glsl */ `
      #include <logdepthbuf_pars_fragment>
      uniform sampler2D uColorMap;
      uniform sampler2D uDemMap;
      uniform vec3 uSunPos;
      uniform float uOpacity;
      varying vec2 vUv;
      varying vec3 vWorldPos;
      varying vec3 vWorldNormal;

      mat3 computeTBN(vec3 N, vec3 pos, vec2 uv) {
        vec3 dp1 = dFdx(pos);
        vec3 dp2 = dFdy(pos);
        vec2 duv1 = dFdx(uv);
        vec2 duv2 = dFdy(uv);
        vec3 dp2perp = cross(dp2, N);
        vec3 dp1perp = cross(N, dp1);
        vec3 T = dp2perp * duv1.x + dp1perp * duv2.x;
        vec3 B = dp2perp * duv1.y + dp1perp * duv2.y;
        float invmax = inversesqrt(max(dot(T, T), dot(B, B)) + 1e-8);
        return mat3(T * invmax, B * invmax, N);
      }

      void main() {
        #include <logdepthbuf_fragment>
        if (uOpacity <= 0.004) discard;

        vec2 edge = min(vUv, 1.0 - vUv);
        float borderFade = smoothstep(0.0, 0.24, min(edge.x, edge.y));
        float alpha = uOpacity * borderFade;
        if (alpha <= 0.004) discard;

        float eps = 1.0 / 512.0;
        float hL = texture2D(uDemMap, vec2(max(0.0, vUv.x - eps), vUv.y)).r;
        float hR = texture2D(uDemMap, vec2(min(1.0, vUv.x + eps), vUv.y)).r;
        float hD = texture2D(uDemMap, vec2(vUv.x, max(0.0, vUv.y - eps))).r;
        float hU = texture2D(uDemMap, vec2(vUv.x, min(1.0, vUv.y + eps))).r;

        vec3 Ngeom = normalize(vWorldNormal);
        vec3 mapN = normalize(vec3((hL - hR) * 8.5, (hD - hU) * 8.5, 1.0));
        vec3 N = normalize(computeTBN(Ngeom, vWorldPos, vUv) * mapN);

        vec3 L = normalize(uSunPos - vWorldPos);
        float geomFade = smoothstep(-0.08, 0.08, dot(Ngeom, L));
        float ndotl = pow(max(0.0, dot(N, L)), 0.88) * geomFade;

        vec3 albedo = texture2D(uColorMap, vUv).rgb;
        vec3 col = albedo * (0.008 + ndotl * 1.25);
        gl_FragColor = vec4(col, alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
    transparent: true,
    depthWrite: false,
    toneMapped: true,
  });
}

function buildSphericalPatchGeometry(site: MarsRoverSite, segs = 64): THREE.BufferGeometry {
  const cols = segs + 1;
  const count = cols * cols;
  const pos = new Float32Array(count * 3);
  const norm = new Float32Array(count * 3);
  const uv = new Float32Array(count * 2);

  for (let iy = 0; iy < cols; iy++) {
    const v = iy / segs;
    const latRad = THREE.MathUtils.degToRad(THREE.MathUtils.lerp(site.latMinDeg, site.latMaxDeg, v));
    for (let ix = 0; ix < cols; ix++) {
      const u = ix / segs;
      const lonRad = THREE.MathUtils.degToRad(THREE.MathUtils.lerp(site.lonMinDeg, site.lonMaxDeg, u));
      const [px, py, pz] = latLonToSphereLocal(latRad, lonRad, 1);
      const idx = iy * cols + ix;
      pos[idx * 3] = px;
      pos[idx * 3 + 1] = py;
      pos[idx * 3 + 2] = pz;
      norm[idx * 3] = px;
      norm[idx * 3 + 1] = py;
      norm[idx * 3 + 2] = pz;
      uv[idx * 2] = u;
      uv[idx * 2 + 1] = v;
    }
  }

  const indices: number[] = [];
  for (let iy = 0; iy < segs; iy++) {
    for (let ix = 0; ix < segs; ix++) {
      const a = iy * cols + ix;
      const b = a + 1;
      const c = (iy + 1) * cols + ix;
      const d = c + 1;
      indices.push(a, b, d, a, d, c);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(norm, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  geo.setIndex(indices);
  return geo;
}

function createSiteLabelSprite(title: string, subtitle: string, hexColor: number): THREE.Sprite {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  const col = `#${hexColor.toString(16).padStart(6, '0')}`;

  ctx.fillStyle = 'rgba(8, 12, 24, 0.80)';
  ctx.strokeStyle = col;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.roundRect(14, 18, 484, 92, 22);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = col;
  ctx.beginPath();
  ctx.arc(46, 52, 8, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#f5f8ff';
  ctx.font = '700 28px system-ui, sans-serif';
  ctx.fillText(title, 68, 59);

  ctx.fillStyle = 'rgba(214, 228, 255, 0.84)';
  ctx.font = '500 21px system-ui, sans-serif';
  ctx.fillText(subtitle, 68, 92);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  const sprite = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: tex,
      transparent: true,
      depthTest: true,
      depthWrite: false,
    })
  );
  sprite.scale.set(0.088, 0.022, 1);
  sprite.renderOrder = 8;
  return sprite;
}

function buildMiniRoverMesh(withHelicopter: boolean, accentHex: number): {
  root: THREE.Group;
  roverRig: THREE.Group;
  rotor?: THREE.Mesh;
} {
  const root = new THREE.Group();
  const roverRig = new THREE.Group();
  root.add(roverRig);

  const bodyMat = new THREE.MeshStandardMaterial({
    color: 0xeff2f8,
    roughness: 0.35,
    metalness: 0.25,
    emissive: new THREE.Color(0x222a38),
  });
  const wheelMat = new THREE.MeshStandardMaterial({ color: 0x222630, roughness: 0.85 });
  const goldMat = new THREE.MeshStandardMaterial({
    color: 0xe3b14a,
    roughness: 0.28,
    metalness: 0.8,
    emissive: new THREE.Color(0x4a3108),
  });
  const lensMat = new THREE.MeshBasicMaterial({ color: accentHex });

  // Rover chassis (local Y = radial surface normal up)
  const deck = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.42, 1.45), bodyMat);
  deck.position.y = 0.56;
  roverRig.add(deck);

  // RTG power fin at rear
  const rtg = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.2, 0.65, 8), goldMat);
  rtg.rotation.x = Math.PI * 0.34;
  rtg.position.set(0, 0.66, -0.82);
  roverRig.add(rtg);

  // Mast + ChemCam/MastCam head
  const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.08, 0.85, 8), bodyMat);
  mast.position.set(0.18, 1.15, 0.42);
  roverRig.add(mast);

  const head = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.24, 0.34), bodyMat);
  head.position.set(0.18, 1.62, 0.46);
  roverRig.add(head);

  const lens = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.06, 10), lensMat);
  lens.rotation.x = Math.PI / 2;
  lens.position.set(0.18, 1.62, 0.65);
  roverRig.add(lens);

  // Robotic arm in front
  const arm = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 0.72), goldMat);
  arm.position.set(-0.22, 0.6, 0.96);
  roverRig.add(arm);

  // 6 Rocker-bogie wheels
  const wheelGeo = new THREE.CylinderGeometry(0.22, 0.22, 0.18, 10);
  wheelGeo.rotateZ(Math.PI / 2);
  for (const sx of [-0.66, 0.66]) {
    for (const sz of [-0.55, 0, 0.55]) {
      const w = new THREE.Mesh(wheelGeo, wheelMat);
      w.position.set(sx, 0.22, sz);
      roverRig.add(w);
    }
  }

  // Visible rover tracks on regolith
  const trackPts: THREE.Vector3[] = [];
  for (let i = 0; i <= 24; i++) {
    const t = i / 24;
    trackPts.push(new THREE.Vector3(Math.sin(t * Math.PI * 1.4) * 1.4, 0.08, (t - 0.5) * 7.2));
  }
  const trackLine = new THREE.Line(
    new THREE.BufferGeometry().setFromPoints(trackPts),
    new THREE.LineBasicMaterial({ color: accentHex, transparent: true, opacity: 0.7 })
  );
  root.add(trackLine);

  // Subtle orbital beacon halo
  const halo = new THREE.Mesh(
    new THREE.RingGeometry(2.6, 3.05, 32),
    new THREE.MeshBasicMaterial({
      color: accentHex,
      transparent: true,
      opacity: 0.65,
      side: THREE.DoubleSide,
      depthWrite: false,
    })
  );
  halo.rotation.x = -Math.PI / 2;
  halo.position.y = 0.08;
  root.add(halo);

  let rotor: THREE.Mesh | undefined;
  if (withHelicopter) {
    const heli = new THREE.Group();
    heli.position.set(2.8, 2.1, 1.4);
    const solar = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.05, 0.4), goldMat);
    solar.position.y = 0.22;
    const fuselage = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.32, 0.36), bodyMat);
    rotor = new THREE.Mesh(
      new THREE.BoxGeometry(2.1, 0.03, 0.12),
      new THREE.MeshBasicMaterial({ color: 0xe6f2ff })
    );
    rotor.position.y = 0.32;
    heli.add(fuselage, solar, rotor);
    root.add(heli);
  }

  roverRig.scale.setScalar(0.0115);
  trackLine.scale.setScalar(0.0115);
  halo.scale.setScalar(0.0115);
  return { root, roverRig, rotor };
}

interface SiteHandle {
  site: MarsRoverSite;
  patchMesh: THREE.Mesh;
  patchMat: THREE.ShaderMaterial;
  roverAnchor: THREE.Group;
  roverRig: THREE.Group;
  rotor?: THREE.Mesh;
  beaconSprite: THREE.Sprite;
  demPixels: Uint8ClampedArray | null;
  demWidth: number;
  demHeight: number;
  hdRequested: boolean;
}

export class MarsRoverLayer {
  public readonly group = new THREE.Group();
  private readonly siteHandles: SiteHandle[] = [];

  constructor() {
    this.group.name = 'MarsRoverLayer';
    const dummyColor = createSolidDataTexture(165, 92, 58);
    const dummyDem = createSolidDataTexture(128, 128, 128);

    for (const site of MARS_ROVER_SITES) {
      const patchMat = createPatchShader(dummyColor, dummyDem);
      const patchMesh = new THREE.Mesh(buildSphericalPatchGeometry(site, 64), patchMat);
      patchMesh.renderOrder = 1;
      patchMesh.visible = false;
      this.group.add(patchMesh);

      const { root: roverAnchor, roverRig, rotor } = buildMiniRoverMesh(
        site.id === 'perseverance',
        site.accentHex
      );
      const latRad = THREE.MathUtils.degToRad(site.latDeg);
      const lonRad = THREE.MathUtils.degToRad(site.lonDeg);
      const [nx, ny, nz] = latLonToSphereLocal(latRad, lonRad, 1);
      const upNormal = new THREE.Vector3(nx, ny, nz).normalize();
      roverAnchor.position.copy(upNormal).multiplyScalar(1.0018);

      const east = new THREE.Vector3(-Math.sin(lonRad), 0, -Math.cos(lonRad)).normalize();
      const north = new THREE.Vector3().crossVectors(east, upNormal).normalize();
      const basis = new THREE.Matrix4().makeBasis(east, upNormal, north);
      roverAnchor.quaternion.setFromRotationMatrix(basis);
      this.group.add(roverAnchor);

      const beaconSprite = createSiteLabelSprite(
        site.roverName,
        site.craterName,
        site.accentHex
      );
      beaconSprite.position
        .copy(upNormal)
        .multiplyScalar(1.028)
        .addScaledVector(east, 0.036)
        .addScaledVector(north, 0.012);
      this.group.add(beaconSprite);

      const handle: SiteHandle = {
        site,
        patchMesh,
        patchMat,
        roverAnchor,
        roverRig,
        rotor,
        beaconSprite,
        demPixels: null,
        demWidth: 0,
        demHeight: 0,
        hdRequested: false,
      };
      this.siteHandles.push(handle);

      void textureCache.load(site.colorUrl, { srgb: true, anisotropy: 4 }, (tex) => {
        patchMat.uniforms.uColorMap.value = tex;
      });

      void textureCache.load(site.demUrl, { srgb: false, anisotropy: 2, bypassKtx2: true }, (tex) => {
        patchMat.uniforms.uDemMap.value = tex;
        const img = tex.image as HTMLImageElement | undefined;
        if (img && img.width > 0 && img.height > 0) {
          const cvs = document.createElement('canvas');
          cvs.width = img.width;
          cvs.height = img.height;
          const ctx = cvs.getContext('2d');
          if (ctx) {
            ctx.drawImage(img, 0, 0);
            handle.demPixels = ctx.getImageData(0, 0, img.width, img.height).data;
            handle.demWidth = img.width;
            handle.demHeight = img.height;
            this.snapAnchorToDem(handle);
          }
        }
      });
    }
  }

  private snapAnchorToDem(handle: SiteHandle): void {
    const { site, demPixels, demWidth, demHeight } = handle;
    let normH = 0.5;
    if (demPixels && demWidth > 0 && demHeight > 0) {
      const u = THREE.MathUtils.clamp(
        (site.lonDeg - site.lonMinDeg) / (site.lonMaxDeg - site.lonMinDeg),
        0,
        1
      );
      const v = THREE.MathUtils.clamp(
        (site.latDeg - site.latMinDeg) / (site.latMaxDeg - site.latMinDeg),
        0,
        1
      );
      const px = Math.min(demWidth - 1, Math.floor(u * (demWidth - 1)));
      const py = Math.min(demHeight - 1, Math.floor((1 - v) * (demHeight - 1)));
      normH = demPixels[(py * demWidth + px) * 4] / 255;
    }
    const r = 1 + (normH - 0.5) * MARS_DISP_SCALE + 0.0014;
    const [nx, ny, nz] = latLonToSphereLocal(
      THREE.MathUtils.degToRad(site.latDeg),
      THREE.MathUtils.degToRad(site.lonDeg),
      1
    );
    handle.roverAnchor.position.set(nx * r, ny * r, nz * r);
  }

  public update(
    elapsedSec: number,
    camDistanceToMars: number,
    marsRadius: number,
    sunWorldPos: THREE.Vector3
  ): void {
    const nearRatio = camDistanceToMars / Math.max(0.01, marsRadius);
    const patchFade =
      1.0 - THREE.MathUtils.smoothstep(nearRatio, 3.0, 5.2);
    const labelVisible = nearRatio < 5.8;

    for (const h of this.siteHandles) {
      h.patchMat.uniforms.uOpacity.value = patchFade;
      h.patchMat.uniforms.uSunPos.value.copy(sunWorldPos);
      h.patchMesh.visible = patchFade > 0.01;
      h.roverAnchor.visible = nearRatio < 6.4;
      h.beaconSprite.visible = labelVisible;

      // Lazy on-demand 2K Jezero patch streaming only when close to Mars
      if (h.site.hdColorUrl && nearRatio < 4.4 && !h.hdRequested) {
        h.hdRequested = true;
        void textureCache.acquireHero(h.site.hdColorUrl, { srgb: true, anisotropy: 8 }, (tex) => {
          h.patchMat.uniforms.uColorMap.value = tex;
        });
      } else if (h.site.hdColorUrl && nearRatio > 7.5 && h.hdRequested) {
        h.hdRequested = false;
        textureCache.releaseHero(h.site.hdColorUrl);
      }

      // Gentle patrol animation along rover track + spinning Ingenuity rotor
      const t = (Math.sin(elapsedSec * 0.25 + (h.site.id === 'perseverance' ? 0 : 1.7)) + 1) * 0.5;
      h.roverRig.position.set(
        Math.sin(t * Math.PI * 1.4) * 1.4 * 0.0115,
        0.0007,
        (t - 0.5) * 7.2 * 0.0115
      );
      if (h.rotor) {
        h.rotor.rotation.y = elapsedSec * 18.0;
      }
    }
  }
}
