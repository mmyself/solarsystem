import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import {
  DEFAULT_ISS_OVERRIDES,
  type IssOrbitOverrides,
  type IssState,
  computeIssState,
  findBestSunlitPhaseDeg,
} from '../astronomy/issOrbit.ts';
import {
  DUSTUPS_TEXAS_LOCATION,
  GELTING_DIKE_LOCATION,
  type GroundObserverLocation,
  JEBEL_IRHOUD_LOCATION,
  computeLocalEnuFrame,
} from '../astronomy/groundObserver.ts';
import { getGalacticToSceneMatrix, getPlanetEphemeris } from '../astronomy/ephemeris.ts';
import { type Vec3D, vec3d } from '../core/coordinates.ts';
import { type ScaleMode, ScaleSystem } from '../core/scaleSystem.ts';
import type { GalaxyDefinition } from '../data/galaxiesData.ts';
import type { NebulaDefinition } from '../data/nebulaeData.ts';
import { PLANETS } from '../data/solarSystemData.ts';
import { MACRO_STRUCTURES } from '../scene/cosmicWebMath.ts';
import { latLonToSphereLocal } from '../scene/earthTileMath.ts';
import { LUNAR_LANDING_SITES, type LunarLandingSite } from '../scene/lunarSitesLayer.ts';
import type {
  DeepSkySculptureDefinition,
  DeepSkySculptureId,
} from '../scene/deepSkySculpturesLayer.ts';
import type { ExoticStarDefinition, ExoticStarId } from '../scene/exoticStarsLayer.ts';
import type { ExtremeCosmosDefinition, ExtremeCosmosId } from '../scene/extremeCosmosLayer.ts';
import type { InterstellarScene } from '../scene/interstellarScene.ts';
import { MARS_ROVER_SITES } from '../scene/marsRoverLayer.ts';
import {
  APPROACH_DIKE_CREST_OFFSET_M,
  DIKE_HEADING_OFFSET_RAD,
  GELTING_LAND_COAST_POINTS,
  GELTING_LAND_LOOK_POINTS,
  GELTING_STAND_SPOTS,
  type GeltingStandSpotId,
  clampGeltingWalkPosition,
  sampleGeltingWalkHeightM,
} from '../scene/geltingDikeScene.ts';
import {
  type EarthLandmarkSiteId,
  clampDustupsWalk,
  clampIrhoudWalk,
  sampleDustupsHeightM,
  sampleIrhoudHeightM,
} from '../scene/earthLandmarkScene.ts';
import { MARS_LANDING_SITE, clampMarsWalk, marsTerrainHeightM } from '../scene/marsSurfaceScene.ts';
import {
  MOON_SURFACE_SITES,
  type MoonSurfaceSiteId,
  clampMoonWalk,
  moonTerrainHeightM,
} from '../scene/moonSurfaceScene.ts';
import {
  type GalacticLandmarkId,
  getGalacticCenterScenePos,
  getMagellanicCloudScenePos,
} from '../scene/milkyWay3D.ts';
import type { NamedStar, SkyDome } from '../scene/skyDome.ts';
import type { SolarSystemScene } from '../scene/solarSystemScene.ts';
import {
  GELTING_DRONE_PREWARM_M,
  GELTING_DRONE_START_ALT_M,
  GELTING_DRONE_TOUCHDOWN_M,
  SOLAR_EXIT_MODE_BLEND_END,
  SOLAR_EXIT_RECEDE_END,
  SOLAR_EXIT_SQUEEZE_END,
  type SmoothFlightCurve,
  applyOriginShiftToFlightCurve,
  buildSmoothFlightCurve,
  clamp01,
  computeEarthDescentWithOverviewPause,
  computeEarthOrbitToMoonAlign,
  computeEarthOrbitalArcAltKm,
  computeGalaxyFaceOnApproachDir,
  DRONE_MAX_FLY_RADIUS_M,
  clampDroneHorizontalM,
  computeDroneFlySpeedMps,
  computeDroneWheelNextAltM,
  computeGeltingDronePhase,
  computeGeltingPhase2CameraPose,
  computeLandmarkPhase2CameraPose,
  computeLookAtQuaternion,
  computeNaturalApproachOffset,
  computeNearSunlitApproachDir,
  computeNebulaApproachDir,
  computeOrbitalArcOrientation,
  computeSmoothFlightDuration,
  computeSolarPreZoomProgress,
  computeTransitionDirection,
  computeWarpIntensity,
  earthLiftPose,
  evaluateSmoothFlightCurve,
  lerpLogRadius,
  shouldCoMoveWithSolarOrigin,
  slerpUnitVectors,
  smootherstep01,
  smoothstep01,
} from './flightMath.ts';

export type SpaceDomain = 'solar-system' | 'interstellar';

export interface SkyTransitionState {
  active: boolean;
  recedeMag: number;
  recedeDirWorld: THREE.Vector3;
  bandSqueeze: number;
  modeBlend: number;
  sky2DFade: number;
  interstellarEntryFade: number;
}

export type Selection =
  | { type: 'body'; id: string }
  | { type: 'lunarSite'; site: LunarLandingSite }
  | { type: 'spacecraft'; id: string }
  | { type: 'star'; star: NamedStar }
  | { type: 'exoticStar'; exoticStar: ExoticStarDefinition }
  | { type: 'deepSkySculpture'; sculpture: DeepSkySculptureDefinition }
  | { type: 'extremeCosmos'; object: ExtremeCosmosDefinition }
  | { type: 'nebula'; nebula: NebulaDefinition }
  | { type: 'galactic'; id: GalacticLandmarkId }
  | { type: 'galaxy'; galaxy: GalaxyDefinition }
  | { type: 'sol' }
  | null;

export type SelectionCallback = (sel: Selection) => void;

interface FlightState {
  fromPos: THREE.Vector3;
  fromTarget: THREE.Vector3;
  fromLookDir: THREE.Vector3;
  toOffset: THREE.Vector3;
  toTarget: THREE.Vector3;
  elapsed: number;
  duration: number;
  arcHeight: number;
  directGaze: boolean;
  logRadial?: boolean;
  delayedTilt?: boolean;
  originAnchoredTarget?: boolean;
  curve?: SmoothFlightCurve;
  fromQuat?: THREE.Quaternion;
  fromUp?: THREE.Vector3;
  toUp?: THREE.Vector3;
  onArrived?: () => void;
}

type TransitionPhase = 'depart-solar' | 'arrive-interstellar' | 'return-to-sol' | 'arrive-solar';

interface DomainTransition {
  phase: TransitionPhase;
  targetDomain: SpaceDomain;
  trigger: 'button' | 'zoom' | 'to-target';
  elapsed: number;
  duration: number;
  dir: THREE.Vector3;
  endDir: THREE.Vector3;
  fromRadius: number;
  toRadius: number;
  fromTarget: THREE.Vector3;
  fromLookDir: THREE.Vector3;
  startRecede?: number;
  startSqueeze?: number;
  startModeBlend?: number;
  durationScale?: number;
  arriveRadius?: number;
  onArrived?: () => void;
}

type SolarCruiseState =
  | {
      mode: 'earth-orbit-align';
      elapsed: number;
      duration: number;
      fromRadius: number;
      targetRadius: number;
      orbitNormal: THREE.Vector3;
      startInPlane: THREE.Vector3;
      startOutOfPlane: number;
      totalAngleRad: number;
      fromLookDir: THREE.Vector3;
      fromUp: THREE.Vector3;
    }
  | {
      mode: 'earth-launch-to-moon';
      elapsed: number;
      duration: number;
      startPos: THREE.Vector3;
      ctrlPos: THREE.Vector3;
      moonEndDir: THREE.Vector3;
      moonEndRadius: number;
      fromLookDir: THREE.Vector3;
      fromUp: THREE.Vector3;
    };

interface MoonTourState {
  planetId: string;
  moonIds: string[];
  baseDir: THREE.Vector3;
  baseRadius: number;
}
export type GroundMode = 'none' | 'landing' | 'standing' | 'launching';
export type GroundSite = 'none' | 'gelting' | 'dustups' | 'irhoud' | 'mars' | 'moon';

export interface GroundTelemetry {
  mode: GroundMode;
  site: GroundSite;
  azDeg: number;
  elDeg: number;
  fovDeg: number;
  droneActive: boolean;
  droneAltM: number;
}

interface GroundTransitionState {
  site: 'gelting' | 'dustups' | 'irhoud' | 'mars' | 'moon';
  dir: 'land' | 'launch';
  elapsed: number;
  duration: number;
  fromDir: THREE.Vector3;
  fromAltKm: number;
  fromLookDir: THREE.Vector3;
  fromUp: THREE.Vector3;
  fromQuat?: THREE.Quaternion;
  fromCoastPos?: THREE.Vector3;
  fromFov?: number;
  fromLiftM?: number;
  hopAltKm?: number;
  angularSepRad?: number;
  phase1End?: number;
  phase2End?: number;
  endOrbitRatio?: number;
  onArrived?: () => void;
}

const ORIGIN_VEC = new THREE.Vector3(0, 0, 0);
const UP_Y = new THREE.Vector3(0, 1, 0);
const BASE_FOV_DEG = 50;

// Coastal landing flight path in Gelting coastLocal coordinates (u along NW->SE dike, y up, z +inland/-sea):
// NW coastline -> Falshöft -> Ostseesonne panorama -> dike touchdown.
const GELTING_LAND_P0_COAST = new THREE.Vector3(...GELTING_LAND_COAST_POINTS[0]);

const GELTING_LAND_POS_CURVE = new THREE.CatmullRomCurve3(
  GELTING_LAND_COAST_POINTS.map(([x, y, z]) => new THREE.Vector3(x, y, z)),
  false,
  'centripetal'
);

const GELTING_LAND_LOOK_CURVE = new THREE.CatmullRomCurve3(
  GELTING_LAND_LOOK_POINTS.map(([x, y, z]) => new THREE.Vector3(x, y, z)),
  false,
  'centripetal'
);

const GELTING_P0_ENU_TMP = GELTING_LAND_P0_COAST.clone().applyAxisAngle(UP_Y, DIKE_HEADING_OFFSET_RAD);
const GELTING_P0_EAST_KM = GELTING_P0_ENU_TMP.x / 1000;
const GELTING_P0_NORTH_KM = -GELTING_P0_ENU_TMP.z / 1000;
const GELTING_P0_HORIZ_KM = Math.hypot(GELTING_P0_EAST_KM, GELTING_P0_NORTH_KM) || 1;
const GELTING_APPROACH_EAST_UNIT = GELTING_P0_EAST_KM / GELTING_P0_HORIZ_KM;
const GELTING_APPROACH_NORTH_UNIT = GELTING_P0_NORTH_KM / GELTING_P0_HORIZ_KM;

export class CameraController {
  public readonly controls: OrbitControls;
  public domain: SpaceDomain = 'solar-system';
  public focusedId: string | null = null;
  public selectedStar: NamedStar | null = null;
  public selectedNebula: NebulaDefinition | null = null;
  public currentSpeedLyPerSec = 0;
  public warpIntensity = 0;
  public readonly travelDirection = new THREE.Vector3(0, 0, -1);
  public readonly skyTransition: SkyTransitionState = {
    active: false,
    recedeMag: 0,
    recedeDirWorld: new THREE.Vector3(0, 0, 1),
    bandSqueeze: 0,
    modeBlend: 0,
    sky2DFade: 1,
    interstellarEntryFade: 1,
  };

  private flight: FlightState | null = null;
  private solarCruise: SolarCruiseState | null = null;
  private moonTourState: MoonTourState | null = null;
  private transition: DomainTransition | null = null;
  private tourIndex = -1;
  private readonly focusOffset = new THREE.Vector3();
  private readonly lastOrigin: Vec3D = vec3d(0, 0, 0);
  private lastOriginFocusId: string | null = null;
  private readonly pointerDown = new THREE.Vector2();
  private readonly raycaster = new THREE.Raycaster();
  private readonly pointer = new THREE.Vector2();
  private readonly keysDown = new Set<string>();
  private readonly prevCamPos = new THREE.Vector3();
  private readonly tmpCurvePos = new THREE.Vector3();
  private readonly tmpCurveTarget = new THREE.Vector3();
  private readonly tmpCurveQuat = new THREE.Quaternion();
  private readonly tmpLaunchQuatA = new THREE.Quaternion();
  private readonly tmpLaunchQuatB = new THREE.Quaternion();
  private readonly tmpLaunchUp = new THREE.Vector3();
  private readonly tmpLandVecA = new THREE.Vector3();
  private readonly tmpLandVecB = new THREE.Vector3();
  private readonly tmpLandVecC = new THREE.Vector3();
  private readonly tmpLandVecD = new THREE.Vector3();
  private readonly tmpLandPosePos = new THREE.Vector3();
  private readonly tmpLandPoseLook = new THREE.Vector3();
  private readonly tmpLandPoseUp = new THREE.Vector3();
  private domainSwitchCooldown = 0;
  private lastHoverCheckMs = 0;

  private onSelect: SelectionCallback = () => {};
  private onCommitDomainSwap: (next: SpaceDomain) => void = () => {};
  private onEarthOrbitChange: (active: boolean) => void = () => {};
  private onIssOverridesChange: (overrides: IssOrbitOverrides) => void = () => {};
  private onRequestExitLineup: () => void = () => {};
  private onUserInteract: () => void = () => {};
  private onGroundStateChange: (mode: GroundMode, site: GroundSite) => void = () => {};

  public groundMode: GroundMode = 'none';
  public groundSite: GroundSite = 'none';
  public groundMix = 0;
  public handoffVeilOpacity = 0;
  public groundAzRad = THREE.MathUtils.degToRad(114); // Looking ESE across Ostsee toward Orion/Milky Way
  public groundElRad = THREE.MathUtils.degToRad(14);
  public groundFov = BASE_FOV_DEG;
  private groundAzCur = THREE.MathUtils.degToRad(114);
  private groundElCur = THREE.MathUtils.degToRad(14);
  private groundDragging = false;
  private groundTransition: GroundTransitionState | null = null;
  private readonly groundStandCoastTarget = new THREE.Vector3();
  private readonly groundStandCoastCur = new THREE.Vector3();
  private geltingStandSpot: GeltingStandSpotId = 'dike';
  private moonSurfaceSiteId: MoonSurfaceSiteId = 'apollo-11';
  private geltingApproachAltKm: number | null = null;
  public geltingLandscapeMix = 0;
  public landmarkLandscapeMix = 0;
  public earthOverviewHoverMix = 0;
  private geltingDroneActive = false;
  private geltingDroneAltTargetM = GELTING_DRONE_START_ALT_M;
  private geltingDroneAltCurM = 1.67;
  private geltingDronePitchRad = THREE.MathUtils.degToRad(-66);
  private geltingDronePitchCur = THREE.MathUtils.degToRad(-66);
  private geltingDroneSavedElRad = THREE.MathUtils.degToRad(10);
  private geltingDroneElapsedSec = 0;

  public earthOrbitActive = false;
  public autoSunlitShifted = false;
  public issOverrides: IssOrbitOverrides = { ...DEFAULT_ISS_OVERRIDES };
  private orbitTimeOffsetSec = 0;
  private orbitLookYaw = 0.0;
  private orbitLookPitch = -0.60;
  private orbitLookYawCur = 0.0;
  private orbitLookPitchCur = -0.60;
  private orbitDragging = false;
  private readonly orbitDragLast = new THREE.Vector2();
  private orbitEntry: {
    elapsed: number;
    duration: number;
    fromDir: THREE.Vector3;
    fromRadius: number;
    fromLookDir: THREE.Vector3;
    fromUp: THREE.Vector3;
  } | null = null;

