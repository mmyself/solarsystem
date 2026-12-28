import * as THREE from 'three';
import { MeshBasicNodeMaterial } from 'three/webgpu';
import { Fn, acos, clamp, max, normalize, positionLocal, smoothstep, uniform, vec3, vec4, Discard, If } from 'three/tsl';
import type { AppRenderer } from '../core/rendererTypes.ts';
import { attachUniforms } from '../shaders/tslHelpers.ts';
import type { GroundSite, Selection, SpaceDomain } from '../controls/cameraController.ts';
import { clampDustupsWalk, clampIrhoudWalk, sampleDustupsHeightM, sampleIrhoudHeightM } from '../scene/earthLandmarkScene.ts';
import type { JourneyPreset, JourneyStage } from '../controls/cosmicJourney.ts';
import type { ScaleMode, ScaleSystem } from '../core/scaleSystem.ts';
import {
  DIKE_HEADING_OFFSET_RAD,
  GELTING_ENTRANCE_VIEW_COAST,
  clampGeltingWalkPosition,
  dikeHeightAtEnuXZ,
} from '../scene/geltingDikeScene.ts';
import { type DwarfExoticId } from '../scene/dwarfAndExoticLayer.ts';
import { type DeepSkySculptureId } from '../scene/deepSkySculpturesLayer.ts';
import { type ExoticStarId } from '../scene/exoticStarsLayer.ts';
import { type ExtremeCosmosId } from '../scene/extremeCosmosLayer.ts';
import type { InterstellarScene } from '../scene/interstellarScene.ts';
import { marsTerrainHeightM } from '../scene/marsSurfaceScene.ts';
import {
  type GalacticLandmarkId,
  getGalacticCenterScenePos,
  getMagellanicCloudScenePos,
} from '../scene/milkyWay3D.ts';
import type { SkyDome } from '../scene/skyDome.ts';
import type { SolarSystemScene } from '../scene/solarSystemScene.ts';
import { XRPanel, type XrInfoSummary, type XrNavMode } from './xrPanel.ts';

export interface XrCallbacks {
  onSwitchDomain: (domain: SpaceDomain) => void;
  onScaleMode: (mode: ScaleMode) => void;
  onToggleOrbits: () => void;
  onToggleConstellations: () => void;
  onToggleNebulae: () => void;
  onToggleGrid: () => void;
  onTogglePause: () => void;
  onToggleLightPulse: () => void;
  onToggleCanopy: () => boolean;
  onRecenterCanopy: () => void;
  onToggleDikeAurora: () => boolean;
  onCycleDikeWeather: () => void;
  onDikeDayMode: () => void;
  onDikeSunsetMode: () => void;
  onDikeNightMode: () => void;
  onDikeLiveMode: () => void;
  onSetMarsSunset: (sunset: boolean) => void;
  onCycleTimeFactor: () => void;
  onJourneyTogglePlay: () => void;
  onJourneyPrev: () => void;
  onJourneyNext: () => void;
  onJourneyReverse: () => void;
  onJourneySelectStage: (index: number) => void;
  onToggleJourneyPreset: () => void;
  onGroundSiteChange: (site: GroundSite) => void;
  onIrhoudTime: () => void;
  onFindGrab: (ray: THREE.Ray, source: THREE.Object3D) => void;
  onFindRelease: (source?: THREE.Object3D) => void;
  onSelect: (sel: Selection) => void;
  getPanelState: () => {
    domain: SpaceDomain;
    scaleMode: ScaleMode;
    orbits: boolean;
    constellations: boolean;
    nebulae: boolean;
    grid: boolean;
    paused: boolean;
    lightPulse: boolean;
    journeyRunning: boolean;
    journeyPaused: boolean;
    journeyDirection: 'forward' | 'reverse';
    journeyPreset: JourneyPreset;
    journeyStageCount: number;
    journeyStageIndex: number;
    journeyLabel: string;
    dikeAurora: boolean;
    dikeSkyMode: 'day' | 'sunset' | 'night' | 'live';
    dikeWeather: string;
    marsSunset: boolean;
    prehistoric: boolean;
    timeFactorLabel: string;
    canopyEnabled: boolean;
    info: XrInfoSummary | null;
  };
  onSessionStateChange: (inXr: boolean, isAr: boolean) => void;
}

function createVignetteMaterial() {
  const uVignette = uniform(0.0);
  const uFade = uniform(0.0);
  const mat = new MeshBasicNodeMaterial({
    transparent: true,
    depthTest: false,
    depthWrite: false,
    side: THREE.BackSide,
  });
  const outNode = Fn(() => {
    const dir = normalize(positionLocal);
    const rad = acos(clamp(dir.z.negate(), -1.0, 1.0));
    const edge = smoothstep(0.46, 0.92, rad);
    const alpha = max(uFade, clamp(edge.mul(uVignette), 0.0, 0.85));
    If(alpha.lessThanEqual(0.004), () => {
      Discard();
    });
    return vec4(vec3(0.0, 0.0, 0.02), alpha);
  })();
  mat.colorNode = outNode.rgb;
  mat.opacityNode = outNode.a;
  return attachUniforms(mat, { uVignette, uFade });
}

function createReopenTabMesh(): THREE.Mesh {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 72;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = 'rgba(12, 22, 46, 0.88)';
  ctx.fillRect(0, 0, 256, 72);
  ctx.strokeStyle = 'rgba(130, 185, 255, 0.65)';
  ctx.lineWidth = 4;
  ctx.strokeRect(2, 2, 252, 68);
  ctx.fillStyle = '#eaf2ff';
  ctx.font = 'bold 26px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('☰ Menü öffnen', 128, 36);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(0.18, 0.05),
    new THREE.MeshBasicMaterial({ map: tex, transparent: true, side: THREE.DoubleSide })
  );
  mesh.position.set(-0.46, 0.88, -0.74);
  mesh.rotation.y = 0.35;
  mesh.visible = false;
  mesh.name = 'XRReopenTab';
  return mesh;
}

export class XRManager {
  public readonly xrRig = new THREE.Group();
  public readonly hologramRoot = new THREE.Group();
  public inXr = false;
  public isAr = false;
  public navMode: XrNavMode = 'hologram';

  private session: XRSession | null = null;
  private readonly controllers: THREE.XRTargetRaySpace[] = [];
  private readonly grips: THREE.XRGripSpace[] = [];
  private readonly hands: THREE.XRHandSpace[] = [];
  private readonly squeezing = [false, false];
  private readonly raycaster = new THREE.Raycaster();
  private readonly panel: XRPanel;
  private readonly reopenTab: THREE.Mesh;
  private readonly vignetteMat: ReturnType<typeof createVignetteMaterial>;
  private readonly vignetteMesh: THREE.Mesh;
  private panelHidden = false;
  private vignetteLevel = 0;
  private groundFade: { elapsed: number; change: (() => void) | null } | null = null;
  private toggleBtnLatch = [false, false];
  private prevShadowsEnabled = true;
  private panelSyncTimer = 0.2;
  private lastPanelDomain: SpaceDomain = 'solar-system';

  private groundWalkX = 0;
  private groundWalkZ = 0;
  private groundYawRad = 0;
  private xrDikeSpot: 'dike' | 'entrance' = 'dike';
  private xrFlight: {
    startPos: THREE.Vector3;
    endPos: THREE.Vector3;
    lookTarget: THREE.Vector3;
    elapsed: number;
    duration: number;
  } | null = null;

