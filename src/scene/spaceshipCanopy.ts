import * as THREE from 'three';
import { MeshBasicNodeMaterial, MeshStandardNodeMaterial } from 'three/webgpu';
import {
  Discard,
  Fn,
  If,
  abs,
  clamp,
  dot,
  float,
  mix,
  normalLocal,
  normalView,
  positionLocal,
  positionViewDirection,
  pow,
  sin,
  smoothstep,
  uniform,
  vec3,
  vec4,
} from 'three/tsl';
import { loadRawGlbTemplate } from './modelLoader.ts';

export interface SpaceshipCanopyUpdateParams {
  dt: number;
  elapsed: number;
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  xrRig: THREE.Group;
  inXr: boolean;
  /** 0 = deep space (fully visible when enabled), 1 = landed on ground / hologram mode (hidden). */
  groundFade: number;
  /** Relative travel speed indicator (0 = stationary, 1+ = fast A→B flight). */
  flightSpeed: number;
  camMoveActive: boolean;
  /** Optional XR head-local pose inside xrRig for automatic first-seat alignment in Meta Quest. */
  xrHeadLocalPos?: THREE.Vector3;
  xrHeadLocalQuat?: THREE.Quaternion;
  /** Optional normalized world-space direction toward the Sun for realistic cabin highlights. */
  sunDirWorld?: THREE.Vector3;
}

const DEFAULT_FADE_SPEED = 2.4; // ~0.42 s smooth dissolve

/**
 * Toggleable, symmetric, organic pearlescent-white spacecraft canopy ("Kanzel")
 * built for both Meta Quest 3 WebXR (1:1 seated rig) and Desktop WebGPU.
 * Starts disabled by default and auto-fades out smoothly on planetary ground landings.
 */
export class SpaceshipCanopy {
  public readonly group = new THREE.Group();
  public readonly canopyScene = new THREE.Scene();
  public readonly canopyCamera = new THREE.PerspectiveCamera(50, 1, 0.04, 14);
  public enabled = false;

  private readonly sunLight = new THREE.DirectionalLight(0xfff9f0, 1.95);
  private readonly hemiLight = new THREE.HemisphereLight(0xf6f9ff, 0xd4ddeb, 0.92);

  private loaded = false;
  private loading = false;
  private enableMix = 0;
  private effectiveFade = 0;
  private flightEnergy = 0;
  private hasXrSeatPose = false;
  private wasInXr = false;

  private readonly uOpacity = uniform(0);
  private readonly uFlightEnergy = uniform(0);
  private readonly uTime = uniform(0);

  private readonly pearlMaterials: MeshStandardNodeMaterial[] = [];
  private coveMaterial: MeshBasicNodeMaterial | null = null;
  private glassMaterial: MeshBasicNodeMaterial | null = null;

  private readonly seatPos = new THREE.Vector3(0, 0, 0);
  private readonly seatYawQuat = new THREE.Quaternion();
  private readonly desktopQuat = new THREE.Quaternion();
  private desktopQuatReady = false;

  private readonly tmpEuler = new THREE.Euler(0, 0, 0, 'YXZ');
  private readonly tmpTargetQuat = new THREE.Quaternion();
  private readonly tmpDeltaQuat = new THREE.Quaternion();
  private readonly tmpBankQuat = new THREE.Quaternion();
  private readonly tmpAxisZ = new THREE.Vector3(0, 0, 1);
  private readonly tmpFwd = new THREE.Vector3();

  constructor() {
    this.group.name = 'SpaceshipCanopy';
    this.group.visible = false;
    this.sunLight.position.set(2.5, 3.0, 4.0);
    this.canopyScene.add(this.sunLight, this.hemiLight, this.group);
  }

  public isDesktopOverlayActive(): boolean {
    return !this.wasInXr && this.loaded && this.effectiveFade >= 0.004;
  }

  public isEnabled(): boolean {
    return this.enabled;
  }

  public setEnabled(on: boolean): boolean {
    this.enabled = on;
    if (on && !this.loaded && !this.loading) {
      void this.ensureLoaded();
    }
    return this.enabled;
  }

  public toggle(): boolean {
    return this.setEnabled(!this.enabled);
  }