  constructor(
    private readonly camera: THREE.PerspectiveCamera,
    private readonly domElement: HTMLElement,
    private readonly solarScene: SolarSystemScene,
    private readonly interstellarScene: InterstellarScene,
    private readonly skyDome: SkyDome,
    private readonly scaleSystem: ScaleSystem
  ) {
    this.camera.position.set(0, 58, 145);
    this.prevCamPos.copy(this.camera.position);

    this.controls = new OrbitControls(this.camera, this.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.065;
    this.controls.rotateSpeed = 0.58;
    this.controls.zoomSpeed = 0.95;
    this.controls.panSpeed = 0.65;
    this.controls.minDistance = 4;
    this.controls.maxDistance = 4000;
    this.controls.maxPolarAngle = Math.PI * 0.98;

    this.controls.addEventListener('start', () => {
      this.flight = null;
      this.solarCruise = null;
      this.moonTourState = null;
      const keepInterstellarZoomCoast =
        this.transition?.phase === 'arrive-interstellar' &&
        this.transition.trigger === 'zoom' &&
        this.camera.position.length() < 28;
      if (
        !keepInterstellarZoomCoast &&
        this.transition &&
        (this.transition.phase === 'arrive-interstellar' || this.transition.phase === 'arrive-solar')
      ) {
        this.transition = null;
      }
      this.onUserInteract();
    });

    this.bindEvents();
  }

  public setUserInteractCallback(cb: () => void): void {
    this.onUserInteract = cb;
  }

  public pauseJourneyMotion(): void {
    this.flight = null;
    this.solarCruise = null;
    this.moonTourState = null;
    this.orbitEntry = null;
    if (
      this.transition &&
      (this.transition.phase === 'arrive-interstellar' || this.transition.phase === 'arrive-solar')
    ) {
      this.transition = null;
    }
    if (this.groundTransition) {
      if (this.groundMix >= 0.45) {
        this.groundTransition = null;
        this.groundMode = 'standing';
        this.groundMix = 1;
      } else {
        this.clearGroundMode();
      }
    }
    this.controls.enabled = this.groundMode === 'none';
  }

  public get isMoving(): boolean {
    return (
      this.flight !== null ||
      this.solarCruise !== null ||
      this.transition !== null ||
      this.orbitEntry !== null ||
      this.groundTransition !== null
    );
  }

  public getGroundTelemetry(): GroundTelemetry {
    const azDeg = ((THREE.MathUtils.radToDeg(this.groundAzCur) % 360) + 360) % 360;
    const isDrone = this.isGeltingDroneActive();
    const elDeg = THREE.MathUtils.radToDeg(isDrone ? this.geltingDronePitchCur : this.groundElCur);
    return {
      mode: this.groundMode,
      site: this.groundSite,
      azDeg,
      elDeg,
      fovDeg: this.groundFov,
      droneActive: isDrone,
      droneAltM: isDrone ? this.geltingDroneAltCurM : 1.67,
    };
  }

  public isEarthGroundSite(site: GroundSite = this.groundSite): boolean {
    return site === 'gelting' || site === 'dustups' || site === 'irhoud';
  }

  private getActiveEarthLocation(site: GroundSite = this.groundSite): GroundObserverLocation {
    if (site === 'dustups') return DUSTUPS_TEXAS_LOCATION;
    if (site === 'irhoud') return JEBEL_IRHOUD_LOCATION;
    return GELTING_DIKE_LOCATION;
  }

  public isGeltingDroneActive(): boolean {
    return this.groundMode === 'standing' && this.isEarthGroundSite() && this.geltingDroneActive;
  }

  public isGeltingDroneHighAlt(): boolean {
    return (
      this.isGeltingDroneActive() &&
      (this.geltingDroneAltCurM >= GELTING_DRONE_PREWARM_M ||
        this.geltingDroneAltTargetM >= GELTING_DRONE_PREWARM_M)
    );
  }

  public enterGeltingDroneMode(): void {
    if (this.groundMode !== 'standing' || !this.isEarthGroundSite()) return;
    if (this.geltingDroneActive) return;
    const loc = this.getActiveEarthLocation();
    this.geltingDroneSavedElRad = THREE.MathUtils.clamp(this.groundElRad, -0.15, 0.35);
    this.geltingDroneActive = true;
    this.geltingDroneElapsedSec = 0;
    this.geltingDroneAltCurM = 1.67;
    this.geltingDroneAltTargetM = GELTING_DRONE_START_ALT_M;
    this.geltingDronePitchCur = this.groundElCur;
    this.geltingDronePitchRad = THREE.MathUtils.degToRad(-66);
    this.groundFov = BASE_FOV_DEG;
    this.solarScene.prewarmEarthLocation(loc.latDeg, loc.lonDeg);
    this.onUserInteract();
    this.onGroundStateChange('standing', this.groundSite);
  }

  public exitGeltingDroneToWalk(): void {
    if (!this.geltingDroneActive) return;
    const prevPhase = computeGeltingDronePhase(this.geltingDroneAltCurM);
    const effectivePitch = THREE.MathUtils.lerp(this.geltingDronePitchCur, -Math.PI * 0.5, prevPhase.nadirBlend);
    this.geltingDroneActive = false;
    this.geltingDroneAltCurM = 1.67;
    this.geltingDroneAltTargetM = GELTING_DRONE_START_ALT_M;
    this.groundMix = 1;
    this.handoffVeilOpacity = 0;
    this.solarScene.tileOverride = null;
    this.groundElCur = THREE.MathUtils.clamp(effectivePitch, -1.5, 0.45);
    this.groundElRad = THREE.MathUtils.clamp(this.geltingDroneSavedElRad, -0.12, 0.35);
    this.groundFov = BASE_FOV_DEG;
    if (this.groundSite === 'dustups' || this.groundSite === 'irhoud') {
      const clampFn = this.groundSite === 'dustups' ? clampDustupsWalk : clampIrhoudWalk;
      const tgt = clampFn(this.groundStandCoastTarget.x, this.groundStandCoastTarget.z);
      this.groundStandCoastTarget.set(tgt.eastM, tgt.yM, tgt.southM);
      const cur = clampFn(this.groundStandCoastCur.x, this.groundStandCoastCur.z);
      this.groundStandCoastCur.set(cur.eastM, cur.yM, cur.southM);
    } else if (this.groundSite === 'gelting') {
      const tgt = clampGeltingWalkPosition(this.groundStandCoastTarget.x, this.groundStandCoastTarget.z);
      this.groundStandCoastTarget.set(tgt.u, tgt.y, tgt.z);
      const cur = clampGeltingWalkPosition(this.groundStandCoastCur.x, this.groundStandCoastCur.z);
      this.groundStandCoastCur.set(cur.u, cur.y, cur.z);
    }
    this.onGroundStateChange('standing', this.groundSite);
  }

  public toggleGeltingDroneMode(): boolean {
    if (this.isGeltingDroneActive()) {
      this.exitGeltingDroneToWalk();
      return false;
    }
    this.enterGeltingDroneMode();
    return this.isGeltingDroneActive();
  }

  public applyGentleOrbitDrift(
    dt: number,
    radPerSec: number,
    motion:
      | 'orbit'
      | 'foam-cruise'
      | 'moon-orbit'
      | 'l2-tour'
      | 'mars-rover-stop'
      | 'mars-sky-pan'
      | 'earth-moon-aim'
      | 'planet-moon-tour'
      | 'gelting-sky-pan' = 'orbit',
    dwellProgress = 0
  ): void {
    if (motion === 'gelting-sky-pan') {
      if (this.groundMode !== 'standing' || this.groundSite !== 'gelting' || dt <= 0) return;
      const p = clamp01(dwellProgress);
      // Serene panoramic sweep from NNE Ostsee (22°) -> SE coast -> SW Campingplatz/Gammeldamm (227°) -> NW Falshöft (316°) -> N Polarstern (358°)
      const s1 = smoothstep01(p / 0.45);
      const s2 = smoothstep01((p - 0.45) / 0.55);
      const azDeg = 22 + s1 * 185 + s2 * 151;
      const elDeg = 8 + Math.sin(p * Math.PI) * 18 + s2 * 18;
      this.groundAzRad = THREE.MathUtils.degToRad(azDeg);
      this.groundElRad = THREE.MathUtils.degToRad(elDeg);
      return;
    }
    if (motion === 'mars-sky-pan') {
      if (this.groundMode !== 'standing' || this.groundSite !== 'mars' || dt <= 0) return;
      const p = clamp01(dwellProgress);
      // Pan gently from Perseverance (-4° N) across hovering Ingenuity (+36° NE) toward crater rim & Phobos
      const azDeg = -8 + smoothstep01(p) * 58;
      const elDeg = 6 + Math.sin(p * Math.PI) * 14;
      this.groundAzRad = THREE.MathUtils.degToRad(azDeg);
      this.groundElRad = THREE.MathUtils.degToRad(elDeg);
      return;
    }
    if (motion === 'earth-moon-aim') {
      if (this.flight || this.solarCruise || this.transition || this.orbitEntry || dt <= 0) {
        return;
      }
      const earth = this.solarScene.bodyById.get('earth');
      const moon = this.solarScene.bodyById.get('moon');
      if (!earth || !moon) return;
      const moonRel = new THREE.Vector3(
        moon.worldPos.x - earth.worldPos.x,
        moon.worldPos.y - earth.worldPos.y,
        moon.worldPos.z - earth.worldPos.z
      );
      const offset = this.camera.position.clone();
      if (offset.lengthSq() > 1e-6) {
        offset.applyAxisAngle(UP_Y, 0.045 * dt);
        this.camera.position.copy(offset);
      }
      const curTarget = this.controls.target.clone().lerp(moonRel, 1 - Math.exp(-5 * Math.min(dt, 0.1)));
      this.controls.target.copy(curTarget);
      this.camera.lookAt(this.controls.target);
      this.prevCamPos.copy(this.camera.position);
      return;
    }
    if (
      this.flight ||
      this.solarCruise ||
      this.transition ||
      this.orbitEntry ||
      this.earthOrbitActive ||
      dt <= 0
    ) {
      return;
    }
    if (motion === 'l2-tour') {
      const offset = this.camera.position.clone().sub(this.controls.target);
      if (offset.lengthSq() > 1e-6) {
        const yaw = 0.22 * dt;
        const cosY = Math.cos(yaw);
        const sinY = Math.sin(yaw);
        const nx = offset.x * cosY - offset.z * sinY;
        const nz = offset.x * sinY + offset.z * cosY;
        offset.x = nx;
        offset.z = nz;
        offset.y += Math.sin(dwellProgress * Math.PI * 2) * 0.08 * dt;
        this.camera.position.copy(this.controls.target).add(offset);
        this.camera.lookAt(this.controls.target);
        this.prevCamPos.copy(this.camera.position);
      }
      return;
    }
    if (motion === 'planet-moon-tour') {
      const planetId = this.focusedId;
      if (!planetId) return;
      const planet = this.solarScene.bodyById.get(planetId);
      if (!planet) return;

      if (!this.moonTourState || this.moonTourState.planetId !== planetId) {
        const basePos = this.camera.position.clone();
        const baseRadius = Math.max(0.2, basePos.length());
        const baseDir = baseRadius > 1e-4 ? basePos.clone().divideScalar(baseRadius) : new THREE.Vector3(1, 0.25, 0).normalize();
        const baseAz = Math.atan2(baseDir.x, baseDir.z);

        const candidatesByPlanet: Record<string, string[]> = {
          jupiter: ['io', 'europa', 'ganymede', 'callisto'],
          saturn: ['enceladus', 'titan'],
          uranus: ['titania'],
          neptune: ['triton'],
        };
        const candidates = (candidatesByPlanet[planetId] ?? [])
          .map((id) => this.solarScene.bodyById.get(id))
          .filter((m): m is NonNullable<typeof m> => Boolean(m))
          .map((m) => {
            const rel = new THREE.Vector3(
              m.worldPos.x - planet.worldPos.x,
              m.worldPos.y - planet.worldPos.y,
              m.worldPos.z - planet.worldPos.z
            );
            const az = Math.atan2(rel.x, rel.z);
            let fwdDelta = az - baseAz;
            while (fwdDelta < 0) fwdDelta += Math.PI * 2;
            return { id: m.id, fwdDelta };
          })
          .sort((a, b) => a.fwdDelta - b.fwdDelta);

        let selected: string[] = [];
        if (candidates.length >= 2 && (planetId === 'jupiter' || planetId === 'saturn')) {
          const first = candidates[0];
          const spaced = candidates.find((c) => c.id !== first.id && Math.abs(c.fwdDelta - first.fwdDelta) >= 0.45);
          selected = spaced ? [first.id, spaced.id] : [candidates[0].id, candidates[1].id];
        } else if (candidates.length >= 1) {
          selected = [candidates[0].id];
        }

        this.moonTourState = {
          planetId,
          moonIds: selected,
          baseDir,
          baseRadius,
        };
      }

      if (this.camera.near > 0.002) {
        this.camera.near = 0.002;
        this.camera.updateProjectionMatrix();
      }

      const tour = this.moonTourState;
      const p = clamp01(dwellProgress);
      const smooth = 1 - Math.exp(-3.4 * Math.min(dt, 0.1));

      const computeMoonVantage = (moonId: string): { pos: THREE.Vector3; target: THREE.Vector3 } | null => {
        const m = this.solarScene.bodyById.get(moonId);
        if (!m) return null;
        const mRel = new THREE.Vector3(
          m.worldPos.x - planet.worldPos.x,
          m.worldPos.y - planet.worldPos.y,
          m.worldPos.z - planet.worldPos.z
        );
        const outerDir = mRel.lengthSq() > 1e-6 ? mRel.clone().normalize() : new THREE.Vector3(1, 0, 0);
        const sideDir = new THREE.Vector3().crossVectors(UP_Y, outerDir);
        if (sideDir.lengthSq() < 1e-5) sideDir.set(1, 0, 0);
        else sideDir.normalize();
        const dist = Math.max(m.currentRadius * 5.2, 0.56);
        const camPos = mRel
          .clone()
          .addScaledVector(outerDir, dist * 0.92)
          .addScaledVector(sideDir, dist * 0.42)
          .addScaledVector(UP_Y, dist * 0.24);
        return { pos: camPos, target: mRel };
      };

      const arcLerpAroundPlanet = (
        a: THREE.Vector3,
        b: THREE.Vector3,
        u: number,
        minRadius: number,
        out: THREE.Vector3
      ): THREE.Vector3 => {
        const ra = Math.max(0.05, a.length());
        const rb = Math.max(0.05, b.length());
        const da = a.clone().divideScalar(ra);
        const db = b.clone().divideScalar(rb);
        const dir = slerpUnitVectors(da, db, u);
        const r = Math.max(minRadius, THREE.MathUtils.lerp(ra, rb, u));
        return out.copy(dir).multiplyScalar(r);
      };

      const minClearance = planet.currentRadius * (planetId === 'saturn' ? 3.2 : 2.35);
      const overviewStartPos = tour.baseDir.clone().applyAxisAngle(UP_Y, 0.34).multiplyScalar(tour.baseRadius);
      const overviewEndPos = tour.baseDir.clone().applyAxisAngle(UP_Y, 0.72).multiplyScalar(tour.baseRadius * 1.18);

      let desiredPos = overviewStartPos.clone();
      let desiredTarget = new THREE.Vector3(0, 0, 0);

      if (tour.moonIds.length >= 2) {
        const v1 = computeMoonVantage(tour.moonIds[0]);
        const v2 = computeMoonVantage(tour.moonIds[1]);
        if (v1 && v2) {
          if (p < 0.24) {
            const u = smoothstep01(p / 0.24);
            desiredPos = tour.baseDir.clone().applyAxisAngle(UP_Y, 0.34 * u).multiplyScalar(tour.baseRadius);
          } else if (p < 0.54) {
            const u = smootherstep01((p - 0.24) / 0.30);
            arcLerpAroundPlanet(overviewStartPos, v1.pos, u, minClearance, desiredPos);
            desiredTarget.lerpVectors(ORIGIN_VEC, v1.target, smoothstep01((u - 0.15) / 0.7));
          } else if (p < 0.84) {
            const u = smootherstep01((p - 0.54) / 0.30);
            arcLerpAroundPlanet(v1.pos, v2.pos, u, minClearance, desiredPos);
            desiredTarget.lerpVectors(v1.target, v2.target, smoothstep01((u - 0.1) / 0.75));
          } else {
            const u = smootherstep01((p - 0.84) / 0.16);
            arcLerpAroundPlanet(v2.pos, overviewEndPos, u, minClearance, desiredPos);
            desiredTarget.lerpVectors(v2.target, ORIGIN_VEC, smoothstep01(u / 0.75));
          }
        }
      } else if (tour.moonIds.length === 1) {
        const v1 = computeMoonVantage(tour.moonIds[0]);
        if (v1) {
          if (p < 0.38) {
            const u = smoothstep01(p / 0.38);
            desiredPos = tour.baseDir.clone().applyAxisAngle(UP_Y, 0.38 * u).multiplyScalar(tour.baseRadius);
          } else if (p < 0.78) {
            const u = smootherstep01((p - 0.38) / 0.40);
            arcLerpAroundPlanet(overviewStartPos, v1.pos, u, minClearance, desiredPos);
            desiredTarget.lerpVectors(ORIGIN_VEC, v1.target, smoothstep01((u - 0.12) / 0.7));
          } else {
            const u = smootherstep01((p - 0.78) / 0.22);
            arcLerpAroundPlanet(v1.pos, overviewEndPos, u, minClearance, desiredPos);
            desiredTarget.lerpVectors(v1.target, ORIGIN_VEC, smoothstep01(u / 0.75));
          }
        }
      } else {
        const offset = this.camera.position.clone().sub(this.controls.target);
        offset.applyAxisAngle(UP_Y, radPerSec * dt);
        desiredPos = this.controls.target.clone().add(offset);
      }

      this.camera.position.lerp(desiredPos, smooth);
      this.controls.target.lerp(desiredTarget, smooth);
      this.camera.lookAt(this.controls.target);
      this.prevCamPos.copy(this.camera.position);
      return;
    }
    const offset = this.camera.position.clone().sub(this.controls.target);
    const radius = offset.length();
    if (radius < 1e-4) return;

    if (motion === 'foam-cruise') {
      if (Math.abs(radPerSec) < 1e-6) return;
      const p = clamp01(dwellProgress);
      const yawRate = radPerSec * (0.58 + 0.84 * Math.sin(p * Math.PI));
      offset.applyAxisAngle(UP_Y, yawRate * dt);

      const curLen = offset.length();
      const curLat = Math.asin(THREE.MathUtils.clamp(offset.y / curLen, -0.999, 0.999));
      const desiredPitchDelta = Math.cos(p * Math.PI * 2) * 0.075 * dt;
      const clampedLat = THREE.MathUtils.clamp(curLat + desiredPitchDelta, -0.85, 0.92);
      const actualPitchDelta = clampedLat - curLat;
      if (Math.abs(actualPitchDelta) > 1e-6) {
        const horizRight = new THREE.Vector3().crossVectors(UP_Y, offset);
        if (horizRight.lengthSq() > 1e-6) {
          horizRight.normalize();
          offset.applyAxisAngle(horizRight, actualPitchDelta);
        }
      }
      const distFactor = 1 + Math.sin(p * Math.PI * 2) * -0.045 * dt;
      offset.multiplyScalar(distFactor);
      this.camera.position.copy(this.controls.target).add(offset);
      this.camera.lookAt(this.controls.target);
      this.prevCamPos.copy(this.camera.position);
      return;
    }

    if (motion === 'moon-orbit') {
      const p = clamp01(dwellProgress);
      this.controls.target.set(0, 0, 0);
      const moonOffset = this.camera.position.clone();
      const moonRad = moonOffset.length();
      if (moonRad < 1e-4) return;
      // Integral of (0.42 + 0.91 * sin(pi * p)) over [0, 1] ≈ 1.0 -> full ~360° Moon fly-around
      const yawRate = radPerSec * (0.42 + 0.91 * Math.sin(p * Math.PI));
      moonOffset.applyAxisAngle(UP_Y, yawRate * dt);
      const curLat = Math.asin(THREE.MathUtils.clamp(moonOffset.y / moonRad, -0.999, 0.999));
      const pitchDelta = Math.cos(p * Math.PI * 2) * 0.055 * dt;
      const clampedLat = THREE.MathUtils.clamp(curLat + pitchDelta, -0.75, 0.82);
      const actualPitch = clampedLat - curLat;
      if (Math.abs(actualPitch) > 1e-6) {
        const right = new THREE.Vector3().crossVectors(UP_Y, moonOffset);
        if (right.lengthSq() > 1e-6) {
          right.normalize();
          moonOffset.applyAxisAngle(right, actualPitch);
        }
      }
      this.camera.position.copy(moonOffset);
      this.camera.lookAt(this.controls.target);
      this.prevCamPos.copy(this.camera.position);
      return;
    }

    if (motion === 'mars-rover-stop') {
      const mars = this.solarScene.bodyById.get('mars');
      if (!mars) return;
      const p = clamp01(dwellProgress);
      const rMars = Math.max(0.015, mars.currentRadius);

      const getSiteCamDir = (siteIdx: 0 | 1, obliqueRad: number): THREE.Vector3 => {
        const s = MARS_ROVER_SITES[siteIdx];
        const [lx, ly, lz] = latLonToSphereLocal(
          THREE.MathUtils.degToRad(s.latDeg),
          THREE.MathUtils.degToRad(s.lonDeg),
          1
        );
        const siteWorld = new THREE.Vector3(lx, ly, lz).applyQuaternion(mars.mesh.quaternion).normalize();
        const northRef = new THREE.Vector3(0, 1, 0).applyQuaternion(mars.mesh.quaternion).normalize();
        return siteWorld.lerp(northRef, obliqueRad).normalize();
      };

      const jezeroDir = getSiteCamDir(0, 0.14);
      const galeDir = getSiteCamDir(1, -0.06);

      let dir: THREE.Vector3;
      let targetR: number;
      if (p < 0.38) {
        // Calm inspection hover right over Perseverance & Ingenuity in Jezero Crater
        const sub = smoothstep01(p / 0.38);
        const swayAngle = Math.sin(sub * Math.PI) * 0.1;
        dir = jezeroDir.clone().applyAxisAngle(UP_Y, swayAngle).normalize();
        targetR = THREE.MathUtils.lerp(rMars * 1.54, rMars * 1.46, sub);
      } else if (p < 0.74) {
        // Smooth low-altitude terrain glide from Jezero Crater across Mars curvature to Gale Crater
        const u = smootherstep01((p - 0.38) / 0.36);
        dir = slerpUnitVectors(jezeroDir, galeDir, u);
        targetR = rMars * (1.46 + 0.14 * Math.sin(u * Math.PI));
      } else if (p < 0.88) {
        // Calm pause inspecting Curiosity at Mount Sharp inside Gale Crater
        const sub = smoothstep01((p - 0.74) / 0.14);
        const swayAngle = Math.sin(sub * Math.PI) * 0.08;
        dir = galeDir.clone().applyAxisAngle(UP_Y, swayAngle).normalize();
        targetR = THREE.MathUtils.lerp(rMars * 1.46, rMars * 1.5, sub);
      } else {
        // Gentle pull-back climb before flying out to Jupiter
        const sub = smootherstep01((p - 0.88) / 0.12);
        dir = galeDir.clone().applyAxisAngle(UP_Y, 0.12 * sub).normalize();
        targetR = THREE.MathUtils.lerp(rMars * 1.5, rMars * 2.45, sub);
      }

      const desiredPos = this.controls.target.clone().addScaledVector(dir, targetR);
      const smooth = 1 - Math.exp(-3.4 * Math.min(dt, 0.1));
      this.camera.position.lerp(desiredPos, smooth);
      this.controls.target.set(0, 0, 0);
      this.camera.lookAt(this.controls.target);
      this.prevCamPos.copy(this.camera.position);
      return;
    }

    if (Math.abs(radPerSec) < 1e-6) return;
    offset.applyAxisAngle(UP_Y, radPerSec * dt);
    this.camera.position.copy(this.controls.target).add(offset);
    this.camera.lookAt(this.controls.target);
    this.prevCamPos.copy(this.camera.position);
  }

  public setCallbacks(
    onSelect: SelectionCallback,
    onCommitDomainSwap: (next: SpaceDomain) => void,
    onEarthOrbitChange?: (active: boolean) => void,
    onIssOverridesChange?: (overrides: IssOrbitOverrides) => void,
    onRequestExitLineup?: () => void,
    onGroundStateChange?: (mode: GroundMode, site: GroundSite) => void
  ): void {
    this.onSelect = onSelect;
    this.onCommitDomainSwap = onCommitDomainSwap;
    if (onEarthOrbitChange) this.onEarthOrbitChange = onEarthOrbitChange;
    if (onIssOverridesChange) this.onIssOverridesChange = onIssOverridesChange;
    if (onRequestExitLineup) this.onRequestExitLineup = onRequestExitLineup;
    if (onGroundStateChange) this.onGroundStateChange = onGroundStateChange;
  }

  private bindEvents(): void {
    this.domElement.addEventListener('pointerdown', (e) => {
      this.pointerDown.set(e.clientX, e.clientY);
      if (this.groundMode === 'standing' && e.button === 0) {
        this.groundDragging = true;
        this.orbitDragLast.set(e.clientX, e.clientY);
      } else if (this.earthOrbitActive && e.button === 0) {
        this.orbitDragging = true;
        this.orbitDragLast.set(e.clientX, e.clientY);
      }
    });

    window.addEventListener('pointermove', (e) => {
      if (this.groundMode === 'standing' && this.groundDragging) {
        const dx = e.clientX - this.orbitDragLast.x;
        const dy = e.clientY - this.orbitDragLast.y;
        this.orbitDragLast.set(e.clientX, e.clientY);
        this.groundAzRad -= dx * 0.0042;
        if (this.isGeltingDroneActive()) {
          this.geltingDronePitchRad = THREE.MathUtils.clamp(
            this.geltingDronePitchRad + dy * 0.0042,
            THREE.MathUtils.degToRad(-88.5),
            THREE.MathUtils.degToRad(-12)
          );
        } else {
          this.groundElRad = THREE.MathUtils.clamp(this.groundElRad + dy * 0.0042, -0.78, 1.52);
        }
        this.onUserInteract();
        return;
      }
      if (this.earthOrbitActive && this.orbitDragging) {
        const dx = e.clientX - this.orbitDragLast.x;
        const dy = e.clientY - this.orbitDragLast.y;
        this.orbitDragLast.set(e.clientX, e.clientY);
        this.orbitLookYaw -= dx * 0.0042;
        this.orbitLookPitch = THREE.MathUtils.clamp(this.orbitLookPitch + dy * 0.0042, -1.46, 1.35);
        return;
      }

      if (
        this.domain === 'interstellar' &&
        !this.earthOrbitActive &&
        !this.transition &&
        !this.flight &&
        e.target === this.domElement
      ) {
        const now = performance.now();
        if (now - this.lastHoverCheckMs > 80) {
          this.lastHoverCheckMs = now;
          this.pointer.x = (e.clientX / window.innerWidth) * 2 - 1;
          this.pointer.y = -(e.clientY / window.innerHeight) * 2 + 1;
          this.raycaster.setFromCamera(this.pointer, this.camera);
          const distantHit = this.pickDistantCosmicTarget(this.raycaster.ray) !== null;
          let nearHit = false;
          if (!distantHit && this.camera.position.length() < 65_000) {
            nearHit =
              this.raycaster
                .intersectObjects(this.interstellarScene.selectableMeshes, false)
                .some((h) => h.object.visible) ||
              this.pickLocalStarOrNebula(this.raycaster.ray) !== null;
          }
          this.domElement.style.cursor = distantHit || nearHit ? 'pointer' : '';
        }
      } else if (this.domElement.style.cursor) {
        this.domElement.style.cursor = '';
      }
    });

    const stopOrbitDrag = () => {
      this.orbitDragging = false;
      this.groundDragging = false;
    };
    window.addEventListener('pointerup', stopOrbitDrag);
    window.addEventListener('pointercancel', stopOrbitDrag);

    this.domElement.addEventListener(
      'wheel',
      (e) => {
        if (this.groundMode === 'standing') {
          e.preventDefault();
          if (this.isEarthGroundSite()) {
            if (this.geltingDroneActive) {
              // Brief momentum grace right after entering Drone mode so macOS trackpad inertia doesn't overshoot 12 m
              if (this.geltingDroneElapsedSec < 0.28 && e.deltaY > 0) return;
              this.geltingDroneAltTargetM = computeDroneWheelNextAltM(
                this.geltingDroneAltTargetM,
                e.deltaY,
                e.deltaMode
              );
              if (
                e.deltaY < 0 &&
                this.geltingDroneElapsedSec > 0.35 &&
                this.geltingDroneAltTargetM <= GELTING_DRONE_TOUCHDOWN_M &&
                this.geltingDroneAltCurM <= 3.4
              ) {
                this.exitGeltingDroneToWalk();
              }
              return;
            }
            if ((e.altKey || e.shiftKey) && e.deltaY > 0) {
              this.enterGeltingDroneMode();
              return;
            }
          }
          this.groundFov = THREE.MathUtils.clamp(
            this.groundFov + Math.sign(e.deltaY) * 2.5,
            24,
            68
          );
          return;
        }
        if (!this.earthOrbitActive) return;
        e.preventDefault();
        const curAlt =
          this.issOverrides.altitudeKm ?? this.solarScene.latestIssState?.altitudeKm ?? 415;
        const nextAlt = curAlt * (1 + Math.sign(e.deltaY) * 0.08);
        if (nextAlt > 2600) {
          this.exitEarthOrbit(true);
          return;
        }
        this.setIssOverrides({
          altitudeKm: Math.round(THREE.MathUtils.clamp(nextAlt, 250, 2500)),
        });
        this.onIssOverridesChange({ ...this.issOverrides });
      },
      { passive: false }
    );

    this.domElement.addEventListener('dblclick', (e) => {
      if (this.domain !== 'solar-system') return;
      this.pointer.x = (e.clientX / window.innerWidth) * 2 - 1;
      this.pointer.y = -(e.clientY / window.innerHeight) * 2 + 1;
      this.raycaster.setFromCamera(this.pointer, this.camera);
      const hits = this.raycaster.intersectObjects(this.solarScene.selectableMeshes, false);
      if (hits.length > 0 && hits[0].object.userData.bodyId === 'earth') {
        this.enterEarthOrbit();
      }
    });

    this.domElement.addEventListener('pointerup', (e) => {
      if (e.button !== 0 || this.earthOrbitActive) return;
      if (this.pointerDown.distanceTo(new THREE.Vector2(e.clientX, e.clientY)) > 5) return;

      this.pointer.x = (e.clientX / window.innerWidth) * 2 - 1;
      this.pointer.y = -(e.clientY / window.innerHeight) * 2 + 1;
      this.raycaster.setFromCamera(this.pointer, this.camera);

      if (this.domain === 'interstellar') {
        this.handleInterstellarClick();
        return;
      }

      if (this.groundMode === 'none') {
        const hits = this.raycaster.intersectObjects(this.solarScene.selectableMeshes, false);
        if (hits.length > 0) {
          const bodyId = hits[0].object.userData.bodyId as string | undefined;
          if (bodyId) {
            this.onUserInteract();
            this.focusBody(bodyId);
            return;
          }
        }
      }

      const neb = this.skyDome.pickNebula(this.raycaster.ray.direction);
      if (neb) {
        this.selectedNebula = neb;
        this.selectedStar = null;
        this.onSelect({ type: 'nebula', nebula: neb });
        return;
      }

      const star = this.skyDome.pickNamedStar(this.raycaster.ray.direction);
      if (star) {
        this.selectedStar = star;
        this.selectedNebula = null;
        this.onSelect({ type: 'star', star });
        return;
      }

      if (this.selectedStar || this.selectedNebula) {
        this.selectedStar = null;
        this.selectedNebula = null;
        this.onSelect(this.focusedId ? { type: 'body', id: this.focusedId } : null);
      }
    });

    window.addEventListener('keydown', (e) => {
      if (e.target instanceof HTMLInputElement) return;
      if (
        this.groundMode === 'standing' &&
        this.groundSite === 'gelting' &&
        (e.code === 'ArrowUp' || e.code === 'ArrowDown' || e.code === 'ArrowLeft' || e.code === 'ArrowRight')
      ) {
        e.preventDefault();
      }
      this.keysDown.add(e.code);
    });
    window.addEventListener('keyup', (e) => {
      this.keysDown.delete(e.code);
    });
    window.addEventListener('blur', () => this.keysDown.clear());
  }

  private pickDistantCosmicTarget(
    ray: THREE.Ray
  ): { type: 'galactic'; id: GalacticLandmarkId } | { type: 'galaxy'; id: string } | null {
    const camPos = ray.origin;
    const rayDir = ray.direction;
    let bestAngle = Infinity;
    let bestTarget: { type: 'galactic'; id: GalacticLandmarkId } | { type: 'galaxy'; id: string } | null = null;
    const toTarget = new THREE.Vector3();

    // 1. Milky Way center (when camera is outside the main stellar disc)
    const mwPos = getGalacticCenterScenePos();
    toTarget.subVectors(mwPos, camPos);
    const distGc = toTarget.length();
    if (distGc > 55_000) {
      toTarget.divideScalar(distGc);
      const ang = Math.acos(THREE.MathUtils.clamp(toTarget.dot(rayDir), -1, 1));
      const cone = Math.max(0.062, Math.atan2(60_000, distGc));
      if (ang <= cone && ang < bestAngle) {
        bestAngle = ang;
        bestTarget = { type: 'galactic', id: 'milky-way' };
      }
    }

    // 2. Large & Small Magellanic Clouds
    for (const mcId of ['lmc', 'smc'] as const) {
      const pos = getMagellanicCloudScenePos(mcId);
      toTarget.subVectors(pos, camPos);
      const dist = toTarget.length();
      if (dist > 22_000) {
        toTarget.divideScalar(dist);
        const ang = Math.acos(THREE.MathUtils.clamp(toTarget.dot(rayDir), -1, 1));
        const cone = Math.max(0.048, Math.atan2(mcId === 'lmc' ? 18_000 : 12_000, dist));
        if (ang <= cone && ang < bestAngle) {
          bestAngle = ang;
          bestTarget = { type: 'galactic', id: mcId };
        }
      }
    }

    // 3. All neighbor galaxies
    for (const gh of this.interstellarScene.extragalacticScene.galaxyHandles) {
      toTarget.subVectors(gh.posLy, camPos);
      const dist = toTarget.length();
      if (dist > 15_000) {
        toTarget.divideScalar(dist);
        const ang = Math.acos(THREE.MathUtils.clamp(toTarget.dot(rayDir), -1, 1));
        const cone = Math.max(0.052, Math.atan2(gh.visualWidth * 0.58, dist));
        if (ang <= cone && ang < bestAngle) {
          bestAngle = ang;
          bestTarget = { type: 'galaxy', id: gh.galaxy.id };
        }
      }
    }

    // 4. Macro supercluster landmarks when zoomed into Laniakea / Cosmic Web scale
    if (camPos.length() > 20_000_000) {
      for (const id of ['virgo', 'laniakea', 'coma'] as const) {
        const ms = MACRO_STRUCTURES[id];
        toTarget.subVectors(ms.posLy, camPos);
        const dist = toTarget.length();
        if (dist > ms.radiusLy * 0.5) {
          toTarget.divideScalar(dist);
          const ang = Math.acos(THREE.MathUtils.clamp(toTarget.dot(rayDir), -1, 1));
          const cone = Math.max(0.05, Math.atan2(ms.radiusLy * 0.45, dist));
          if (ang <= cone && ang < bestAngle) {
            bestAngle = ang;
            bestTarget = { type: 'galactic', id };
          }
        }
      }
    }

    return bestTarget;
  }

  private pickLocalStarOrNebula(
    ray: THREE.Ray
  ): { type: 'nebula'; id: string } | { type: 'star'; star: NamedStar } | null {
    const camPos = ray.origin;
    if (camPos.length() >= 35_000) return null;
    const rayDir = ray.direction;
    const toTarget = new THREE.Vector3();
    let bestScore = Infinity;
    let bestHit: { type: 'nebula'; id: string } | { type: 'star'; star: NamedStar } | null = null;

    for (const h of this.interstellarScene.nebulaHandles) {
      toTarget.set(h.posLy.x - camPos.x, h.posLy.y - camPos.y, h.posLy.z - camPos.z);
      const dist = toTarget.length();
      if (dist < 1) continue;
      toTarget.divideScalar(dist);
      const ang = Math.acos(THREE.MathUtils.clamp(toTarget.dot(rayDir), -1, 1));
      const cone = Math.max(0.042, Math.atan2(h.visualSize * 0.42, dist));
      const score = ang * 0.65;
      if (ang <= cone && score < bestScore) {
        bestScore = score;
        bestHit = { type: 'nebula', id: h.nebula.id };
      }
    }

    for (const s of this.interstellarScene.starHandles) {
      toTarget.set(s.posLy.x - camPos.x, s.posLy.y - camPos.y, s.posLy.z - camPos.z);
      const dist = toTarget.length();
      if (dist < 0.2) continue;
      toTarget.divideScalar(dist);
      const ang = Math.acos(THREE.MathUtils.clamp(toTarget.dot(rayDir), -1, 1));
      const cone = 0.042;
      if (ang <= cone && ang < bestScore) {
        bestScore = ang;
        bestHit = { type: 'star', star: s.star };
      }
    }

    return bestHit;
  }

  private handleInterstellarClick(): void {
    const hits = this.raycaster
      .intersectObjects(this.interstellarScene.selectableMeshes, false)
      .filter((h) => h.object.visible);
    if (hits.length > 0) {
      const ud = hits[0].object.userData;
      if (ud.interstellarType === 'sol') {
        this.onUserInteract();
        this.flyToSol();
        return;
      }
      if (ud.interstellarType === 'nebula' && ud.nebulaId) {
        this.onUserInteract();
        this.flyToNebula(ud.nebulaId as string);
        return;
      }
      if (ud.interstellarType === 'exoticStar' && ud.exoticStarId) {
        this.onUserInteract();
        this.flyToExoticStar(ud.exoticStarId as string);
        return;
      }
      if (ud.interstellarType === 'deepSkySculpture' && ud.sculptureId) {
        this.onUserInteract();
        this.flyToDeepSkySculpture(ud.sculptureId as string);
        return;
      }
      if (ud.interstellarType === 'extremeCosmos' && ud.extremeId) {
        this.onUserInteract();
        this.flyToExtremeCosmos(ud.extremeId as string);
        return;
      }
      if (ud.interstellarType === 'galactic' && ud.galacticId) {
        this.onUserInteract();
        this.flyToGalactic(ud.galacticId as GalacticLandmarkId);
        return;
      }
      if (ud.interstellarType === 'galaxy' && ud.galaxyId) {
        this.onUserInteract();
        this.flyToNeighborGalaxy(ud.galaxyId as string);
        return;
      }
      if (ud.interstellarType === 'star' && ud.starName) {
        const handle = this.interstellarScene.starByName.get(ud.starName as string);
        if (handle) {
          this.onUserInteract();
          this.flyToStar(handle.star);
          return;
        }
      }
    }

    // Generous angular picking for distant galaxies, Magellanic Clouds, and Milky Way
    const cosmic = this.pickDistantCosmicTarget(this.raycaster.ray);
    if (cosmic) {
      this.onUserInteract();
      if (cosmic.type === 'galactic') this.flyToGalactic(cosmic.id);
      else this.flyToNeighborGalaxy(cosmic.id);
      return;
    }

    // Generous angular picking for local nebulae and landmark stars (e.g. Barnard's Star)
    const localHit = this.pickLocalStarOrNebula(this.raycaster.ray);
    if (localHit) {
      this.onUserInteract();
      if (localHit.type === 'nebula') this.flyToNebula(localHit.id);
      else this.flyToStar(localHit.star);
      return;
    }

    // Fallback: pick nearest named star along ray only when inside local stellar neighborhood
    if (this.camera.position.length() < 35_000) {
      const star = this.skyDome.pickNamedStar(this.raycaster.ray.direction, 0.045);
      if (star) {
        this.onUserInteract();
        this.flyToStar(star);
      }
    }
  }

  private resetFovImmediate(): void {
    if (this.camera.fov !== BASE_FOV_DEG) {
      this.camera.fov = BASE_FOV_DEG;
      this.camera.updateProjectionMatrix();
    }
    this.warpIntensity = 0;
  }

  public transitionToInterstellar(opts?: {
    trigger?: 'button' | 'zoom' | 'to-target';
    instant?: boolean;
    durationScale?: number;
    arriveRadius?: number;
    preferredDir?: THREE.Vector3;
    onArrived?: () => void;
  }): void {
    this.interstellarScene.ensureInitialized();
    const trigger = opts?.trigger ?? 'button';
    const durScale = opts?.durationScale ?? 1.0;

    if (opts?.instant) {
      this.transition = null;
      this.resetFovImmediate();
      if (this.domain !== 'interstellar') {
        this.onCommitDomainSwap('interstellar');
        this.setDomain('interstellar', Boolean(opts.onArrived));
      }
      this.skyTransition.active = false;
      this.skyTransition.recedeMag = 0;
      this.skyTransition.bandSqueeze = 0;
      this.skyTransition.modeBlend = 1;
      this.skyTransition.sky2DFade = 0;
      this.skyTransition.interstellarEntryFade = 1;
      opts.onArrived?.();
      return;
    }

    // Mid-flight reversal from 'return-to-sol' back out into Interstellar ("hin und her")
    if (this.transition) {
      if (this.transition.phase === 'return-to-sol') {
        if (opts?.onArrived) {
          this.transition = null;
          this.domainSwitchCooldown = 1.6;
          opts.onArrived();
          return;
        }
        const curR = Math.max(1.8, this.camera.position.length());
        const dir = computeTransitionDirection(this.camera.position, ORIGIN_VEC);
        const lookDir = new THREE.Vector3();
        this.camera.getWorldDirection(lookDir).normalize();
        this.transition = {
          phase: 'arrive-interstellar',
          targetDomain: 'interstellar',
          trigger,
          elapsed: 0,
          duration: 0.85,
          dir,
          endDir: dir.clone(),
          fromRadius: curR,
          toRadius: Math.max(curR * 1.4, 160),
          fromTarget: this.controls.target.clone(),
          fromLookDir: lookDir,
          startModeBlend: this.skyTransition.modeBlend,
        };
        return;
      }
      if (this.transition.phase === 'depart-solar') {
        if (opts?.onArrived) this.transition.onArrived = opts.onArrived;
        return;
      }
      if (this.transition.phase === 'arrive-interstellar') {
        if (opts?.onArrived) {
          this.transition = null;
          opts.onArrived();
        }
        return;
      }
      // If reversing while in 'arrive-solar', depart right from current solar position!
      this.transition = null;
    }

    if (this.domain === 'interstellar') {
      opts?.onArrived?.();
      return;
    }

    if (this.earthOrbitActive) {
      this.exitEarthOrbit(false);
    }
    this.liftFromGroundToHostOrbit();
    this.clearGroundMode();
    this.switchSolarOriginToWorldPos(vec3d(0, 0, 0), null);
    this.flushControlsDampingPreservingPose();

    this.solarCruise = null;
    this.moonTourState = null;
    this.solarScene.marsShowcaseSpinOffsetRad = 0;
    if (this.camera.near !== 0.005) {
      this.camera.near = 0.005;
      this.camera.updateProjectionMatrix();
    }
    this.focusedId = null;
    this.selectedStar = null;
    this.selectedNebula = null;
    this.flight = null;
    this.onSelect(null);

    const dir = computeTransitionDirection(this.camera.position, ORIGIN_VEC);
    const endDir = opts?.preferredDir ? opts.preferredDir.clone().normalize() : dir.clone();
    const fromLookDir = new THREE.Vector3();
    this.camera.getWorldDirection(fromLookDir).normalize();
    const fromRadius = Math.max(4, this.camera.position.length());
    const outer = this.scaleSystem.getOuterRadius();
    const toRadius = Math.max(1_800, outer * 13.5);

    this.transition = {
      phase: 'depart-solar',
      targetDomain: 'interstellar',
      trigger,
      elapsed: 0,
      duration: (trigger === 'zoom' ? 0.34 : 0.92) * durScale,
      dir,
      endDir,
      fromRadius,
      toRadius,
      fromTarget: this.controls.target.clone(),
      fromLookDir,
      startRecede: this.skyTransition.recedeMag,
      startSqueeze: this.skyTransition.bandSqueeze,
      startModeBlend: this.skyTransition.modeBlend,
      durationScale: durScale,
      arriveRadius: opts?.arriveRadius,
      onArrived: opts?.onArrived,
    };
  }

  public transitionToSolarSystem(opts?: {
    trigger?: 'button' | 'zoom';
    instant?: boolean;
    durationScale?: number;
    onArrived?: () => void;
  }): void {
    this.interstellarScene.ensureInitialized();
    const trigger = opts?.trigger ?? 'button';
    const durScale = opts?.durationScale ?? 1.0;

    if (opts?.instant) {
      this.transition = null;
      this.resetFovImmediate();
      if (this.domain !== 'solar-system') {
        this.onCommitDomainSwap('solar-system');
        this.setDomain('solar-system', false);
      }
      this.skyTransition.active = false;
      this.skyTransition.recedeMag = 0;
      this.skyTransition.bandSqueeze = 0;
      this.skyTransition.modeBlend = 0;
      this.skyTransition.sky2DFade = 1;
      this.skyTransition.interstellarEntryFade = 0;
      opts.onArrived?.();
      return;
    }

    // Mid-flight reversal from 'depart-solar' back into Solar System ("hin und her")
    if (this.transition) {
      if (this.transition.phase === 'depart-solar') {
        const curR = Math.max(4, this.camera.position.length());
        const dir = computeTransitionDirection(this.camera.position, ORIGIN_VEC);
        const endDir = dir.clone();
        if (Math.abs(endDir.y) < 0.14) {
          endDir.y = endDir.y < -0.04 ? -0.22 : 0.24;
          endDir.normalize();
        }
        const outer = this.scaleSystem.getOuterRadius();
        const lookDir = new THREE.Vector3();
        this.camera.getWorldDirection(lookDir).normalize();
        this.transition = {
          phase: 'arrive-solar',
          targetDomain: 'solar-system',
          trigger,
          elapsed: 0,
          duration: 0.85,
          dir,
          endDir,
          fromRadius: curR,
          toRadius: Math.max(85, outer * 1.75),
          fromTarget: this.controls.target.clone(),
          fromLookDir: lookDir,
          startRecede: this.skyTransition.recedeMag,
          startSqueeze: this.skyTransition.bandSqueeze,
          startModeBlend: this.skyTransition.modeBlend,
        };
        if (opts?.onArrived) {
          this.transition = null;
          this.skyTransition.active = false;
          this.skyTransition.recedeMag = 0;
          this.skyTransition.bandSqueeze = 0;
          this.skyTransition.modeBlend = 0;
          this.skyTransition.sky2DFade = 1;
          this.skyTransition.interstellarEntryFade = 0;
          opts.onArrived();
        }
        return;
      }
      if (this.transition.phase === 'return-to-sol') {
        if (opts?.onArrived) this.transition.onArrived = opts.onArrived;
        return;
      }
      if (this.transition.phase === 'arrive-solar') {
        if (opts?.onArrived) {
          this.transition = null;
          this.skyTransition.active = false;
          this.skyTransition.recedeMag = 0;
          this.skyTransition.bandSqueeze = 0;
          this.skyTransition.modeBlend = 0;
          this.skyTransition.sky2DFade = 1;
          this.skyTransition.interstellarEntryFade = 0;
          opts.onArrived();
        }
        return;
      }
      // If reversing during 'arrive-interstellar', return immediately toward Sol!
      this.transition = null;
    }

    if (this.domain === 'solar-system') {
      opts?.onArrived?.();
      return;
    }

    this.flushControlsDampingPreservingPose();
    this.selectedStar = null;
    this.selectedNebula = null;
    this.flight = null;
    this.onSelect(null);

    const fromRadius = Math.max(1.8, this.camera.position.length());
    const dir = computeTransitionDirection(this.camera.position, ORIGIN_VEC);
    const fromLookDir = new THREE.Vector3();
    this.camera.getWorldDirection(fromLookDir).normalize();
    const duration =
      (trigger === 'zoom'
        ? 0.28
        : Math.min(2.25, Math.max(0.95, 0.72 + Math.log10(Math.max(5, fromRadius)) * 0.24))) *
      durScale;

    this.transition = {
      phase: 'return-to-sol',
      targetDomain: 'solar-system',
      trigger,
      elapsed: 0,
      duration,
      dir,
      endDir: dir.clone(),
      fromRadius,
      toRadius: 1.8,
      fromTarget: this.controls.target.clone(),
      fromLookDir,
      startModeBlend: this.skyTransition.modeBlend,
      durationScale: durScale,
      onArrived: opts?.onArrived,
    };
  }

  public setDomain(domain: SpaceDomain, preserveViewForFlight = false): void {
    this.exitEarthOrbit(false, true);
    this.transition = null;
    this.resetFovImmediate();
    this.domain = domain;
    this.flight = null;
    this.domainSwitchCooldown = 1.6;
    this.domElement.style.cursor = '';

    if (domain === 'interstellar') {
      this.solarCruise = null;
    this.moonTourState = null;
    this.solarScene.marsShowcaseSpinOffsetRad = 0;
    if (this.camera.near !== 0.005) {
      this.camera.near = 0.005;
      this.camera.updateProjectionMatrix();
    }
    this.focusedId = null;
      this.controls.enablePan = true;
      this.lastOrigin.x = 0;
      this.lastOrigin.y = 0;
      this.lastOrigin.z = 0;
      this.lastOriginFocusId = null;
      if (preserveViewForFlight) {
        const lookDir = new THREE.Vector3();
        this.camera.getWorldDirection(lookDir);
        this.camera.position.set(0, 0, 0);
        this.controls.target.copy(lookDir).multiplyScalar(50);
        this.flushControlsDamping();
        this.prevCamPos.copy(this.camera.position);
        this.updateLimits();
      } else {
        this.camera.position.set(0, 85, 220);
        this.controls.target.set(0, 0, 0);
        this.prevCamPos.copy(this.camera.position);
        this.updateLimits();
        this.flyToInterstellarOverview();
      }
    } else {
      this.solarCruise = null;
    this.moonTourState = null;
    this.solarScene.marsShowcaseSpinOffsetRad = 0;
    if (this.camera.near !== 0.005) {
      this.camera.near = 0.005;
      this.camera.updateProjectionMatrix();
    }
    this.focusedId = null;
      this.selectedNebula = null;
      this.selectedStar = null;
      this.lastOrigin.x = 0;
      this.lastOrigin.y = 0;
      this.lastOrigin.z = 0;
      this.lastOriginFocusId = null;
      this.camera.position.set(0, 120, 320);
      this.controls.target.set(0, 0, 0);
      this.prevCamPos.copy(this.camera.position);
      this.flyToOverview();
    }
  }

  private ensureInterstellarOrQueue(fn: () => void): boolean {
    if (this.domain !== 'interstellar') {
      this.transitionToInterstellar({ trigger: 'to-target', onArrived: fn });
      return false;
    }
    return true;
  }

  public flyToSol(): void {
    if (!this.ensureInterstellarOrQueue(() => this.flyToSol())) return;
    this.transition = null;
    this.selectedStar = null;
    this.selectedNebula = null;
    this.onSelect({ type: 'sol' });
    const useLogRadial = this.camera.position.length() > 120;
    const duration = useLogRadial
      ? Math.min(2.6, Math.max(1.4, 0.9 + Math.log10(Math.max(10, this.camera.position.length())) * 0.25))
      : 1.4;
    const offset = computeNaturalApproachOffset(
      this.camera.position,
      ORIGIN_VEC,
      37,
      22,
      Math.PI * 0.5
    );
    this.startRawFlight(new THREE.Vector3(0, 0, 0), offset, duration, useLogRadial);
  }

  public flyToGalactic(id: GalacticLandmarkId, customDuration?: number): void {
    this.interstellarScene.ensureInitialized();
    if (!this.ensureInterstellarOrQueue(() => this.flyToGalactic(id, customDuration))) return;
    this.selectedStar = null;
    this.selectedNebula = null;
    this.onSelect({ type: 'galactic', id });

    const galMat = getGalacticToSceneMatrix();
    const galUp = new THREE.Vector3(0, 1, 0).applyMatrix4(galMat).normalize();
    if (id === 'milky-way') {
      const target = getGalacticCenterScenePos();
      const offset = computeNaturalApproachOffset(
        this.camera.position,
        target,
        135_000,
        42,
        THREE.MathUtils.degToRad(43),
        galUp,
        true
      );
      this.startRawFlight(target, offset, customDuration);
      return;
    }
    if (id === 'sgr-a') {
      const target = getGalacticCenterScenePos();
      const offset = computeNaturalApproachOffset(
        this.camera.position,
        target,
        1_205,
        20,
        THREE.MathUtils.degToRad(30),
        galUp,
        true
      );
      this.startRawFlight(target, offset, customDuration);
      return;
    }
    if (id === 'local-group') {
      const mwPos = getGalacticCenterScenePos();
      const andHandle = this.interstellarScene.extragalacticScene.galaxyById.get('andromeda');
      const m31Pos = andHandle ? andHandle.posLy.clone() : new THREE.Vector3(1_500_000, 1_200_000, 1_500_000);
      const target = new THREE.Vector3().lerpVectors(mwPos, m31Pos, 0.42);
      const axis = m31Pos.clone().sub(mwPos).normalize();
      const side = new THREE.Vector3().crossVectors(axis, galUp);
      if (side.lengthSq() < 1e-4) side.set(1, 0, 0);
      side.normalize();
      const relCam = this.camera.position.clone().sub(target);
      const sideSign = relCam.dot(side) < -150_000 ? -1 : 1;
      const upSign = relCam.dot(galUp) < -200_000 ? -1 : 1;
      const offset = side
        .multiplyScalar(2_100_000 * sideSign)
        .addScaledVector(galUp, 2_100_000 * upSign)
        .addScaledVector(axis, -1_050_000);
      this.startRawFlight(target, offset, customDuration);
      return;
    }
    if (id === 'cosmos-all') {
      const target = new THREE.Vector3(-2_910_000, -1_700_000, -2_510_000);
      const offset = computeNaturalApproachOffset(
        this.camera.position,
        target,
        108_000_000,
        32,
        THREE.MathUtils.degToRad(105)
      );
      this.startRawFlight(target, offset, customDuration);
      return;
    }
    if (id === 'deep-field') {
      const target = new THREE.Vector3(0, 0, 0);
      const offset = computeNaturalApproachOffset(
        this.camera.position,
        target,
        225_000_000,
        22,
        THREE.MathUtils.degToRad(68)
      );
      this.startRawFlight(target, offset, customDuration);
      return;
    }
    if (id === 'virgo') {
      const target = MACRO_STRUCTURES.virgo.posLy.clone();
      const offset = computeNaturalApproachOffset(
        this.camera.position,
        target,
        32_000_000,
        20,
        THREE.MathUtils.degToRad(119)
      );
      this.startRawFlight(target, offset, customDuration);
      return;
    }
    if (id === 'laniakea') {
      const target = MACRO_STRUCTURES.laniakea.posLy.clone().multiplyScalar(0.65);
      const offset = computeNaturalApproachOffset(
        this.camera.position,
        target,
        360_000_000,
        28,
        THREE.MathUtils.degToRad(118)
      );
      this.startRawFlight(target, offset, customDuration);
      return;
    }
    if (id === 'coma') {
      const target = MACRO_STRUCTURES.coma.posLy.clone();
      const offset = computeNaturalApproachOffset(
        this.camera.position,
        target,
        95_000_000,
        21,
        THREE.MathUtils.degToRad(63)
      );
      this.startRawFlight(target, offset, customDuration);
      return;
    }
    if (id === 'shapley') {
      const target = MACRO_STRUCTURES.shapley.posLy.clone();
      const offset = computeNaturalApproachOffset(
        this.camera.position,
        target,
        220_000_000,
        22,
        THREE.MathUtils.degToRad(127)
      );
      this.startRawFlight(target, offset, customDuration);
      return;
    }
    if (id === 'cosmic-web') {
      const target = new THREE.Vector3(0, 0, 0);
      const offset = computeNaturalApproachOffset(
        this.camera.position,
        target,
        3_800_000_000,
        28,
        THREE.MathUtils.degToRad(42)
      );
      this.startRawFlight(target, offset, customDuration);
      return;
    }
    if (id === 'observable-universe') {
      const target = new THREE.Vector3(0, 0, 0);
      const offset = computeNaturalApproachOffset(
        this.camera.position,
        target,
        34_000_000_000,
        24,
        THREE.MathUtils.degToRad(38)
      );
      this.startRawFlight(target, offset, customDuration);
      return;
    }
    const target = getMagellanicCloudScenePos(id);
    const dist = id === 'lmc' ? 44_000 : 28_000;
    const offset = computeNaturalApproachOffset(
      this.camera.position,
      target,
      dist,
      18,
      Math.atan2(-target.z, -target.x)
    );
    this.startRawFlight(target, offset, customDuration);
  }

  public flyToNeighborGalaxy(id: string): void {
    this.interstellarScene.ensureInitialized();
    if (!this.ensureInterstellarOrQueue(() => this.flyToNeighborGalaxy(id))) return;
    const h = this.interstellarScene.extragalacticScene.galaxyById.get(id);
    if (!h) return;
    this.selectedStar = null;
    this.selectedNebula = null;
    this.onSelect({ type: 'galaxy', galaxy: h.galaxy });
    const target = h.posLy.clone();
    const dist = Math.max(h.visualWidth * 1.32, h.visualHeight * 1.95, 28_000);
    const dir = computeGalaxyFaceOnApproachDir(
      this.camera.position,
      target,
      h.frontNormal
    ).multiplyScalar(dist);
    this.startRawFlight(target, dir);
  }

  public flyToNebula(id: string): void {
    this.interstellarScene.ensureInitialized();
    if (!this.ensureInterstellarOrQueue(() => this.flyToNebula(id))) return;
    const h = this.interstellarScene.nebulaById.get(id);
    if (!h) return;
    this.selectedStar = null;
    this.selectedNebula = h.nebula;
    this.onSelect({ type: 'nebula', nebula: h.nebula });
    const target = new THREE.Vector3(h.posLy.x, h.posLy.y, h.posLy.z);
    const dist = Math.max(24, h.visualSize * 1.45);
    const dir = computeNebulaApproachDir(this.camera.position, target, h.solNormal).multiplyScalar(dist);
    this.startRawFlight(target, dir, 1.8);
  }

  public flyToStar(star: NamedStar): void {
    this.interstellarScene.ensureInitialized();
    if (!this.ensureInterstellarOrQueue(() => this.flyToStar(star))) return;
    this.selectedStar = star;
    this.selectedNebula = null;
    this.onSelect({ type: 'star', star });

    const h = this.interstellarScene.starByName.get(star.name);
    const target = h
      ? new THREE.Vector3(h.posLy.x, h.posLy.y, h.posLy.z)
      : new THREE.Vector3(
          star.posPc[0] * 3.261563777,
          star.posPc[1] * 3.261563777,
          star.posPc[2] * 3.261563777
        );

    const dist = Math.max(4.5, Math.min(28, star.distLy * 0.08 + 4));
    const dir = this.camera.position.clone().sub(target);
    if (dir.lengthSq() < 1) dir.set(0.45, 0.25, 0.85);
    dir.normalize().multiplyScalar(dist);
    this.startRawFlight(target, dir, 1.8);
  }

  public flyToExoticStar(id: string, customDuration = 2.0): void {
    this.interstellarScene.ensureInitialized();
    if (!this.ensureInterstellarOrQueue(() => this.flyToExoticStar(id, customDuration))) return;
    const h = this.interstellarScene.exoticStarsLayer.byId.get(id as ExoticStarId);
    if (!h) return;
    this.interstellarScene.exoticStarsLayer.ensureBuilt(h.def.id);
    this.selectedStar = null;
    this.selectedNebula = null;
    this.onSelect({ type: 'exoticStar', exoticStar: h.def });

    const target = new THREE.Vector3(h.posLy.x, h.posLy.y, h.posLy.z);
    const dist = Math.max(7.5, h.def.visualRadius * 2.85);
    const dir = computeNaturalApproachOffset(
      this.camera.position,
      target,
      dist,
      h.def.approachElevDeg,
      Math.atan2(0.84, 0.55)
    );
    this.startRawFlight(target, dir, customDuration);
  }

  public flyToDeepSkySculpture(id: string, customDuration = 2.2): void {
    this.interstellarScene.ensureInitialized();
    if (!this.ensureInterstellarOrQueue(() => this.flyToDeepSkySculpture(id, customDuration))) return;
    const h = this.interstellarScene.deepSkySculpturesLayer.byId.get(id as DeepSkySculptureId);
    if (!h) return;
    this.interstellarScene.deepSkySculpturesLayer.ensureBuilt(h.def.id);
    this.selectedStar = null;
    this.selectedNebula = null;
    this.onSelect({ type: 'deepSkySculpture', sculpture: h.def });

    const target = new THREE.Vector3(h.posLy.x, h.posLy.y, h.posLy.z);
    const dist = Math.max(18, h.def.visualRadius * 2.55);
    const dir = computeNaturalApproachOffset(
      this.camera.position,
      target,
      dist,
      h.def.approachElevDeg,
      Math.atan2(0.8, 0.6)
    );
    this.startRawFlight(target, dir, customDuration);
  }

  public flyToExtremeCosmos(id: string, customDuration = 2.4): void {
    this.interstellarScene.ensureInitialized();
    if (!this.ensureInterstellarOrQueue(() => this.flyToExtremeCosmos(id, customDuration))) return;
    const h = this.interstellarScene.extremeCosmosLayer.byId.get(id as ExtremeCosmosId);
    if (!h) return;
    this.interstellarScene.extremeCosmosLayer.ensureBuilt(h.def.id);
    this.selectedStar = null;
    this.selectedNebula = null;
    this.onSelect({ type: 'extremeCosmos', object: h.def });

    const target = new THREE.Vector3(h.posLy.x, h.posLy.y, h.posLy.z);
    const dist = h.def.visualRadius * 2.65;
    const dir = computeNaturalApproachOffset(
      this.camera.position,
      target,
      dist,
      h.def.approachElevDeg,
      Math.atan2(0.86, 0.5)
    );
    this.startRawFlight(target, dir, customDuration);
  }

  public flyToInterstellarOverview(customDuration = 1.8): void {
    if (!this.ensureInterstellarOrQueue(() => this.flyToInterstellarOverview(customDuration))) return;
    this.selectedStar = null;
    this.selectedNebula = null;
    this.onSelect(null);
    const offset = computeNaturalApproachOffset(
      this.camera.position,
      ORIGIN_VEC,
      1_172,
      26,
      Math.PI * 0.5
    );
    this.startRawFlight(new THREE.Vector3(0, 0, 0), offset, customDuration);
  }

  public flyToStarNeighborhood(customDuration = 2.4): void {
    if (!this.ensureInterstellarOrQueue(() => this.flyToStarNeighborhood(customDuration))) return;
    this.selectedStar = null;
    this.selectedNebula = null;
    this.onSelect(null);
    const offset = computeNaturalApproachOffset(
      this.camera.position,
      ORIGIN_VEC,
      185,
      20,
      Math.PI * 0.5
    );
    this.startRawFlight(new THREE.Vector3(0, 0, 0), offset, customDuration);
  }

  public flyToSolarJourneyView(customDuration = 3.2): void {
    this.exitEarthOrbit(false);
    if (this.domain !== 'solar-system') {
      this.transitionToSolarSystem({ instant: true });
    }
    if (this.scaleSystem.mode === 'lineup') {
      this.onRequestExitLineup();
    }
    this.solarCruise = null;
    this.moonTourState = null;
    this.solarScene.marsShowcaseSpinOffsetRad = 0;
    if (this.camera.near !== 0.005) {
      this.camera.near = 0.005;
      this.camera.updateProjectionMatrix();
    }
    const fromSafeRadius = this.switchSolarOriginToWorldPos(vec3d(0, 0, 0), null);
    this.selectedStar = null;
    this.selectedNebula = null;
    this.tourIndex = -1;
    this.onSelect(null);

    const outer = this.scaleSystem.getOuterRadius();
    const dist = Math.max(85, outer * 1.75);
    const galMat = getGalacticToSceneMatrix();
    const endDir = new THREE.Vector3(0.82, 0.28, 0.5).normalize().applyMatrix4(galMat).normalize();
    this.moonTourState = null;
    this.startRawFlight(
      new THREE.Vector3(0, 0, 0),
      endDir.multiplyScalar(dist),
      customDuration,
      true,
      fromSafeRadius,
      true
    );
    if (this.flight) {
      this.flight.directGaze = true;
      this.flight.arcHeight = 0;
    }
  }

  public flyToNebulaCorridor(customDuration = 6.2): void {
    this.interstellarScene.ensureInitialized();
    this.selectedStar = null;
    this.selectedNebula = null;
    this.onSelect(null);
    const galMat = getGalacticToSceneMatrix();
    const dir = new THREE.Vector3(0.8, 0.24, 0.55).normalize().applyMatrix4(galMat);
    const target = new THREE.Vector3(-420, -40, -120).applyMatrix4(galMat);
    const camPos = dir.multiplyScalar(1_450);
    const offset = camPos.sub(target);
    this.startRawFlight(target, offset, customDuration);
  }

  private clearGroundMode(resetFov = true, resetNear = true): void {
    if (
      this.groundMode === 'none' &&
      this.groundSite === 'none' &&
      this.groundMix === 0 &&
      !this.groundTransition &&
      !this.solarScene.tileOverride
    ) {
      return;
    }
    this.groundMode = 'none';
    this.groundSite = 'none';
    this.groundMix = 0;
    this.handoffVeilOpacity = 0;
    this.groundTransition = null;
    this.groundDragging = false;
    this.geltingDroneActive = false;
    this.geltingDroneAltCurM = 1.67;
    this.geltingDroneAltTargetM = GELTING_DRONE_START_ALT_M;
    this.geltingStandSpot = 'dike';
    this.geltingApproachAltKm = null;
    this.geltingLandscapeMix = 0;
    this.landmarkLandscapeMix = 0;
    this.earthOverviewHoverMix = 0;
    this.groundStandCoastTarget.set(0, 0, 0);
    this.groundStandCoastCur.set(0, 0, 0);
    this.solarScene.tileOverride = null;
    let projDirty = false;
    if (resetFov) {
      this.groundFov = BASE_FOV_DEG;
      if (Math.abs(this.camera.fov - BASE_FOV_DEG) > 1e-4) {
        this.camera.fov = BASE_FOV_DEG;
        projDirty = true;
      }
    }
    if (resetNear) {
      this.camera.near = 0.005;
      this.camera.far = 300_000_000_000;
      projDirty = true;
    }
    if (projDirty) {
      this.camera.updateProjectionMatrix();
    }
    this.onGroundStateChange('none', 'none');
  }

  public enterEarthOrbit(opts?: {
    instant?: boolean;
    silentHud?: boolean;
    altitudeKm?: number;
    speedMultiplier?: number;
    preserveIssOverrides?: boolean;
    reuseLatestIssState?: boolean;
  }): void {
    if (this.domain !== 'solar-system' || this.transition) {
      this.transitionToSolarSystem({ instant: true });
    }
    if (this.scaleSystem.mode === 'lineup') {
      this.onRequestExitLineup();
    }
    this.clearGroundMode();

    const earth = this.solarScene.bodyById.get('earth');
    if (!earth) return;

    this.solarCruise = null;
    this.moonTourState = null;
    this.solarScene.marsShowcaseSpinOffsetRad = 0;
    if (opts?.instant) {
      this.switchSolarOriginInstant('earth');
    } else {
      this.syncOriginCompensation();
    }
    const relCamPos = this.camera.position.clone().sub(earth.pivot.position);
    const posLen = relCamPos.length();
    const earthR = Math.max(0.015, earth.currentRadius);
    const fromDir =
      posLen > 1e-4
        ? relCamPos.clone().divideScalar(posLen)
        : new THREE.Vector3(0.58, 0.36, 0.73).normalize();
    const fromLookDir = new THREE.Vector3();
    this.camera.getWorldDirection(fromLookDir).normalize();
    const fromUp = new THREE.Vector3(0, 1, 0).applyQuaternion(this.camera.quaternion).normalize();

    const simDate = this.solarScene.lastSimDate;
    const sunDirFromEarth = new THREE.Vector3(
      -earth.worldPos.x,
      -earth.worldPos.y,
      -earth.worldPos.z
    );
    if (sunDirFromEarth.lengthSq() > 1e-8) sunDirFromEarth.normalize();
    else sunDirFromEarth.set(1, 0, 0);

    if (!opts?.preserveIssOverrides) {
      this.issOverrides = {
        ...DEFAULT_ISS_OVERRIDES,
        altitudeKm: opts?.altitudeKm ?? null,
        speedMultiplier: opts?.speedMultiplier ?? 1,
        phaseOffsetDeg: 0,
      };
      this.autoSunlitShifted = false;
      this.solarScene.issOverrides = { ...this.issOverrides };
    }
    this.solarScene.issOrbitActive = true;
    const issState =
      opts?.reuseLatestIssState && this.solarScene.latestIssState
        ? this.solarScene.latestIssState
        : computeIssState(
            this.solarScene.issElements,
            simDate,
            earth.mesh.quaternion,
            this.issOverrides,
            sunDirFromEarth
          );
    this.solarScene.latestIssState = issState;

    this.orbitTimeOffsetSec = 0;
    this.orbitLookYaw = 0.0;
    this.orbitLookPitch = -0.60;
    this.orbitLookYawCur = 0.0;
    this.orbitLookPitchCur = -0.60;
    this.orbitDragging = false;

    this.focusedId = 'earth';
    this.tourIndex = PLANETS.findIndex((p) => p.id === 'earth');
    this.earthOrbitActive = true;
    this.flight = null;
    this.controls.enabled = false;
    if (this.camera.near !== 0.0004) {
      this.camera.near = 0.0004;
      this.camera.updateProjectionMatrix();
    }

    if (opts?.instant) {
      this.orbitEntry = null;
      const pose = this.computeIssWingmanPose(
        earth.currentRadius,
        issState,
        this.orbitLookYawCur,
        this.orbitLookPitchCur
      );
      this.camera.position.copy(pose.camPos);
      this.camera.up.copy(pose.radialUp);
      this.camera.quaternion.copy(pose.targetQuat);
      this.prevCamPos.copy(this.camera.position);
    } else {
      this.orbitEntry = {
        elapsed: 0,
        duration: posLen > earthR * 8 ? 2.4 : 1.75,
        fromDir,
        fromRadius: Math.max(earthR * 1.15, posLen),
        fromLookDir,
        fromUp,
      };
    }

    if (!(opts?.instant && opts?.silentHud)) {
      this.onSelect({ type: 'body', id: 'earth' });
    }
    this.onIssOverridesChange({ ...this.issOverrides });
    if (!opts?.silentHud) {
      this.onEarthOrbitChange(true);
    }
  }

  public exitEarthOrbit(flyOut = true, resetUp = false, resetNear = true): void {
    if (!this.earthOrbitActive) return;
    this.earthOrbitActive = false;
    this.autoSunlitShifted = false;
    this.orbitEntry = null;
    this.orbitDragging = false;
    this.solarScene.issOrbitActive = false;

    const earth = this.solarScene.bodyById.get('earth');
    if (earth) {
      this.controls.target.copy(earth.pivot.position);
    } else {
      this.controls.target.set(0, 0, 0);
    }

    if (resetUp) {
      this.camera.up.set(0, 1, 0);
    }
    this.controls.enabled = true;
    if (resetNear && this.camera.near !== 0.005) {
      this.camera.near = 0.005;
      this.camera.updateProjectionMatrix();
    }

    if (flyOut) {
      const r = earth ? Math.max(0.015, earth.currentRadius) : 1.05;
      const fromSafeRadius = this.switchSolarOriginInstant('earth');
      const radial = this.camera.position.clone();
      if (radial.lengthSq() < 1e-6) radial.set(0.58, 0.36, 0.73);
      radial.normalize().multiplyScalar(r * 4.2);

      this.focusedId = 'earth';
      this.startRawFlight(
        new THREE.Vector3(0, 0, 0),
        radial,
        1.35,
        false,
        Math.max(fromSafeRadius, r * 1.18),
        true
      );
      if (this.flight) {
        this.flight.directGaze = true;
        this.flight.arcHeight = 0;
      }
      this.updateLimits();
    }

    this.onEarthOrbitChange(false);
  }

  private getSolarEntitySafeRadius(id: string | null): number {
    if (!id) return 0;
    if (id === 'didymos') return 0.55;
    if (id === 'comet') return 0.85;
    if (id === 'l2') return 0.55;
    if (id.startsWith('exotic:')) {
      const ex = this.solarScene.dwarfExoticLayer.byId.get(id.slice(7));
      return (ex?.def.visualRadius ?? 0.3) * 1.18;
    }
    if (id.startsWith('sc:')) {
      const sc = this.solarScene.spacecraftLayer.byId.get(id.slice(3));
      return (sc?.def.modelRadius ?? 0.08) * 1.4;
    }
    const body = this.solarScene.bodyById.get(id);
    return (body?.currentRadius ?? 0) * 1.18;
  }

  private switchSolarOriginToWorldPos(targetWorldPos: Vec3D, nextFocusedId: string | null): number {
    const prevSafeRadius = this.getSolarEntitySafeRadius(this.focusedId);
    this.syncOriginCompensation();
    const dx = targetWorldPos.x - this.lastOrigin.x;
    const dy = targetWorldPos.y - this.lastOrigin.y;
    const dz = targetWorldPos.z - this.lastOrigin.z;
    this.camera.position.set(
      this.camera.position.x - dx,
      this.camera.position.y - dy,
      this.camera.position.z - dz
    );
    this.controls.target.set(
      this.controls.target.x - dx,
      this.controls.target.y - dy,
      this.controls.target.z - dz
    );
    this.lastOrigin.x = targetWorldPos.x;
    this.lastOrigin.y = targetWorldPos.y;
    this.lastOrigin.z = targetWorldPos.z;
    this.solarScene.originWorldPos.x = targetWorldPos.x;
    this.solarScene.originWorldPos.y = targetWorldPos.y;
    this.solarScene.originWorldPos.z = targetWorldPos.z;
    this.prevCamPos.copy(this.camera.position);
    this.focusedId = nextFocusedId;
    this.lastOriginFocusId = nextFocusedId;
    return prevSafeRadius;
  }

  private switchSolarOriginInstant(id: string): number {
    let targetWorldPos: Vec3D | null = null;
    let bodyParentId: string | undefined;
    if (id === 'didymos') {
      targetWorldPos = this.solarScene.detailAsteroid.worldPos;
    } else if (id === 'comet') {
      targetWorldPos = this.solarScene.comet.worldPos;
    } else if (id === 'l2') {
      targetWorldPos = this.solarScene.spacecraftLayer.l2CenterWorldPos;
    } else if (id.startsWith('exotic:')) {
      const ex = this.solarScene.dwarfExoticLayer.byId.get(id.slice(7));
      if (ex) targetWorldPos = ex.worldPos;
    } else if (id.startsWith('sc:')) {
      const sc = this.solarScene.spacecraftLayer.byId.get(id.slice(3));
      if (sc) targetWorldPos = sc.worldPos;
    } else {
      const body = this.solarScene.bodyById.get(id);
      if (body) {
        targetWorldPos = body.worldPos;
        bodyParentId = body.parentId ?? body.id;
      }
    }
    if (!targetWorldPos) return this.getSolarEntitySafeRadius(this.focusedId);
    const prevSafeRadius = this.switchSolarOriginToWorldPos(targetWorldPos, id);
    if (bodyParentId) {
      this.tourIndex = PLANETS.findIndex((p) => p.id === bodyParentId);
    }
    return prevSafeRadius;
  }

  private liftFromGroundToHostOrbit(): void {
    if (this.groundMode !== 'standing') return;
    const hostId = this.groundSite === 'mars' ? 'mars' : this.groundSite === 'moon' ? 'moon' : 'earth';
    const siteCfg =
      this.groundSite === 'mars'
        ? MARS_LANDING_SITE
        : this.groundSite === 'moon'
          ? MOON_SURFACE_SITES[this.moonSurfaceSiteId]
          : this.isEarthGroundSite(this.groundSite)
            ? this.getActiveEarthLocation(this.groundSite)
            : GELTING_DIKE_LOCATION;
    const hostBody = this.solarScene.bodyById.get(hostId);
    this.clearGroundMode();
    if (hostBody) {
      const enu = computeLocalEnuFrame(siteCfg.latDeg, siteCfg.lonDeg, hostBody.mesh.quaternion);
      this.camera.position.copy(enu.up).multiplyScalar(Math.max(0.05, hostBody.currentRadius) * 2.4);
      this.controls.target.set(0, 0, 0);
      this.camera.lookAt(0, 0, 0);
    }
  }

  private invokeEarthSiteLanding(site: 'gelting' | 'dustups' | 'irhoud', duration: number): void {
    if (site === 'gelting') this.landOnGeltingDike(duration);
    else this.landOnEarthSite(site, duration);
  }

  /**
   * Ensures every Earth landing starts strictly point-to-point from the observer's exact current
   * location: returns from Interstellar, launches off Mars or another Earth site before arcing
   * around the globe, or flies on a body-clearing C2 curve when far from Earth.
   * Returns `true` if a prerequisite leg was queued (or already standing on target).
   */
  private preparePointToPointEarthLanding(
    targetSite: 'gelting' | 'dustups' | 'irhoud',
    duration: number
  ): boolean {
    if (this.groundMode === 'standing' && this.groundSite === targetSite) return true;

    if (this.domain !== 'solar-system' || this.transition) {
      this.transitionToSolarSystem({
        trigger: 'button',
        onArrived: () => this.invokeEarthSiteLanding(targetSite, duration),
      });
      return true;
    }

    if (this.scaleSystem.mode === 'lineup') {
      this.onRequestExitLineup();
    }
    const earth = this.solarScene.bodyById.get('earth');
    if (!earth) return true;

    if (this.groundMode === 'standing' && this.groundSite === 'mars') {
      this.launchFromMarsToOrbit(5.0, () => this.invokeEarthSiteLanding(targetSite, duration));
      return true;
    }

    if (this.groundMode === 'standing' && this.groundSite === 'moon') {
      this.launchFromMoonToOrbit(4.8, () => this.invokeEarthSiteLanding(targetSite, duration));
      return true;
    }

    if (
      this.groundMode === 'standing' &&
      this.isEarthGroundSite(this.groundSite) &&
      this.groundSite !== targetSite
    ) {
      const targetLoc = this.getActiveEarthLocation(targetSite);
      this.solarScene.prewarmEarthLocation(targetLoc.latDeg, targetLoc.lonDeg);

      if (
        this.geltingDroneActive &&
        !computeGeltingDronePhase(this.geltingDroneAltCurM).inGroundScene
      ) {
        this.geltingDroneActive = false;
        this.groundMode = 'none';
        this.groundSite = 'none';
        this.groundMix = 0;
        return false;
      }

      const fromLoc = this.getActiveEarthLocation(this.groundSite);
      const fromEnu = computeLocalEnuFrame(fromLoc.latDeg, fromLoc.lonDeg, earth.mesh.quaternion);
      const toEnu = computeLocalEnuFrame(targetLoc.latDeg, targetLoc.lonDeg, earth.mesh.quaternion);
      const sepRad = fromEnu.up.angleTo(toEnu.up);
      const hopAltKm = THREE.MathUtils.clamp(1150 + (sepRad / Math.PI) * 1400, 1150, 2400);
      const cb = () => this.invokeEarthSiteLanding(targetSite, duration);
      if (this.groundSite === 'gelting') {
        this.launchFromGeltingDikeToOrbit(18, cb, hopAltKm);
      } else if (this.groundSite === 'dustups' || this.groundSite === 'irhoud') {
        this.launchFromEarthSiteToOrbit(this.groundSite, 18, cb, hopAltKm);
      }
      return true;
    }

    if (this.groundMode !== 'standing') {
      const targetLoc = this.getActiveEarthLocation(targetSite);
      this.solarScene.prewarmEarthLocation(targetLoc.latDeg, targetLoc.lonDeg);
      this.solarCruise = null;
      this.moonTourState = null;
      this.flight = null;
      this.solarScene.marsShowcaseSpinOffsetRad = 0;
      if (this.earthOrbitActive) {
        this.exitEarthOrbit(false, false, false);
      }
      const fromSafeRadius = this.switchSolarOriginInstant('earth');
      const earthR = Math.max(0.015, earth.currentRadius);
      const relLen = this.camera.position.length();
      if (relLen > earthR * 7.5) {
        const targetEnu = computeLocalEnuFrame(
          targetLoc.latDeg,
          targetLoc.lonDeg,
          earth.mesh.quaternion
        );
        const fromDir = this.camera.position.clone().divideScalar(relLen);
        const approachDir = fromDir.lerp(targetEnu.up, 0.35).normalize();
        const flyDur = THREE.MathUtils.clamp(
          2.8 + Math.log10(Math.max(1, relLen / earthR)) * 1.8,
          3.0,
          7.5
        );
        this.controls.enabled = true;
        this.startRawFlight(
          new THREE.Vector3(0, 0, 0),
          approachDir.multiplyScalar(earthR * 2.8),
          flyDur,
          false,
          Math.max(fromSafeRadius, earthR * 1.18),
          true
        );
        const activeFlight = this.flight as FlightState | null;
        if (activeFlight) {
          activeFlight.onArrived = () => this.invokeEarthSiteLanding(targetSite, duration);
        }
        return true;
      }
    }

    return false;
  }

  public landOnGeltingDike(duration = 22.0): void {
    if (this.preparePointToPointEarthLanding('gelting', duration)) return;

    const earth = this.solarScene.bodyById.get('earth');
    if (!earth) return;

    this.clearGroundMode(false);

    this.solarCruise = null;
    this.moonTourState = null;
    this.flight = null;
    this.solarScene.marsShowcaseSpinOffsetRad = 0;

    const fromLookDir = new THREE.Vector3();
    this.camera.getWorldDirection(fromLookDir).normalize();
    const fromUp = new THREE.Vector3(0, 1, 0).applyQuaternion(this.camera.quaternion).normalize();
    const fromQuat = this.camera.quaternion.clone().normalize();

    if (this.earthOrbitActive) {
      this.exitEarthOrbit(false, false, false);
    }
    this.switchSolarOriginInstant('earth');
    this.controls.enabled = false;
    this.solarScene.prewarmEarthLocation(
      GELTING_DIKE_LOCATION.latDeg,
      GELTING_DIKE_LOCATION.lonDeg
    );

    const earthR = Math.max(0.015, earth.currentRadius);
    const relLen = this.camera.position.length();
    const fromDir =
      relLen > 1e-4 ? this.camera.position.clone().divideScalar(relLen) : new THREE.Vector3(0.58, 0.36, 0.73).normalize();
    const targetEnu = computeLocalEnuFrame(
      GELTING_DIKE_LOCATION.latDeg,
      GELTING_DIKE_LOCATION.lonDeg,
      earth.mesh.quaternion
    );
    const angularSepRad = fromDir.angleTo(targetEnu.up);
    const totalDuration = Math.max(duration, 43) + angularSepRad * 4;
    const phase1End = (8 + angularSepRad * 4) / totalDuration;
    const phase2End = phase1End + 17 / totalDuration;
    // Preserve exact starting orbital altitude (including low ISS orbit ~400 km) so Phase 1 starts with zero initial pop
    const fromAltKm = THREE.MathUtils.clamp(((relLen / earthR) - 1) * 6371, 2, 22_000);
    const issLatLon = this.solarScene.latestIssState;
    this.solarScene.tileOverride = {
      latDeg: issLatLon?.latitudeDeg ?? GELTING_DIKE_LOCATION.latDeg,
      lonDeg: issLatLon?.longitudeDeg ?? GELTING_DIKE_LOCATION.lonDeg,
      altitudeKm: fromAltKm,
      mapClarity: 0,
    };

    this.groundMode = 'landing';
    this.groundSite = 'gelting';
    this.groundMix = 0;
    this.geltingDroneActive = false;
    this.geltingStandSpot = 'dike';
    const dikeCrestY = sampleGeltingWalkHeightM(0, 0);
    this.groundStandCoastTarget.set(0, dikeCrestY, 0);
    this.groundStandCoastCur.set(0, dikeCrestY, 0);
    this.groundAzRad = THREE.MathUtils.degToRad(301);
    this.groundElRad = THREE.MathUtils.degToRad(1.5);
    this.groundAzCur = this.groundAzRad;
    this.groundElCur = this.groundElRad;
    this.groundFov = BASE_FOV_DEG;
    this.groundTransition = {
      site: 'gelting',
      dir: 'land',
      elapsed: 0,
      duration: totalDuration,
      fromDir,
      fromAltKm,
      fromLookDir,
      fromUp,
      fromQuat,
      angularSepRad,
      phase1End,
      phase2End,
    };
    this.onGroundStateChange('landing', 'gelting');
    this.onSelect(null);
  }

  public launchFromGeltingDikeToOrbit(
    duration = 26.0,
    onArrived?: () => void,
    hopAltKm?: number
  ): void {
    if (this.domain !== 'solar-system' || this.transition) {
      this.transitionToSolarSystem({ instant: true });
    }
    const earth = this.solarScene.bodyById.get('earth');
    if (!earth) return;

    this.solarCruise = null;
    this.moonTourState = null;
    this.flight = null;
    this.exitEarthOrbit(false, false);
    this.switchSolarOriginInstant('earth');
    this.controls.enabled = false;
    this.orbitTimeOffsetSec = 0;
    this.solarScene.prewarmEarthLocation(
      GELTING_DIKE_LOCATION.latDeg,
      GELTING_DIKE_LOCATION.lonDeg
    );

    const fromLookDir = new THREE.Vector3();
    this.camera.getWorldDirection(fromLookDir).normalize();
    const fromUp = new THREE.Vector3(0, 1, 0).applyQuaternion(this.camera.quaternion).normalize();
    const fromCoastPos = this.groundStandCoastCur.clone();
    const fromFov = this.camera.fov || BASE_FOV_DEG;
    const fromLiftM = this.geltingDroneActive ? Math.max(1.67, this.geltingDroneAltCurM) : 1.67;
    const enu = computeLocalEnuFrame(
      GELTING_DIKE_LOCATION.latDeg,
      GELTING_DIKE_LOCATION.lonDeg,
      earth.mesh.quaternion
    );

    if (this.geltingDroneActive && computeGeltingDronePhase(fromLiftM).inGroundScene) {
      fromCoastPos.copy(this.camera.position).applyQuaternion(enu.basisQuat.clone().invert())
        .applyAxisAngle(UP_Y, -DIKE_HEADING_OFFSET_RAD);
      fromCoastPos.y -= fromLiftM;
    }
    if (!onArrived) {
      const simDate = this.solarScene.lastSimDate;
      const sunDirFromEarth = new THREE.Vector3(-earth.worldPos.x, -earth.worldPos.y, -earth.worldPos.z);
      if (sunDirFromEarth.lengthSq() > 1e-8) sunDirFromEarth.normalize();
      else sunDirFromEarth.set(1, 0, 0);

      let bestPhase = 0;
      let bestDot = -Infinity;
      for (let deg = 0; deg < 360; deg += 5) {
        const cand = computeIssState(
          this.solarScene.issElements,
          simDate,
          earth.mesh.quaternion,
          { ...DEFAULT_ISS_OVERRIDES, altitudeKm: 620, speedMultiplier: 1, phaseOffsetDeg: deg },
          sunDirFromEarth
        );
        const dot = cand.unitDirScene.dot(enu.up);
        if (dot > bestDot) {
          bestDot = dot;
          bestPhase = deg;
        }
      }
      this.issOverrides = {
        ...DEFAULT_ISS_OVERRIDES,
        altitudeKm: 620,
        speedMultiplier: 1,
        phaseOffsetDeg: bestPhase,
      };
      this.autoSunlitShifted = false;
      this.solarScene.issOverrides = { ...this.issOverrides };
      this.solarScene.latestIssState = computeIssState(
        this.solarScene.issElements,
        simDate,
        earth.mesh.quaternion,
        this.issOverrides,
        sunDirFromEarth
      );
      this.focusedId = 'earth';
      this.solarScene.prewarmSpacecraft(['iss', 'hubble']);
    }

    this.groundMode = 'launching';
    this.groundSite = 'gelting';
    this.groundMix = 1;
    this.geltingDroneActive = false;
    this.groundTransition = {
      site: 'gelting',
      dir: 'launch',
      fromQuat: enu.basisQuat.clone().invert().multiply(this.camera.quaternion),
      elapsed: 0,
      duration,
      fromDir: enu.up.clone(),
      fromAltKm: hopAltKm ?? 620,
      fromLookDir,
      fromUp,
      fromCoastPos,
      fromFov,
      fromLiftM,
      hopAltKm,
      onArrived,
    };
    this.onGroundStateChange('launching', 'gelting');
    this.onSelect(null);
  }

  public landOnEarthSite(site: EarthLandmarkSiteId, duration = 21.0): void {
    if (this.preparePointToPointEarthLanding(site, duration)) return;

    const earth = this.solarScene.bodyById.get('earth');
    if (!earth) return;

    this.clearGroundMode(false);
    this.solarCruise = null;
    this.moonTourState = null;
    this.flight = null;
    this.solarScene.marsShowcaseSpinOffsetRad = 0;

    const fromLookDir = new THREE.Vector3();
    this.camera.getWorldDirection(fromLookDir).normalize();
    const fromUp = new THREE.Vector3(0, 1, 0).applyQuaternion(this.camera.quaternion).normalize();
    const fromQuat = this.camera.quaternion.clone().normalize();

    if (this.earthOrbitActive) {
      this.exitEarthOrbit(false, false, false);
    }
    this.switchSolarOriginInstant('earth');
    this.controls.enabled = false;

    const loc = this.getActiveEarthLocation(site);
    this.solarScene.prewarmEarthLocation(loc.latDeg, loc.lonDeg);

    const earthR = Math.max(0.015, earth.currentRadius);
    const relLen = this.camera.position.length();
    const fromDir =
      relLen > 1e-4 ? this.camera.position.clone().divideScalar(relLen) : new THREE.Vector3(0.58, 0.36, 0.73).normalize();
    const targetEnu = computeLocalEnuFrame(loc.latDeg, loc.lonDeg, earth.mesh.quaternion);
    const angularSepRad = fromDir.angleTo(targetEnu.up);
    const totalDuration = Math.max(duration, 40) + angularSepRad * 4;
    const phase1End = (8 + angularSepRad * 4) / totalDuration;
    const phase2End = phase1End + 17 / totalDuration;
    const fromAltKm = THREE.MathUtils.clamp(((relLen / earthR) - 1) * 6371, 2, 22_000);
    const issLatLon = this.solarScene.latestIssState;
    this.solarScene.tileOverride = {
      latDeg: issLatLon?.latitudeDeg ?? loc.latDeg,
      lonDeg: issLatLon?.longitudeDeg ?? loc.lonDeg,
      altitudeKm: fromAltKm,
      mapClarity: 0,
    };

    const startEast = site === 'irhoud' ? 12.2 : 0;
    const startY = site === 'dustups' ? sampleDustupsHeightM(0, 0) : sampleIrhoudHeightM(startEast, 0);
    this.groundMode = 'landing';
    this.groundSite = site;
    this.groundMix = 0;
    this.geltingDroneActive = false;
    this.geltingApproachAltKm = null;
    this.geltingLandscapeMix = 0;
    this.landmarkLandscapeMix = 0;
    this.earthOverviewHoverMix = 0;
    this.groundStandCoastTarget.set(startEast, startY, 0);
    this.groundStandCoastCur.set(startEast, startY, 0);
    this.groundAzRad = THREE.MathUtils.degToRad(site === 'dustups' ? 18 : 96);
    this.groundElRad = THREE.MathUtils.degToRad(site === 'dustups' ? -6 : -10);
    this.groundAzCur = this.groundAzRad;
    this.groundElCur = this.groundElRad;
    this.groundFov = BASE_FOV_DEG;
    this.groundTransition = {
      site,
      dir: 'land',
      elapsed: 0,
      duration: totalDuration,
      fromDir,
      fromAltKm,
      fromLookDir,
      fromUp,
      fromQuat,
      angularSepRad,
      phase1End,
      phase2End,
    };
    this.onGroundStateChange('landing', site);
    this.onSelect(null);
  }

  public launchFromEarthSiteToOrbit(
    site: EarthLandmarkSiteId,
    duration = 14.0,
    onArrived?: () => void,
    hopAltKm?: number
  ): void {
    if (this.domain !== 'solar-system' || this.transition) {
      this.transitionToSolarSystem({ instant: true });
    }
    const earth = this.solarScene.bodyById.get('earth');
    if (!earth) return;
    const loc = this.getActiveEarthLocation(site);

    this.solarCruise = null;
    this.moonTourState = null;
    this.flight = null;
    this.exitEarthOrbit(false, false);
    this.switchSolarOriginInstant('earth');
    this.controls.enabled = false;
    this.orbitTimeOffsetSec = 0;
    this.solarScene.prewarmEarthLocation(loc.latDeg, loc.lonDeg);

    const fromLookDir = new THREE.Vector3();
    this.camera.getWorldDirection(fromLookDir).normalize();
    const fromUp = new THREE.Vector3(0, 1, 0).applyQuaternion(this.camera.quaternion).normalize();
    const fromCoastPos = this.groundStandCoastCur.clone();
    const fromFov = this.camera.fov || BASE_FOV_DEG;
    const fromLiftM = this.geltingDroneActive ? Math.max(1.67, this.geltingDroneAltCurM) : 1.67;
    const enu = computeLocalEnuFrame(loc.latDeg, loc.lonDeg, earth.mesh.quaternion);
    if (this.geltingDroneActive && computeGeltingDronePhase(fromLiftM).inGroundScene) {
      fromCoastPos.copy(this.camera.position).applyQuaternion(enu.basisQuat.clone().invert());
      fromCoastPos.y -= fromLiftM;
    }

    this.geltingDroneActive = false;
    this.groundMode = 'launching';
    this.groundSite = site;
    this.groundMix = 1;
    this.groundTransition = {
      site,
      dir: 'launch',
      fromQuat: enu.basisQuat.clone().invert().multiply(this.camera.quaternion),
      elapsed: 0,
      duration: Math.max(duration, 8.0),
      fromDir: enu.up.clone(),
      fromAltKm: hopAltKm ?? 620,
      fromLookDir,
      fromUp,
      fromCoastPos,
      fromFov,
      fromLiftM,
      hopAltKm,
      onArrived,
    };
    this.onGroundStateChange('launching', site);
    this.onSelect(null);
  }

  public landOnMarsRover(duration = 8.5): void {
    if (this.domain !== 'solar-system' || this.transition) {
      this.transitionToSolarSystem({ instant: true });
    }
    if (this.scaleSystem.mode === 'lineup') {
      this.onRequestExitLineup();
    }
    const mars = this.solarScene.bodyById.get('mars');
    if (!mars || !mars.planetDef) return;
    if (this.groundMode === 'standing' && this.groundSite === 'mars') return;
    if (this.groundMode === 'standing' && this.groundSite === 'moon') {
      this.launchFromMoonToOrbit(4.8, () => this.landOnMarsRover(duration));
      return;
    }
    if (this.groundMode === 'standing' && this.isEarthGroundSite(this.groundSite)) {
      const cb = () => this.landOnMarsRover(duration);
      if (this.groundSite === 'gelting') this.launchFromGeltingDikeToOrbit(18, cb, 1400);
      else if (this.groundSite === 'dustups' || this.groundSite === 'irhoud') {
        this.launchFromEarthSiteToOrbit(this.groundSite, 18, cb, 1400);
      }
      return;
    }

    this.clearGroundMode(false);
    this.exitEarthOrbit(false, false);
    this.solarCruise = null;
    this.moonTourState = null;
    this.flight = null;
    this.switchSolarOriginInstant('mars');
    this.controls.enabled = false;

    // Ensure Jezero Crater is bathed in clear sculptural sunlight (~36° Sun angle)
    const simDate = this.solarScene.lastSimDate;
    const eph = getPlanetEphemeris(mars.planetDef.body, simDate);
    const sunWorld = new THREE.Vector3(-mars.worldPos.x, -mars.worldPos.y, -mars.worldPos.z);
    if (sunWorld.lengthSq() < 1e-8) sunWorld.set(1, 0, 0);
    sunWorld.normalize();
    const qInv = eph.bodyQuaternion.clone().invert();
    const sunLocal = sunWorld.clone().applyQuaternion(qInv);
    const sunAz = Math.atan2(-sunLocal.z, sunLocal.x);
    const jezeroLonRad = THREE.MathUtils.degToRad(MARS_LANDING_SITE.lonDeg);
    let spinDelta = sunAz - 0.62 - jezeroLonRad;
    while (spinDelta > Math.PI) spinDelta -= Math.PI * 2;
    while (spinDelta < -Math.PI) spinDelta += Math.PI * 2;
    this.solarScene.marsShowcaseSpinOffsetRad = spinDelta;
    mars.mesh.quaternion.copy(eph.bodyQuaternion).multiply(
      new THREE.Quaternion().setFromAxisAngle(UP_Y, spinDelta)
    );

    const fromLookDir = new THREE.Vector3();
    this.camera.getWorldDirection(fromLookDir).normalize();
    const fromUp = new THREE.Vector3(0, 1, 0).applyQuaternion(this.camera.quaternion).normalize();
    const marsR = Math.max(0.015, mars.currentRadius);
    const relLen = this.camera.position.length();
    const enu = computeLocalEnuFrame(
      MARS_LANDING_SITE.latDeg,
      MARS_LANDING_SITE.lonDeg,
      mars.mesh.quaternion
    );
    const fromDir =
      relLen > 1e-4 ? this.camera.position.clone().divideScalar(relLen) : enu.up.clone().lerp(UP_Y, 0.2).normalize();
    const fromAltKm = THREE.MathUtils.clamp(((relLen / marsR) - 1) * 3389.5, 40, 18_000);

    this.groundMode = 'landing';
    this.groundSite = 'mars';
    this.groundMix = 0;
    this.geltingStandSpot = 'dike';
    this.geltingApproachAltKm = null;
    this.geltingLandscapeMix = 0;
    this.landmarkLandscapeMix = 0;
    this.earthOverviewHoverMix = 0;
    const marsStartY = marsTerrainHeightM(0, 0);
    this.groundStandCoastTarget.set(0, marsStartY, 0);
    this.groundStandCoastCur.set(0, marsStartY, 0);
    // Standing gaze due North-Northeast directly facing Perseverance & Ingenuity
    this.groundAzRad = THREE.MathUtils.degToRad(8);
    this.groundElRad = THREE.MathUtils.degToRad(6);
    this.groundAzCur = this.groundAzRad;
    this.groundElCur = this.groundElRad;
    this.groundFov = BASE_FOV_DEG;
    this.groundTransition = {
      site: 'mars',
      dir: 'land',
      elapsed: 0,
      duration,
      fromDir,
      fromAltKm,
      fromLookDir,
      fromUp,
    };
    this.onGroundStateChange('landing', 'mars');
    this.onSelect({ type: 'body', id: 'mars' });
  }

  public panGroundView(azDeg: number, elDeg: number): void {
    this.groundAzRad = THREE.MathUtils.degToRad(azDeg);
    this.groundElRad = THREE.MathUtils.degToRad(elDeg);
  }

  public setGeltingStandSpot(spot: GeltingStandSpotId): void {
    this.geltingStandSpot = spot;
    const cfg = GELTING_STAND_SPOTS[spot];
    this.groundStandCoastTarget.set(cfg.u, sampleGeltingWalkHeightM(cfg.u, cfg.z), cfg.z);
    this.groundAzRad = THREE.MathUtils.degToRad(cfg.azDeg);
    if (this.geltingDroneActive) {
      if (this.geltingDroneAltCurM > 200) {
        this.geltingDroneSavedElRad = THREE.MathUtils.degToRad(cfg.elDeg);
        this.exitGeltingDroneToWalk();
      } else {
        this.groundElRad = THREE.MathUtils.degToRad(cfg.elDeg);
      }
      return;
    }
    this.groundElRad = THREE.MathUtils.degToRad(cfg.elDeg);
  }

  public getGeltingStandSpot(): GeltingStandSpotId {
    return this.geltingStandSpot;
  }

  public getGeltingStandCoastPos(): { x: number; z: number } | null {
    if (this.groundSite !== 'gelting' || this.groundMode === 'none') return null;
    return { x: this.groundStandCoastCur.x, z: this.groundStandCoastCur.z };
  }

  public lookAcrossIrhoud(face: boolean, prehistoric = false): void {
    if (this.groundSite !== 'irhoud' || this.groundMode !== 'standing') return;
    if (this.isGeltingDroneActive()) this.toggleGeltingDroneMode();
    const east = face ? .65 : (prehistoric ? 23.0 : 12.2);
    const south = face && prehistoric ? -4 : 0;
    this.groundStandCoastTarget.set(east, sampleIrhoudHeightM(east, south), south);
    const delta = THREE.MathUtils.degToRad(face ? 272 : 96) - this.groundAzCur;
    this.groundAzRad = this.groundAzCur + Math.atan2(Math.sin(delta), Math.cos(delta));
    this.groundElRad = THREE.MathUtils.degToRad(face ? -14 : (prehistoric ? -14 : -10));
  }

  public getGeltingApproachAltitudeKm(): number | null {
    return this.geltingApproachAltKm;
  }

  public launchFromMarsToOrbit(duration = 6.5, onArrived?: () => void): void {
    if (this.domain !== 'solar-system' || this.transition) {
      this.transitionToSolarSystem({ instant: true });
    }
    const mars = this.solarScene.bodyById.get('mars');
    if (!mars) {
      this.clearGroundMode();
      onArrived?.();
      return;
    }

    this.solarCruise = null;
    this.moonTourState = null;
    this.flight = null;
    this.switchSolarOriginInstant('mars');
    this.controls.enabled = false;

    const fromLookDir = new THREE.Vector3();
    this.camera.getWorldDirection(fromLookDir).normalize();
    const fromUp = new THREE.Vector3(0, 1, 0).applyQuaternion(this.camera.quaternion).normalize();
    const enu = computeLocalEnuFrame(
      MARS_LANDING_SITE.latDeg,
      MARS_LANDING_SITE.lonDeg,
      mars.mesh.quaternion
    );

    this.groundMode = 'launching';
    this.groundSite = 'mars';
    this.groundMix = 1;
    this.groundTransition = {
      site: 'mars',
      dir: 'launch',
      elapsed: 0,
      duration,
      fromDir: enu.up.clone(),
      fromAltKm: 1900,
      fromLookDir,
      fromUp,
      endOrbitRatio: 2.05,
      onArrived,
    };
    this.onGroundStateChange('launching', 'mars');
    this.onSelect({ type: 'body', id: 'mars' });
  }

  public getMoonSurfaceSite(): MoonSurfaceSiteId {
    return this.moonSurfaceSiteId;
  }

  public setMoonSurfaceSite(siteId: MoonSurfaceSiteId): void {
    this.moonSurfaceSiteId = siteId;
    const cfg = MOON_SURFACE_SITES[siteId];
    const startY = moonTerrainHeightM(0, 0, siteId);
    this.groundStandCoastTarget.set(0, startY, 0);
    this.groundStandCoastCur.set(0, startY, 0);
    this.groundAzRad = THREE.MathUtils.degToRad(cfg.defaultAzDeg);
    this.groundElRad = THREE.MathUtils.degToRad(cfg.defaultElDeg);
  }

  public landOnMoonSite(siteId: MoonSurfaceSiteId = this.moonSurfaceSiteId, duration = 7.5): void {
    if (this.domain !== 'solar-system' || this.transition) {
      this.transitionToSolarSystem({
        trigger: 'button',
        onArrived: () => this.landOnMoonSite(siteId, duration),
      });
      return;
    }
    if (this.scaleSystem.mode === 'lineup') {
      this.onRequestExitLineup();
    }
    if (this.groundMode === 'standing' && this.groundSite === 'mars') {
      this.launchFromMarsToOrbit(4.8, () => this.landOnMoonSite(siteId, duration));
      return;
    }
    if (this.groundMode === 'standing' && this.isEarthGroundSite(this.groundSite)) {
      const cb = () => this.landOnMoonSite(siteId, duration);
      if (this.groundSite === 'gelting') this.launchFromGeltingDikeToOrbit(18, cb, 1400);
      else if (this.groundSite === 'dustups' || this.groundSite === 'irhoud') {
        this.launchFromEarthSiteToOrbit(this.groundSite, 18, cb, 1400);
      }
      return;
    }
    if (this.groundMode === 'standing' && this.groundSite === 'moon') {
      this.setMoonSurfaceSite(siteId);
      this.onGroundStateChange('standing', 'moon');
      return;
    }

    const moon = this.solarScene.bodyById.get('moon');
    if (!moon) return;

    this.moonSurfaceSiteId = siteId;
    const cfg = MOON_SURFACE_SITES[siteId];
    this.clearGroundMode(false);
    this.exitEarthOrbit(false, false);
    this.solarCruise = null;
    this.moonTourState = null;
    this.flight = null;
    this.switchSolarOriginInstant('moon');
    this.controls.enabled = false;

    const fromLookDir = new THREE.Vector3();
    this.camera.getWorldDirection(fromLookDir).normalize();
    const fromUp = new THREE.Vector3(0, 1, 0).applyQuaternion(this.camera.quaternion).normalize();
    const moonR = Math.max(0.012, moon.currentRadius);
    const relLen = this.camera.position.length();
    const enu = computeLocalEnuFrame(cfg.latDeg, cfg.lonDeg, moon.mesh.quaternion);
    const fromDir =
      relLen > 1e-4 ? this.camera.position.clone().divideScalar(relLen) : enu.up.clone().lerp(UP_Y, 0.2).normalize();
    const fromAltKm = THREE.MathUtils.clamp(((relLen / moonR) - 1) * 1737.4, 30, 24_000);
    const startY = moonTerrainHeightM(0, 0, siteId);

    this.groundMode = 'landing';
    this.groundSite = 'moon';
    this.groundMix = 0;
    this.geltingDroneActive = false;
    this.geltingApproachAltKm = null;
    this.geltingLandscapeMix = 0;
    this.landmarkLandscapeMix = 0;
    this.earthOverviewHoverMix = 0;
    this.groundStandCoastTarget.set(0, startY, 0);
    this.groundStandCoastCur.set(0, startY, 0);
    this.groundAzRad = THREE.MathUtils.degToRad(cfg.defaultAzDeg);
    this.groundElRad = THREE.MathUtils.degToRad(cfg.defaultElDeg);
    this.groundAzCur = this.groundAzRad;
    this.groundElCur = this.groundElRad;
    this.groundFov = BASE_FOV_DEG;
    this.groundTransition = {
      site: 'moon',
      dir: 'land',
      elapsed: 0,
      duration,
      fromDir,
      fromAltKm,
      fromLookDir,
      fromUp,
    };
    this.onGroundStateChange('landing', 'moon');
    this.onSelect({ type: 'body', id: 'moon' });
  }

  public launchFromMoonToOrbit(duration = 5.5, onArrived?: () => void): void {
    if (this.domain !== 'solar-system' || this.transition) {
      this.transitionToSolarSystem({ instant: true });
    }
    const moon = this.solarScene.bodyById.get('moon');
    if (!moon) {
      this.clearGroundMode();
      onArrived?.();
      return;
    }

    this.solarCruise = null;
    this.moonTourState = null;
    this.flight = null;
    this.switchSolarOriginInstant('moon');
    this.controls.enabled = false;

    const cfg = MOON_SURFACE_SITES[this.moonSurfaceSiteId];
    const fromLookDir = new THREE.Vector3();
    this.camera.getWorldDirection(fromLookDir).normalize();
    const fromUp = new THREE.Vector3(0, 1, 0).applyQuaternion(this.camera.quaternion).normalize();
    const enu = computeLocalEnuFrame(cfg.latDeg, cfg.lonDeg, moon.mesh.quaternion);

    this.groundMode = 'launching';
    this.groundSite = 'moon';
    this.groundMix = 1;
    this.groundTransition = {
      site: 'moon',
      dir: 'launch',
      elapsed: 0,
      duration,
      fromDir: enu.up.clone(),
      fromAltKm: 1600,
      fromLookDir,
      fromUp,
      endOrbitRatio: 2.6,
      onArrived,
    };
    this.onGroundStateChange('launching', 'moon');
    this.onSelect({ type: 'body', id: 'moon' });
  }

  public flyEarthFullOrbitToMoonAlign(baseDuration = 16.5): void {
    if ((this.groundMode === 'standing' || this.groundMode === 'landing') && this.groundSite === 'gelting') {
      this.launchFromGeltingDikeToOrbit(22.0, () => this.flyEarthFullOrbitToMoonAlign(baseDuration));
      return;
    }
    this.clearGroundMode();
    if (this.domain !== 'solar-system' || this.transition) {
      this.transitionToSolarSystem({ instant: true });
    }
    if (this.scaleSystem.mode === 'lineup') {
      this.onRequestExitLineup();
    }

    const earth = this.solarScene.bodyById.get('earth');
    const moon = this.solarScene.bodyById.get('moon');
    if (!earth || !moon) return;

    this.solarScene.marsShowcaseSpinOffsetRad = 0;
    this.moonTourState = null;
    const fromLookDir = new THREE.Vector3();
    this.camera.getWorldDirection(fromLookDir).normalize();
    const fromUp = new THREE.Vector3(0, 1, 0).applyQuaternion(this.camera.quaternion).normalize();

    if (this.earthOrbitActive) {
      this.exitEarthOrbit(false, false);
    }
    this.switchSolarOriginInstant('earth');
    this.flight = null;
    this.controls.enabled = true;

    const earthR = Math.max(0.015, earth.currentRadius);
    let startDir = this.camera.position.clone();
    let fromRadius = startDir.length();
    if (fromRadius < 1e-4) {
      startDir.set(0.58, 0.36, 0.73).normalize();
      fromRadius = earthR * 1.18;
    } else {
      startDir.divideScalar(fromRadius);
    }

    const moonRel = new THREE.Vector3(
      moon.worldPos.x - earth.worldPos.x,
      moon.worldPos.y - earth.worldPos.y,
      moon.worldPos.z - earth.worldPos.z
    );
    const moonDir = moonRel.lengthSq() > 1e-6 ? moonRel.clone().normalize() : new THREE.Vector3(1, 0, 0);
    const orbitNormal = new THREE.Vector3(0.14, 0.98, 0.14).normalize();
    const align = computeEarthOrbitToMoonAlign(startDir, moonDir, orbitNormal);
    const duration = THREE.MathUtils.clamp(
      baseDuration * (align.totalAngleRad / (Math.PI * 2.5)),
      baseDuration * 0.85,
      baseDuration * 1.35
    );

    this.solarCruise = {
      mode: 'earth-orbit-align',
      elapsed: 0,
      duration,
      fromRadius: Math.max(earthR * 1.035, fromRadius),
      targetRadius: earthR * 3.25,
      orbitNormal,
      startInPlane: align.startInPlane,
      startOutOfPlane: startDir.dot(orbitNormal),
      totalAngleRad: align.totalAngleRad,
      fromLookDir,
      fromUp,
    };
    this.onSelect({ type: 'body', id: 'earth' });
  }

  public flyEarthLaunchToMoon(duration = 9.5): void {
    if (this.domain !== 'solar-system' || this.transition) {
      this.transitionToSolarSystem({ instant: true });
    }
    if (this.scaleSystem.mode === 'lineup') {
      this.onRequestExitLineup();
    }

    const earth = this.solarScene.bodyById.get('earth');
    const moon = this.solarScene.bodyById.get('moon');
    if (!earth || !moon) return;

    this.solarScene.marsShowcaseSpinOffsetRad = 0;
    this.moonTourState = null;
    const fromLookDir = new THREE.Vector3();
    this.camera.getWorldDirection(fromLookDir).normalize();
    const fromUp = new THREE.Vector3(0, 1, 0).applyQuaternion(this.camera.quaternion).normalize();

    if (this.earthOrbitActive) {
      this.exitEarthOrbit(false, false);
    }
    this.switchSolarOriginInstant('earth');
    this.flight = null;
    this.controls.enabled = true;

    const earthR = Math.max(0.015, earth.currentRadius);
    const moonR = Math.max(0.004, moon.currentRadius);

    const startPos = this.camera.position.clone();
    if (startPos.length() < earthR * 1.1) {
      startPos.set(0.58, 0.25, 0.77).normalize().multiplyScalar(earthR * 3.1);
    }

    const moonRel = new THREE.Vector3(
      moon.worldPos.x - earth.worldPos.x,
      moon.worldPos.y - earth.worldPos.y,
      moon.worldPos.z - earth.worldPos.z
    );
    const fwd = moonRel.clone().sub(startPos);
    const distEM = Math.max(earthR * 2.5, fwd.length());
    if (fwd.lengthSq() > 1e-6) fwd.divideScalar(distEM);
    else fwd.set(1, 0, 0);

    // Arrival on right flank so +UP_Y counter-clockwise Moon 360° orbit continues smoothly forward
    const rightSide = new THREE.Vector3().crossVectors(fwd, UP_Y);
    if (rightSide.lengthSq() < 1e-5) rightSide.set(1, 0, 0);
    else rightSide.normalize();
    const moonEndDir = rightSide
      .clone()
      .multiplyScalar(0.86)
      .addScaledVector(fwd, -0.44)
      .addScaledVector(UP_Y, 0.22)
      .normalize();

    const startUnit = startPos.clone().normalize();
    const orbitNormal = new THREE.Vector3(0.14, 0.98, 0.14).normalize();
    const progradeTan = new THREE.Vector3().crossVectors(orbitNormal, startUnit).normalize();
    const startTan =
      progradeTan.dot(fwd) >= 0.72 ? progradeTan : progradeTan.lerp(fwd, 0.55).normalize();

    const ctrlPos = startPos
      .clone()
      .addScaledVector(startTan, distEM * 0.42)
      .addScaledVector(UP_Y, Math.min(earthR * 0.75, distEM * 0.08));
    if (ctrlPos.length() < earthR * 2.2) {
      ctrlPos.normalize().multiplyScalar(earthR * 2.25);
    }

    this.solarCruise = {
      mode: 'earth-launch-to-moon',
      elapsed: 0,
      duration,
      startPos,
      ctrlPos,
      moonEndDir,
      moonEndRadius: moonR * 4.2,
      fromLookDir,
      fromUp,
    };
    this.onSelect({ type: 'body', id: 'moon' });
  }

  public flyToMarsRoverShowcase(duration = 10.5): void {
    if (this.domain !== 'solar-system' || this.transition) {
      this.transitionToSolarSystem({ instant: true });
    }
    if (this.scaleSystem.mode === 'lineup') {
      this.onRequestExitLineup();
    }
    this.exitEarthOrbit(false);
    this.solarCruise = null;

    const mars = this.solarScene.bodyById.get('mars');
    if (!mars || !mars.planetDef) return;

    this.switchSolarOriginInstant('mars');
    if (this.camera.near > 0.0008) {
      this.camera.near = 0.0008;
      this.camera.updateProjectionMatrix();
    }

    // Rotate Mars showcases cleanly so Jezero Crater (Perseverance) sits in ~36° sculptural sunlight
    const simDate = this.solarScene.lastSimDate;
    const eph = getPlanetEphemeris(mars.planetDef.body, simDate);
    const sunWorld = new THREE.Vector3(-mars.worldPos.x, -mars.worldPos.y, -mars.worldPos.z);
    if (sunWorld.lengthSq() < 1e-8) sunWorld.set(1, 0, 0);
    sunWorld.normalize();

    const qInv = eph.bodyQuaternion.clone().invert();
    const sunLocal = sunWorld.clone().applyQuaternion(qInv);
    const sunAz = Math.atan2(-sunLocal.z, sunLocal.x);
    const jezeroLonRad = THREE.MathUtils.degToRad(MARS_ROVER_SITES[0].lonDeg);
    let spinDelta = sunAz - 0.62 - jezeroLonRad;
    while (spinDelta > Math.PI) spinDelta -= Math.PI * 2;
    while (spinDelta < -Math.PI) spinDelta += Math.PI * 2;
    this.solarScene.marsShowcaseSpinOffsetRad = spinDelta;

    const showcaseQuat = eph.bodyQuaternion
      .clone()
      .multiply(new THREE.Quaternion().setFromAxisAngle(UP_Y, spinDelta));
    const [jx, jy, jz] = latLonToSphereLocal(
      THREE.MathUtils.degToRad(MARS_ROVER_SITES[0].latDeg),
      jezeroLonRad,
      1
    );
    const jezeroWorld = new THREE.Vector3(jx, jy, jz).applyQuaternion(showcaseQuat).normalize();
    const northWorld = new THREE.Vector3(0, 1, 0).applyQuaternion(showcaseQuat).normalize();
    const approachDir = jezeroWorld.clone().lerp(northWorld, 0.14).normalize();

    const rMars = Math.max(0.015, mars.currentRadius);
    this.clearGroundMode();
    this.moonTourState = null;
    this.onSelect({ type: 'body', id: 'mars' });
    this.startRawFlight(
      new THREE.Vector3(0, 0, 0),
      approachDir.multiplyScalar(rMars * 1.54),
      duration,
      true
    );
    if (this.flight) {
      this.flight.directGaze = true;
      this.flight.arcHeight = 0;
    }
  }

  public flyToSolarPlanetShowcase(
    id: 'jupiter' | 'saturn' | 'uranus' | 'neptune',
    duration = 9.2
  ): void {
    if ((this.groundMode === 'standing' || this.groundMode === 'landing') && this.groundSite === 'mars') {
      this.launchFromMarsToOrbit(4.8, () => this.flyToSolarPlanetShowcase(id, duration));
      return;
    }
    if ((this.groundMode === 'standing' || this.groundMode === 'landing') && this.groundSite === 'moon') {
      this.launchFromMoonToOrbit(4.8, () => this.flyToSolarPlanetShowcase(id, duration));
      return;
    }
    if (this.domain !== 'solar-system' || this.transition) {
      this.transitionToSolarSystem({ instant: true });
    }
    if (this.scaleSystem.mode === 'lineup') {
      this.onRequestExitLineup();
    }
    this.exitEarthOrbit(false);
    this.clearGroundMode();
    this.solarCruise = null;
    this.moonTourState = null;
    this.solarScene.marsShowcaseSpinOffsetRad = 0;

    const body = this.solarScene.bodyById.get(id);
    if (!body) return;
    const fromSafeRadius = this.switchSolarOriginInstant(id);
    if (this.camera.near !== 0.005) {
      this.camera.near = 0.005;
      this.camera.updateProjectionMatrix();
    }

    const r = Math.max(0.015, body.currentRadius);
    const sunDir = new THREE.Vector3(-body.worldPos.x, -body.worldPos.y, -body.worldPos.z);
    if (sunDir.lengthSq() < 1e-8) sunDir.set(1, 0, 0);
    sunDir.normalize();

    const fromDir = this.camera.position.lengthSq() > 1e-6
      ? this.camera.position.clone().normalize()
      : sunDir.clone();

    const framing: Record<'jupiter' | 'saturn' | 'uranus' | 'neptune', { elev: number; mult: number }> = {
      jupiter: { elev: 0.22, mult: 3.85 },
      saturn: { elev: 0.36, mult: 4.65 },
      uranus: { elev: 0.26, mult: 4.35 },
      neptune: { elev: 0.22, mult: 4.25 },
    };
    const { elev, mult } = framing[id];
    const approachDir = computeNearSunlitApproachDir(fromDir, sunDir, elev);

    this.onSelect({ type: 'body', id });
    this.startRawFlight(
      new THREE.Vector3(0, 0, 0),
      approachDir.multiplyScalar(r * mult),
      duration,
      true,
      fromSafeRadius,
      true
    );
    if (this.flight) {
      this.flight.directGaze = true;
      this.flight.arcHeight = 0;
    }
  }

  public setIssOverrides(patch: Partial<IssOrbitOverrides>): void {
    if ('phaseOffsetDeg' in patch || 'inclinationDeg' in patch || 'altitudeKm' in patch) {
      this.autoSunlitShifted = false;
    }
    this.issOverrides = { ...this.issOverrides, ...patch };
    this.solarScene.issOverrides = { ...this.issOverrides };
  }

  public resetIssToLive(): void {
    this.autoSunlitShifted = false;
    this.issOverrides = { ...DEFAULT_ISS_OVERRIDES };
    this.solarScene.issOverrides = { ...DEFAULT_ISS_OVERRIDES };
    this.orbitTimeOffsetSec = 0;
    this.orbitLookYaw = 0.0;
    this.orbitLookPitch = -0.60;
    this.onIssOverridesChange({ ...this.issOverrides });
  }

  public jumpToIssSunlit(): void {
    const earth = this.solarScene.bodyById.get('earth');
    if (!earth) return;
    const sunDirFromEarth = new THREE.Vector3(
      -earth.worldPos.x,
      -earth.worldPos.y,
      -earth.worldPos.z
    );
    if (sunDirFromEarth.lengthSq() > 1e-8) sunDirFromEarth.normalize();
    else sunDirFromEarth.set(1, 0, 0);

    const { phaseOffsetDeg, isLiveSunlit } = findBestSunlitPhaseDeg(
      this.solarScene.issElements,
      this.getIssDate(this.solarScene.lastSimDate),
      earth.mesh.quaternion,
      sunDirFromEarth,
      this.issOverrides
    );
    this.issOverrides = { ...this.issOverrides, phaseOffsetDeg };
    this.autoSunlitShifted =
      !isLiveSunlit &&
      this.issOverrides.altitudeKm === null &&
      this.issOverrides.inclinationDeg === null;
    this.solarScene.issOverrides = { ...this.issOverrides };
    this.orbitLookYaw = 0.0;
    this.orbitLookPitch = -0.60;
    this.onIssOverridesChange({ ...this.issOverrides });
  }

  public getIssDate(simDate: Date): Date {
    return new Date(simDate.getTime() + this.orbitTimeOffsetSec * 1000);
  }

  public focusBody(id: string): void {
    if (this.domain !== 'solar-system') {
      this.transitionToSolarSystem({
        trigger: 'button',
        onArrived: () => this.focusBody(id),
      });
      return;
    }
    this.liftFromGroundToHostOrbit();
    if (id !== 'earth') {
      this.clearGroundMode();
      this.exitEarthOrbit(false);
    } else if (this.earthOrbitActive) {
      return;
    } else {
      this.clearGroundMode();
    }
    this.solarCruise = null;
    this.moonTourState = null;
    this.solarScene.marsShowcaseSpinOffsetRad = 0;

    if (id === 'didymos') {
      this.camera.near = 0.001;
      this.camera.updateProjectionMatrix();
      const fromSafeRadius = this.switchSolarOriginInstant('didymos');
      const ast = this.solarScene.detailAsteroid;
      const sunDir = new THREE.Vector3(-ast.worldPos.x, -ast.worldPos.y, -ast.worldPos.z);
      if (sunDir.lengthSq() > 1e-8) sunDir.normalize();
      else sunDir.set(1, 0, 0);
      const offset = sunDir
        .clone()
        .applyAxisAngle(UP_Y, THREE.MathUtils.degToRad(40))
        .add(new THREE.Vector3(0, 0.26, 0))
        .normalize()
        .multiplyScalar(1.18);
      this.selectedStar = null;
      this.selectedNebula = null;
      this.onSelect({ type: 'body', id: 'didymos' });
      this.startRawFlight(new THREE.Vector3(0, 0, 0), offset, undefined, false, fromSafeRadius, true);
      if (this.flight) {
        this.flight.directGaze = true;
        this.flight.arcHeight = 0;
      }
      this.updateLimits();
      return;
    }

    if (id === 'comet') {
      this.flyToCometShowcase(3.4);
      return;
    }

    if (id === 'l2') {
      this.flyToL2Showcase(3.4);
      return;
    }

    if (id.startsWith('exotic:')) {
      const ex = this.solarScene.dwarfExoticLayer.byId.get(id.slice(7));
      if (!ex) return;
      this.camera.near = 0.001;
      this.camera.updateProjectionMatrix();
      const fromSafeRadius = this.switchSolarOriginInstant(id);
      this.selectedStar = null;
      this.selectedNebula = null;
      this.onSelect({ type: 'body', id });
      const r = Math.max(0.24, ex.def.visualRadius);
      const sunDir = new THREE.Vector3(-ex.worldPos.x, -ex.worldPos.y, -ex.worldPos.z);
      if (sunDir.lengthSq() < 1e-8) sunDir.set(1, 0, 0);
      else sunDir.normalize();
      const fromDir =
        this.camera.position.lengthSq() > 1e-6 ? this.camera.position.clone().normalize() : sunDir.clone();
      const approachDir = computeNearSunlitApproachDir(fromDir, sunDir, 0.24);
      this.startRawFlight(
        new THREE.Vector3(0, 0, 0),
        approachDir.multiplyScalar(r * 4.2),
        undefined,
        false,
        fromSafeRadius,
        true
      );
      if (this.flight) {
        this.flight.directGaze = true;
        this.flight.arcHeight = 0;
      }
      this.updateLimits();
      return;
    }

    if (id.startsWith('sc:')) {
      const scId = id.slice(3);
      const sc = this.solarScene.spacecraftLayer.byId.get(scId);
      if (!sc) return;
      this.camera.near = 0.001;
      this.camera.updateProjectionMatrix();
      const fromSafeRadius = this.switchSolarOriginInstant(id);
      this.selectedStar = null;
      this.selectedNebula = null;
      this.onSelect({ type: 'spacecraft', id: scId });
      const r = Math.max(0.03, sc.def.modelRadius);
      const sunDir = new THREE.Vector3(-sc.worldPos.x, -sc.worldPos.y, -sc.worldPos.z);
      if (sunDir.lengthSq() < 1e-8) sunDir.set(1, 0, 0);
      else sunDir.normalize();
      const fromDir =
        this.camera.position.lengthSq() > 1e-6 ? this.camera.position.clone().normalize() : sunDir.clone();
      const approachDir = computeNearSunlitApproachDir(fromDir, sunDir, 0.28);
      this.startRawFlight(
        new THREE.Vector3(0, 0, 0),
        approachDir.multiplyScalar(r * 4.2),
        undefined,
        false,
        fromSafeRadius,
        true
      );
      if (this.flight) {
        this.flight.directGaze = true;
        this.flight.arcHeight = 0;
      }
      this.updateLimits();
      return;
    }

    if (this.camera.near !== 0.005) {
      this.camera.near = 0.005;
      this.camera.updateProjectionMatrix();
    }
    const body = this.solarScene.bodyById.get(id);
    if (!body) return;

    const fromSafeRadius = this.switchSolarOriginInstant(id);
    this.selectedStar = null;
    this.selectedNebula = null;

    if (id === 'sun' && this.scaleSystem.mode !== 'lineup') {
      const sunApproach = this.camera.position.clone();
      if (sunApproach.lengthSq() > 1e-6) {
        sunApproach.normalize();
      } else {
        sunApproach.set(0.58, 0.36, 0.73).normalize();
      }
      sunApproach.y = THREE.MathUtils.clamp(sunApproach.y, 0.12, 0.55);
      sunApproach.normalize();
      this.onSelect({ type: 'body', id: 'sun' });
      this.startRawFlight(
        new THREE.Vector3(0, 0, 0),
        sunApproach.multiplyScalar(22),
        undefined,
        false,
        fromSafeRadius,
        true
      );
      this.updateLimits();
      return;
    }

    const r = Math.max(0.015, body.currentRadius);
    const dist = body.kind === 'moon' ? r * 5.8 : r * 4.4 + Math.min(r * 1.4, 1.5);
    const sunDir = new THREE.Vector3(-body.worldPos.x, -body.worldPos.y, -body.worldPos.z);
    if (sunDir.lengthSq() < 1e-8) sunDir.set(1, 0, 0);
    else sunDir.normalize();
    const fromDir =
      this.camera.position.lengthSq() > 1e-6 ? this.camera.position.clone().normalize() : sunDir.clone();
    const approachDir = computeNearSunlitApproachDir(fromDir, sunDir, body.kind === 'moon' ? 0.18 : 0.22);
    this.onSelect({ type: 'body', id });
    this.startRawFlight(
      new THREE.Vector3(0, 0, 0),
      approachDir.multiplyScalar(dist),
      undefined,
      false,
      fromSafeRadius,
      true
    );
    this.updateLimits();
  }

  public focusLunarSite(siteId: string): void {
    const site = LUNAR_LANDING_SITES.find((s) => s.id === siteId);
    if (!site) return;
    if (this.domain !== 'solar-system') {
      this.transitionToSolarSystem({
        trigger: 'button',
        onArrived: () => this.focusLunarSite(siteId),
      });
      return;
    }
    if (this.scaleSystem.mode === 'lineup') {
      this.onRequestExitLineup();
    }
    this.liftFromGroundToHostOrbit();
    this.clearGroundMode();
    this.exitEarthOrbit(false);
    this.solarCruise = null;
    this.moonTourState = null;

    const moon = this.solarScene.bodyById.get('moon');
    if (!moon) return;

    const fromSafeRadius = this.switchSolarOriginInstant('moon');
    this.selectedStar = null;
    this.selectedNebula = null;
    this.focusedId = 'moon';
    this.tourIndex = PLANETS.findIndex((p) => p.id === 'earth');

    const moonR = Math.max(0.015, moon.currentRadius);
    const desiredNear = Math.max(0.0005, moonR * 0.015);
    if (Math.abs(this.camera.near - desiredNear) > desiredNear * 0.2) {
      this.camera.near = desiredNear;
      this.camera.updateProjectionMatrix();
    }

    const [lx, ly, lz] = latLonToSphereLocal(
      THREE.MathUtils.degToRad(site.latDeg),
      THREE.MathUtils.degToRad(site.lonDeg),
      1
    );
    const siteWorld = new THREE.Vector3(lx, ly, lz).applyQuaternion(moon.mesh.quaternion).normalize();
    const sunDir = new THREE.Vector3(-moon.worldPos.x, -moon.worldPos.y, -moon.worldPos.z);
    if (sunDir.lengthSq() > 1e-8) sunDir.normalize();
    else sunDir.set(1, 0, 0);

    const viewDir =
      siteWorld.dot(sunDir) > -0.25
        ? siteWorld.clone().lerp(sunDir, 0.2).normalize()
        : siteWorld.clone();

    this.onSelect({ type: 'lunarSite', site });
    this.startRawFlight(
      new THREE.Vector3(0, 0, 0),
      viewDir.multiplyScalar(moonR * 1.95),
      2.8,
      false,
      fromSafeRadius,
      true
    );
    if (this.flight) {
      this.flight.directGaze = true;
      this.flight.arcHeight = 0;
    }
    this.updateLimits();
  }

  public flyToDidymosShowcase(duration = 9.0): void {
    if ((this.groundMode === 'standing' || this.groundMode === 'landing') && this.groundSite === 'mars') {
      this.launchFromMarsToOrbit(5.2, () => this.flyToDidymosShowcase(duration));
      return;
    }
    if ((this.groundMode === 'standing' || this.groundMode === 'landing') && this.groundSite === 'moon') {
      this.launchFromMoonToOrbit(4.8, () => this.flyToDidymosShowcase(duration));
      return;
    }
    if (this.domain !== 'solar-system' || this.transition) {
      this.transitionToSolarSystem({ instant: true });
    }
    if (this.scaleSystem.mode === 'lineup') this.onRequestExitLineup();
    this.exitEarthOrbit(false);
    this.liftFromGroundToHostOrbit();
    this.clearGroundMode();
    this.solarCruise = null;
    this.moonTourState = null;
    this.solarScene.marsShowcaseSpinOffsetRad = 0;

    this.camera.near = 0.001;
    this.camera.updateProjectionMatrix();
    const fromSafeRadius = this.switchSolarOriginInstant('didymos');
    const ast = this.solarScene.detailAsteroid;
    const sunDir = new THREE.Vector3(-ast.worldPos.x, -ast.worldPos.y, -ast.worldPos.z).normalize();
    const fromDir = this.camera.position.lengthSq() > 1e-6 ? this.camera.position.clone().normalize() : sunDir.clone();
    const approachDir = computeNearSunlitApproachDir(fromDir, sunDir, 0.32);
    this.onSelect({ type: 'body', id: 'didymos' });
    this.startRawFlight(
      new THREE.Vector3(0, 0, 0),
      approachDir.multiplyScalar(1.08),
      duration,
      false,
      fromSafeRadius,
      true
    );
    if (this.flight) {
      this.flight.directGaze = true;
      this.flight.arcHeight = 0;
    }
  }

  public flyToL2Showcase(duration = 8.5): void {
    this.liftFromGroundToHostOrbit();
    if (this.groundMode !== 'none') this.clearGroundMode();
    if (this.domain !== 'solar-system' || this.transition) {
      this.transitionToSolarSystem({ instant: true });
    }
    if (this.scaleSystem.mode === 'lineup') this.onRequestExitLineup();
    this.exitEarthOrbit(false);
    this.solarCruise = null;
    this.moonTourState = null;
    this.solarScene.marsShowcaseSpinOffsetRad = 0;

    this.camera.near = 0.001;
    this.camera.updateProjectionMatrix();
    const fromSafeRadius = this.switchSolarOriginInstant('l2');
    const l2Pos = this.solarScene.spacecraftLayer.l2CenterWorldPos;
    const sunToL2 = new THREE.Vector3(l2Pos.x, l2Pos.y, l2Pos.z).normalize();
    const side = new THREE.Vector3().crossVectors(UP_Y, sunToL2);
    if (side.lengthSq() < 1e-4) side.set(1, 0, 0);
    else side.normalize();
    const sideSign = this.camera.position.dot(side) < 0 ? -1 : 1;
    // Scenic elevated outside-side angle showing all 4 3D Halo/Lissajous orbits plus Moon & Earth along the L2 axis
    const approachDir = new THREE.Vector3()
      .addScaledVector(sunToL2, 0.56)
      .addScaledVector(side, 0.72 * sideSign)
      .addScaledVector(UP_Y, 0.41)
      .normalize();

    this.selectedStar = null;
    this.selectedNebula = null;
    this.onSelect({ type: 'body', id: 'l2' });
    this.startRawFlight(
      new THREE.Vector3(0, 0, 0),
      approachDir.multiplyScalar(2.35),
      duration,
      false,
      fromSafeRadius,
      true
    );
    if (this.flight) {
      this.flight.directGaze = true;
      this.flight.arcHeight = 0;
    }
    this.updateLimits();
  }

  public flyToCometShowcase(duration = 8.0): void {
    this.liftFromGroundToHostOrbit();
    if (this.groundMode !== 'none') this.clearGroundMode();
    if (this.domain !== 'solar-system' || this.transition) {
      this.transitionToSolarSystem({ instant: true });
    }
    if (this.scaleSystem.mode === 'lineup') this.onRequestExitLineup();
    this.exitEarthOrbit(false);
    this.solarCruise = null;
    this.moonTourState = null;

    this.camera.near = 0.001;
    this.camera.updateProjectionMatrix();
    const fromSafeRadius = this.switchSolarOriginInstant('comet');
    const cp = this.solarScene.comet.worldPos;
    const sunDir = new THREE.Vector3(-cp.x, -cp.y, -cp.z);
    if (sunDir.lengthSq() < 1e-6) sunDir.set(1, 0, 0);
    else sunDir.normalize();
    const side = new THREE.Vector3().crossVectors(UP_Y, sunDir).normalize();
    // Broadside sunlit vantage point to display both blue ion tail & golden dust tail cleanly
    const approachDir = new THREE.Vector3()
      .addScaledVector(sunDir, 0.25)
      .addScaledVector(side, 0.90)
      .addScaledVector(UP_Y, 0.35)
      .normalize();

    this.selectedStar = null;
    this.selectedNebula = null;
    this.onSelect({ type: 'body', id: 'comet' });
    this.startRawFlight(
      new THREE.Vector3(0, 0, 0),
      approachDir.multiplyScalar(2.45),
      duration,
      false,
      fromSafeRadius,
      true
    );
    if (this.flight) {
      this.flight.directGaze = true;
      this.flight.arcHeight = 0;
    }
    this.updateLimits();
  }

  public flyToSpacecraftShowcase(scId: string, duration = 6.5): void {
    this.liftFromGroundToHostOrbit();
    if (this.groundMode !== 'none') this.clearGroundMode();
    if (this.domain !== 'solar-system' || this.transition) {
      this.transitionToSolarSystem({ instant: true });
    }
    this.exitEarthOrbit(false);
    this.solarCruise = null;
    this.moonTourState = null;
    const sc = this.solarScene.spacecraftLayer.byId.get(scId);
    if (!sc) return;
    const fromSafeRadius = this.switchSolarOriginInstant(`sc:${scId}`);
    this.camera.near = 0.001;
    this.camera.updateProjectionMatrix();
    const r = Math.max(0.04, sc.def.modelRadius);
    const sunDir = new THREE.Vector3(-sc.worldPos.x, -sc.worldPos.y, -sc.worldPos.z);
    if (sunDir.lengthSq() < 1e-8) sunDir.set(1, 0, 0);
    sunDir.normalize();
    const fromDir = this.camera.position.lengthSq() > 1e-6 ? this.camera.position.clone().normalize() : sunDir.clone();
    const approachDir = computeNearSunlitApproachDir(fromDir, sunDir, 0.24);
    this.onSelect({ type: 'spacecraft', id: scId });
    this.startRawFlight(
      new THREE.Vector3(0, 0, 0),
      approachDir.multiplyScalar(r * 4.4),
      duration,
      false,
      fromSafeRadius,
      true
    );
    if (this.flight) {
      this.flight.directGaze = true;
      this.flight.arcHeight = 0;
    }
  }

  public flyToOverview(customDuration?: number): void {
    this.liftFromGroundToHostOrbit();
    this.clearGroundMode();
    this.exitEarthOrbit(false);
    if (this.domain === 'interstellar') {
      this.flyToInterstellarOverview(customDuration);
      return;
    }

    this.solarCruise = null;
    this.moonTourState = null;
    this.solarScene.marsShowcaseSpinOffsetRad = 0;
    if (this.camera.near !== 0.005) {
      this.camera.near = 0.005;
      this.camera.updateProjectionMatrix();
    }
    this.selectedStar = null;
    this.selectedNebula = null;
    this.tourIndex = -1;
    this.onSelect(null);

    if (this.scaleSystem.mode === 'lineup') {
      this.flyToLineup();
      return;
    }

    const fromSafeRadius = this.switchSolarOriginToWorldPos(vec3d(0, 0, 0), null);
    const outer = this.scaleSystem.getOuterRadius();
    const dist = Math.max(85, outer * 1.75);
    const toOffset = computeNaturalApproachOffset(
      this.camera.position,
      ORIGIN_VEC,
      dist,
      21,
      Math.PI * 0.5
    );
    this.startRawFlight(
      new THREE.Vector3(0, 0, 0),
      toOffset,
      customDuration,
      false,
      fromSafeRadius,
      true
    );
  }

  public flyToLineup(): void {
    this.liftFromGroundToHostOrbit();
    this.clearGroundMode();
    this.exitEarthOrbit(false);
    this.solarCruise = null;
    this.moonTourState = null;
    this.solarScene.marsShowcaseSpinOffsetRad = 0;
    if (this.camera.near !== 0.005) {
      this.camera.near = 0.005;
      this.camera.updateProjectionMatrix();
    }
    const fromSafeRadius = this.switchSolarOriginToWorldPos(vec3d(12, 0, 0), null);
    this.selectedStar = null;
    this.selectedNebula = null;
    this.onSelect(null);
    const span = this.scaleSystem.getLineupSpan();
    const toTarget = new THREE.Vector3(span * 0.25 - 4, 0, 0);
    const toOffset = new THREE.Vector3(0, 3.5, Math.max(28, span * 0.85));
    this.startRawFlight(toTarget, toOffset, undefined, false, fromSafeRadius, false);
  }

  public tourStep(dir: number): void {
    if (this.domain === 'interstellar') return;
    if (this.tourIndex < 0) {
      this.tourIndex = PLANETS.findIndex((p) => p.id === 'earth');
    } else {
      this.tourIndex = (this.tourIndex + dir + PLANETS.length) % PLANETS.length;
    }
    this.focusBody(PLANETS[this.tourIndex].id);
  }

  public onScaleModeChanged(mode: ScaleMode, previousOuter: number): void {
    if (this.domain !== 'solar-system') return;
    const newOuter = this.scaleSystem.getOuterRadius();
    if (mode === 'lineup') {
      this.flyToLineup();
      return;
    }
    if (this.earthOrbitActive) {
      return;
    }
    if (this.focusedId) {
      const body = this.solarScene.bodyById.get(this.focusedId);
      if (body) {
        const r = Math.max(0.015, body.currentRadius);
        const targetDist = body.id === 'sun' ? 22 : r * 4.6;
        const dir = this.camera.position.clone().sub(this.controls.target);
        if (dir.lengthSq() < 1e-6) dir.set(0.6, 0.4, 0.8);
        dir.normalize().multiplyScalar(targetDist);
        this.camera.position.copy(dir);
        this.controls.target.set(0, 0, 0);
        this.flight = null;
      }
    } else if (previousOuter > 0) {
      const growth = newOuter / previousOuter;
      this.camera.position.multiplyScalar(growth);
      this.controls.target.multiplyScalar(growth);
    }
    this.updateLimits();
  }

  public onContinuousScaleChange(previousRadius: number | null, previousOuter: number): void {
    if (this.domain !== 'solar-system') return;
    if (this.focusedId && previousRadius && previousRadius > 0) {
      const body = this.solarScene.bodyById.get(this.focusedId);
      if (body) {
        const factor = body.currentRadius / previousRadius;
        this.focusOffset.subVectors(this.camera.position, this.controls.target);
        this.focusOffset.multiplyScalar(factor);
        this.controls.target.set(0, 0, 0);
        this.camera.position.copy(this.focusOffset);
      }
    } else if (previousOuter > 0) {
      const growth = this.scaleSystem.getOuterRadius() / previousOuter;
      this.camera.position.multiplyScalar(growth);
      this.controls.target.multiplyScalar(growth);
    }
    this.updateLimits();
  }

  private flushControlsDamping(): void {
    const prev = this.controls.enableDamping;
    this.controls.enableDamping = false;
    this.controls.update();
    this.controls.enableDamping = prev;
  }

  private flushControlsDampingPreservingPose(): void {
    const pos = this.camera.position.clone();
    const quat = this.camera.quaternion.clone();
    const up = this.camera.up.clone();
    this.flushControlsDamping();
    this.camera.position.copy(pos);
    this.camera.quaternion.copy(quat);
    this.camera.up.copy(up);
  }

  private startRawFlight(
    toTarget: THREE.Vector3,
    toOffset: THREE.Vector3,
    customDuration?: number,
    logRadial = false,
    explicitFromSafeRadius?: number,
    originAnchoredTarget = false
  ): void {
    this.transition = null;
    if (this.domain === 'solar-system') {
      this.syncOriginCompensation();
    }
    this.flushControlsDampingPreservingPose();
    const fromQuat = this.camera.quaternion.clone();
    const fromUp = new THREE.Vector3(0, 1, 0).applyQuaternion(fromQuat).normalize();
    const fromLookDir = new THREE.Vector3();
    this.camera.getWorldDirection(fromLookDir).normalize();
    const endPos = toTarget.clone().add(toOffset);
    const travel = this.camera.position.distanceTo(endPos);
    const rFrom = this.camera.position.distanceTo(toTarget);
    const rTo = endPos.distanceTo(toTarget);
    const autoLog =
      this.domain === 'interstellar' &&
      (logRadial || (rFrom > 1 && rTo > 1 && (rFrom / rTo > 4.5 || rTo / rFrom > 4.5)));
    const camFromSol = this.camera.position.length();
    const endFromSol = endPos.length();
    const delayedTilt =
      this.domain === 'interstellar' && autoLog && camFromSol < 8_000 && endFromSol > 35_000;
    const outer =
      this.domain === 'interstellar' ? 1200 : Math.max(100, this.scaleSystem.getOuterRadius());

    let fromSafeRadius = 0;
    let toSafeRadius = 0;
    if (this.domain === 'solar-system') {
      fromSafeRadius = explicitFromSafeRadius ?? 0;
      toSafeRadius = Math.min(rTo * 0.45, Math.max(0.05, rTo * 0.32));
    }

    const curve = buildSmoothFlightCurve({
      fromPos: this.camera.position,
      fromTarget: this.controls.target,
      fromQuat,
      fromUp,
      toPos: endPos,
      toTarget,
      toUp: UP_Y,
      fromSafeRadius,
      toSafeRadius,
      overviewScale: this.domain === 'interstellar' ? 0.65 : 1.0,
    });

    const qDot = Math.min(1, Math.abs(curve.qStart.dot(curve.qEnd)));
    const angTurnRad = 2 * Math.acos(qDot);
    const scaleOrders = Math.abs(Math.log10(Math.max(1, rFrom) / Math.max(1, rTo)));
    const duration =
      customDuration ??
      (autoLog
        ? THREE.MathUtils.clamp(
            Math.max(1.0 + Math.log10(Math.max(10, travel)) * 0.16, 1.15 + scaleOrders * 0.34),
            1.4,
            3.0
          )
        : computeSmoothFlightDuration(travel, angTurnRad, this.domain === 'interstellar', outer));
    this.flight = {
      fromPos: this.camera.position.clone(),
      fromTarget: this.controls.target.clone(),
      fromLookDir,
      toTarget: toTarget.clone(),
      toOffset: toOffset.clone(),
      elapsed: 0,
      duration,
      arcHeight: this.domain === 'interstellar' ? 0 : Math.min(travel * 0.14, outer * 0.25),
      directGaze: this.domain === 'interstellar',
      logRadial: autoLog,
      delayedTilt,
      originAnchoredTarget,
      curve,
      fromQuat,
      fromUp,
      toUp: UP_Y.clone(),
    };
  }

  private syncOriginCompensation(): void {
    if (this.domain !== 'solar-system') return;
    const cur = this.solarScene.originWorldPos;
    const dx = cur.x - this.lastOrigin.x;
    const dy = cur.y - this.lastOrigin.y;
    const dz = cur.z - this.lastOrigin.z;
    const coMovingLock = shouldCoMoveWithSolarOrigin({
      focusedId: this.focusedId,
      lastOriginFocusId: this.lastOriginFocusId,
      hasActiveFlight: Boolean(this.flight),
      hasActiveTransition: Boolean(this.transition),
      hasSolarCruise: Boolean(this.solarCruise),
      earthOrbitActive: this.earthOrbitActive,
      groundModeActive: this.groundMode !== 'none',
    });
    if (dx !== 0 || dy !== 0 || dz !== 0) {
      if (!coMovingLock) {
        this.camera.position.x -= dx;
        this.camera.position.y -= dy;
        this.camera.position.z -= dz;
        this.controls.target.x -= dx;
        this.controls.target.y -= dy;
        this.controls.target.z -= dz;
        if (this.flight) {
          this.flight.fromPos.x -= dx;
          this.flight.fromPos.y -= dy;
          this.flight.fromPos.z -= dz;
          this.flight.fromTarget.x -= dx;
          this.flight.fromTarget.y -= dy;
          this.flight.fromTarget.z -= dz;
          if (!this.flight.originAnchoredTarget) {
            this.flight.toTarget.x -= dx;
            this.flight.toTarget.y -= dy;
            this.flight.toTarget.z -= dz;
          }
          const fc = this.flight.curve;
          if (fc) {
            applyOriginShiftToFlightCurve(
              fc,
              dx,
              dy,
              dz,
              Boolean(this.flight.originAnchoredTarget)
            );
          }
        }
      }
      this.lastOrigin.x = cur.x;
      this.lastOrigin.y = cur.y;
      this.lastOrigin.z = cur.z;
    }
    this.lastOriginFocusId = this.focusedId;
  }

  public updateLimits(): void {
    const orbitDist = this.camera.position.distanceTo(this.controls.target);
    if (this.domain === 'interstellar') {
      this.controls.minDistance = 0.4;
      this.controls.maxDistance = 160_000_000_000;
      this.controls.enablePan = true;
      const distLog = Math.log10(Math.max(10, orbitDist));
      const midT = smoothstep01((distLog - 1.35) / 2.25);
      const macroT = smoothstep01((distLog - 4.0) / 3.0);
      this.controls.dampingFactor = THREE.MathUtils.lerp(0.08, 0.175, macroT);
      this.controls.zoomSpeed = 1.25 + 0.35 * midT + 0.25 * macroT;
      return;
    }

    const outer = this.scaleSystem.getOuterRadius();
    const solarOutT = smoothstep01((orbitDist - outer * 0.9) / Math.max(80, outer * 2.5));
    this.controls.dampingFactor = 0.065;
    this.controls.zoomSpeed = THREE.MathUtils.lerp(1.05, 1.5, solarOutT);
    if (this.focusedId === 'didymos' || this.focusedId === 'comet' || this.focusedId === 'l2') {
      this.controls.minDistance = 0.28;
      this.controls.maxDistance = Math.max(400, outer * 5);
      this.controls.enablePan = false;
    } else if (this.focusedId?.startsWith('exotic:')) {
      const ex = this.solarScene.dwarfExoticLayer.byId.get(this.focusedId.slice(7));
      const r = ex ? ex.def.visualRadius : 0.3;
      this.controls.minDistance = Math.max(0.22, r * 1.4);
      this.controls.maxDistance = Math.max(400, outer * 5);
      this.controls.enablePan = false;
    } else if (this.focusedId?.startsWith('sc:')) {
      const sc = this.solarScene.spacecraftLayer.byId.get(this.focusedId.slice(3));
      const r = sc ? sc.def.modelRadius : 0.1;
      this.controls.minDistance = Math.max(0.08, r * 1.8);
      this.controls.maxDistance = Math.max(400, outer * 5);
      this.controls.enablePan = false;
    } else if (this.focusedId) {
      const b = this.solarScene.bodyById.get(this.focusedId);
      const r = b ? b.currentRadius : 1;
      this.controls.minDistance = Math.max(0.008, r * 1.22);
      this.controls.maxDistance = Math.max(400, outer * 5);
      this.controls.enablePan = false;
    } else {
      this.controls.minDistance = 2.5;
      this.controls.maxDistance = Math.max(1200, outer * 6.5);
      this.controls.enablePan = true;
    }
  }

  public getCameraPosLy(): Vec3D {
    return vec3d(this.camera.position.x, this.camera.position.y, this.camera.position.z);
  }

  private stepDomainTransition(dt: number): number {
    const tr = this.transition;
    if (!tr) return 0;

    tr.elapsed += dt;
    const k = clamp01(tr.elapsed / Math.max(1e-3, tr.duration));
    let pulse = 0;

    if (tr.phase === 'depart-solar') {
      const e = Math.pow(k, 1.55);
      const r = lerpLogRadius(tr.fromRadius, tr.toRadius, e);
      const curDir = slerpUnitVectors(tr.dir, tr.endDir, smoothstep01(k));
      this.camera.position.copy(curDir).multiplyScalar(r);

      const negDir = curDir.clone().negate();
      const curLook = slerpUnitVectors(tr.fromLookDir, negDir, smoothstep01(k / 0.55));
      this.controls.target.copy(this.camera.position).addScaledVector(curLook, r);
      this.camera.lookAt(this.controls.target);

      const optE = smoothstep01(k);
      this.skyTransition.active = true;
      this.skyTransition.recedeMag = THREE.MathUtils.lerp(tr.startRecede ?? 0, SOLAR_EXIT_RECEDE_END, optE);
      this.skyTransition.recedeDirWorld.copy(curDir);
      this.skyTransition.bandSqueeze = THREE.MathUtils.lerp(tr.startSqueeze ?? 0, SOLAR_EXIT_SQUEEZE_END, optE);
      this.skyTransition.modeBlend = THREE.MathUtils.lerp(tr.startModeBlend ?? 0, SOLAR_EXIT_MODE_BLEND_END, optE);
      this.skyTransition.sky2DFade = 1 - smoothstep01((k - 0.55) / 0.45) * 0.65;
      this.skyTransition.interstellarEntryFade = 0;

      pulse = smoothstep01(k * 1.15);
      this.travelDirection.copy(curDir);

      if (k >= 1) {
        const onArrived = tr.onArrived;
        const trigger = tr.trigger;
        const dir = tr.endDir.clone();

        this.domain = 'interstellar';
        this.solarCruise = null;
    this.moonTourState = null;
    this.solarScene.marsShowcaseSpinOffsetRad = 0;
    if (this.camera.near !== 0.005) {
      this.camera.near = 0.005;
      this.camera.updateProjectionMatrix();
    }
    this.focusedId = null;
        this.lastOrigin.x = 0;
        this.lastOrigin.y = 0;
        this.lastOrigin.z = 0;
        this.lastOriginFocusId = null;
        this.onCommitDomainSwap('interstellar');
        this.updateLimits();

        this.camera.position.copy(dir).multiplyScalar(1.8);
        this.controls.target.set(0, 0, 0);
        this.camera.lookAt(0, 0, 0);
        this.flushControlsDamping();
        this.prevCamPos.copy(this.camera.position);

        this.skyTransition.modeBlend = SOLAR_EXIT_MODE_BLEND_END;
        this.skyTransition.sky2DFade = 0;
        this.skyTransition.interstellarEntryFade = 0;

        if (onArrived) {
          this.transition = null;
          this.domainSwitchCooldown = 1.6;
          onArrived();
        } else {
          this.transition = {
            phase: 'arrive-interstellar',
            targetDomain: 'interstellar',
            trigger,
            elapsed: 0,
            duration: (trigger === 'zoom' ? 0.65 : 1.15) * (tr.durationScale ?? 1.0),
            dir,
            endDir: dir.clone(),
            fromRadius: 1.8,
            toRadius: tr.arriveRadius ?? (trigger === 'zoom' ? 48 : 185),
            fromTarget: new THREE.Vector3(0, 0, 0),
            fromLookDir: dir.clone().negate(),
            startModeBlend: SOLAR_EXIT_MODE_BLEND_END,
          };
        }
      }
      return pulse;
    }

    if (tr.phase === 'arrive-interstellar') {
      const e = 1 - Math.pow(1 - k, 2.35);
      const r = lerpLogRadius(tr.fromRadius, tr.toRadius, e);
      this.camera.position.copy(tr.dir).multiplyScalar(r);
      this.controls.target.set(0, 0, 0);
      this.camera.lookAt(0, 0, 0);

      this.skyTransition.active = true;
      this.skyTransition.modeBlend = THREE.MathUtils.lerp(
        tr.startModeBlend ?? SOLAR_EXIT_MODE_BLEND_END,
        1.0,
        smoothstep01(k)
      );
      this.skyTransition.sky2DFade = 0;
      this.skyTransition.interstellarEntryFade = smoothstep01(k / 0.45);

      pulse = 1 - smoothstep01(k);
      this.travelDirection.copy(tr.dir);

      if (k >= 1) {
        this.transition = null;
        this.domainSwitchCooldown = 1.6;
        this.flushControlsDamping();
      }
      return pulse;
    }

    if (tr.phase === 'return-to-sol') {
      const e = tr.trigger === 'button' ? smootherstep01(k) : Math.pow(k, 1.35);
      const r = lerpLogRadius(tr.fromRadius, tr.toRadius, e);
      this.camera.position.copy(tr.dir).multiplyScalar(r);

      const negDir = tr.dir.clone().negate();
      const curLook = slerpUnitVectors(tr.fromLookDir, negDir, smoothstep01(k / 0.35));
      this.controls.target.copy(this.camera.position).addScaledVector(curLook, r);
      this.camera.lookAt(this.controls.target);

      this.skyTransition.active = true;
      this.skyTransition.modeBlend = THREE.MathUtils.lerp(
        tr.startModeBlend ?? 1.0,
        SOLAR_EXIT_MODE_BLEND_END,
        smoothstep01(k)
      );
      this.skyTransition.sky2DFade = 0;
      this.skyTransition.interstellarEntryFade = 1 - smoothstep01((k - 0.65) / 0.35);

      pulse =
        tr.trigger === 'zoom'
          ? 0.65 + 0.35 * k
          : Math.sin(k * Math.PI * 0.62) * 0.95 + 0.25 * k;
      this.travelDirection.copy(tr.dir).negate();

      if (k >= 1) {
        const trigger = tr.trigger;
        const dir = tr.dir.clone();
        const onArrived = tr.onArrived;

        this.domain = 'solar-system';
        this.solarCruise = null;
        this.moonTourState = null;
        this.solarScene.marsShowcaseSpinOffsetRad = 0;
        if (this.camera.near !== 0.005) {
          this.camera.near = 0.005;
          this.camera.updateProjectionMatrix();
        }
        this.focusedId = null;
        this.lastOrigin.x = 0;
        this.lastOrigin.y = 0;
        this.lastOrigin.z = 0;
        this.lastOriginFocusId = null;
        this.onCommitDomainSwap('solar-system');
        this.updateLimits();

        const outer = this.scaleSystem.getOuterRadius();
        const startR = Math.max(1_500, outer * 11.5);
        const destR = Math.max(85, outer * 1.75);
        const endDir = dir.clone();
        if (Math.abs(endDir.y) < 0.14) {
          endDir.y = endDir.y < -0.04 ? -0.22 : 0.24;
          endDir.normalize();
        }

        this.camera.position.copy(dir).multiplyScalar(startR);
        this.controls.target.set(0, 0, 0);
        this.camera.lookAt(0, 0, 0);
        this.flushControlsDamping();
        this.prevCamPos.copy(this.camera.position);

        if (onArrived) {
          this.transition = null;
          this.domainSwitchCooldown = 1.6;
          this.skyTransition.active = false;
          this.skyTransition.recedeMag = 0;
          this.skyTransition.bandSqueeze = 0;
          this.skyTransition.modeBlend = 0;
          this.skyTransition.sky2DFade = 1;
          this.skyTransition.interstellarEntryFade = 0;
          onArrived();
        } else {
          this.transition = {
            phase: 'arrive-solar',
            targetDomain: 'solar-system',
            trigger,
            elapsed: 0,
            duration: (trigger === 'zoom' ? 0.85 : 1.1) * (tr.durationScale ?? 1.0),
            dir,
            endDir,
            fromRadius: startR,
            toRadius: destR,
            fromTarget: new THREE.Vector3(0, 0, 0),
            fromLookDir: dir.clone().negate(),
            startRecede: SOLAR_EXIT_RECEDE_END,
            startSqueeze: SOLAR_EXIT_SQUEEZE_END,
            startModeBlend: SOLAR_EXIT_MODE_BLEND_END,
          };
        }
      }
      return pulse;
    }

    // 'arrive-solar'
    const e = 1 - Math.pow(1 - k, 2.4);
    const r = lerpLogRadius(tr.fromRadius, tr.toRadius, e);
    const curDir = slerpUnitVectors(tr.dir, tr.endDir, smoothstep01(k));
    this.camera.position.copy(curDir).multiplyScalar(r);
    this.controls.target.set(0, 0, 0);
    this.camera.lookAt(0, 0, 0);

    const optE = smoothstep01(k);
    this.skyTransition.active = true;
    this.skyTransition.recedeMag = THREE.MathUtils.lerp(tr.startRecede ?? SOLAR_EXIT_RECEDE_END, 0.0, optE);
    this.skyTransition.recedeDirWorld.copy(curDir);
    this.skyTransition.bandSqueeze = THREE.MathUtils.lerp(tr.startSqueeze ?? SOLAR_EXIT_SQUEEZE_END, 0.0, optE);
    this.skyTransition.modeBlend = THREE.MathUtils.lerp(tr.startModeBlend ?? SOLAR_EXIT_MODE_BLEND_END, 0.0, optE);
    this.skyTransition.sky2DFade = THREE.MathUtils.lerp(0.35, 1.0, smoothstep01(k / 0.45));
    this.skyTransition.interstellarEntryFade = 0;

    pulse = 1 - smoothstep01(k);
    this.travelDirection.copy(curDir).negate();

    if (k >= 1) {
      this.transition = null;
      this.domainSwitchCooldown = 1.6;
      this.flushControlsDamping();
      this.skyTransition.active = false;
      this.skyTransition.recedeMag = 0;
      this.skyTransition.bandSqueeze = 0;
      this.skyTransition.modeBlend = 0;
      this.skyTransition.sky2DFade = 1;
      this.skyTransition.interstellarEntryFade = 0;
    }
    return pulse;
  }

  private stepSolarCruise(dt: number): void {
    const sc = this.solarCruise;
    if (!sc) return;

    const earth = this.solarScene.bodyById.get('earth');
    const moon = this.solarScene.bodyById.get('moon');
    if (!earth || !moon) {
      this.solarCruise = null;
      return;
    }

    sc.elapsed += dt;
    const k = clamp01(sc.elapsed / Math.max(0.5, sc.duration));

    // Smoothly level camera horizon from radial ISS-up to ecliptic +Y with zero snap
    const upT = smoothstep01(k / 0.22);
    const curUp = slerpUnitVectors(sc.fromUp, UP_Y, upT);
    this.camera.up.copy(curUp);

    const moonRel = new THREE.Vector3(
      moon.worldPos.x - earth.worldPos.x,
      moon.worldPos.y - earth.worldPos.y,
      moon.worldPos.z - earth.worldPos.z
    );

    if (sc.mode === 'earth-orbit-align') {
      const ang = smoothstep01(k) * sc.totalAngleRad;
      const inPlaneDir = sc.startInPlane.clone().applyAxisAngle(sc.orbitNormal, ang);
      const outComp = THREE.MathUtils.lerp(sc.startOutOfPlane, 0.18, smoothstep01(k / 0.35));
      const curDir = inPlaneDir.addScaledVector(sc.orbitNormal, outComp).normalize();
      const r = lerpLogRadius(sc.fromRadius, sc.targetRadius, smoothstep01(k / 0.38));
      this.camera.position.copy(curDir).multiplyScalar(r);

      if (k < 0.8) {
        const gazeT = smoothstep01(k / 0.2);
        const toEarthDir = this.camera.position.clone().negate().normalize();
        const lookDir = slerpUnitVectors(sc.fromLookDir, toEarthDir, gazeT);
        this.controls.target.copy(this.camera.position).addScaledVector(lookDir, r);
      } else {
        const aimT = smootherstep01((k - 0.8) / 0.2);
        this.controls.target.copy(moonRel).multiplyScalar(aimT);
      }

      this.camera.lookAt(this.controls.target);

      if (k >= 1) {
        this.camera.up.copy(UP_Y);
        this.controls.target.copy(moonRel);
        this.camera.lookAt(this.controls.target);
        this.solarCruise = null;
        this.flushControlsDamping();
        this.updateLimits();
      }
      return;
    }

    // mode === 'earth-launch-to-moon': strictly forward curved transit onto the right-hand sunlit Moon limb
    const v = smootherstep01(k);
    const inv = 1 - v;
    const endPos = moonRel.clone().addScaledVector(sc.moonEndDir, sc.moonEndRadius);
    this.camera.position
      .set(0, 0, 0)
      .addScaledVector(sc.startPos, inv * inv)
      .addScaledVector(sc.ctrlPos, 2 * inv * v)
      .addScaledVector(endPos, v * v);

    const gazeT = smoothstep01(k / 0.18);
    const dirToMoon = moonRel.clone().sub(this.camera.position);
    const distMoon = Math.max(1e-4, dirToMoon.length());
    dirToMoon.divideScalar(distMoon);
    const curLook = slerpUnitVectors(sc.fromLookDir, dirToMoon, gazeT);
    this.controls.target.copy(this.camera.position).addScaledVector(curLook, distMoon);
    this.camera.lookAt(this.controls.target);

    if (k >= 1) {
      this.camera.up.copy(UP_Y);
      this.switchSolarOriginInstant('moon');
      this.controls.target.set(0, 0, 0);
      this.camera.lookAt(0, 0, 0);
      this.solarCruise = null;
      this.updateLimits();
      this.flushControlsDamping();
      this.onSelect({ type: 'body', id: 'moon' });
    }
  }

  public update(dt: number, paused = false): void {
    this.domainSwitchCooldown = Math.max(0, this.domainSwitchCooldown - dt);
    this.geltingApproachAltKm = null;
    this.geltingLandscapeMix = 0;

    if (this.domain === 'solar-system') {
      this.syncOriginCompensation();
    }

    if (this.groundMode !== 'none' && this.domain === 'solar-system') {
      this.updateGroundStateCamera(dt);
      this.currentSpeedLyPerSec = 0;
      this.warpIntensity = 0;
      this.skyTransition.active = false;
      this.skyTransition.recedeMag = 0;
      this.skyTransition.bandSqueeze = 0;
      this.skyTransition.modeBlend = 0;
      this.skyTransition.sky2DFade = 1;
      this.skyTransition.interstellarEntryFade = 0;
      this.prevCamPos.copy(this.camera.position);
      return;
    }

    if (this.earthOrbitActive && this.domain === 'solar-system') {
      this.updateEarthOrbitCamera(dt, paused);
      this.currentSpeedLyPerSec = 0;
      this.warpIntensity = 0;
      this.skyTransition.active = false;
      this.skyTransition.recedeMag = 0;
      this.skyTransition.bandSqueeze = 0;
      this.skyTransition.modeBlend = 0;
      this.skyTransition.sky2DFade = 1;
      this.skyTransition.interstellarEntryFade = 0;
      this.prevCamPos.copy(this.camera.position);
      return;
    }

    this.updateLimits();

    if (this.domain === 'interstellar') {
      this.applyWasdFlight(dt);
    }

    let transitionPulse = 0;
    if (this.transition) {
      transitionPulse = this.stepDomainTransition(dt);
    } else if (this.solarCruise) {
      this.stepSolarCruise(dt);
    } else if (this.flight) {
      this.flight.elapsed += dt;
      const k = Math.min(1, this.flight.elapsed / this.flight.duration);
      const s = smootherstep01(k);

      if (this.flight.logRadial) {
        const minR = this.domain === 'solar-system' ? 0.05 : 1.8;
        const endPos = this.flight.toTarget.clone().add(this.flight.toOffset);
        const relFrom = this.flight.fromPos.clone().sub(this.flight.toTarget);
        const relTo = endPos.clone().sub(this.flight.toTarget);
        const rFrom = Math.max(minR, relFrom.length());
        const rTo = Math.max(minR, relTo.length());
        const dFrom = rFrom > 1e-4 ? relFrom.divideScalar(rFrom) : new THREE.Vector3(0, 0.36, 0.93);
        const dTo = rTo > 1e-4 ? relTo.divideScalar(rTo) : new THREE.Vector3(0, 0.36, 0.93);
        const curR = lerpLogRadius(rFrom, rTo, s);
        const dirE = this.flight.delayedTilt
          ? 0.04 * smoothstep01(k / 0.28) + 0.96 * smootherstep01(clamp01((k - 0.24) / 0.76))
          : s;
        const curD = slerpUnitVectors(dFrom, dTo, dirE);
        this.camera.position.copy(this.flight.toTarget).addScaledVector(curD, curR);

        const fromUp = this.flight.fromUp ?? UP_Y;
        const toUp = this.flight.toUp ?? UP_Y;
        const curUp = slerpUnitVectors(fromUp, toUp, s, this.tmpLaunchUp);
        this.camera.up.copy(curUp);

        const dirToTarget = this.flight.toTarget.clone().sub(this.camera.position);
        const targetDist = dirToTarget.length();
        if (targetDist > 1e-4) {
          dirToTarget.divideScalar(targetDist);
          const gazeK = this.flight.delayedTilt
            ? clamp01((k - 0.14) / 0.62)
            : clamp01(k / 0.85);
          const curLookDir = slerpUnitVectors(this.flight.fromLookDir, dirToTarget, smootherstep01(gazeK));
          this.controls.target.copy(this.camera.position).addScaledVector(curLookDir, targetDist);
        } else {
          this.controls.target.copy(this.flight.toTarget);
        }
        this.camera.lookAt(this.controls.target);
      } else if (this.flight.curve) {
        evaluateSmoothFlightCurve(
          this.flight.curve,
          k,
          this.tmpCurvePos,
          this.tmpCurveQuat,
          this.tmpCurveTarget
        );
        this.camera.position.copy(this.tmpCurvePos);
        this.camera.quaternion.copy(this.tmpCurveQuat);
        const curUp = slerpUnitVectors(
          this.flight.curve.fromUp,
          this.flight.curve.toUp,
          s,
          this.tmpLaunchUp
        );
        this.camera.up.copy(curUp);
        this.controls.target.copy(this.tmpCurveTarget);
      } else {
        const endPos = this.flight.toTarget.clone().add(this.flight.toOffset);
        this.camera.position.lerpVectors(this.flight.fromPos, endPos, s);
        this.controls.target.lerpVectors(this.flight.fromTarget, this.flight.toTarget, s);
        this.camera.lookAt(this.controls.target);
      }

      const moveDelta = this.camera.position.clone().sub(this.prevCamPos);
      if (moveDelta.lengthSq() > 1e-6) {
        this.travelDirection.copy(moveDelta).normalize();
      }

      if (k >= 1) {
        const onArrived = this.flight.onArrived;
        if (!onArrived) {
          this.camera.up.copy(UP_Y);
          this.controls.target.copy(this.flight.toTarget);
          this.camera.lookAt(this.controls.target);
        }
        this.flight = null;
        this.flushControlsDamping();
        if (onArrived) {
          onArrived();
        }
      }
    } else {
      this.controls.update();
      const moveDelta = this.camera.position.clone().sub(this.prevCamPos);
      if (moveDelta.lengthSq() > 1e-6) {
        this.travelDirection.copy(moveDelta).normalize();
      }
    }

    if (this.domain === 'interstellar' && dt > 0) {
      const rawSpeed = this.camera.position.distanceTo(this.prevCamPos) / dt;
      const orbitDist = this.camera.position.distanceTo(this.controls.target);
      this.currentSpeedLyPerSec =
        !this.flight && !this.transition && rawSpeed < Math.max(0.5, orbitDist * 0.008)
          ? 0
          : rawSpeed;
    } else {
      this.currentSpeedLyPerSec = 0;
    }
    this.prevCamPos.copy(this.camera.position);

    // Compute smooth starflight warp intensity + subtle FOV breath (settles cleanly to 50 deg)
    const rawWarp = computeWarpIntensity(this.currentSpeedLyPerSec, transitionPulse);
    const fovDamp = 1 - Math.exp(-9 * Math.max(0, dt));
    this.warpIntensity += (rawWarp - this.warpIntensity) * fovDamp;
    if (this.warpIntensity < 0.005) this.warpIntensity = 0;

    const targetFov = BASE_FOV_DEG + 7.5 * this.warpIntensity;
    if (Math.abs(this.camera.fov - targetFov) > 0.02) {
      this.camera.fov = targetFov;
      this.camera.updateProjectionMatrix();
    } else if (this.warpIntensity === 0 && this.camera.fov !== BASE_FOV_DEG) {
      this.camera.fov = BASE_FOV_DEG;
      this.camera.updateProjectionMatrix();
    }

    // Auto-release focused body on wide zoom-out so scroll glides seamlessly into Interstellar
    if (
      this.domain === 'solar-system' &&
      this.focusedId &&
      !this.flight &&
      !this.transition &&
      !this.earthOrbitActive &&
      this.groundMode === 'none' &&
      this.scaleSystem.mode !== 'lineup'
    ) {
      const focusDist = this.camera.position.distanceTo(this.controls.target);
      const releaseDist = Math.max(260, this.scaleSystem.getOuterRadius() * 3.1);
      if (focusDist > releaseDist) {
        this.switchSolarOriginToWorldPos(vec3d(0, 0, 0), null);
        this.onSelect(null);
        this.updateLimits();
      }
    }

    // Bidirectional seamless zoom crossing between Solar System and Interstellar Starflight
    if (
      this.domain === 'solar-system' &&
      this.domainSwitchCooldown <= 0 &&
      !this.focusedId &&
      !this.flight &&
      !this.transition &&
      this.scaleSystem.mode !== 'lineup'
    ) {
      const triggerDist = Math.max(600, this.scaleSystem.getOuterRadius() * 5.8);
      if (this.camera.position.length() > triggerDist) {
        this.transitionToInterstellar({ trigger: 'zoom' });
      }
    } else if (
      this.domain === 'interstellar' &&
      this.domainSwitchCooldown <= 0 &&
      !this.flight &&
      !this.transition &&
      this.controls.target.length() < 4.5 &&
      this.camera.position.length() < 1.55
    ) {
      this.transitionToSolarSystem({ trigger: 'zoom' });
    }

    if (!this.transition) {
      if (this.domain === 'solar-system') {
        const allowPreZoom = !this.focusedId && !this.flight && this.scaleSystem.mode !== 'lineup';
        if (allowPreZoom) {
          const outer = this.scaleSystem.getOuterRadius();
          const triggerDist = Math.max(600, outer * 5.8);
          const pre = computeSolarPreZoomProgress(this.camera.position.length(), outer, triggerDist);
          this.skyTransition.active = pre > 0.001;
          this.skyTransition.recedeMag = pre * 0.14;
          this.skyTransition.recedeDirWorld.copy(
            computeTransitionDirection(this.camera.position, ORIGIN_VEC)
          );
          this.skyTransition.bandSqueeze = pre * 0.14;
          this.skyTransition.modeBlend = pre * 0.18;
          this.skyTransition.sky2DFade = 1 - pre * 0.12;
          this.skyTransition.interstellarEntryFade = 0;
        } else {
          this.skyTransition.active = false;
          this.skyTransition.recedeMag = 0;
          this.skyTransition.bandSqueeze = 0;
          this.skyTransition.modeBlend = 0;
          this.skyTransition.sky2DFade = 1;
          this.skyTransition.interstellarEntryFade = 0;
        }
      } else {
        const entryDamp = 1 - Math.exp(-8 * Math.max(0, dt));
        this.skyTransition.active = false;
        this.skyTransition.modeBlend += (1.0 - this.skyTransition.modeBlend) * entryDamp;
        if (this.skyTransition.modeBlend > 0.995) this.skyTransition.modeBlend = 1.0;
        this.skyTransition.sky2DFade = 0;
        this.skyTransition.interstellarEntryFade +=
          (1.0 - this.skyTransition.interstellarEntryFade) * entryDamp;
        if (this.skyTransition.interstellarEntryFade > 0.995) {
          this.skyTransition.interstellarEntryFade = 1.0;
        }
      }
    }
  }

  private liftEarthCamera(gt: GroundTransitionState, basis: THREE.Quaternion, bodyR: number, progress: number): void {
    const coast = gt.site === 'gelting';
    const loc = this.getActiveEarthLocation();
    const start = this.tmpLandVecA.copy(gt.fromCoastPos ?? ORIGIN_VEC);
    if (coast) start.applyAxisAngle(UP_Y, DIKE_HEADING_OFFSET_RAD);
    const eye = this.tmpLandVecB;
    const targetKm = gt.hopAltKm ?? 780;
    if (!gt.fromQuat) throw new Error('Earth launch requires a local orientation');
    const mix = earthLiftPose(progress, start, gt.fromLiftM ?? 1.67, targetKm,
      gt.fromQuat, eye, this.tmpLaunchQuatA);
    const local = mix === 1;
    this.groundMix = local ? 1 : 0;
    this.handoffVeilOpacity = 0;
    this.earthOverviewHoverMix = 0;
    this.geltingApproachAltKm = coast && !local ? eye.y / 1000 : null;
    this.geltingLandscapeMix = coast && !local ? mix : 0;
    this.landmarkLandscapeMix = !coast && !local ? mix : 0;
    const altitudeKm = Math.max(.45, eye.y / 1000);
    this.solarScene.tileOverride = {
      latDeg: loc.latDeg, lonDeg: loc.lonDeg, altitudeKm, labelOpacity: 0,
      mapClarity: .88 * (1 - smoothstep01((altitudeKm - 380) / (targetKm - 380))),
    };
    if (!local) {
      // Keep the virtual crest registered until the local landscape has fully faded.
      const crest = coast ? APPROACH_DIKE_CREST_OFFSET_M * (1 - smoothstep01((altitudeKm - 2) / 10)) : 0;
      eye.y += 6_371_000 + crest;
      eye.multiplyScalar(bodyR / 6_371_000);
    }
    this.camera.position.copy(eye).applyQuaternion(basis);
    this.camera.quaternion.multiplyQuaternions(basis, this.tmpLaunchQuatA);
    this.camera.up.set(0, 1, 0).applyQuaternion(this.camera.quaternion);
    const forward = this.tmpLandVecC.set(0, 0, -1).applyQuaternion(this.camera.quaternion);
    this.controls.target.copy(this.camera.position).addScaledVector(forward, local ? 100 : bodyR * altitudeKm / 6371);
    this.camera.fov = THREE.MathUtils.lerp(gt.fromFov ?? BASE_FOV_DEG, BASE_FOV_DEG, smoothstep01(progress * 3));
    this.camera.near = local ? .25 : Math.max(.0000005, Math.min(.004, bodyR * altitudeKm / 63710));
    this.camera.far = local ? 250_000 : 300_000_000_000;
    this.camera.updateProjectionMatrix();
  }

  private updateGroundStateCamera(dt: number): void {
    const isMars = this.groundSite === 'mars';
    const isMoon = this.groundSite === 'moon';
    const isOrbitalSite = isMars || isMoon;
    const isLandmark = this.groundSite === 'dustups' || this.groundSite === 'irhoud';
    const hostBody = this.solarScene.bodyById.get(isMars ? 'mars' : isMoon ? 'moon' : 'earth');
    if (!hostBody) {
      this.clearGroundMode();
      return;
    }

    const moonCfg = MOON_SURFACE_SITES[this.moonSurfaceSiteId];
    const siteCfg = isMars ? MARS_LANDING_SITE : isMoon ? moonCfg : this.getActiveEarthLocation();
    const planetRadiusKm = isMars ? 3389.5 : isMoon ? 1737.4 : 6371;
    const cruiseAltKm = isMars ? 2600 : isMoon ? 1800 : 3400;
    const minAltKm = isMars ? 8.0 : isMoon ? 5.0 : 1.4;
    const endOrbitKm = isMars ? 3560 : isMoon ? 2600 : 620;
    const enu = computeLocalEnuFrame(
      siteCfg.latDeg,
      siteCfg.lonDeg,
      hostBody.mesh.quaternion
    );
    const bodyR = Math.max(0.015, hostBody.currentRadius);

    // Local forward reference azimuth (NNO over Geltinger Bucht w/ Falshöft NW left, North facing Perseverance on Mars, Apollo site default on Moon)
    const defaultAz = THREE.MathUtils.degToRad(isMars ? 8 : isMoon ? moonCfg.defaultAzDeg : 22);
    const defaultForward = new THREE.Vector3()
      .addScaledVector(enu.north, Math.cos(defaultAz))
      .addScaledVector(enu.east, Math.sin(defaultAz))
      .normalize();

    if (this.groundMode === 'standing' || !this.groundTransition) {
      const walkDt = Math.min(Math.max(dt, 0.001), 0.1);
      const damp = 1 - Math.exp(-12 * walkDt);
      const azStep = (this.groundAzRad - this.groundAzCur) * damp;
      this.groundAzCur += this.groundSite === 'irhoud'
        ? THREE.MathUtils.clamp(azStep, -walkDt * 1.15, walkDt * 1.15) : azStep;

      if (!isOrbitalSite && this.geltingDroneActive) {
        this.geltingDroneElapsedSec += walkDt;
        const logCur = Math.log(Math.max(1.67, this.geltingDroneAltCurM));
        const logTgt = Math.log(Math.max(1.67, this.geltingDroneAltTargetM));
        const altSpeed =
          5.2 + 3.0 * Math.min(1, Math.max(0, (logCur - Math.log(12)) / (Math.log(1000) - Math.log(12))));
        const altDamp = 1 - Math.exp(-altSpeed * walkDt);
        this.geltingDroneAltCurM = Math.exp(logCur + (logTgt - logCur) * altDamp);
        this.geltingDronePitchCur += (this.geltingDronePitchRad - this.geltingDronePitchCur) * damp;
        const phase = computeGeltingDronePhase(this.geltingDroneAltCurM);
        let isFlying = false;
        if (phase.inGroundScene) {
          const fwd =
            (this.keysDown.has('KeyW') || this.keysDown.has('ArrowUp') ? 1 : 0) -
            (this.keysDown.has('KeyS') || this.keysDown.has('ArrowDown') ? 1 : 0);
          const strafe =
            (this.keysDown.has('KeyD') || this.keysDown.has('ArrowRight') ? 1 : 0) -
            (this.keysDown.has('KeyA') || this.keysDown.has('ArrowLeft') ? 1 : 0);
          isFlying = fwd !== 0 || strafe !== 0;
          if (isFlying) {
            const invLen = 1 / Math.hypot(fwd, strafe);
            const sprint = this.keysDown.has('ShiftLeft') || this.keysDown.has('ShiftRight');
            const stepM = computeDroneFlySpeedMps(this.geltingDroneAltCurM, sprint) * walkDt;
            const nFwd = fwd * invLen;
            const nStrafe = strafe * invLen;
            const sinAz = Math.sin(this.groundAzCur);
            const cosAz = Math.cos(this.groundAzCur);
            const dEast = (sinAz * nFwd + cosAz * nStrafe) * stepM;
            const dSouth = (-cosAz * nFwd + sinAz * nStrafe) * stepM;
            if (isLandmark) {
              const clamped = clampDroneHorizontalM(
                this.groundStandCoastTarget.x + dEast,
                this.groundStandCoastTarget.z + dSouth,
                DRONE_MAX_FLY_RADIUS_M
              );
              const yM =
                this.groundSite === 'dustups'
                  ? sampleDustupsHeightM(clamped.x, clamped.z)
                  : sampleIrhoudHeightM(clamped.x, clamped.z);
              this.groundStandCoastTarget.set(clamped.x, yM, clamped.z);
            } else {
              const cosT = Math.cos(DIKE_HEADING_OFFSET_RAD);
              const sinT = Math.sin(DIKE_HEADING_OFFSET_RAD);
              const du = dEast * cosT - dSouth * sinT;
              const dz = dEast * sinT + dSouth * cosT;
              const clamped = clampDroneHorizontalM(
                this.groundStandCoastTarget.x + du,
                this.groundStandCoastTarget.z + dz,
                DRONE_MAX_FLY_RADIUS_M
              );
              this.groundStandCoastTarget.set(clamped.x, 0, clamped.z);
            }
          }
        }
        const standDamp = 1 - Math.exp(-(isFlying ? 9.5 : 5.5) * walkDt);
        this.groundStandCoastCur.lerp(this.groundStandCoastTarget, standDamp);

        if (
          this.geltingDroneElapsedSec > 0.45 &&
          this.geltingDroneAltTargetM <= GELTING_DRONE_TOUCHDOWN_M &&
          this.geltingDroneAltCurM <= 2.45
        ) {
          this.exitGeltingDroneToWalk();
        } else {
          const headingDir = new THREE.Vector3()
            .addScaledVector(enu.north, Math.cos(this.groundAzCur))
            .addScaledVector(enu.east, Math.sin(this.groundAzCur))
            .normalize();
          const effectivePitch = THREE.MathUtils.lerp(
            this.geltingDronePitchCur,
            -Math.PI * 0.5,
            phase.nadirBlend
          );
          const cosP = Math.cos(effectivePitch);
          const sinP = Math.sin(effectivePitch);
          const lookDir = new THREE.Vector3()
            .addScaledVector(headingDir, cosP)
            .addScaledVector(enu.up, sinP)
            .normalize();
          const camUp = new THREE.Vector3()
            .addScaledVector(enu.up, cosP)
            .addScaledVector(headingDir, -sinP)
            .normalize();

          this.groundMix = phase.groundMix;
          this.handoffVeilOpacity = phase.handoffVeilOpacity;
          this.solarScene.tileOverride =
            phase.needSolarUpdate && phase.altKm <= 2_400
              ? {
                  latDeg: siteCfg.latDeg,
                  lonDeg: siteCfg.lonDeg,
                  altitudeKm: Math.max(0.45, phase.altKm),
                  mapClarity: phase.mapClarity,
                }
              : null;

          if (phase.inGroundScene) {
            if (
              Math.abs(this.camera.near - 0.25) > 0.02 ||
              Math.abs(this.camera.far - 250_000) > 100 ||
              Math.abs(this.camera.fov - BASE_FOV_DEG) > 0.02
            ) {
              this.camera.near = 0.25;
              this.camera.far = 250_000;
              this.camera.fov = BASE_FOV_DEG;
              this.camera.updateProjectionMatrix();
            }
            const liftM = Math.max(0, this.geltingDroneAltCurM - 1.67);
            const backOffM = liftM * 0.36 * (1 - phase.nadirBlend);
            const coastPull = 1 - phase.centerPull;
            const groundBaseY = isLandmark ? this.groundStandCoastCur.y : 0;
            this.camera.position
              .copy(enu.up)
              .multiplyScalar(groundBaseY + 1.67 + liftM)
              .addScaledVector(headingDir, -backOffM);
            if (coastPull > 1e-4 && this.groundStandCoastCur.lengthSq() > 1e-6) {
              if (isLandmark) {
                this.camera.position
                  .addScaledVector(enu.east, this.groundStandCoastCur.x * coastPull)
                  .addScaledVector(enu.south, this.groundStandCoastCur.z * coastPull);
              } else {
                const offScene = this.groundStandCoastCur
                  .clone()
                  .multiplyScalar(coastPull)
                  .applyAxisAngle(UP_Y, DIKE_HEADING_OFFSET_RAD)
                  .applyQuaternion(enu.basisQuat);
                this.camera.position.add(offScene);
              }
            }
            this.camera.up.copy(camUp);
            this.controls.target
              .copy(this.camera.position)
              .addScaledVector(lookDir, Math.max(20, this.geltingDroneAltCurM));
            this.camera.lookAt(this.controls.target);
          } else {
            const altUnits = (phase.altKm / planetRadiusKm) * bodyR;
            const desiredNear = Math.max(0.00003, Math.min(0.005, altUnits * 0.18));
            if (
              Math.abs(this.camera.near - desiredNear) > desiredNear * 0.25 ||
              this.camera.far < 1_000_000 ||
              Math.abs(this.camera.fov - BASE_FOV_DEG) > 0.02
            ) {
              this.camera.near = desiredNear;
              this.camera.far = 300_000_000_000;
              this.camera.fov = BASE_FOV_DEG;
              this.camera.updateProjectionMatrix();
            }
            this.camera.position.copy(enu.up).multiplyScalar(bodyR + altUnits);
            this.camera.up.copy(camUp);
            this.controls.target
              .copy(this.camera.position)
              .addScaledVector(lookDir, Math.max(0.02, altUnits * 1.2));
            this.camera.lookAt(this.controls.target);
          }
          return;
        }
      }

      this.groundElCur += (this.groundElRad - this.groundElCur) * damp;

      if (
        Math.abs(this.camera.near - 0.25) > 0.02 ||
        Math.abs(this.camera.far - 250_000) > 100 ||
        Math.abs(this.camera.fov - this.groundFov) > 0.02
      ) {
        this.camera.near = 0.25;
        this.camera.far = 250_000;
        this.camera.fov = this.groundFov;
        this.camera.updateProjectionMatrix();
      }

      const cosEl = Math.cos(this.groundElCur);
      const lookDir = new THREE.Vector3()
        .addScaledVector(enu.north, cosEl * Math.cos(this.groundAzCur))
        .addScaledVector(enu.east, cosEl * Math.sin(this.groundAzCur))
        .addScaledVector(enu.up, Math.sin(this.groundElCur))
        .normalize();

      if (isMars) {
        const walkDt = Math.min(Math.max(dt, 0.001), 0.1);
        const fwd =
          (this.keysDown.has('KeyW') || this.keysDown.has('ArrowUp') ? 1 : 0) -
          (this.keysDown.has('KeyS') || this.keysDown.has('ArrowDown') ? 1 : 0);
        const strafe =
          (this.keysDown.has('KeyD') || this.keysDown.has('ArrowRight') ? 1 : 0) -
          (this.keysDown.has('KeyA') || this.keysDown.has('ArrowLeft') ? 1 : 0);
        const isWalking = fwd !== 0 || strafe !== 0;
        if (isWalking) {
          const invLen = 1 / Math.hypot(fwd, strafe);
          const sprint =
            this.keysDown.has('ShiftLeft') || this.keysDown.has('ShiftRight') ? 9.0 : 4.2;
          const stepM = sprint * walkDt;
          const nFwd = fwd * invLen;
          const nStrafe = strafe * invLen;
          const sinAz = Math.sin(this.groundAzCur);
          const cosAz = Math.cos(this.groundAzCur);
          const dEast = (sinAz * nFwd + cosAz * nStrafe) * stepM;
          const dSouth = (-cosAz * nFwd + sinAz * nStrafe) * stepM;
          const clamped = clampMarsWalk(
            this.groundStandCoastTarget.x + dEast,
            this.groundStandCoastTarget.z + dSouth
          );
          this.groundStandCoastTarget.set(clamped.x, clamped.y, clamped.z);
        }
        const standDamp = 1 - Math.exp(-(isWalking ? 14.0 : 5.0) * walkDt);
        this.groundStandCoastCur.lerp(this.groundStandCoastTarget, standDamp);
        this.camera.position
          .copy(enu.east)
          .multiplyScalar(this.groundStandCoastCur.x)
          .addScaledVector(enu.south, this.groundStandCoastCur.z)
          .addScaledVector(enu.up, this.groundStandCoastCur.y + 1.75);
      } else if (isMoon) {
        const walkDt = Math.min(Math.max(dt, 0.001), 0.1);
        const fwd =
          (this.keysDown.has('KeyW') || this.keysDown.has('ArrowUp') ? 1 : 0) -
          (this.keysDown.has('KeyS') || this.keysDown.has('ArrowDown') ? 1 : 0);
        const strafe =
          (this.keysDown.has('KeyD') || this.keysDown.has('ArrowRight') ? 1 : 0) -
          (this.keysDown.has('KeyA') || this.keysDown.has('ArrowLeft') ? 1 : 0);
        const isWalking = fwd !== 0 || strafe !== 0;
        if (isWalking) {
          const invLen = 1 / Math.hypot(fwd, strafe);
          const sprint =
            this.keysDown.has('ShiftLeft') || this.keysDown.has('ShiftRight') ? 9.0 : 4.2;
          const stepM = sprint * walkDt;
          const nFwd = fwd * invLen;
          const nStrafe = strafe * invLen;
          const sinAz = Math.sin(this.groundAzCur);
          const cosAz = Math.cos(this.groundAzCur);
          const dEast = (sinAz * nFwd + cosAz * nStrafe) * stepM;
          const dSouth = (-cosAz * nFwd + sinAz * nStrafe) * stepM;
          const clamped = clampMoonWalk(
            this.groundStandCoastTarget.x + dEast,
            this.groundStandCoastTarget.z + dSouth,
            this.moonSurfaceSiteId
          );
          this.groundStandCoastTarget.set(clamped.x, clamped.y, clamped.z);
        }
        const standDamp = 1 - Math.exp(-(isWalking ? 14.0 : 5.0) * walkDt);
        this.groundStandCoastCur.lerp(this.groundStandCoastTarget, standDamp);
        this.camera.position
          .copy(enu.east)
          .multiplyScalar(this.groundStandCoastCur.x)
          .addScaledVector(enu.south, this.groundStandCoastCur.z)
          .addScaledVector(enu.up, this.groundStandCoastCur.y + 1.68);
      } else if (isLandmark) {
        const walkDt = Math.min(Math.max(dt, 0.001), 0.1);
        const fwd =
          (this.keysDown.has('KeyW') || this.keysDown.has('ArrowUp') ? 1 : 0) -
          (this.keysDown.has('KeyS') || this.keysDown.has('ArrowDown') ? 1 : 0);
        const strafe =
          (this.keysDown.has('KeyD') || this.keysDown.has('ArrowRight') ? 1 : 0) -
          (this.keysDown.has('KeyA') || this.keysDown.has('ArrowLeft') ? 1 : 0);
        const isWalking = fwd !== 0 || strafe !== 0;
        if (isWalking) {
          const invLen = 1 / Math.hypot(fwd, strafe);
          const sprint =
            this.keysDown.has('ShiftLeft') || this.keysDown.has('ShiftRight') ? 10.5 : 4.5;
          const stepM = sprint * walkDt;
          const nFwd = fwd * invLen;
          const nStrafe = strafe * invLen;
          const sinAz = Math.sin(this.groundAzCur);
          const cosAz = Math.cos(this.groundAzCur);
          const dEast = (sinAz * nFwd + cosAz * nStrafe) * stepM;
          const dSouth = (-cosAz * nFwd + sinAz * nStrafe) * stepM;
          const clamped =
            this.groundSite === 'dustups'
              ? clampDustupsWalk(this.groundStandCoastTarget.x + dEast, this.groundStandCoastTarget.z + dSouth)
              : clampIrhoudWalk(this.groundStandCoastTarget.x + dEast, this.groundStandCoastTarget.z + dSouth);
          this.groundStandCoastTarget.set(clamped.eastM, clamped.yM, clamped.southM);
        }
        const standDamp = Math.min(1 - Math.exp(-(isWalking ? 14.0 : 5.0) * walkDt),
          (isWalking ? 11 : 3.5) * walkDt / Math.max(.001, this.groundStandCoastCur.distanceTo(this.groundStandCoastTarget)));
        this.groundStandCoastCur.lerp(this.groundStandCoastTarget, standDamp);
        this.camera.position
          .copy(enu.east)
          .multiplyScalar(this.groundStandCoastCur.x)
          .addScaledVector(enu.south, this.groundStandCoastCur.z)
          .addScaledVector(enu.up, this.groundStandCoastCur.y + 1.67);
      } else {
        const walkDt = Math.min(Math.max(dt, 0.001), 0.1);
        const fwd =
          (this.keysDown.has('KeyW') || this.keysDown.has('ArrowUp') ? 1 : 0) -
          (this.keysDown.has('KeyS') || this.keysDown.has('ArrowDown') ? 1 : 0);
        const strafe =
          (this.keysDown.has('KeyD') || this.keysDown.has('ArrowRight') ? 1 : 0) -
          (this.keysDown.has('KeyA') || this.keysDown.has('ArrowLeft') ? 1 : 0);
        const isWalking = fwd !== 0 || strafe !== 0;
        if (isWalking) {
          const invLen = 1 / Math.hypot(fwd, strafe);
          const sprint =
            this.keysDown.has('ShiftLeft') || this.keysDown.has('ShiftRight') ? 9.5 : 4.2;
          const stepM = sprint * walkDt;
          const nFwd = fwd * invLen;
          const nStrafe = strafe * invLen;
          const sinAz = Math.sin(this.groundAzCur);
          const cosAz = Math.cos(this.groundAzCur);
          const dxEnu = (sinAz * nFwd + cosAz * nStrafe) * stepM;
          const dzEnu = (-cosAz * nFwd + sinAz * nStrafe) * stepM;
          const cosT = Math.cos(DIKE_HEADING_OFFSET_RAD);
          const sinT = Math.sin(DIKE_HEADING_OFFSET_RAD);
          const du = dxEnu * cosT - dzEnu * sinT;
          const dz = dxEnu * sinT + dzEnu * cosT;
          const clamped = clampGeltingWalkPosition(
            this.groundStandCoastTarget.x + du,
            this.groundStandCoastTarget.z + dz
          );
          this.groundStandCoastTarget.set(clamped.u, clamped.y, clamped.z);
        }

        const standDamp = 1 - Math.exp(-(isWalking ? 14.0 : 5.0) * walkDt);
        this.groundStandCoastCur.lerp(this.groundStandCoastTarget, standDamp);
        // Eye level 1.67 m above ground (= 1.75 m at dike crest u = 0, z = 0 where y = +0.08 m)
        this.camera.position.copy(enu.up).multiplyScalar(1.67);
        if (this.groundStandCoastCur.lengthSq() > 1e-6) {
          const offScene = this.groundStandCoastCur
            .clone()
            .applyAxisAngle(UP_Y, DIKE_HEADING_OFFSET_RAD)
            .applyQuaternion(enu.basisQuat);
          this.camera.position.add(offScene);
        }
      }
      this.camera.up.copy(enu.up);
      this.controls.target.copy(this.camera.position).addScaledVector(lookDir, 100);
      this.camera.lookAt(this.controls.target);
      this.groundMix = 1;
      this.solarScene.tileOverride = null;
      return;
    }

    const gt = this.groundTransition;
    gt.elapsed += isOrbitalSite ? dt : Math.min(dt, 1 / 30);
    const k = clamp01(gt.elapsed / Math.max(0.5, gt.duration));

    if (isLandmark) {
      if (gt.dir === 'land') {
        const p1End = gt.phase1End ?? 0.26;
        const p2End = gt.phase2End ?? 0.78;
        const highAltKm = 580;
        const startHorizKm = 68;
        const endAltM = 175;
        const endHorizM = 460;
        const targetAz = THREE.MathUtils.degToRad(gt.site === 'dustups' ? 18 : 96);
        const targetEl = THREE.MathUtils.degToRad(gt.site === 'dustups' ? -6 : -10);
        const targetEast = gt.site === 'irhoud' ? 12.2 : 0;
        const groundY0 = gt.site === 'dustups' ? sampleDustupsHeightM(0, 0) : sampleIrhoudHeightM(targetEast, 0);
        // DUSTUPS: glide NNE from SSW over the arroyo check dams; Jebel Irhoud: glide NNW from SSE over open savanna
        const approachFromEastUnit = gt.site === 'dustups' ? -Math.sin(THREE.MathUtils.degToRad(18)) : 0.42;
        const approachFromNorthUnit = gt.site === 'dustups' ? -Math.cos(THREE.MathUtils.degToRad(18)) : -0.9075;
        const arriveForward = new THREE.Vector3()
          .addScaledVector(enu.north, Math.cos(targetEl) * Math.cos(targetAz))
          .addScaledVector(enu.east, Math.cos(targetEl) * Math.sin(targetAz))
          .addScaledVector(enu.up, Math.sin(targetEl))
          .normalize();
        const lmBase = {
          bodyR,
          planetRadiusKm,
          highAltKm,
          startHorizKm,
          endAltM,
          endHorizM,
          targetEastM: targetEast,
          groundY0M: groundY0,
          approachFromEastUnit,
          approachFromNorthUnit,
          enu,
        };

        if (k < p1End) {
          const p1 = smootherstep01(k / p1End);
          const p2Start = computeLandmarkPhase2CameraPose(
            { p2: 0, ...lmBase },
            this.tmpLandPosePos,
            this.tmpLandPoseLook,
            this.tmpLandPoseUp,
            this.tmpLandVecA,
            this.tmpLandVecC,
            this.tmpLandVecD
          );
          const startDir = this.tmpLandPosePos.clone().normalize();
          const curDir = slerpUnitVectors(gt.fromDir, startDir, p1);
          const curAltKm = computeEarthOrbitalArcAltKm(
            Math.max(2, gt.fromAltKm),
            p2Start.curAltKm,
            gt.angularSepRad ?? 0,
            p1
          );
          const altUnits = (curAltKm / planetRadiusKm) * bodyR;
          this.groundMix = 0;
          this.landmarkLandscapeMix = 0;
          this.earthOverviewHoverMix = 0;
          this.handoffVeilOpacity = 0;
          this.solarScene.tileOverride =
            curAltKm > 1100
              ? null
              : {
                  latDeg: siteCfg.latDeg,
                  lonDeg: siteCfg.lonDeg,
                  altitudeKm: curAltKm,
                  mapClarity: 0.88 * smoothstep01((p1 - 0.35) / 0.65),
                  labelOpacity: 1 - smoothstep01(p1),
                };
          const desiredNear = Math.max(0.0004, Math.min(0.02, altUnits * 0.18));
          if (Math.abs(this.camera.near - desiredNear) > desiredNear * 0.25 || this.camera.far < 1_000_000) {
            this.camera.near = desiredNear;
            this.camera.far = 300_000_000_000;
            this.camera.updateProjectionMatrix();
          }
          this.camera.position.copy(curDir).multiplyScalar(bodyR + altUnits);
          const arcMidAltKm = computeEarthOrbitalArcAltKm(
            Math.max(2, gt.fromAltKm),
            p2Start.curAltKm,
            gt.angularSepRad ?? 0,
            0.5
          );
          const arcMidPos = slerpUnitVectors(gt.fromDir, startDir, 0.5).multiplyScalar(
            bodyR + (arcMidAltKm / planetRadiusKm) * bodyR
          );
          const p2StartTarget = this.tmpLandPosePos
            .clone()
            .addScaledVector(this.tmpLandPoseLook, Math.max(0.1, (p2Start.curAltKm / planetRadiusKm) * bodyR));
          const qEnd = computeLookAtQuaternion(
            this.tmpLandPosePos,
            p2StartTarget,
            this.tmpLandPoseUp,
            this.tmpLaunchQuatB
          );
          const qFrom = gt.fromQuat ?? computeLookAtQuaternion(
            this.camera.position,
            this.camera.position.clone().add(gt.fromLookDir),
            gt.fromUp,
            this.tmpLaunchQuatA
          );
          computeOrbitalArcOrientation(qFrom, qEnd, this.camera.position, arcMidPos, p1, this.camera.quaternion);
          this.camera.up.set(0, 1, 0).applyQuaternion(this.camera.quaternion).normalize();
          const curFwd = new THREE.Vector3(0, 0, -1).applyQuaternion(this.camera.quaternion).normalize();
          this.controls.target.copy(this.camera.position).addScaledVector(curFwd, Math.max(0.1, altUnits));
        } else if (k < p2End) {
          const { progress: p2, hoverMix } = computeEarthDescentWithOverviewPause(
            (k - p1End) / (p2End - p1End),
            gt.site === 'dustups' ? 0.65 : 0.57
          );
          const pose = computeLandmarkPhase2CameraPose(
            { p2, ...lmBase },
            this.tmpLandPosePos,
            this.tmpLandPoseLook,
            this.tmpLandPoseUp,
            this.tmpLandVecA,
            this.tmpLandVecC,
            this.tmpLandVecD
          );
          const altUnits = (pose.curAltKm / planetRadiusKm) * bodyR;
          this.groundMix = 0;
          this.earthOverviewHoverMix = hoverMix;
          this.landmarkLandscapeMix = pose.landscapeMix;
          this.handoffVeilOpacity = 0;
          const latRad = THREE.MathUtils.degToRad(siteCfg.latDeg);
          const horiz = Math.hypot(pose.eastKm, pose.northKm) || 1;
          const focus = (1 - smoothstep01(pose.aglKm / 12)) * 0.55 / horiz;
          this.solarScene.tileOverride = {
            latDeg: siteCfg.latDeg + (pose.northKm * focus) / 111.32,
            lonDeg: siteCfg.lonDeg + (pose.eastKm * focus) / (111.32 * Math.cos(latRad)),
            altitudeKm: Math.max(0.45, pose.aglKm),
            mapClarity: 0.88,
            labelOpacity: 0,
          };
          const desiredNear = Math.max(0.0000005, Math.min(0.004, altUnits * 0.12));
          if (Math.abs(this.camera.near - desiredNear) > desiredNear * 0.25 || this.camera.far < 1_000_000) {
            this.camera.near = desiredNear;
            this.camera.far = 300_000_000_000;
            this.camera.updateProjectionMatrix();
          }
          this.camera.position.copy(this.tmpLandPosePos);
          this.camera.up.copy(this.tmpLandPoseUp);
          this.controls.target.copy(this.camera.position).addScaledVector(this.tmpLandPoseLook, Math.max(0.015, altUnits * 1.2));
          this.camera.lookAt(this.controls.target);
        } else {
          const uRaw = clamp01((k - p2End) / (1 - p2End));
          const v = smoothstep01(uRaw);
          this.groundMix = 1.0;
          this.earthOverviewHoverMix = 0;
          this.landmarkLandscapeMix = 0;
          this.handoffVeilOpacity = 0;
          this.solarScene.tileOverride = null;
          if (
            Math.abs(this.camera.near - 0.25) > 0.02 ||
            Math.abs(this.camera.far - 250_000) > 100 ||
            Math.abs(this.camera.fov - BASE_FOV_DEG) > 0.02
          ) {
            this.camera.near = 0.25;
            this.camera.far = 250_000;
            this.camera.fov = BASE_FOV_DEG;
            this.camera.updateProjectionMatrix();
          }
          // Compute exact Phase 2 end gaze so Phase 2 -> Phase 3 has 0° orientation discontinuity
          computeLandmarkPhase2CameraPose(
            { p2: 1.0, ...lmBase },
            this.tmpLandPosePos,
            this.tmpLandPoseLook,
            this.tmpLandPoseUp,
            this.tmpLandVecA,
            this.tmpLandVecC,
            this.tmpLandVecD
          );
          const startEastM = targetEast + approachFromEastUnit * endHorizM;
          const startSouthM = -approachFromNorthUnit * endHorizM;
          const glide = 1 - (1 - v) ** 2;
          const curE = THREE.MathUtils.lerp(startEastM, targetEast, glide);
          const curS = THREE.MathUtils.lerp(startSouthM, 0, glide);
          const surfY = gt.site === 'dustups' ? sampleDustupsHeightM(curE, curS) : sampleIrhoudHeightM(curE, curS);
          const eyeAltM = Math.max(surfY + 1.67, groundY0 + lerpLogRadius(endAltM, 1.67, v));
          this.camera.position
            .copy(enu.east)
            .multiplyScalar(curE)
            .addScaledVector(enu.south, curS)
            .addScaledVector(enu.up, eyeAltM);
          const curLook = slerpUnitVectors(this.tmpLandPoseLook, arriveForward, v);
          this.camera.up.copy(enu.up);
          this.controls.target.copy(this.camera.position).addScaledVector(curLook, 120);
          this.camera.lookAt(this.controls.target);
        }

        if (k >= 1) {
          this.groundMode = 'standing';
          this.groundMix = 1;
          this.earthOverviewHoverMix = 0;
          this.landmarkLandscapeMix = 0;
          this.handoffVeilOpacity = 0;
          this.groundTransition = null;
          this.groundAzRad = targetAz;
          this.groundElRad = targetEl;
          this.groundAzCur = targetAz;
          this.groundElCur = targetEl;
          this.solarScene.tileOverride = null;
          this.onGroundStateChange('standing', gt.site);
        }
        return;
      }

      this.liftEarthCamera(gt, enu.basisQuat, bodyR, k);
      if (k >= 1) {
        const onArrived = gt.onArrived;
        if (onArrived) {
          this.clearGroundMode(false, false);
          onArrived();
        } else {
          this.clearGroundMode(true, true);
          this.focusBody('earth');
        }
      }
      return;
    }

    if (gt.dir === 'land') {
      if (!isOrbitalSite) {
        const phase1End = gt.phase1End ?? 0.18;
        const phase2End = gt.phase2End ?? 0.54;
        const northApproachAltKm = 520;
        const approachStartHorizKm = 95;
        const startEastKm = approachStartHorizKm * GELTING_APPROACH_EAST_UNIT;
        const startNorthKm = approachStartHorizKm * GELTING_APPROACH_NORTH_UNIT;
        const northStartDir = new THREE.Vector3()
          .copy(enu.up)
          .addScaledVector(enu.east, startEastKm / planetRadiusKm)
          .addScaledVector(enu.north, startNorthKm / planetRadiusKm)
          .normalize();
        const coastForwardEnu = new THREE.Vector3()
          .addScaledVector(enu.east, -GELTING_APPROACH_EAST_UNIT)
          .addScaledVector(enu.north, -GELTING_APPROACH_NORTH_UNIT)
          .normalize();
        const phase1EndUp = this.tmpLandVecB
          .copy(coastForwardEnu)
          .lerp(enu.up, 0.45)
          .normalize();

        if (k < phase1End) {
          // Phase 1: High-orbit slew outside globe onto steeper top-down Northern Germany approach over Flensburger Förde
          const p1 = smootherstep01(k / phase1End);
          const p2Start = computeGeltingPhase2CameraPose(
            {
              p2: 0,
              bodyR,
              planetRadiusKm,
              northApproachAltKm,
              approachStartHorizKm,
              enu,
              phase1EndUp,
            },
            this.tmpLandPosePos,
            this.tmpLandPoseLook,
            this.tmpLandPoseUp,
            this.tmpLandVecA,
            this.tmpLandVecC,
            this.tmpLandVecD
          );
          const curDir = slerpUnitVectors(gt.fromDir, northStartDir, p1);
          const curAltKm = computeEarthOrbitalArcAltKm(
            Math.max(2, gt.fromAltKm),
            p2Start.curAltKm,
            gt.angularSepRad ?? 0,
            p1
          );
          this.geltingApproachAltKm = curAltKm;
          this.earthOverviewHoverMix = 0;
          this.landmarkLandscapeMix = 0;
          const altUnits = (curAltKm / planetRadiusKm) * bodyR;
          const mapClar = 0.88 * smoothstep01((p1 - 0.35) / 0.65);

          this.groundMix = 0;
          this.handoffVeilOpacity = 0;
          this.solarScene.tileOverride =
            curAltKm > 1100
              ? null
              : {
                  latDeg: GELTING_DIKE_LOCATION.latDeg,
                  lonDeg: GELTING_DIKE_LOCATION.lonDeg,
                  altitudeKm: curAltKm,
                  mapClarity: mapClar,
                  labelOpacity: 1 - smoothstep01(p1),
                };

          const desiredNear = Math.max(0.0004, Math.min(0.02, altUnits * 0.18));
          if (Math.abs(this.camera.near - desiredNear) > desiredNear * 0.25 || this.camera.far < 1_000_000) {
            this.camera.near = desiredNear;
            this.camera.far = 300_000_000_000;
            this.camera.updateProjectionMatrix();
          }

          this.camera.position.copy(curDir).multiplyScalar(bodyR + altUnits);
          const arcMidAltKm = computeEarthOrbitalArcAltKm(
            Math.max(2, gt.fromAltKm),
            p2Start.curAltKm,
            gt.angularSepRad ?? 0,
            0.5
          );
          const arcMidPos = slerpUnitVectors(gt.fromDir, northStartDir, 0.5).multiplyScalar(
            bodyR + (arcMidAltKm / planetRadiusKm) * bodyR
          );
          const p2StartTarget = this.tmpLandPosePos
            .clone()
            .addScaledVector(this.tmpLandPoseLook, Math.max(0.1, (p2Start.curAltKm / planetRadiusKm) * bodyR));
          const qEnd = computeLookAtQuaternion(
            this.tmpLandPosePos,
            p2StartTarget,
            this.tmpLandPoseUp,
            this.tmpLaunchQuatB
          );
          const qFrom = gt.fromQuat ?? computeLookAtQuaternion(
            this.camera.position,
            this.camera.position.clone().add(gt.fromLookDir),
            gt.fromUp,
            this.tmpLaunchQuatA
          );
          computeOrbitalArcOrientation(qFrom, qEnd, this.camera.position, arcMidPos, p1, this.camera.quaternion);
          this.camera.up.set(0, 1, 0).applyQuaternion(this.camera.quaternion).normalize();
          const curFwd = new THREE.Vector3(0, 0, -1).applyQuaternion(this.camera.quaternion).normalize();
          this.controls.target.copy(this.camera.position).addScaledVector(curFwd, Math.max(0.1, altUnits));
        } else if (k < phase2End) {
          // Phase 2: Steeper top-down descent over Northern Germany directly toward Falshöft Lighthouse (185 m above virtual dike crest P0)
          // Pause gently at crisp ~9.2 km aerial overview (z=15 Bing Aerial) before descending into the coastal spline.
          const descent = (k - phase1End) / (phase2End - phase1End);
          const { progress: p2, hoverMix } = computeEarthDescentWithOverviewPause(descent, 0.51);
          this.earthOverviewHoverMix = hoverMix;
          this.landmarkLandscapeMix = 0;
          const pose = computeGeltingPhase2CameraPose(
            {
              p2,
              bodyR,
              planetRadiusKm,
              northApproachAltKm,
              approachStartHorizKm,
              enu,
              phase1EndUp,
            },
            this.tmpLandPosePos,
            this.tmpLandPoseLook,
            this.tmpLandPoseUp,
            this.tmpLandVecA,
            this.tmpLandVecC,
            this.tmpLandVecD
          );
          this.geltingApproachAltKm = pose.crestAltKm;
          this.geltingLandscapeMix = pose.landscapeMix;
          const altUnits = (pose.curAltKm / planetRadiusKm) * bodyR;
          // Hold clarity strictly at 0.88 throughout Phase 2 so orbital clouds never pop back on during descent
          const mapClar = 0.88;

          this.groundMix = 0;
          // Cloudless tiles + sub-pixel Falshöft handoff + atmosphere fade remove the need for a bright veil flash
          this.handoffVeilOpacity = 0;
          const latRad = THREE.MathUtils.degToRad(GELTING_DIKE_LOCATION.latDeg);
          const focus = (1 - smoothstep01(pose.crestAltKm / 12)) * 0.58 / Math.hypot(pose.eastKm, pose.northKm);
          this.solarScene.tileOverride = {
            latDeg: GELTING_DIKE_LOCATION.latDeg + (pose.northKm * focus) / 111.32,
            lonDeg: GELTING_DIKE_LOCATION.lonDeg + (pose.eastKm * focus) / (111.32 * Math.cos(latRad)),
            altitudeKm: Math.max(0.45, pose.crestAltKm),
            mapClarity: mapClar,
            labelOpacity: 0,
          };

          const desiredNear = Math.max(0.0000005, Math.min(0.004, altUnits * 0.10));
          if (
            Math.abs(this.camera.near - desiredNear) > desiredNear * 0.25 ||
            Math.abs(this.camera.fov - BASE_FOV_DEG) > 0.02
          ) {
            this.camera.near = desiredNear;
            this.camera.fov = BASE_FOV_DEG;
            this.camera.updateProjectionMatrix();
          }

          this.camera.position.copy(this.tmpLandPosePos);
          this.camera.up.copy(this.tmpLandPoseUp);
          this.controls.target.copy(this.camera.position).addScaledVector(this.tmpLandPoseLook, Math.max(0.015, altUnits * 1.2));
          this.camera.lookAt(this.controls.target);
        } else {
          // Phase 3: Seamless 1:1 coastal flyby parallel past Leuchtturm Falshöft -> Gammeldamm beach & Ostseesonne -> Gelting Dike
          const uRaw = clamp01((k - phase2End) / (1 - phase2End));
          const v = smoothstep01(uRaw);
          this.groundMix = 1.0;
          this.earthOverviewHoverMix = 0;
          this.landmarkLandscapeMix = 0;
          this.handoffVeilOpacity = 0;
          this.solarScene.tileOverride = null;

          if (
            Math.abs(this.camera.near - 0.25) > 0.02 ||
            Math.abs(this.camera.far - 250_000) > 100 ||
            Math.abs(this.camera.fov - BASE_FOV_DEG) > 0.02
          ) {
            this.camera.near = 0.25;
            this.camera.far = 250_000;
            this.camera.fov = BASE_FOV_DEG;
            this.camera.updateProjectionMatrix();
          }

          GELTING_LAND_POS_CURVE.getPoint(v, this.tmpLandVecA);
          this.tmpLandVecA.applyAxisAngle(UP_Y, DIKE_HEADING_OFFSET_RAD).applyQuaternion(enu.basisQuat);
          this.camera.position.copy(this.tmpLandVecA);

          GELTING_LAND_LOOK_CURVE.getPoint(v, this.tmpLandVecB);
          this.tmpLandVecB.applyAxisAngle(UP_Y, DIKE_HEADING_OFFSET_RAD).applyQuaternion(enu.basisQuat);
          const splineLookDir = this.tmpLandVecC.subVectors(this.tmpLandVecB, this.tmpLandVecA).normalize();

          const horizonLook = this.tmpLandVecD
            .set(0, 0, 0)
            .addScaledVector(enu.north, Math.cos(this.groundElRad) * Math.cos(this.groundAzRad))
            .addScaledVector(enu.east, Math.cos(this.groundElRad) * Math.sin(this.groundAzRad))
            .addScaledVector(enu.up, Math.sin(this.groundElRad))
            .normalize();
          const horizonBlend = smoothstep01((uRaw - .42) / .58);
          const lookDir = slerpUnitVectors(splineLookDir, horizonLook, horizonBlend);

          this.camera.up.copy(enu.up);
          this.controls.target.copy(this.camera.position).addScaledVector(lookDir, 100);
          this.camera.lookAt(this.controls.target);
        }

        if (k >= 1) {
          this.groundMode = 'standing';
          this.groundMix = 1;
          this.handoffVeilOpacity = 0;
          this.groundTransition = null;
          this.groundAzCur = this.groundAzRad;
          this.groundElCur = this.groundElRad;
          this.solarScene.tileOverride = null;
          this.onGroundStateChange('standing', gt.site);
        }
        return;
      }

      const phase1End = 0.38;
      const phase2End = 0.78;

      if (k < phase1End) {
        // Phase 1: High-orbit slew strictly outside globe surface to target's zenith (never passes through Earth)
        const p1 = smootherstep01(k / phase1End);
        const curDir = slerpUnitVectors(gt.fromDir, enu.up, p1);
        const curAltKm = lerpLogRadius(Math.max(1200, gt.fromAltKm), cruiseAltKm, p1);
        const altUnits = (curAltKm / planetRadiusKm) * bodyR;

        this.groundMix = 0;
        this.handoffVeilOpacity = 0;
        this.solarScene.tileOverride = null;

        const desiredNear = Math.max(0.0005, Math.min(0.02, altUnits * 0.18));
        if (Math.abs(this.camera.near - desiredNear) > desiredNear * 0.25 || this.camera.far < 1_000_000) {
          this.camera.near = desiredNear;
          this.camera.far = 300_000_000_000;
          this.camera.updateProjectionMatrix();
        }

        this.camera.position.copy(curDir).multiplyScalar(bodyR + altUnits);
        const gazeToSurface = curDir.clone().negate();
        const curLook = slerpUnitVectors(gt.fromLookDir, gazeToSurface, smoothstep01(k / 0.28));
        const curUp = slerpUnitVectors(gt.fromUp, enu.north, smoothstep01(k / phase1End));
        this.camera.up.copy(curUp);
        this.controls.target.copy(this.camera.position).addScaledVector(curLook, Math.max(0.1, altUnits));
        this.camera.lookAt(this.controls.target);
      } else if (k < phase2End) {
        // Phase 2: Overhead vertical descent
        const p2 = smootherstep01((k - phase1End) / (phase2End - phase1End));
        const curAltKm = lerpLogRadius(cruiseAltKm, minAltKm, p2);
        const altUnits = (curAltKm / planetRadiusKm) * bodyR;

        this.groundMix = 0;
        this.handoffVeilOpacity = 0;
        this.solarScene.tileOverride = null;

        const desiredNear = Math.max(0.00004, Math.min(0.005, altUnits * 0.24));
        if (Math.abs(this.camera.near - desiredNear) > desiredNear * 0.25) {
          this.camera.near = desiredNear;
          this.camera.updateProjectionMatrix();
        }

        const backOffset = altUnits * 0.42 * p2;
        this.camera.position
          .copy(enu.up)
          .multiplyScalar(bodyR + altUnits)
          .addScaledVector(defaultForward, -backOffset);
        const minCamDist = bodyR + altUnits * 0.92;
        if (this.camera.position.length() < minCamDist) {
          this.camera.position.normalize().multiplyScalar(minCamDist);
        }

        const elDown = THREE.MathUtils.lerp(THREE.MathUtils.degToRad(-85), THREE.MathUtils.degToRad(-34), p2);
        const curLook = new THREE.Vector3()
          .addScaledVector(defaultForward, Math.cos(elDown))
          .addScaledVector(enu.up, Math.sin(elDown))
          .normalize();
        const curUp = slerpUnitVectors(enu.north, enu.up, smoothstep01((p2 - 0.15) / 0.85));
        this.camera.up.copy(curUp);
        this.controls.target.copy(this.camera.position).addScaledVector(curLook, Math.max(0.02, altUnits * 1.5));
        this.camera.lookAt(this.controls.target);
      } else {
        // Phase 3: Smooth 1:1 overview sink
        const v = smootherstep01((k - phase2End) / (1 - phase2End));
        this.groundMix = smoothstep01((k - phase2End) / 0.08);
        this.handoffVeilOpacity = 0;
        this.solarScene.tileOverride = null;

        if (Math.abs(this.camera.near - 0.25) > 0.02 || Math.abs(this.camera.far - 250_000) > 100) {
          this.camera.near = 0.25;
          this.camera.far = 250_000;
          this.camera.updateProjectionMatrix();
        }

        const altM = lerpLogRadius(260, 1.75, v);
        const backM = THREE.MathUtils.lerp(130, 0, v);
        this.camera.position
          .copy(enu.up)
          .multiplyScalar(altM)
          .addScaledVector(defaultForward, -backM);

        const elRad = THREE.MathUtils.lerp(THREE.MathUtils.degToRad(-32), this.groundElRad, smoothstep01(v));
        const lookDir = new THREE.Vector3()
          .addScaledVector(enu.north, Math.cos(elRad) * Math.cos(this.groundAzRad))
          .addScaledVector(enu.east, Math.cos(elRad) * Math.sin(this.groundAzRad))
          .addScaledVector(enu.up, Math.sin(elRad))
          .normalize();

        this.camera.up.copy(enu.up);
        this.controls.target.copy(this.camera.position).addScaledVector(lookDir, 100);
        this.camera.lookAt(this.controls.target);
      }

      if (k >= 1) {
        this.groundMode = 'standing';
        this.groundMix = 1;
        this.handoffVeilOpacity = 0;
        this.groundTransition = null;
        this.groundAzCur = this.groundAzRad;
        this.groundElCur = this.groundElRad;
        this.solarScene.tileOverride = null;
        this.onGroundStateChange('standing', gt.site);
      }
      return;
    }

    // gt.dir === 'launch': inverse planetary ascent from 1:1 ground view back to orbit
    if (!isOrbitalSite) {
      const mapEnd = gt.hopAltKm ? 1.0 : 0.76;
      if (k < mapEnd || gt.hopAltKm !== undefined) {
        this.liftEarthCamera(gt, enu.basisQuat, bodyR, k / mapEnd);
      } else {
        const nadirLook = enu.up.clone().negate();
        // Phase 3: Smooth C2 high-altitude orbital arc from Northern Germany (~780 km) into ISS Wingman / Orbit
        const p3 = clamp01((k - mapEnd) / (1 - mapEnd));
        const s3 = smootherstep01(p3);
        const alt780Units = (780 / planetRadiusKm) * bodyR;
        const startPos = enu.up.clone().multiplyScalar(bodyR + alt780Units);
        const startTarget = startPos.clone().addScaledVector(nadirLook, alt780Units);

        this.groundMix = 0;
        this.handoffVeilOpacity = 0;

        const issLive = !gt.onArrived ? this.solarScene.latestIssState : null;
        if (issLive) {
          const issPose = this.computeIssWingmanPose(bodyR, issLive, 0.0, -0.60);
          const dLonShortest = ((issLive.longitudeDeg - GELTING_DIKE_LOCATION.lonDeg + 540) % 360) - 180;
          const curLatDeg = THREE.MathUtils.lerp(GELTING_DIKE_LOCATION.latDeg, issLive.latitudeDeg, s3);
          const curLonDeg = GELTING_DIKE_LOCATION.lonDeg + dLonShortest * s3;
          const curAltKm = lerpLogRadius(780, issLive.altitudeKm, s3);
          this.solarScene.tileOverride = {
            latDeg: curLatDeg,
            lonDeg: curLonDeg,
            altitudeKm: curAltKm,
            mapClarity: 0,
          };

          const desiredNear = THREE.MathUtils.lerp(0.001, 0.0004, s3);
          if (
            Math.abs(this.camera.near - desiredNear) > 0.00008 ||
            this.camera.far < 1_000_000 ||
            Math.abs(this.camera.fov - BASE_FOV_DEG) > 0.02
          ) {
            this.camera.near = desiredNear;
            this.camera.far = 300_000_000_000;
            this.camera.fov = BASE_FOV_DEG;
            this.camera.updateProjectionMatrix();
          }

          const rCur = lerpLogRadius(startPos.length(), issPose.camPos.length(), s3);
          const curDir = slerpUnitVectors(enu.up, issPose.camPos.clone().normalize(), s3);
          this.camera.position.copy(curDir).multiplyScalar(rCur);

          const qStart = computeLookAtQuaternion(startPos, startTarget, enu.north, this.tmpLaunchQuatA);
          const qEnd = this.tmpLaunchQuatB.copy(issPose.targetQuat).normalize();
          if (qStart.dot(qEnd) < 0) {
            qEnd.set(-qEnd.x, -qEnd.y, -qEnd.z, -qEnd.w);
          }
          this.camera.quaternion.slerpQuaternions(qStart, qEnd, s3).normalize();
          this.camera.up.set(0, 1, 0).applyQuaternion(this.camera.quaternion).normalize();
          const curFwd = new THREE.Vector3(0, 0, -1).applyQuaternion(this.camera.quaternion).normalize();
          this.controls.target.copy(this.camera.position).addScaledVector(curFwd, Math.max(0.05, rCur - bodyR));
        } else {
          // Journey Stage 2 handoff: smoothly arc into full Earth orbit above Europe
          const curAltKm = lerpLogRadius(780, endOrbitKm, s3);
          const altUnits = (curAltKm / planetRadiusKm) * bodyR;
          this.solarScene.tileOverride = null;

          const desiredNear = Math.max(0.0005, Math.min(0.005, altUnits * 0.2));
          if (Math.abs(this.camera.near - desiredNear) > desiredNear * 0.25 || this.camera.far < 1_000_000) {
            this.camera.near = desiredNear;
            this.camera.far = 300_000_000_000;
            this.camera.updateProjectionMatrix();
          }

          const arcDir = slerpUnitVectors(enu.up, enu.up.clone().lerp(defaultForward.clone().negate(), 0.28).normalize(), s3);
          this.camera.position.copy(arcDir).multiplyScalar(bodyR + altUnits);
          const toEarthCenter = this.camera.position.clone().negate().normalize();
          const horizonLook = defaultForward.clone().addScaledVector(enu.up, -0.52).normalize();
          const endLook = toEarthCenter.clone().lerp(horizonLook, 0.35).normalize();
          const curLook = slerpUnitVectors(nadirLook, endLook, s3);
          const curUp = slerpUnitVectors(enu.north, UP_Y, s3);
          this.camera.up.copy(curUp);
          this.controls.target.copy(this.camera.position).addScaledVector(curLook, Math.max(0.08, altUnits * 1.4));
          this.camera.lookAt(this.controls.target);
        }
      }

      if (k >= 1) {
        const onArrived = gt.onArrived;
        this.clearGroundMode(false, false);
        if (onArrived) {
          onArrived();
        } else {
          this.enterEarthOrbit({
            instant: true,
            silentHud: true,
            speedMultiplier: 1,
            preserveIssOverrides: true,
            reuseLatestIssState: true,
          });
        }
      }
      return;
    }

    const handoff = 0.25;
    if (k < handoff) {
      const pH = smootherstep01(k / handoff);
      const v = isOrbitalSite ? pH : Math.pow(pH, 1.25);
      this.groundMix = Math.max(0.0, 1 - smoothstep01((k - (handoff - 0.08)) / 0.08));
      this.solarScene.tileOverride = null;
      if (Math.abs(this.camera.near - 0.25) > 0.02 || Math.abs(this.camera.far - 250_000) > 100) {
        this.camera.near = 0.25;
        this.camera.far = 250_000;
        this.camera.updateProjectionMatrix();
      }

      const altM = lerpLogRadius(1.75, isOrbitalSite ? 260 : 290, v);
      const backM = THREE.MathUtils.lerp(0, isOrbitalSite ? 130 : 145, v);
      this.camera.position
        .copy(enu.up)
        .multiplyScalar(altM)
        .addScaledVector(defaultForward, -backM);

      const startDir = gt.fromLookDir.clone();
      const elDown = THREE.MathUtils.degToRad(-32);
      const downLook = new THREE.Vector3()
        .addScaledVector(enu.north, Math.cos(elDown) * Math.cos(defaultAz))
        .addScaledVector(enu.east, Math.cos(elDown) * Math.sin(defaultAz))
        .addScaledVector(enu.up, Math.sin(elDown))
        .normalize();
      const lookDir = slerpUnitVectors(startDir, downLook, smoothstep01(v));

      this.camera.up.copy(enu.up);
      this.controls.target.copy(this.camera.position).addScaledVector(lookDir, 100);
      this.camera.lookAt(this.controls.target);
    } else {
      const u = smoothstep01((k - handoff) / (1 - handoff));
      const curAltKm = lerpLogRadius(isOrbitalSite ? 8.0 : 1.2, endOrbitKm, Math.pow(u, isOrbitalSite ? 1.05 : 1.18));
      const altUnits = (curAltKm / planetRadiusKm) * bodyR;

      this.groundMix = 0;
      if (!isOrbitalSite) {
        this.solarScene.tileOverride = {
          latDeg: GELTING_DIKE_LOCATION.latDeg,
          lonDeg: GELTING_DIKE_LOCATION.lonDeg,
          altitudeKm: curAltKm,
        };
      } else {
        this.solarScene.tileOverride = null;
      }

      const desiredNear = Math.max(0.00004, Math.min(0.002, altUnits * 0.24));
      if (Math.abs(this.camera.near - desiredNear) > desiredNear * 0.25 || this.camera.far < 1_000_000) {
        this.camera.near = desiredNear;
        this.camera.far = 300_000_000_000;
        this.camera.updateProjectionMatrix();
      }

      const backOffset = altUnits * 0.55 * (1 - 0.35 * u);
      const surfTarget = enu.up.clone().multiplyScalar(bodyR);
      const ascentPos = enu.up
        .clone()
        .multiplyScalar(bodyR + altUnits)
        .addScaledVector(defaultForward, -backOffset);

      const issLive = !isOrbitalSite && !gt.onArrived ? this.solarScene.latestIssState : null;
      if (issLive) {
        const issPose = this.computeIssWingmanPose(bodyR, issLive, 0.0, -0.60);
        const rT = smootherstep01(clamp01((u - 0.30) / 0.70));
        const ascentLen = ascentPos.length();
        const issCamLen = issPose.camPos.length();
        const curDir = slerpUnitVectors(
          ascentPos.clone().divideScalar(Math.max(1e-6, ascentLen)),
          issPose.camPos.clone().divideScalar(Math.max(1e-6, issCamLen)),
          rT
        );
        const curLen = THREE.MathUtils.lerp(ascentLen, issCamLen, rT);
        this.camera.position.copy(curDir).multiplyScalar(curLen);

        const lookDown = surfTarget.clone().sub(this.camera.position).normalize();
        const toIss = issPose.issPos.clone().sub(this.camera.position);
        const issApproachLook =
          toIss.lengthSq() > 1e-8 ? toIss.normalize() : issPose.lookDir.clone();
        const midLook = slerpUnitVectors(lookDown, issApproachLook, smoothstep01(clamp01((u - 0.22) / 0.36)));
        const curLook = slerpUnitVectors(
          midLook,
          issPose.lookDir,
          smoothstep01(clamp01((u - 0.58) / 0.42))
        );
        const curUp = slerpUnitVectors(enu.up, issPose.camUpTarget, rT);
        this.camera.up.copy(curUp);
        this.controls.target.copy(this.camera.position).addScaledVector(curLook, Math.max(0.05, altUnits * 2));
        this.camera.lookAt(this.controls.target);
      } else {
        this.camera.position.copy(ascentPos);
        const lookDown = surfTarget.clone().sub(this.camera.position).normalize();
        const horizonLook = defaultForward.clone().addScaledVector(enu.up, -0.45).normalize();
        const curLook = slerpUnitVectors(lookDown, horizonLook, smoothstep01((u - 0.55) / 0.45));
        this.camera.up.copy(isOrbitalSite ? slerpUnitVectors(enu.up, UP_Y, smoothstep01((u - 0.5) / 0.5)) : enu.up);
        this.controls.target.copy(this.camera.position).addScaledVector(curLook, Math.max(0.05, altUnits * 2));
        this.camera.lookAt(this.controls.target);
      }
    }

    if (k >= 1) {
      const onArrived = gt.onArrived;
      this.clearGroundMode();
      if (isOrbitalSite) {
        this.camera.up.copy(UP_Y);
        this.controls.enabled = true;
        this.focusedId = isMars ? 'mars' : 'moon';
        this.camera.near = 0.005;
        this.camera.updateProjectionMatrix();
        this.camera.position.copy(enu.up).multiplyScalar(bodyR * (gt.endOrbitRatio ?? (isMars ? 2.05 : 2.6)));
        this.controls.target.set(0, 0, 0);
        this.camera.lookAt(0, 0, 0);
        this.updateLimits();
        this.flushControlsDamping();
        if (onArrived) onArrived();
      } else if (onArrived) {
        onArrived();
      } else {
        this.enterEarthOrbit({
          instant: true,
          silentHud: true,
          altitudeKm: 620,
          speedMultiplier: 1,
          preserveIssOverrides: true,
        });
      }
    }
  }

  private computeIssWingmanPose(
    earthRadius: number,
    issState: IssState,
    yaw: number,
    pitch: number
  ): {
    radialUp: THREE.Vector3;
    issPos: THREE.Vector3;
    camPos: THREE.Vector3;
    lookDir: THREE.Vector3;
    rightTarget: THREE.Vector3;
    camUpTarget: THREE.Vector3;
    targetQuat: THREE.Quaternion;
  } {
    const radialUp = issState.unitDirScene;
    const prograde = issState.velocityDirScene;
    const orbitRight = new THREE.Vector3().crossVectors(prograde, radialUp).normalize();
    const issRadius = earthRadius * Math.max(1.032, issState.radiusRatio);
    const issPos = radialUp.clone().multiplyScalar(issRadius);

    // Wingman formation slightly left/behind & modestly above the ISS so the ISS frames the upper-right (~2/3 visible) against space & Earth limb
    const formDist = Math.max(0.072, earthRadius * 0.132);
    const camPos = issPos
      .clone()
      .addScaledVector(prograde, -formDist * 0.98)
      .addScaledVector(orbitRight, -formDist * 0.56)
      .addScaledVector(radialUp, formDist * 0.34);

    const horizFwd = prograde.clone().applyAxisAngle(radialUp, -yaw).normalize();
    const cosP = Math.cos(pitch);
    const sinP = Math.sin(pitch);
    const lookDir = horizFwd
      .clone()
      .multiplyScalar(cosP)
      .addScaledVector(radialUp, sinP)
      .normalize();

    const rightTarget = new THREE.Vector3().crossVectors(lookDir, radialUp).normalize();
    const camUpTarget = new THREE.Vector3().crossVectors(rightTarget, lookDir).normalize();
    const basisMat = new THREE.Matrix4().makeBasis(rightTarget, camUpTarget, lookDir.clone().negate());
    const targetQuat = new THREE.Quaternion().setFromRotationMatrix(basisMat);

    return { radialUp, issPos, camPos, lookDir, rightTarget, camUpTarget, targetQuat };
  }

  private updateEarthOrbitCamera(dt: number, paused: boolean): void {
    if (!paused && dt > 0) {
      this.orbitTimeOffsetSec += dt * (this.issOverrides.speedMultiplier - 1);
    }

    const issState = this.solarScene.latestIssState;
    const earth = this.solarScene.bodyById.get('earth');
    if (!issState || !earth) return;

    const damp = 1 - Math.exp(-12 * Math.min(dt, 0.1));
    this.orbitLookYawCur += (this.orbitLookYaw - this.orbitLookYawCur) * damp;
    this.orbitLookPitchCur += (this.orbitLookPitch - this.orbitLookPitchCur) * damp;

    const pose = this.computeIssWingmanPose(
      earth.currentRadius,
      issState,
      this.orbitLookYawCur,
      this.orbitLookPitchCur
    );
    const { radialUp, camPos, lookDir, rightTarget, camUpTarget, targetQuat } = pose;
    const targetRadius = camPos.length();
    const targetDir = camPos.clone().divideScalar(Math.max(1e-6, targetRadius));

    if (this.orbitEntry) {
      const smooth01 = (a: number, b: number, x: number): number => {
        const t = THREE.MathUtils.clamp((x - a) / (b - a), 0, 1);
        return t * t * (3 - 2 * t);
      };

      this.orbitEntry.elapsed += dt;
      const k = Math.min(1, this.orbitEntry.elapsed / this.orbitEntry.duration);
      const e = k * k * (3 - 2 * k);

      const curDir = slerpUnitVectors(this.orbitEntry.fromDir, targetDir, e);
      const curRadius = Math.max(
        earth.currentRadius * 1.032,
        this.orbitEntry.fromRadius * Math.pow(targetRadius / this.orbitEntry.fromRadius, e)
      );
      this.camera.position.copy(curDir).multiplyScalar(curRadius);

      const radiusRatioR = earth.currentRadius / Math.max(earth.currentRadius, curRadius);
      const dirToEarth = curDir.clone().negate();
      const gazeLock = smooth01(0, 0.30, e);
      const earthLockedDir = slerpUnitVectors(this.orbitEntry.fromLookDir, dirToEarth, gazeLock);
      const tiltT = smooth01(0.42, 0.93, radiusRatioR);
      const curLookDir = slerpUnitVectors(earthLockedDir, lookDir, tiltT);

      const rollT = smooth01(0.28, 0.93, radiusRatioR);
      const blendUp = slerpUnitVectors(this.orbitEntry.fromUp, camUpTarget, rollT);
      const projUp = blendUp.clone().addScaledVector(curLookDir, -blendUp.dot(curLookDir));
      if (projUp.lengthSq() < 1e-4) {
        projUp.copy(rightTarget).cross(curLookDir);
      }
      projUp.normalize();
      const curRight = new THREE.Vector3().crossVectors(curLookDir, projUp).normalize();
      const curCamUp = new THREE.Vector3().crossVectors(curRight, curLookDir).normalize();

      this.camera.up.copy(curCamUp);
      const entryMat = new THREE.Matrix4().makeBasis(curRight, curCamUp, curLookDir.clone().negate());
      this.camera.quaternion.setFromRotationMatrix(entryMat);

      if (k >= 1) {
        this.orbitEntry = null;
        this.camera.position.copy(camPos);
        this.camera.quaternion.copy(targetQuat);
        this.camera.up.copy(radialUp);
      }
    } else {
      this.camera.position.copy(camPos);
      this.camera.up.copy(radialUp);
      this.camera.quaternion.copy(targetQuat);
    }
  }

  private applyWasdFlight(dt: number): void {
    const forward =
      (this.keysDown.has('KeyW') ? 1 : 0) - (this.keysDown.has('KeyS') ? 1 : 0);
    const strafe =
      (this.keysDown.has('KeyD') ? 1 : 0) - (this.keysDown.has('KeyA') ? 1 : 0);
    const vertical =
      (this.keysDown.has('KeyE') ? 1 : 0) - (this.keysDown.has('KeyQ') ? 1 : 0);

    if (forward === 0 && strafe === 0 && vertical === 0) return;

    this.flight = null;
    if (
      this.transition &&
      (this.transition.phase === 'arrive-interstellar' || this.transition.phase === 'arrive-solar')
    ) {
      this.transition = null;
    }
    this.onUserInteract();
    const boost =
      this.keysDown.has('ShiftLeft') || this.keysDown.has('ShiftRight') ? 4.0 : 1.0;
    const orbitDist = Math.max(4, this.camera.position.distanceTo(this.controls.target));
    const speed = Math.max(3.0, orbitDist * 0.65) * boost;

    const fwdVec = new THREE.Vector3();
    this.camera.getWorldDirection(fwdVec);
    const rightVec = new THREE.Vector3().crossVectors(fwdVec, this.camera.up).normalize();
    const upVec = new THREE.Vector3().crossVectors(rightVec, fwdVec).normalize();

    const move = new THREE.Vector3()
      .addScaledVector(fwdVec, forward)
      .addScaledVector(rightVec, strafe)
      .addScaledVector(upVec, vertical);
    if (move.lengthSq() > 0) {
      move.normalize().multiplyScalar(speed * dt);
      this.camera.position.add(move);
      this.controls.target.add(move);
    }
  }
}