  public get isJourneyMoving(): boolean {
    return this.xrFlight !== null;
  }

  public pauseJourneyMotion(): void {
    this.xrFlight = null;
  }

  private prevGrabPos0 = new THREE.Vector3();
  private prevGrabQuat0 = new THREE.Quaternion();
  private prevTwoHandDist = 0;
  private prevTwoHandMid = new THREE.Vector3();
  private prevTwoHandVec = new THREE.Vector3();

  private snapTurnCooldown = 0;

  private readonly tmpV0 = new THREE.Vector3();
  private readonly tmpV1 = new THREE.Vector3();
  private readonly tmpMid = new THREE.Vector3();
  private readonly tmpVec = new THREE.Vector3();
  private readonly tmpDeltaPos = new THREE.Vector3();
  private readonly tmpForward = new THREE.Vector3();
  private readonly tmpRight = new THREE.Vector3();
  private readonly tmpQuat0 = new THREE.Quaternion();
  private readonly tmpQuat1 = new THREE.Quaternion();
  private readonly tmpMat4 = new THREE.Matrix4();

  constructor(
    private readonly renderer: AppRenderer,
    private readonly scene: THREE.Scene,
    private readonly camera: THREE.PerspectiveCamera,
    private readonly solarScene: SolarSystemScene,
    private readonly interstellarScene: InterstellarScene,
    private readonly skyDome: SkyDome,
    private readonly scaleSystem: ScaleSystem,
    private readonly callbacks: XrCallbacks
  ) {
    this.xrRig.name = 'XRRig';
    this.hologramRoot.name = 'HologramRoot';
    this.scene.add(this.xrRig, this.hologramRoot);

    this.panel = new XRPanel((actionId) => this.handlePanelAction(actionId));
    this.panel.mesh.position.set(-0.52, 1.14, -0.82);
    this.panel.mesh.rotation.y = 0.35;
    this.panel.mesh.visible = false;

    this.reopenTab = createReopenTabMesh();
    this.xrRig.add(this.panel.mesh, this.reopenTab);

    this.vignetteMat = createVignetteMaterial();
    this.vignetteMesh = new THREE.Mesh(new THREE.SphereGeometry(0.28, 24, 16), this.vignetteMat);
    this.vignetteMesh.frustumCulled = false;
    this.vignetteMesh.renderOrder = 999;
    this.vignetteMesh.visible = false;

    this.setupControllers();
  }

  public async checkSupport(): Promise<{ vr: boolean; ar: boolean }> {
    if (!('xr' in navigator) || !navigator.xr) {
      return { vr: false, ar: false };
    }
    try {
      const [vr, ar] = await Promise.all([
        navigator.xr.isSessionSupported('immersive-vr').catch(() => false),
        navigator.xr.isSessionSupported('immersive-ar').catch(() => false),
      ]);
      return { vr, ar };
    } catch {
      return { vr: false, ar: false };
    }
  }

  public async startSession(mode: 'immersive-vr' | 'immersive-ar'): Promise<void> {
    if (!navigator.xr) return;
    if (this.session) {
      await this.session.end();
      return;
    }

    const sessionInit: XRSessionInit = {
      optionalFeatures: ['local-floor', 'bounded-floor', 'hand-tracking'],
    };

    const session = await navigator.xr.requestSession(mode, sessionInit);
    this.session = session;
    this.inXr = true;
    this.isAr = mode === 'immersive-ar';
    this.panelHidden = false;

    this.renderer.xr.enabled = true;
    this.renderer.setPixelRatio(1);
    this.prevShadowsEnabled = this.renderer.shadowMap.enabled;
    this.renderer.shadowMap.enabled = false;
    this.panelSyncTimer = 0.2;
    try {
      const xrCompat = this.renderer.xr as unknown as {
        setFramebufferScaleFactor?: (v: number) => void;
        setFoveation?: (v: number) => void;
      };
      xrCompat.setFramebufferScaleFactor?.(0.82);
      xrCompat.setFoveation?.(1.0);
    } catch {
      /* Older WebXR implementations may not expose setFramebufferScaleFactor/setFoveation */
    }
    await this.renderer.xr.setSession(session);

    this.xrRig.position.set(0, 0, 0);
    this.xrRig.rotation.set(0, 0, 0);
    this.xrRig.add(this.camera);
    this.camera.add(this.vignetteMesh);
    this.vignetteMesh.visible = false;
    this.panel.mesh.visible = true;
    this.reopenTab.visible = false;

    this.solarScene.setXrPerformanceMode(true);
    this.interstellarScene.setXrMode(true);
    this.skyDome.setXrMode(true);
    this.skyDome.setArPassthrough(this.isAr);

    if (this.isAr) {
      this.renderer.setClearColor(0x000000, 0);
    } else {
      this.renderer.setClearColor(0x03040a, 1);
    }

    this.applyNavMode('hologram');
    this.callbacks.onSessionStateChange(true, this.isAr);

    session.addEventListener('end', () => {
      this.onSessionEnded();
    });
  }

  private onSessionEnded(): void {
    this.session = null;
    this.inXr = false;
    this.isAr = false;
    this.panel.mesh.visible = false;
    this.reopenTab.visible = false;
    this.vignetteMesh.visible = false;
    this.camera.remove(this.vignetteMesh);
    this.groundFade = null;
    this.vignetteMat.uniforms.uFade.value = 0;
    this.callbacks.onGroundSiteChange('none');

    this.scene.add(this.camera);
    this.scene.add(this.solarScene.solarRoot);
    this.scene.add(this.interstellarScene.root);

    for (const grp of [this.solarScene.solarRoot, this.interstellarScene.root]) {
      grp.position.set(0, 0, 0);
      grp.rotation.set(0, 0, 0);
      grp.scale.setScalar(1);
    }

    this.xrRig.position.set(0, 0, 0);
    this.xrRig.rotation.set(0, 0, 0);

    this.renderer.xr.enabled = false;
    this.renderer.shadowMap.enabled = this.prevShadowsEnabled;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setClearColor(0x03040a, 1);

    this.solarScene.setXrPerformanceMode(false);
    this.interstellarScene.setXrMode(false);
    this.skyDome.setXrMode(false);
    this.skyDome.setArPassthrough(false);
    this.callbacks.onSessionStateChange(false, false);
  }