  /**
   * Aligns the canopy's seated pilot eye origin (0, 0, 0) with the user's real head pose
   * inside `xrRig` (horizontal yaw only, keeping the horizon calm & level in Meta Quest).
   */
  public recenterSeat(headLocalPos: THREE.Vector3, headLocalQuat: THREE.Quaternion): void {
    this.seatPos.copy(headLocalPos);
    this.tmpFwd.set(0, 0, -1).applyQuaternion(headLocalQuat);
    this.tmpFwd.y = 0;
    if (this.tmpFwd.lengthSq() > 1e-6) {
      this.tmpFwd.normalize();
      const yaw = Math.atan2(-this.tmpFwd.x, -this.tmpFwd.z);
      this.seatYawQuat.setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw);
    } else {
      this.seatYawQuat.identity();
    }
    this.hasXrSeatPose = true;
  }

  public resetDesktopOrientation(cameraQuat: THREE.Quaternion): void {
    this.desktopQuat.copy(cameraQuat);
    this.desktopQuatReady = true;
  }

  private createPearlMaterial(sourceMat: THREE.MeshStandardMaterial | undefined): MeshStandardNodeMaterial {
    const mat = new MeshStandardNodeMaterial({
      color: 0xf6f4f0,
      normalMap: sourceMat?.normalMap ?? null,
      normalScale: new THREE.Vector2(0.28, 0.28),
      roughness: 0.24,
      metalness: 0.06,
      side: THREE.FrontSide,
      transparent: false,
      depthWrite: true,
    });

    // View-dependent mother-of-pearl iridescence (warm ivory -> soft rose-pearl -> cool opal-ice)
    const ndv = clamp(abs(dot(normalView, positionViewDirection)), float(0.0), float(1.0));
    const fresnel = pow(float(1.0).sub(ndv), float(2.2));
    const pearlWave = sin(ndv.mul(7.5).add(positionLocal.x.mul(1.8)).add(this.uTime.mul(0.22)))
      .mul(0.5)
      .add(0.5);

    const ivoryBase = vec3(0.95, 0.94, 0.92);
    const rosePearl = vec3(0.98, 0.89, 0.93);
    const icePearl = vec3(0.84, 0.93, 0.99);
    const iridTint = mix(rosePearl, icePearl, pearlWave);
    mat.colorNode = mix(ivoryBase, iridTint, fresnel.mul(0.52));

    // Soft internal cabin dome fill so pure pearlescent curves stay sculptural (not flat!) even in deep space
    const skyFill = smoothstep(float(-0.8), float(0.9), normalLocal.y);
    const cavity = smoothstep(float(-1.15), float(0.35), positionLocal.y);
    const ambientCol = mix(vec3(0.18, 0.21, 0.28), vec3(0.38, 0.41, 0.48), skyFill);
    const flightLift = mix(ambientCol, iridTint.mul(0.68), this.uFlightEnergy.mul(0.26));
    mat.emissiveNode = Fn(() =>
      flightLift
        .mul(float(0.54).add(cavity.mul(0.24)))
        .add(iridTint.mul(fresnel.mul(0.34)))
    )();

    mat.opacityNode = this.uOpacity;
    this.pearlMaterials.push(mat);
    return mat;
  }

  private createCoveGlowMaterial(): MeshBasicNodeMaterial {
    const mat = new MeshBasicNodeMaterial({
      color: 0xffffff,
      transparent: false,
      depthWrite: true,
      toneMapped: false,
    });
    const idleCol = vec3(0.92, 0.95, 1.0);
    const warpCol = vec3(0.68, 0.88, 1.0);
    const pulse = sin(this.uTime.mul(1.8)).mul(0.06).add(0.94);
    mat.colorNode = mix(idleCol, warpCol, this.uFlightEnergy.mul(0.75))
      .mul(float(1.0).add(this.uFlightEnergy.mul(0.55)))
      .mul(pulse);
    mat.opacityNode = this.uOpacity;
    this.coveMaterial = mat;
    return mat;
  }

  private createGlassDomeMaterial(): MeshBasicNodeMaterial {
    const mat = new MeshBasicNodeMaterial({
      color: 0xeaf4ff,
      transparent: true,
      depthWrite: false,
      side: THREE.BackSide,
      toneMapped: false,
    });
    const ndv = clamp(abs(dot(normalView, positionViewDirection)), float(0.0), float(1.0));
    const rim = pow(float(1.0).sub(ndv), float(3.4));
    const sheenWave = sin(ndv.mul(5.2).add(positionLocal.x.mul(1.2))).mul(0.5).add(0.5);
    const rimColor = mix(vec3(0.92, 0.96, 1.0), vec3(0.84, 0.91, 1.0), sheenWave);
    const glassOut = Fn(() => {
      // Crystal clear center (zero overdraw in middle of viewport!), subtle pearlescent rim sheen on dome curves
      const alpha = rim.mul(float(0.20).add(this.uFlightEnergy.mul(0.07))).mul(this.uOpacity);
      If(alpha.lessThan(0.004), () => {
        Discard();
      });
      return vec4(rimColor.mul(float(0.95).add(this.uFlightEnergy.mul(0.25))), alpha);
    })();
    mat.colorNode = glassOut.rgb;
    mat.opacityNode = glassOut.a;
    this.glassMaterial = mat;
    return mat;
  }

  public async ensureLoaded(): Promise<void> {
    if (this.loaded || this.loading) return;
    this.loading = true;
    try {
      const raw = await loadRawGlbTemplate('/models/spaceship_canopy.glb', true);
      const findFirstMesh = (name: string): THREE.Mesh | null => {
        const node = raw.getObjectByName(name);
        if (!node) return null;
        if ((node as THREE.Mesh).isMesh) return node as THREE.Mesh;
        let found: THREE.Mesh | null = null;
        node.traverse((ch) => {
          if (!found && (ch as THREE.Mesh).isMesh) found = ch as THREE.Mesh;
        });
        return found;
      };

      const shellSrc = findFirstMesh('Canopy_Shell_Pearl');
      const seatSrc = findFirstMesh('Canopy_Seat_Pearl');
      const coveSrc = findFirstMesh('Canopy_Cove_Glow');
      const glassSrc = findFirstMesh('Canopy_Glass_Dome');

      const baseShellMat = shellSrc
        ? ((Array.isArray(shellSrc.material) ? shellSrc.material[0] : shellSrc.material) as THREE.MeshStandardMaterial)
        : undefined;
      const pearlShellMat = this.createPearlMaterial(baseShellMat);
      const pearlSeatMat = this.createPearlMaterial(baseShellMat);
      const coveMat = this.createCoveGlowMaterial();
      const glassMat = this.createGlassDomeMaterial();

      const addPart = (src: THREE.Mesh | null, mat: THREE.Material, name: string, renderOrder: number) => {
        if (!src) return;
        const mesh = new THREE.Mesh(src.geometry, mat);
        mesh.name = name;
        mesh.castShadow = false;
        mesh.receiveShadow = false;
        mesh.frustumCulled = false;
        mesh.renderOrder = renderOrder;
        this.group.add(mesh);
      };

      addPart(shellSrc, pearlShellMat, 'Canopy_Shell_Pearl', 20);
      addPart(seatSrc, pearlSeatMat, 'Canopy_Seat_Pearl', 21);
      addPart(coveSrc, coveMat, 'Canopy_Cove_Glow', 22);
      addPart(glassSrc, glassMat, 'Canopy_Glass_Dome', 25);

      this.loaded = true;
    } catch (err) {
      console.warn('[canopy] failed to load /models/spaceship_canopy.glb', err);
    } finally {
      this.loading = false;
    }
  }

  public update(params: SpaceshipCanopyUpdateParams): void {
    const dt = Math.min(0.1, Math.max(0.001, params.dt));
    const targetEnable = this.enabled ? 1 : 0;
    const step = dt * DEFAULT_FADE_SPEED;
    if (this.enableMix < targetEnable) this.enableMix = Math.min(1, this.enableMix + step);
    else if (this.enableMix > targetEnable) this.enableMix = Math.max(0, this.enableMix - step);

    const groundHide = Math.max(0, 1 - Math.min(1, params.groundFade * 2.5));
    const targetEffective = this.enableMix * groundHide;
    this.effectiveFade = targetEffective;

    if (!this.loaded || this.effectiveFade < 0.004) {
      this.group.visible = false;
      this.wasInXr = params.inXr;
      return;
    }

    this.group.visible = true;
    this.uTime.value = params.elapsed;
    this.uOpacity.value = this.effectiveFade;

    const targetEnergy = params.camMoveActive
      ? Math.min(1, 0.35 + params.flightSpeed * 0.65)
      : Math.min(0.35, params.flightSpeed * 0.35);
    this.flightEnergy += (targetEnergy - this.flightEnergy) * Math.min(1, dt * 3.5);
    this.uFlightEnergy.value = this.flightEnergy;

    // Only switch materials to transparent during the brief 0.4s dissolve transition for crisp opaque depth sorting
    const isFading = this.effectiveFade < 0.996;
    for (const pm of this.pearlMaterials) {
      if (pm.transparent !== isFading) {
        pm.transparent = isFading;
        pm.needsUpdate = true;
      }
    }
    if (this.coveMaterial && this.coveMaterial.transparent !== isFading) {
      this.coveMaterial.transparent = isFading;
      this.coveMaterial.needsUpdate = true;
    }
    void this.glassMaterial;

    if (params.inXr) {
      if (this.group.parent !== params.xrRig) {
        params.xrRig.add(this.group);
      }
      if ((!this.wasInXr || !this.hasXrSeatPose) && params.xrHeadLocalPos && params.xrHeadLocalQuat) {
        this.recenterSeat(params.xrHeadLocalPos, params.xrHeadLocalQuat);
      }
      this.group.position.copy(this.seatPos);
      this.group.quaternion.copy(this.seatYawQuat);
    } else {
      if (this.group.parent !== this.canopyScene) {
        this.canopyScene.add(this.group);
        this.desktopQuatReady = false;
      }

      const desktopCanopyFov = Math.min(76, params.camera.fov + 18);
      if (this.canopyCamera.fov !== desktopCanopyFov || this.canopyCamera.aspect !== params.camera.aspect) {
        this.canopyCamera.fov = desktopCanopyFov;
        this.canopyCamera.aspect = params.camera.aspect;
        this.canopyCamera.updateProjectionMatrix();
      }
      this.canopyCamera.position.set(0, 0, 0);
      this.canopyCamera.quaternion.copy(params.camera.quaternion);

      if (params.sunDirWorld) {
        this.sunLight.position.copy(params.sunDirWorld).multiplyScalar(6.0);
      }

      if (!this.desktopQuatReady || this.wasInXr) {
        this.desktopQuat.copy(params.camera.quaternion);
        this.desktopQuatReady = true;
        this.group.quaternion.copy(this.desktopQuat);
      } else {
        // Gentle damped follow with clamped angular lag so turning feels organic without ever clipping view
        this.tmpTargetQuat.copy(params.camera.quaternion);
        this.desktopQuat.slerp(this.tmpTargetQuat, Math.min(1, dt * 5.6));

        const maxLagRad = THREE.MathUtils.degToRad(11);
        const angleBetween = this.desktopQuat.angleTo(this.tmpTargetQuat);
        if (angleBetween > maxLagRad) {
          this.desktopQuat.slerp(this.tmpTargetQuat, (angleBetween - maxLagRad) / angleBetween);
        }

        // Subtle aerodynamic banking feel during lateral turns while travelling
        this.tmpDeltaQuat.copy(this.tmpTargetQuat).invert().multiply(this.desktopQuat);
        this.tmpEuler.setFromQuaternion(this.tmpDeltaQuat, 'YXZ');
        const bankRad = THREE.MathUtils.clamp(this.tmpEuler.y * 0.22 * (0.35 + this.flightEnergy * 0.65), -0.04, 0.04);
        this.tmpBankQuat.setFromAxisAngle(this.tmpAxisZ, bankRad);
        this.group.quaternion.copy(this.desktopQuat).multiply(this.tmpBankQuat);
      }
      // Subtle ergonomic desktop vantage: raises the symmetric pearlescent prow, glowing cove line & side sweeps above the dock bar
      this.group.position.set(0, 0.14, 0.06).applyQuaternion(this.group.quaternion);
    }

    this.wasInXr = params.inXr;
  }

  public dispose(): void {
    for (const pm of this.pearlMaterials) pm.dispose();
    this.coveMaterial?.dispose();
    this.glassMaterial?.dispose();
    this.group.clear();
  }
}