  private setupControllers(): void {
    const rayGeo = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(0, 0, -6),
    ]);
    const rayMat = new THREE.LineBasicMaterial({
      color: 0x7fb2ff,
      transparent: true,
      opacity: 0.75,
    });
    const dotGeo = new THREE.SphereGeometry(0.012, 12, 12);
    const dotMat = new THREE.MeshBasicMaterial({ color: 0xaad4ff });

    for (let i = 0; i < 2; i++) {
      const controller = this.renderer.xr.getController(i);
      controller.add(new THREE.Line(rayGeo, rayMat));
      controller.addEventListener('selectstart', () => this.onRaySelect(controller));
      controller.addEventListener('selectend', () => this.callbacks.onFindRelease(controller));
      controller.addEventListener('disconnected', () => this.callbacks.onFindRelease(controller));
      controller.addEventListener('squeezestart', () => this.onSqueezeStart(i));
      controller.addEventListener('squeezeend', () => {
        this.squeezing[i] = false;
      });
      this.xrRig.add(controller);
      this.controllers.push(controller);

      const grip = this.renderer.xr.getControllerGrip(i);
      grip.add(new THREE.Mesh(dotGeo, dotMat));
      this.xrRig.add(grip);
      this.grips.push(grip);

      const hand = this.renderer.xr.getHand(i);
      // The target-ray controller already receives select for tracked hands.
      this.xrRig.add(hand);
      this.hands.push(hand);
    }
  }

  public applyNavMode(mode: XrNavMode): void {
    this.navMode = mode;
    if (!this.inXr) return;

    if (mode !== 'hologram' && mode !== 'freeflight') {
      this.xrFlight = null;
      this.callbacks.onSwitchDomain('solar-system');
      this.callbacks.onGroundSiteChange(mode === 'ground-gelting' ? 'gelting'
        : mode === 'ground-irhoud' ? 'irhoud' : mode === 'ground-dustups' ? 'dustups' : 'mars');
      this.scene.add(this.solarScene.solarRoot);
      this.scene.add(this.interstellarScene.root);
      this.solarScene.solarRoot.visible = false;
      this.interstellarScene.root.visible = false;
      this.groundWalkX = mode === 'ground-irhoud' ? 12.2 : 0;
      this.groundWalkZ = 0;
      this.groundYawRad = THREE.MathUtils.degToRad(mode === 'ground-irhoud' ? -96 : mode === 'ground-dustups' ? -18 : 0);
      this.xrDikeSpot = 'dike';
      this.xrRig.position.set(0, 0, 0);
      this.xrRig.rotation.set(0, 0, 0);
      return;
    }

    this.callbacks.onGroundSiteChange('none');
    const domain = this.callbacks.getPanelState().domain;
    const activeRoot = domain === 'interstellar' ? this.interstellarScene.root : this.solarScene.solarRoot;
    const inactiveRoot = domain === 'interstellar' ? this.solarScene.solarRoot : this.interstellarScene.root;

    this.scene.add(inactiveRoot);
    inactiveRoot.visible = false;
    inactiveRoot.position.set(0, 0, 0);
    inactiveRoot.rotation.set(0, 0, 0);
    inactiveRoot.scale.setScalar(1);

    activeRoot.visible = true;
    this.xrRig.rotation.set(0, 0, 0);

    if (mode === 'hologram') {
      this.xrRig.position.set(0, 0, 0);
      this.hologramRoot.position.set(0, 1.15, -1.05);
      this.hologramRoot.rotation.set(0.18, 0, 0);
      const refRadius = domain === 'interstellar' ? 1400 : Math.max(25, this.scaleSystem.getOuterRadius());
      this.hologramRoot.scale.setScalar(0.65 / refRadius);
      this.hologramRoot.add(activeRoot);
    } else {
      this.scene.add(activeRoot);
      activeRoot.position.set(0, 0, 0);
      activeRoot.rotation.set(0, 0, 0);
      activeRoot.scale.setScalar(1);
      if (domain === 'interstellar') {
        this.xrRig.position.set(0, 180, 420);
      } else {
        const outer = this.scaleSystem.getOuterRadius();
        this.xrRig.position.set(0, outer * 0.25, outer * 1.1);
      }
      this.xrRig.lookAt(0, 0, 0);
    }
  }

  public getHeadLocalPose(outPos: THREE.Vector3, outQuat: THREE.Quaternion): void {
    outPos.copy(this.camera.position);
    outQuat.copy(this.camera.quaternion);
  }

  public syncGroundEnuFrame(enuBasisQuat: THREE.Quaternion): void {
    if (!this.inXr || !this.navMode.startsWith('ground-')) return;
    this.tmpQuat1.setFromAxisAngle(this.tmpV0.set(0, 1, 0), this.groundYawRad);
    this.xrRig.quaternion.copy(enuBasisQuat).multiply(this.tmpQuat1);
    const groundY =
      this.navMode === 'ground-gelting'
        ? dikeHeightAtEnuXZ(this.groundWalkX, this.groundWalkZ)
        : this.navMode === 'ground-irhoud' ? sampleIrhoudHeightM(this.groundWalkX, this.groundWalkZ)
          : this.navMode === 'ground-dustups' ? sampleDustupsHeightM(this.groundWalkX, this.groundWalkZ)
            : marsTerrainHeightM(this.groundWalkX, this.groundWalkZ);
    this.tmpV1.set(this.groundWalkX, groundY, this.groundWalkZ).applyQuaternion(enuBasisQuat);
    this.xrRig.position.copy(this.tmpV1);
  }

  public flyToJourneyStage(stage: JourneyStage): void {
    if (!this.inXr) return;
    this.xrFlight = null;

    if (stage.domain === 'solar-system') {
      if (stage.solarMode === 'gelting-dike-land') {
        this.applyNavMode('ground-gelting');
        return;
      }
      if (stage.solarMode === 'mars-land') {
        this.applyNavMode('ground-mars');
        return;
      }
      if (this.navMode.startsWith('ground-')) {
        this.applyNavMode('freeflight');
      } else if (this.callbacks.getPanelState().domain !== 'solar-system') {
        this.callbacks.onSwitchDomain('solar-system');
        this.applyNavMode('freeflight');
      } else if (this.navMode === 'hologram') {
        this.applyNavMode('freeflight');
      }

      const target = new THREE.Vector3(0, 0, 0);
      const offset = new THREE.Vector3(0, 14, 34);
      if (stage.exoticSolarId) {
        const ex = this.solarScene.dwarfExoticLayer.byId.get(stage.exoticSolarId);
        if (ex) {
          this.callbacks.onSelect({ type: 'body', id: `exotic:${ex.def.id}` });
          target.set(ex.worldPos.x, ex.worldPos.y, ex.worldPos.z);
          const off = Math.max(0.32, ex.def.visualRadius) * 4.0;
          offset.set(off * 0.6, off * 0.28, off * 0.78);
        }
      } else if (stage.solarMode === 'didymos-flyby') {
        const d = this.solarScene.detailAsteroid.worldPos;
        target.set(d.x, d.y, d.z);
        offset.set(0.35, 0.32, 1.05);
      } else if (stage.solarMode === 'l2-observatories') {
        const l2 = this.solarScene.spacecraftLayer.l2CenterWorldPos;
        target.set(l2.x, l2.y, l2.z);
        offset.set(1.45, 0.55, 1.65);
      } else if (stage.solarBodyId) {
        const b = this.solarScene.bodyById.get(stage.solarBodyId);
        if (b) {
          b.pivot.getWorldPosition(target);
          const dist = Math.max(0.45, b.currentRadius * 3.8);
          offset.set(dist * 0.65, dist * 0.25, dist * 0.72);
        }
      } else {
        const outer = this.scaleSystem.getOuterRadius();
        offset.set(0, outer * 0.35, outer * 1.15);
      }
      const endPos = target.clone().add(offset);
      this.xrFlight = {
        startPos: this.xrRig.position.clone(),
        endPos,
        lookTarget: target,
        elapsed: 0,
        duration: Math.max(2.0, Math.min(7.5, stage.flightDurationSec * 0.72)),
      };
      return;
    }

    // Interstellar stages
    if (this.navMode !== 'freeflight' || this.callbacks.getPanelState().domain !== 'interstellar') {
      this.callbacks.onSwitchDomain('interstellar');
      this.applyNavMode('freeflight');
    }

    let endPos = new THREE.Vector3(0, 180, 1_350);
    const lookTarget = new THREE.Vector3(0, 0, 0);
    const gid = stage.galacticId;
    if (stage.exoticStarId) {
      this.interstellarScene.ensureInitialized();
      this.interstellarScene.exoticStarsLayer.ensureBuilt(stage.exoticStarId);
      const ex = this.interstellarScene.exoticStarsLayer.byId.get(stage.exoticStarId);
      if (ex) {
        this.callbacks.onSelect({ type: 'exoticStar', exoticStar: ex.def });
        lookTarget.set(ex.posLy.x, ex.posLy.y, ex.posLy.z);
        const off = Math.max(7.5, ex.def.visualRadius * 2.9);
        endPos = lookTarget.clone().add(new THREE.Vector3(off * 0.55, off * 0.35, off * 0.8));
      }
    } else if (stage.deepSkySculptureId) {
      this.interstellarScene.ensureInitialized();
      this.interstellarScene.deepSkySculpturesLayer.ensureBuilt(stage.deepSkySculptureId);
      const sc = this.interstellarScene.deepSkySculpturesLayer.byId.get(stage.deepSkySculptureId);
      if (sc) {
        this.callbacks.onSelect({ type: 'deepSkySculpture', sculpture: sc.def });
        lookTarget.set(sc.posLy.x, sc.posLy.y, sc.posLy.z);
        const off = Math.max(18, sc.def.visualRadius * 2.6);
        endPos = lookTarget.clone().add(new THREE.Vector3(off * 0.55, off * 0.28, off * 0.8));
      }
    } else if (stage.extremeCosmosId) {
      this.interstellarScene.ensureInitialized();
      this.interstellarScene.extremeCosmosLayer.ensureBuilt(stage.extremeCosmosId);
      const ec = this.interstellarScene.extremeCosmosLayer.byId.get(stage.extremeCosmosId);
      if (ec) {
        this.callbacks.onSelect({ type: 'extremeCosmos', object: ec.def });
        lookTarget.set(ec.posLy.x, ec.posLy.y, ec.posLy.z);
        const off = ec.def.visualRadius * 2.7;
        endPos = lookTarget.clone().add(new THREE.Vector3(off * 0.5, off * 0.42, off * 0.8));
      }
    } else if (gid === 'sgr-a') {
      const t = getGalacticCenterScenePos();
      lookTarget.copy(t);
      endPos = t.clone().add(new THREE.Vector3(320, 140, 220));
    } else if (gid === 'milky-way') {
      const t = getGalacticCenterScenePos();
      lookTarget.copy(t);
      endPos = t.clone().add(new THREE.Vector3(24_000, 48_000, 68_000));
    } else if (gid === 'local-group') {
      endPos = new THREE.Vector3(180_000, 620_000, 1_900_000);
    } else if (gid === 'cosmos-all') {
      endPos = new THREE.Vector3(-8_000_000, 32_000_000, 75_000_000);
    } else if (gid === 'deep-field') {
      endPos = new THREE.Vector3(0, 55_000_000, 195_000_000);
    } else if (gid === 'laniakea') {
      endPos = new THREE.Vector3(45_000_000, 145_000_000, 380_000_000);
    } else if (gid === 'cosmic-web') {
      endPos = new THREE.Vector3(0, 780_000_000, 2_850_000_000);
    } else if (gid === 'observable-universe') {
      endPos = new THREE.Vector3(0, 8_000_000_000, 34_000_000_000);
    }

    this.xrFlight = {
      startPos: this.xrRig.position.clone(),
      endPos,
      lookTarget,
      elapsed: 0,
      duration: Math.max(2.5, Math.min(8.5, stage.flightDurationSec * 0.78)),
    };
  }

  private setPanelHidden(hidden: boolean): void {
    this.panelHidden = hidden;
    this.panel.mesh.visible = !hidden;
    this.reopenTab.visible = hidden;
  }

  private handlePanelAction(id: string): void {
    if (this.groundFade) return;
    if (id === 'panel:hide') {
      this.setPanelHidden(true);
      return;
    }
    if (id === 'domain:solar-system') {
      this.callbacks.onSwitchDomain('solar-system');
      if (this.navMode.startsWith('ground-')) {
        this.applyNavMode('hologram');
      } else {
        this.applyNavMode(this.navMode);
      }
    } else if (id === 'domain:interstellar') {
      this.callbacks.onSwitchDomain('interstellar');
      if (this.navMode.startsWith('ground-')) {
        this.applyNavMode('freeflight');
      } else {
        this.applyNavMode(this.navMode);
      }
    } else if (id === 'mode:ground-gelting' || id === 'mode:ground-dustups' || id === 'mode:ground-irhoud' || id === 'mode:ground-mars') {
      const mode = id === 'mode:ground-gelting' ? 'ground-gelting' : id === 'mode:ground-dustups' ? 'ground-dustups'
        : id === 'mode:ground-irhoud' ? 'ground-irhoud' : 'ground-mars';
      this.groundFade = { elapsed: 0, change: () => this.applyNavMode(mode) };
    } else if (id === 'ground:excavation' || id === 'ground:plain') {
      this.groundFade = { elapsed: 0, change: () => {
        this.callbacks.onFindRelease();
        this.groundWalkX = id === 'ground:plain' ? 12.2 : -.75;
        this.groundWalkZ = id === 'ground:excavation' && this.callbacks.getPanelState().prehistoric ? -4 : 0;
        this.groundYawRad = THREE.MathUtils.degToRad(id === 'ground:plain' ? -96 : -270);
        this.setPanelHidden(true);
      } };
    } else if (id === 'ground:time') {
      this.callbacks.onIrhoudTime();
    } else if (id === 'ground:exit') {
      this.groundFade = { elapsed: 0, change: () => this.applyNavMode('freeflight') };
    } else if (id === 'ground:aurora') {
      this.callbacks.onToggleDikeAurora();
    } else if (id === 'ground:dike-day') {
      this.callbacks.onDikeDayMode();
    } else if (id === 'ground:dike-sunset') {
      this.callbacks.onDikeSunsetMode();
    } else if (id === 'ground:dike-weather') {
      this.callbacks.onCycleDikeWeather();
    } else if (id === 'ground:dike-night') {
      this.callbacks.onDikeNightMode();
    } else if (id === 'ground:dike-live') {
      this.callbacks.onDikeLiveMode();
    } else if (id === 'ground:dike-spot') {
      if (this.xrDikeSpot === 'dike') {
        this.xrDikeSpot = 'entrance';
        const c = Math.cos(DIKE_HEADING_OFFSET_RAD);
        const s = Math.sin(DIKE_HEADING_OFFSET_RAD);
        this.groundWalkX = GELTING_ENTRANCE_VIEW_COAST.u * c + GELTING_ENTRANCE_VIEW_COAST.z * s;
        this.groundWalkZ = -GELTING_ENTRANCE_VIEW_COAST.u * s + GELTING_ENTRANCE_VIEW_COAST.z * c;
        this.groundYawRad = THREE.MathUtils.degToRad(-148);
      } else {
        this.xrDikeSpot = 'dike';
        this.groundWalkX = 0;
        this.groundWalkZ = 0;
        this.groundYawRad = 0;
      }
    } else if (id === 'ground:mars-day') {
      this.callbacks.onSetMarsSunset(false);
    } else if (id === 'ground:mars-sunset') {
      this.callbacks.onSetMarsSunset(true);
    } else if (id === 'mode:hologram') {
      this.applyNavMode('hologram');
    } else if (id === 'mode:freeflight') {
      this.applyNavMode('freeflight');
    } else if (id === 'journey:toggle') {
      this.callbacks.onJourneyTogglePlay();
    } else if (id === 'journey:prev') {
      this.callbacks.onJourneyPrev();
    } else if (id === 'journey:next') {
      this.callbacks.onJourneyNext();
    } else if (id === 'journey:reverse') {
      this.callbacks.onJourneyReverse();
    } else if (id === 'preset:toggle') {
      this.callbacks.onToggleJourneyPreset();
    } else if (id.startsWith('explore:')) {
      this.xrFlight = null;
      const parts = id.split(':');
      const kind = parts[1];
      const targetId = parts.slice(2).join(':');
      if (kind === 'exotic') {
        if (this.callbacks.getPanelState().domain !== 'solar-system') {
          this.callbacks.onSwitchDomain('solar-system');
        }
        if (this.navMode !== 'freeflight') this.applyNavMode('freeflight');
        const ex = this.solarScene.dwarfExoticLayer.byId.get(targetId as DwarfExoticId);
        if (ex) {
          this.callbacks.onSelect({ type: 'body', id: `exotic:${ex.def.id}` });
          const off = Math.max(0.32, ex.def.visualRadius) * 4.0;
          const lookTarget = new THREE.Vector3(ex.worldPos.x, ex.worldPos.y, ex.worldPos.z);
          this.xrFlight = {
            startPos: this.xrRig.position.clone(),
            endPos: lookTarget.clone().add(new THREE.Vector3(off * 0.5, off * 0.3, off * 0.8)),
            lookTarget,
            elapsed: 0,
            duration: 2.2,
          };
        }
      } else {
        if (this.callbacks.getPanelState().domain !== 'interstellar') {
          this.callbacks.onSwitchDomain('interstellar');
        }
        if (this.navMode !== 'freeflight') this.applyNavMode('freeflight');
        this.interstellarScene.ensureInitialized();
        if (kind === 'exstar') {
          this.interstellarScene.exoticStarsLayer.ensureBuilt(targetId as ExoticStarId);
          const ex = this.interstellarScene.exoticStarsLayer.byId.get(targetId as ExoticStarId);
          if (ex) {
            this.callbacks.onSelect({ type: 'exoticStar', exoticStar: ex.def });
            const off = Math.max(7.5, ex.def.visualRadius * 2.9);
            const lookTarget = new THREE.Vector3(ex.posLy.x, ex.posLy.y, ex.posLy.z);
            this.xrFlight = {
              startPos: this.xrRig.position.clone(),
              endPos: lookTarget.clone().add(new THREE.Vector3(off * 0.55, off * 0.35, off * 0.8)),
              lookTarget,
              elapsed: 0,
              duration: 2.4,
            };
          }
        } else if (kind === 'dsculpt') {
          this.interstellarScene.deepSkySculpturesLayer.ensureBuilt(targetId as DeepSkySculptureId);
          const sc = this.interstellarScene.deepSkySculpturesLayer.byId.get(
            targetId as DeepSkySculptureId
          );
          if (sc) {
            this.callbacks.onSelect({ type: 'deepSkySculpture', sculpture: sc.def });
            const off = Math.max(18, sc.def.visualRadius * 2.6);
            const lookTarget = new THREE.Vector3(sc.posLy.x, sc.posLy.y, sc.posLy.z);
            this.xrFlight = {
              startPos: this.xrRig.position.clone(),
              endPos: lookTarget.clone().add(new THREE.Vector3(off * 0.55, off * 0.28, off * 0.8)),
              lookTarget,
              elapsed: 0,
              duration: 2.5,
            };
          }
        } else if (kind === 'extcos') {
          this.interstellarScene.extremeCosmosLayer.ensureBuilt(targetId as ExtremeCosmosId);
          const ec = this.interstellarScene.extremeCosmosLayer.byId.get(targetId as ExtremeCosmosId);
          if (ec) {
            this.callbacks.onSelect({ type: 'extremeCosmos', object: ec.def });
            const off = ec.def.visualRadius * 2.7;
            const lookTarget = new THREE.Vector3(ec.posLy.x, ec.posLy.y, ec.posLy.z);
            this.xrFlight = {
              startPos: this.xrRig.position.clone(),
              endPos: lookTarget.clone().add(new THREE.Vector3(off * 0.5, off * 0.42, off * 0.8)),
              lookTarget,
              elapsed: 0,
              duration: 2.6,
            };
          }
        }
      }
    } else if (id.startsWith('stage:')) {
      const idx = Number(id.slice(6));
      if (Number.isInteger(idx)) {
        this.callbacks.onJourneySelectStage(idx);
      }
    } else if (id === 'time:cycle') {
      this.callbacks.onCycleTimeFactor();
    } else if (id.startsWith('scale:')) {
      const m = id.slice(6) as ScaleMode;
      this.callbacks.onScaleMode(m);
      if (this.navMode === 'hologram') {
        const outer = Math.max(25, this.scaleSystem.getOuterRadius());
        this.hologramRoot.scale.setScalar(0.65 / outer);
      }
    } else if (id === 'toggle:orbits') this.callbacks.onToggleOrbits();
    else if (id === 'toggle:constellations') this.callbacks.onToggleConstellations();
    else if (id === 'toggle:nebulae') this.callbacks.onToggleNebulae();
    else if (id === 'toggle:grid') this.callbacks.onToggleGrid();
    else if (id === 'toggle:pause') this.callbacks.onTogglePause();
    else if (id === 'toggle:lightpulse') this.callbacks.onToggleLightPulse();
    else if (id === 'canopy:toggle') {
      const enabled = this.callbacks.onToggleCanopy();
      if (enabled && this.navMode === 'hologram') {
        this.applyNavMode('freeflight');
      }
      if (enabled) this.callbacks.onRecenterCanopy();
    } else if (id === 'canopy:recenter') {
      this.callbacks.onRecenterCanopy();
    } else if (id === 'action:sol') {
      this.callbacks.onSelect({ type: 'sol' });
      if (this.navMode === 'freeflight') {
        this.xrRig.position.set(0, 14, 34);
      }
    } else if (id.startsWith('jump:')) {
      const nebId = id.slice(5);
      const neb = this.interstellarScene.nebulaById.get(nebId);
      if (neb) {
        this.callbacks.onSelect({ type: 'nebula', nebula: neb.nebula });
        if (this.navMode === 'freeflight') {
          const offset = Math.max(24, neb.visualSize * 1.4);
          this.xrRig.position.set(neb.posLy.x, neb.posLy.y + offset * 0.2, neb.posLy.z + offset);
        }
      }
    } else if (id.startsWith('quick:')) {
      const key = id.slice(6);
      if (key === 'didymos') {
        this.callbacks.onSelect({ type: 'body', id: 'didymos' });
        if (this.navMode === 'freeflight') {
          const d = this.solarScene.detailAsteroid.worldPos;
          this.xrRig.position.set(d.x, d.y + 0.35, d.z + 1.15);
        }
      } else if (key === 'comet') {
        this.callbacks.onSelect({ type: 'body', id: 'comet' });
        if (this.navMode === 'freeflight') {
          const c = this.solarScene.comet.worldPos;
          this.xrRig.position.set(c.x + 1.4, c.y + 0.55, c.z + 1.6);
        }
      } else if (key === 'l2') {
        this.callbacks.onSelect({ type: 'body', id: 'l2' });
        if (this.navMode === 'freeflight') {
          const l2 = this.solarScene.spacecraftLayer.l2CenterWorldPos;
          this.xrRig.position.set(l2.x + 1.45, l2.y + 0.55, l2.z + 1.65);
        }
      } else if (key === 'jwst' || key === 'roman' || key === 'voyager-1') {
        this.callbacks.onSelect({ type: 'spacecraft', id: key });
        if (this.navMode === 'freeflight') {
          const sc = this.solarScene.spacecraftLayer.byId.get(key);
          if (sc) {
            const r = Math.max(0.05, sc.def.modelRadius);
            this.xrRig.position.set(sc.worldPos.x, sc.worldPos.y + r * 1.6, sc.worldPos.z + r * 4.2);
          }
        }
      } else {
        const gidMap: Record<string, GalacticLandmarkId> = {
          'sgr-a': 'sgr-a',
          'milky-way': 'milky-way',
          'deep-field': 'deep-field',
          'cosmic-web': 'cosmic-web',
          cmb: 'observable-universe',
        };
        const gid = gidMap[key];
        if (gid) {
          this.callbacks.onSelect({ type: 'galactic', id: gid });
          if (this.navMode !== 'freeflight') this.applyNavMode('freeflight');
          if (gid === 'sgr-a') {
            const t = getGalacticCenterScenePos();
            this.xrRig.position.set(t.x, t.y + 120, t.z + 320);
          } else if (gid === 'milky-way') {
            const t = getGalacticCenterScenePos();
            this.xrRig.position.set(t.x, t.y + 42_000, t.z + 75_000);
          } else if (gid === 'deep-field') {
            this.xrRig.position.set(0, 55_000_000, 185_000_000);
          } else if (gid === 'cosmic-web') {
            this.xrRig.position.set(0, 750_000_000, 2_800_000_000);
          } else if (gid === 'observable-universe') {
            this.xrRig.position.set(0, 10_000_000_000, 38_000_000_000);
          }
          this.xrRig.lookAt(0, 0, 0);
        }
      }
    }
    this.panelSyncTimer = 0.2;
  }

  private onRaySelect(raySource: THREE.Object3D): void {
    this.tmpMat4.identity().extractRotation(raySource.matrixWorld);
    this.raycaster.ray.origin.setFromMatrixPosition(raySource.matrixWorld);
    this.raycaster.ray.direction.set(0, 0, -1).applyMatrix4(this.tmpMat4);

    if (this.panelHidden && this.reopenTab.visible) {
      const tabHits = this.raycaster.intersectObject(this.reopenTab, false);
      if (tabHits.length > 0) {
        this.setPanelHidden(false);
        return;
      }
    }

    if (!this.panelHidden && this.panel.mesh.visible) {
      const panelHits = this.raycaster.intersectObject(this.panel.mesh, false);
      if (panelHits.length > 0 && panelHits[0].uv) {
        this.panel.handleHitUv(panelHits[0].uv);
        return;
      }
    }

    if (this.navMode === 'ground-irhoud' && !this.groundFade) {
      this.callbacks.onFindGrab(this.raycaster.ray, raySource);
    }
    if (this.navMode.startsWith('ground-')) return;

    const domain = this.callbacks.getPanelState().domain;
    if (domain === 'interstellar') {
      const hits = this.raycaster.intersectObjects(this.interstellarScene.selectableMeshes, false);
      if (hits.length > 0) {
        const ud = hits[0].object.userData;
        if (ud.interstellarType === 'sol') {
          this.callbacks.onSelect({ type: 'sol' });
          if (this.navMode === 'freeflight') this.xrRig.position.set(0, 14, 34);
        } else if (ud.interstellarType === 'nebula' && ud.nebulaId) {
          const neb = this.interstellarScene.nebulaById.get(ud.nebulaId as string);
          if (neb) {
            this.callbacks.onSelect({ type: 'nebula', nebula: neb.nebula });
            if (this.navMode === 'freeflight') {
              const offset = Math.max(24, neb.visualSize * 1.4);
              this.xrRig.position.set(neb.posLy.x, neb.posLy.y + offset * 0.2, neb.posLy.z + offset);
            }
          }
        } else if (ud.interstellarType === 'exoticStar' && ud.exoticStarId) {
          const ex = this.interstellarScene.exoticStarsLayer.byId.get(ud.exoticStarId as ExoticStarId);
          if (ex) {
            this.interstellarScene.exoticStarsLayer.ensureBuilt(ex.def.id);
            this.callbacks.onSelect({ type: 'exoticStar', exoticStar: ex.def });
            if (this.navMode === 'freeflight') {
              const off = Math.max(7.5, ex.def.visualRadius * 2.9);
              this.xrRig.position.set(ex.posLy.x, ex.posLy.y + off * 0.3, ex.posLy.z + off);
            }
          }
        } else if (ud.interstellarType === 'deepSkySculpture' && ud.sculptureId) {
          const sc = this.interstellarScene.deepSkySculpturesLayer.byId.get(
            ud.sculptureId as DeepSkySculptureId
          );
          if (sc) {
            this.interstellarScene.deepSkySculpturesLayer.ensureBuilt(sc.def.id);
            this.callbacks.onSelect({ type: 'deepSkySculpture', sculpture: sc.def });
            if (this.navMode === 'freeflight') {
              const off = Math.max(18, sc.def.visualRadius * 2.6);
              this.xrRig.position.set(sc.posLy.x, sc.posLy.y + off * 0.25, sc.posLy.z + off);
            }
          }
        } else if (ud.interstellarType === 'extremeCosmos' && ud.extremeId) {
          const ec = this.interstellarScene.extremeCosmosLayer.byId.get(
            ud.extremeId as ExtremeCosmosId
          );
          if (ec) {
            this.interstellarScene.extremeCosmosLayer.ensureBuilt(ec.def.id);
            this.callbacks.onSelect({ type: 'extremeCosmos', object: ec.def });
            if (this.navMode === 'freeflight') {
              const off = ec.def.visualRadius * 2.7;
              this.xrRig.position.set(ec.posLy.x, ec.posLy.y + off * 0.25, ec.posLy.z + off);
            }
          }
        } else if (ud.interstellarType === 'galactic' && ud.galacticId) {
          const gid = ud.galacticId as GalacticLandmarkId;
          this.callbacks.onSelect({ type: 'galactic', id: gid });
          if (this.navMode === 'freeflight') {
            if (gid === 'sgr-a' || gid === 'milky-way') {
              const target = getGalacticCenterScenePos();
              this.xrRig.position.set(target.x, target.y + 4_000, target.z + 8_000);
            } else if (gid === 'lmc' || gid === 'smc') {
              const target = getMagellanicCloudScenePos(gid);
              const off = gid === 'lmc' ? 44_000 : 28_000;
              this.xrRig.position.set(target.x, target.y + off * 0.25, target.z + off);
            }
          }
        } else if (ud.interstellarType === 'galaxy' && ud.galaxyId) {
          const gh = this.interstellarScene.extragalacticScene.galaxyById.get(ud.galaxyId as string);
          if (gh) {
            this.callbacks.onSelect({ type: 'galaxy', galaxy: gh.galaxy });
            if (this.navMode === 'freeflight') {
              const off = Math.max(gh.visualWidth * 1.4, 28_000);
              this.xrRig.position.set(gh.posLy.x, gh.posLy.y + off * 0.2, gh.posLy.z + off);
            }
          }
        } else if (ud.interstellarType === 'star' && ud.starName) {
          const st = this.interstellarScene.starByName.get(ud.starName as string);
          if (st) {
            this.callbacks.onSelect({ type: 'star', star: st.star });
            if (this.navMode === 'freeflight') {
              this.xrRig.position.set(st.posLy.x, st.posLy.y + 3, st.posLy.z + 8);
            }
          }
        }
      }
      return;
    }

    const bodyHits = this.raycaster.intersectObjects(this.solarScene.selectableMeshes, false);
    if (bodyHits.length > 0) {
      const ud = bodyHits[0].object.userData;
      if (ud.spacecraftId) {
        const scId = ud.spacecraftId as string;
        this.callbacks.onSelect({ type: 'spacecraft', id: scId });
        if (this.navMode === 'freeflight') {
          const sc = this.solarScene.spacecraftLayer.byId.get(scId);
          if (sc) {
            const off = Math.max(0.08, sc.def.modelRadius * 3.8);
            this.xrRig.position.set(sc.worldPos.x, sc.worldPos.y + off * 0.25, sc.worldPos.z + off);
          }
        }
        return;
      }
      const bodyId = ud.bodyId as string | undefined;
      if (bodyId) {
        this.callbacks.onSelect({ type: 'body', id: bodyId });
        if (this.navMode === 'freeflight') {
          if (bodyId === 'didymos') {
            const d = this.solarScene.detailAsteroid.worldPos;
            this.xrRig.position.set(d.x, d.y + 0.35, d.z + 1.15);
            return;
          }
          if (bodyId === 'comet') {
            const c = this.solarScene.comet.worldPos;
            this.xrRig.position.set(c.x + 1.4, c.y + 0.55, c.z + 1.6);
            return;
          }
          if (bodyId === 'l2') {
            const l2 = this.solarScene.spacecraftLayer.l2CenterWorldPos;
            this.xrRig.position.set(l2.x + 1.45, l2.y + 0.55, l2.z + 1.65);
            return;
          }
          if (bodyId.startsWith('exotic:')) {
            const ex = this.solarScene.dwarfExoticLayer.byId.get(bodyId.slice(7));
            if (ex) {
              const off = Math.max(0.24, ex.def.visualRadius) * 4.0;
              this.xrRig.position.set(ex.worldPos.x, ex.worldPos.y + off * 0.25, ex.worldPos.z + off);
            }
            return;
          }
          const b = this.solarScene.bodyById.get(bodyId);
          if (b) {
            const worldTarget = this.tmpV1;
            b.pivot.getWorldPosition(worldTarget);
            const offset = Math.max(0.15, b.currentRadius * 3.8);
            this.xrRig.position.copy(worldTarget).add(this.tmpV0.set(0, offset * 0.25, offset));
          }
        }
      }
    }
  }

  private onSqueezeStart(idx: number): void {
    this.squeezing[idx] = true;
    if (this.navMode !== 'hologram') return;

    if (this.squeezing[0] && this.squeezing[1]) {
      const p0 = this.tmpV0.setFromMatrixPosition(this.grips[0].matrixWorld);
      const p1 = this.tmpV1.setFromMatrixPosition(this.grips[1].matrixWorld);
      this.prevTwoHandDist = Math.max(0.05, p0.distanceTo(p1));
      this.prevTwoHandMid.addVectors(p0, p1).multiplyScalar(0.5);
      this.prevTwoHandVec.subVectors(p1, p0).normalize();
    } else {
      const g = this.grips[idx];
      this.prevGrabPos0.setFromMatrixPosition(g.matrixWorld);
      this.prevGrabQuat0.setFromRotationMatrix(g.matrixWorld);
    }
  }

  public update(dt: number): void {
    if (!this.inXr || !this.session) return;

    this.panelSyncTimer += dt;
    if (this.panelSyncTimer >= 0.2) {
      this.panelSyncTimer = 0;
      const pState = this.callbacks.getPanelState();
      this.lastPanelDomain = pState.domain;
      this.panel.render({ navMode: this.navMode, dikeSpot: this.xrDikeSpot, ...pState });
    }

    // Controller laser hover highlight on wrist panel & B/Y toggle check
    let hoverUv: THREE.Vector2 | null = null;
    if (!this.panelHidden && this.panel.mesh.visible) {
      for (const c of this.controllers) {
        this.tmpMat4.identity().extractRotation(c.matrixWorld);
        this.raycaster.ray.origin.setFromMatrixPosition(c.matrixWorld);
        this.raycaster.ray.direction.set(0, 0, -1).applyMatrix4(this.tmpMat4);
        const hits = this.raycaster.intersectObject(this.panel.mesh, false);
        if (hits.length > 0 && hits[0].uv) {
          hoverUv = hits[0].uv;
          break;
        }
      }
    }
    this.panel.setHoverUv(hoverUv);

    // Check Quest B/Y button (index 5 on xr-standard gamepad) to toggle HUD cleanly
    let ctrlIdx = 0;
    for (const src of this.session.inputSources) {
      const gp = src.gamepad;
      const bPressed = Boolean(gp && gp.buttons.length > 5 && gp.buttons[5].pressed);
      const slot = src.handedness === 'right' ? 1 : src.handedness === 'left' ? 0 : ctrlIdx % 2;
      if (bPressed && !this.toggleBtnLatch[slot]) {
        this.setPanelHidden(!this.panelHidden);
      }
      this.toggleBtnLatch[slot] = bPressed;
      ctrlIdx++;
    }

    if (this.xrFlight) {
      this.xrFlight.elapsed += dt;
      const rawT = Math.min(1, this.xrFlight.elapsed / Math.max(0.2, this.xrFlight.duration));
      const s = rawT * rawT * rawT * (rawT * (rawT * 6 - 15) + 10);
      const r0 = Math.max(1, this.xrFlight.startPos.length());
      const r1 = Math.max(1, this.xrFlight.endPos.length());
      if (Math.max(r0 / r1, r1 / r0) > 6.0) {
        const logR = r0 * Math.pow(r1 / r0, s);
        this.tmpV0.copy(this.xrFlight.startPos).lerp(this.xrFlight.endPos, s);
        if (this.tmpV0.lengthSq() > 1e-6) {
          this.tmpV0.normalize().multiplyScalar(logR);
        } else {
          this.tmpV0.copy(this.xrFlight.endPos).normalize().multiplyScalar(logR);
        }
        this.xrRig.position.copy(this.tmpV0);
      } else {
        this.xrRig.position.lerpVectors(this.xrFlight.startPos, this.xrFlight.endPos, s);
      }
      this.xrRig.lookAt(this.xrFlight.lookTarget);
      if (rawT >= 1) this.xrFlight = null;
    }

    if (this.navMode === 'hologram') {
      this.updateHologramGrab();
      this.vignetteLevel += (0 - this.vignetteLevel) * Math.min(1, dt * 8);
    } else if (this.navMode.startsWith('ground-')) {
      this.updateGroundWalk(dt);
    } else {
      this.updateFreeFlight(dt, this.lastPanelDomain);
    }
    let fade = 0;
    if (this.groundFade) {
      const transition = this.groundFade;
      transition.elapsed += Math.min(dt, .05);
      fade = THREE.MathUtils.smoothstep(transition.elapsed, 0, .35)
        * (1 - THREE.MathUtils.smoothstep(transition.elapsed, .53, 1.08));
      if (transition.elapsed >= .4 && transition.change) {
        transition.change();
        transition.change = null;
      }
      if (transition.elapsed >= 1.08) this.groundFade = null;
    }
    this.vignetteMat.uniforms.uFade.value = fade;
    const showVig = fade > 0 || (!this.isAr && this.vignetteLevel > 0.005);
    this.vignetteMesh.visible = showVig;
    if (showVig) {
      this.vignetteMat.uniforms.uVignette.value = this.vignetteLevel;
    }
  }

  private updateGroundWalk(dt: number): void {
    if (!this.session) return;
    this.snapTurnCooldown = Math.max(0, this.snapTurnCooldown - dt);
    let moving = false;

    for (const src of this.session.inputSources) {
      const gp = src.gamepad;
      if (!gp || gp.axes.length < 4) continue;
      const axX = Math.abs(gp.axes[2]) > 0.15 ? gp.axes[2] : 0;
      const axY = Math.abs(gp.axes[3]) > 0.15 ? gp.axes[3] : 0;

      if (src.handedness === 'left' && (axX !== 0 || axY !== 0)) {
        moving = true;
        const speed = this.navMode === 'ground-irhoud' || this.navMode === 'ground-dustups' ? 1.55 : 3.2;
        const cs = Math.cos(this.groundYawRad);
        const sn = Math.sin(this.groundYawRad);
        const fwdX = -sn;
        const fwdZ = -cs;
        const rightX = cs;
        const rightZ = -sn;
        const nextX = this.groundWalkX + (fwdX * -axY + rightX * axX) * speed * dt;
        const nextZ = this.groundWalkZ + (fwdZ * -axY + rightZ * axX) * speed * dt;
        if (this.navMode === 'ground-gelting') {
          const cosT = Math.cos(DIKE_HEADING_OFFSET_RAD);
          const sinT = Math.sin(DIKE_HEADING_OFFSET_RAD);
          const uCoast = nextX * cosT - nextZ * sinT;
          const zCoast = nextX * sinT + nextZ * cosT;
          const clamped = clampGeltingWalkPosition(uCoast, zCoast);
          this.groundWalkX = clamped.u * cosT + clamped.z * sinT;
          this.groundWalkZ = -clamped.u * sinT + clamped.z * cosT;
        } else if (this.navMode === 'ground-dustups' || this.navMode === 'ground-irhoud') {
          const walk = this.navMode === 'ground-dustups' ? clampDustupsWalk : clampIrhoudWalk;
          const clamped = walk(nextX, nextZ);
          this.groundWalkX = clamped.eastM;
          this.groundWalkZ = clamped.southM;
        } else {
          this.groundWalkX = Math.max(-85, Math.min(85, nextX));
          this.groundWalkZ = Math.max(-85, Math.min(85, nextZ));
        }
      } else if (src.handedness === 'right') {
        if (Math.abs(axX) > 0.65 && this.snapTurnCooldown <= 0) {
          this.groundYawRad -= Math.sign(axX) * (Math.PI / 6);
          this.snapTurnCooldown = 0.28;
          moving = true;
        }
      }
    }
    const targetVig = moving ? 0.35 : 0.0;
    this.vignetteLevel += (targetVig - this.vignetteLevel) * Math.min(1, dt * 8);
  }

  private updateHologramGrab(): void {
    if (this.squeezing[0] && this.squeezing[1]) {
      const p0 = this.tmpV0.setFromMatrixPosition(this.grips[0].matrixWorld);
      const p1 = this.tmpV1.setFromMatrixPosition(this.grips[1].matrixWorld);
      const dist = Math.max(0.05, p0.distanceTo(p1));
      const mid = this.tmpMid.addVectors(p0, p1).multiplyScalar(0.5);
      const vec = this.tmpVec.subVectors(p1, p0).normalize();

      const scaleFactor = dist / this.prevTwoHandDist;
      const newScale = Math.min(2.0, Math.max(0.00005, this.hologramRoot.scale.x * scaleFactor));
      this.hologramRoot.scale.setScalar(newScale);

      const deltaMid = this.tmpDeltaPos.subVectors(mid, this.prevTwoHandMid);
      this.hologramRoot.position.add(deltaMid);

      const rotDelta = this.tmpQuat0.setFromUnitVectors(this.prevTwoHandVec, vec);
      this.hologramRoot.quaternion.premultiply(rotDelta);

      this.prevTwoHandDist = dist;
      this.prevTwoHandMid.copy(mid);
      this.prevTwoHandVec.copy(vec);
    } else if (this.squeezing[0] || this.squeezing[1]) {
      const g = this.squeezing[0] ? this.grips[0] : this.grips[1];
      const pos = this.tmpV0.setFromMatrixPosition(g.matrixWorld);
      const quat = this.tmpQuat0.setFromRotationMatrix(g.matrixWorld);

      const deltaPos = this.tmpDeltaPos.subVectors(pos, this.prevGrabPos0);
      this.hologramRoot.position.add(deltaPos);

      this.tmpQuat1.copy(this.prevGrabQuat0).invert();
      const deltaQuat = this.tmpQuat1.premultiply(quat);
      this.hologramRoot.quaternion.premultiply(deltaQuat);

      this.prevGrabPos0.copy(pos);
      this.prevGrabQuat0.copy(quat);
    }
  }

  private updateFreeFlight(dt: number, domain: SpaceDomain): void {
    if (!this.session) return;
    this.snapTurnCooldown = Math.max(0, this.snapTurnCooldown - dt);

    const xrCamPos = this.tmpV0.setFromMatrixPosition(this.camera.matrixWorld);
    let speed: number;
    if (domain === 'interstellar') {
      const distSol = xrCamPos.length();
      speed = Math.min(12_000_000_000, Math.max(4.0, distSol * 0.55));
    } else {
      let minSurfaceDist = Math.max(5, xrCamPos.length());
      const tmpP = this.tmpV1;
      for (const b of this.solarScene.bodies) {
        b.pivot.getWorldPosition(tmpP);
        const d = Math.max(0.02, xrCamPos.distanceTo(tmpP) - b.currentRadius);
        if (d < minSurfaceDist) minSurfaceDist = d;
      }
      speed = Math.max(0.3, minSurfaceDist * 1.15);
    }

    const forward = this.tmpForward.set(0, 0, -1).applyQuaternion(this.camera.quaternion);
    const right = this.tmpRight.set(1, 0, 0).applyQuaternion(this.camera.quaternion);
    let moving = false;

    for (const src of this.session.inputSources) {
      const gp = src.gamepad;
      if (!gp || gp.axes.length < 4) continue;
      const axX = Math.abs(gp.axes[2]) > 0.15 ? gp.axes[2] : 0;
      const axY = Math.abs(gp.axes[3]) > 0.15 ? gp.axes[3] : 0;

      if (src.handedness === 'left') {
        if (axX !== 0 || axY !== 0) {
          moving = true;
          this.xrFlight = null;
        }
        this.xrRig.position.addScaledVector(forward, -axY * speed * dt);
        this.xrRig.position.addScaledVector(right, axX * speed * dt);
      } else if (src.handedness === 'right') {
        if (axY !== 0) {
          moving = true;
          this.xrFlight = null;
        }
        this.xrRig.position.y += -axY * speed * 0.65 * dt;
        if (Math.abs(axX) > 0.65 && this.snapTurnCooldown <= 0) {
          this.xrRig.rotateY(-Math.sign(axX) * (Math.PI / 6));
          this.snapTurnCooldown = 0.28;
          moving = true;
        }
      }
    }

    const targetVig = moving ? 0.48 : 0.0;
    this.vignetteLevel += (targetVig - this.vignetteLevel) * Math.min(1, dt * 8);
  }
}
