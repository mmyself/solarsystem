import './style.css';
import * as THREE from 'three';
import {
  MeshBasicNodeMaterial,
  PMREMGenerator,
  QuadMesh,
  RenderPipeline,
  RenderTarget,
  TimestampQuery,
  WebGPURenderer,
} from 'three/webgpu';
import { bloom } from 'three/examples/jsm/tsl/display/BloomNode.js';
import { float, pass, smoothstep, uniform, uv } from 'three/tsl';
import { createSwappableTextureNode, makePlaceholderTexture } from './shaders/tslHelpers.ts';
import { getBodyLiveInfo, getGalacticToSceneMatrix } from './astronomy/ephemeris.ts';
import {
  DUSTUPS_TEXAS_LOCATION,
  GELTING_DIKE_LOCATION,
  JEBEL_IRHOUD_LOCATION,
  computeGeltingSunsetView,
  computeLocalEnuFrame,
  computeSiteDayDate,
  computeSiteNightDate,
  computeSiteSunsetDate,
  computeSunAltitudeDeg,
  computeTodayDayDate,
  computeTonightNightDate,
} from './astronomy/groundObserver.ts';
import { CosmicSoundscape } from './audio/soundscape.ts';
import { weatherModes } from './scene/coastalWeather.ts';
import { CameraController, type Selection, type SpaceDomain } from './controls/cameraController.ts';
import { CosmicJourneyController, type JourneyStage } from './controls/cosmicJourney.ts';
import {
  computeHandoffVeilColors,
  computeInterstellarParallaxVec,
  computeInterstellarSkyOptics,
  geltingApproachEyeMeters,
  landmarkApproachEyeMeters,
} from './controls/flightMath.ts';
import { ScaleMode, ScaleSystem } from './core/scaleSystem.ts';
import { initSharedKtx2Loader } from './core/ktx2Loader.ts';
import { NEBULA_KIND_LABELS } from './data/nebulaeData.ts';
import { COMET_INFO } from './scene/cometScene.ts';
import { DIDYMOS_INFO } from './scene/detailAsteroidScene.ts';
import { DWARF_EXOTIC_CATALOG } from './scene/dwarfAndExoticLayer.ts';
import {
  APPROACH_DIKE_CREST_OFFSET_M,
  DIKE_HEADING_OFFSET_RAD,
  FALSHOFT_BASE_Y_M,
  FALSHOFT_COAST_LOCAL,
  GeltingDikeScene,
  createApproachFalshoftLighthouseGroup,
  setApproachFalshoftOpacity,
} from './scene/geltingDikeScene.ts';
import { EarthLandmarkScene } from './scene/earthLandmarkScene.ts';
import { IRHOUD_FINDS } from './scene/irhoudFinds.ts';
import { projectDustupsBoundary } from './scene/dustupsBoundary.ts';
import { InterstellarScene } from './scene/interstellarScene.ts';
import { MarsSurfaceScene } from './scene/marsSurfaceScene.ts';
import { MoonSurfaceScene } from './scene/moonSurfaceScene.ts';
import { GALACTIC_LANDMARKS, type GalacticLandmarkId } from './scene/milkyWay3D.ts';
import { SkyDome } from './scene/skyDome.ts';
import { SolarSystemScene } from './scene/solarSystemScene.ts';
import { L2_INFO, SPACECRAFT_CATALOG } from './scene/spacecraftLayer.ts';
import { WarpStreaks } from './scene/warpStreaks.ts';
import { SpaceshipCanopy } from './scene/spaceshipCanopy.ts';
import { Hud } from './ui/hud.ts';
import { XRManager } from './xr/xrManager.ts';
import type { XrInfoSummary } from './xr/xrPanel.ts';

const scene = new THREE.Scene();

const camera = new THREE.PerspectiveCamera(
  50,
  window.innerWidth / window.innerHeight,
  0.005,
  300_000_000_000
);

const renderer = new WebGPURenderer({
  antialias: true,
  alpha: false,
  powerPreference: 'high-performance',
  reversedDepthBuffer: true,
  trackTimestamp: true,
});
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setClearColor(0x03040a, 1);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
document.body.appendChild(renderer.domElement);

async function startApp(): Promise<void> {
  await renderer.init();
  initSharedKtx2Loader(renderer);

type QualityPreset = 'auto' | 'high' | 'quest';
let qualityPreset: QualityPreset = 'auto';
let cinemaMode = false;
let currentFps = 0;

function getTargetPixelRatio(): number {
  return Math.min(window.devicePixelRatio, qualityPreset === 'quest' ? 1.15 : qualityPreset === 'high' ? 2.0 : 1.75);
}

let renderPipeline: RenderPipeline | null = null;

function ensureRenderPipeline(): RenderPipeline {
  if (renderPipeline) return renderPipeline;
  const scenePass = pass(scene, camera);
  const sceneColor = scenePass.getTextureNode('output');
  const bloomPassNode = bloom(sceneColor, 0.34, 0.42, 0.96);
  bloomPassNode.setResolutionScale(0.5);
  renderPipeline = new RenderPipeline(renderer);
  renderPipeline.outputNode = sceneColor.add(bloomPassNode);
  return renderPipeline;
}

function disposeComposer(): void {
  if (!renderPipeline) return;
  renderPipeline.dispose();
  renderPipeline = null;
}

const soundscape = new CosmicSoundscape();
const spaceshipCanopy = new SpaceshipCanopy();
const tmpHeadPos = new THREE.Vector3();
const tmpHeadQuat = new THREE.Quaternion();
const tmpCanopySunDir = new THREE.Vector3(0.4, 0.6, 0.7);

function createSpaceEnvironment(gpuRenderer: WebGPURenderer): THREE.Texture {
  const pmrem = new PMREMGenerator(gpuRenderer);
  const envScene = new THREE.Scene();
  envScene.background = new THREE.Color(0x060a16);
  const warmSun = new THREE.DirectionalLight(0xfff1d6, 3.2);
  warmSun.position.set(1, 0.4, 0.7);
  const coolNebula = new THREE.DirectionalLight(0x6da8ff, 1.3);
  coolNebula.position.set(-1, -0.5, -0.6);
  const earthBounce = new THREE.HemisphereLight(0x8bb6ff, 0x2a1c12, 0.9);
  envScene.add(warmSun, coolNebula, earthBounce);
  const keySphere = new THREE.Mesh(
    new THREE.SphereGeometry(0.6, 12, 12),
    new THREE.MeshBasicMaterial({ color: 0xffe4b8 })
  );
  keySphere.position.set(6, 2.4, 4.2);
  const rimSphere = new THREE.Mesh(
    new THREE.SphereGeometry(0.9, 12, 12),
    new THREE.MeshBasicMaterial({ color: 0x3b6cb8 })
  );
  rimSphere.position.set(-6, -2.0, -4.5);
  envScene.add(keySphere, rimSphere);
  const envRT = pmrem.fromScene(envScene, 0.04);
  keySphere.geometry.dispose();
  (keySphere.material as THREE.Material).dispose();
  rimSphere.geometry.dispose();
  (rimSphere.material as THREE.Material).dispose();
  pmrem.dispose();
  return envRT.texture;
}
scene.environment = createSpaceEnvironment(renderer);
scene.environmentIntensity = 0.85;

const scaleSystem = new ScaleSystem();
const skyDome = new SkyDome(renderer);
const solarScene = new SolarSystemScene(renderer);
const geltingDikeScene = new GeltingDikeScene(renderer);
geltingDikeScene.onFishSplash = (distM) => {
  soundscape.playFishSplash(distM);
};
let approachFalshoftGroup: THREE.Group | null = null;
const approachUpAxis = new THREE.Vector3(0, 1, 0);
const approachHeadingQuat = new THREE.Quaternion().setFromAxisAngle(approachUpAxis, DIKE_HEADING_OFFSET_RAD);
const tmpApproachFalshoftOff = new THREE.Vector3();
const coastalCamera = new THREE.PerspectiveCamera(50, 1, 0.25, 250_000);
let approachRt: RenderTarget | null = null;
const approachPlaceholder = makePlaceholderTexture(0, 0, 0, 255);
const approachMapNode = createSwappableTextureNode(approachPlaceholder);
const approachMixU = uniform(0);
const precompiledGroundSites = new Set<string>();
const GROUND_IDLE_EVICT_MS = 20_000;
const groundLastActiveMs: Record<'dustups' | 'irhoud' | 'mars' | 'moon', number> = {
  dustups: 0,
  irhoud: 0,
  mars: 0,
  moon: 0,
};
const approachMaterial = new MeshBasicNodeMaterial({
  depthTest: false,
  depthWrite: false,
  transparent: true,
  toneMapped: true,
});
{
  const screenUv = uv();
  const reveal = smoothstep(0.0, 1.0, approachMixU.mul(1.35).sub(float(1.0).sub(screenUv.y).mul(0.35)));
  approachMaterial.colorNode = approachMapNode.sample(screenUv).rgb;
  approachMaterial.opacityNode = float(1.0).sub(reveal);
}
const approachQuad = new QuadMesh(approachMaterial);
const marsSurfaceScene = new MarsSurfaceScene(renderer);
const moonSurfaceScene = new MoonSurfaceScene(renderer);
const dustupsScene = new EarthLandmarkScene('dustups');
const ranchOverlay = document.getElementById('ranchOverlay')!;
const ranchPath = document.getElementById('ranchPath')!;
const irhoudScene = new EarthLandmarkScene('irhoud');
const interstellarScene = new InterstellarScene();
const warpStreaks = new WarpStreaks();
scene.add(
  skyDome.group,
  solarScene.solarRoot,
  geltingDikeScene.group,
  dustupsScene.group,
  irhoudScene.group,
  marsSurfaceScene.group,
  moonSurfaceScene.group,
  interstellarScene.root,
  warpStreaks.group
);

// Share loaded HYG star catalog with 3D Interstellar scene
skyDome.onCatalogsReady((rawStars, namedStars) => {
  interstellarScene.initFromCatalog(rawStars, namedStars);
  hud.ensureInterstellarPins(interstellarScene);
});

const sunPoint = new THREE.PointLight(0xfff4e2, 2.2, 0, 0);
const beltAmbient = new THREE.AmbientLight(0x3a486e, 0.35);
scene.add(sunPoint, beltAmbient);

const cameraCtrl = new CameraController(
  camera,
  renderer.domElement,
  solarScene,
  interstellarScene,
  skyDome,
  scaleSystem
);
scene.add(camera);

let domain: SpaceDomain = 'solar-system';
let simTimeMs = Date.now();
let paused = false;
let timeFactor = 1;
let orbitsVisible = true;
let constellationsVisible = false;
let nebulaeVisible = true;
let gridVisible = true;
let lastSelection: Selection = null;
let dikeNightBaseMs: number | null = null;
let dikeSkyMode: 'day' | 'sunset' | 'night' | 'live' = 'day';
let xrGroundSite: 'none' | 'gelting' | 'mars' | 'dustups' | 'irhoud' = 'none';
let smoothSimTimeTransition: {
  startMs: number;
  targetMs: number;
  elapsed: number;
  duration: number;
} | null = null;

function nearestDayTime(target: Date): number {
  return simTimeMs + THREE.MathUtils.euclideanModulo(target.getTime() - simTimeMs + 43_200_000, 86_400_000) - 43_200_000;
}

function shiftToGeltingDaySky(smoothDurationSec = 0): void {
  const dayDate = computeTodayDayDate(new Date(simTimeMs));
  let targetMs = dayDate.getTime();
  if (smoothDurationSec > 0) {
    targetMs = nearestDayTime(dayDate);
    dikeNightBaseMs = targetMs;
    dikeSkyMode = 'day';
    smoothSimTimeTransition = {
      startMs: simTimeMs,
      targetMs,
      elapsed: 0,
      duration: smoothDurationSec,
    };
    return;
  }
  smoothSimTimeTransition = null;
  dikeNightBaseMs = targetMs;
  simTimeMs = targetMs;
  dikeSkyMode = 'day';
}

function shiftToGeltingSunset(): void {
  const view = computeGeltingSunsetView(new Date(simTimeMs));
  smoothSimTimeTransition = null;
  dikeNightBaseMs = simTimeMs = view.date.getTime();
  dikeSkyMode = 'sunset';
  if (!xrManager.inXr) {
    const az = THREE.MathUtils.radToDeg(cameraCtrl.groundAzRad);
    const delta = THREE.MathUtils.euclideanModulo(view.azDeg - az + 180, 360) - 180;
    cameraCtrl.panGroundView(az + delta, 6);
  }
}

function shiftToGeltingNightSky(): void {
  smoothSimTimeTransition = null;
  const nightDate = computeTonightNightDate(new Date(simTimeMs));
  dikeNightBaseMs = nightDate.getTime();
  simTimeMs = dikeNightBaseMs;
  dikeSkyMode = 'night';
}

function commitDomainSwap(next: SpaceDomain): void {
  if (domain === next) return;
  domain = next;
  const isInterstellar = next === 'interstellar';
  if (isInterstellar) {
    interstellarScene.ensureInitialized();
  }

  solarScene.solarRoot.visible = !isInterstellar;
  interstellarScene.root.visible = isInterstellar;
  if (!isInterstellar) skyDome.setInterstellarFade(1.0);
  skyDome.setInterstellarMode(isInterstellar);

  hud.setDomain(next);
  lastSelection = null;
  hud.setSelection(null, new Date(simTimeMs));
}

function requestDomainSwitch(
  next: SpaceDomain,
  opts?: { instant?: boolean; onArrived?: () => void }
): void {
  const instant = Boolean(opts?.instant || xrManager.inXr);
  if (next === 'interstellar') {
    cameraCtrl.transitionToInterstellar({
      trigger: opts?.onArrived ? 'to-target' : 'button',
      instant,
      onArrived: opts?.onArrived,
    });
  } else {
    cameraCtrl.transitionToSolarSystem({
      trigger: 'button',
      instant,
      onArrived: opts?.onArrived,
    });
  }
}

function selectLandmark(landmarkId: string): void {
  interstellarScene.ensureInitialized();
  const flyToLandmark = () => {
    if (landmarkId === 'sol') {
      cameraCtrl.flyToSol();
    } else if (landmarkId.startsWith('neb:')) {
      cameraCtrl.flyToNebula(landmarkId.slice(4));
    } else if (landmarkId.startsWith('gal:')) {
      cameraCtrl.flyToGalactic(landmarkId.slice(4) as GalacticLandmarkId);
    } else if (landmarkId.startsWith('ext:')) {
      cameraCtrl.flyToNeighborGalaxy(landmarkId.slice(4));
    } else if (landmarkId.startsWith('star:')) {
      const h = interstellarScene.starByName.get(landmarkId.slice(5));
      if (h) cameraCtrl.flyToStar(h.star);
    } else if (landmarkId.startsWith('exstar:')) {
      cameraCtrl.flyToExoticStar(landmarkId.slice(7));
    } else if (landmarkId.startsWith('dsculpt:')) {
      cameraCtrl.flyToDeepSkySculpture(landmarkId.slice(8));
    } else if (landmarkId.startsWith('extcos:')) {
      cameraCtrl.flyToExtremeCosmos(landmarkId.slice(7));
    }
  };

  if (domain !== 'interstellar') {
    requestDomainSwitch('interstellar', {
      onArrived: flyToLandmark,
    });
    return;
  }
  flyToLandmark();
}

function buildXrInfoSummary(): XrInfoSummary | null {
  if (xrGroundSite === 'irhoud') {
    const find = IRHOUD_FINDS[irhoudScene.finds?.selection ?? -1];
    return {
      id: 'irhoud', title: 'Jebel Irhoud', subtitle: irhoudScene.isPrehistoric ? 'Savanne · Rekonstruktion' : 'Grabung · Repliken',
      rows: [
        ['Fundschicht 7', '315.000 ± 34.000 Jahre'],
        ['Frühe Homo sapiens', 'Mindestens fünf Menschen'],
        ['Häufigste Jagdbeute', 'Gazellen'],
        ['Fund ansehen', find?.name ?? 'Laser auf Replik · Abzug halten'],
        ['Ablegen', 'Abzug loslassen'],
        ['Menü ein / aus', 'B oder Y'],
      ],
    };
  }
  if (xrGroundSite === 'dustups') {
    return { id: 'dustups', title: 'DUSTUPS', subtitle: 'West-Texas', rows: [
      ['Ranch', '320 Acres'], ['Am Wasserlauf', 'Steindämme halten Sediment zurück'],
      ['Gehen', 'Linker Stick'], ['Menü ein / aus', 'B oder Y'],
    ] };
  }
  if (!lastSelection) return null;
  if (lastSelection.type === 'body') {
    if (
      lastSelection.id === 'l2' ||
      lastSelection.id === 'didymos' ||
      lastSelection.id === 'comet' ||
      lastSelection.id.startsWith('exotic:')
    ) {
      const selId = lastSelection.id;
      const exoticSpec = selId.startsWith('exotic:')
        ? DWARF_EXOTIC_CATALOG.find((e) => e.id === selId.slice(7))
        : null;
      const staticSpec = exoticSpec
        ? exoticSpec
        : selId === 'l2'
          ? L2_INFO
          : selId === 'comet'
            ? COMET_INFO
            : DIDYMOS_INFO;
      return {
        id: staticSpec.id,
        title: staticSpec.name,
        subtitle: staticSpec.subtitle,
        rows: Object.entries(staticSpec.facts),
      };
    }
    const info = getBodyLiveInfo(lastSelection.id, new Date(simTimeMs));
    if (!info) return null;
    return {
      id: info.id,
      title: info.name,
      subtitle: info.subtitle,
      rows: [...info.liveMetrics, ...info.staticFacts],
    };
  }
  if (lastSelection.type === 'spacecraft') {
    const scId = lastSelection.id;
    const sc = SPACECRAFT_CATALOG.find((s) => s.id === scId);
    if (!sc) return null;
    return {
      id: `sc:${sc.id}`,
      title: sc.name,
      subtitle: `${sc.agency} · ${sc.subtitle}`,
      rows: sc.facts,
    };
  }
  if (lastSelection.type === 'nebula') {
    const n = lastSelection.nebula;
    return {
      id: `neb:${n.id}`,
      title: n.name,
      subtitle: `${NEBULA_KIND_LABELS[n.kind]} · ${n.catalog}`,
      rows: [
        ['Entfernung', `${n.distLy.toLocaleString('de-DE')} Lichtjahre`],
        ['Durchmesser', `~${n.diameterLy.toLocaleString('de-DE')} Lj`],
        ['Sternbild', n.con],
      ],
    };
  }
  if (lastSelection.type === 'star') {
    const s = lastSelection.star;
    return {
      id: `star:${s.name}`,
      title: s.name,
      subtitle: `Sternbild ${s.con || '–'}`,
      rows: [
        ['Entfernung', `${s.distLy.toLocaleString('de-DE')} Lichtjahre`],
        ['Helligkeit', `${s.mag.toFixed(2).replace('.', ',')} mag`],
        ['Spektraltyp', s.spect || '–'],
      ],
    };
  }
  if (lastSelection.type === 'exoticStar') {
    const e = lastSelection.exoticStar;
    return {
      id: `exstar:${e.id}`,
      title: e.name,
      subtitle: e.subtitle,
      rows: [
        ['Entfernung', `${e.distLy.toLocaleString('de-DE')} Lichtjahre`],
        ...Object.entries(e.facts),
      ],
    };
  }
  if (lastSelection.type === 'deepSkySculpture') {
    const s = lastSelection.sculpture;
    return {
      id: `dsculpt:${s.id}`,
      title: s.name,
      subtitle: s.subtitle,
      rows: [
        ['Entfernung', `${s.distLy.toLocaleString('de-DE')} Lichtjahre`],
        ...Object.entries(s.facts),
      ],
    };
  }
  if (lastSelection.type === 'extremeCosmos') {
    const o = lastSelection.object;
    return {
      id: `extcos:${o.id}`,
      title: o.name,
      subtitle: o.subtitle,
      rows: [
        ['Entfernung', `${(o.distLy / 1_000_000).toFixed(1).replace('.', ',')} Mio. Lj`],
        ...Object.entries(o.facts),
      ],
    };
  }
  if (lastSelection.type === 'galactic') {
    const g = GALACTIC_LANDMARKS[lastSelection.id];
    return {
      id: `gal:${g.id}`,
      title: g.name,
      subtitle: g.subtitle,
      rows: g.facts,
    };
  }
  if (lastSelection.type === 'galaxy') {
    const g = lastSelection.galaxy;
    return {
      id: `ext:${g.id}`,
      title: g.name,
      subtitle: `${g.kindLabel} · ${g.catalog}`,
      rows: [
        ['Entfernung', `${(g.distLy / 1_000_000).toFixed(2).replace('.', ',')} Mio. Lj`],
        ['Durchmesser', `~${g.diameterLy.toLocaleString('de-DE')} Lj`],
        ...g.facts,
      ],
    };
  }
  return {
    id: 'sol',
    title: 'Sonnensystem (Sol)',
    subtitle: 'Heimat-Sternsystem',
    rows: [['Position', '0 Lj (Ursprung)']],
  };
}

const hud = new Hud({
  onSwitchDomain: (next) => requestDomainSwitch(next),
  onTogglePause: () => {
    paused = !paused;
    hud.setPauseState(paused);
  },
  onResetNow: () => {
    simTimeMs = Date.now();
    solarScene.marsShowcaseSpinOffsetRad = 0;
  },
  onOverview: () => {
    journeyCtrl.stop();
    cameraCtrl.flyToOverview();
  },
  onSpeedChange: (f) => {
    timeFactor = f;
  },
  onScaleMode: (mode: ScaleMode) => {
    const prevOuter = scaleSystem.getOuterRadius();
    scaleSystem.setMode(mode);
    hud.syncScaleUI(scaleSystem);
    cameraCtrl.onScaleModeChanged(mode, prevOuter);
  },
  onScaleSlider: (t: number) => {
    const prevBodyRadius = cameraCtrl.focusedId
      ? solarScene.bodyById.get(cameraCtrl.focusedId)?.currentRadius ?? null
      : null;
    const prevOuter = scaleSystem.getOuterRadius();
    scaleSystem.setCustomScaleT(t);
    solarScene.update(
      new Date(simTimeMs),
      timer.getElapsed(),
      0,
      timeFactor,
      scaleSystem,
      camera.position,
      cameraCtrl.focusedId
    );
    hud.syncScaleUI(scaleSystem);
    cameraCtrl.onContinuousScaleChange(prevBodyRadius, prevOuter);
  },
  onToggleOrbits: (v) => {
    orbitsVisible = v;
    solarScene.setOrbitsVisible(v);
  },
  onToggleNebulae: (v) => {
    nebulaeVisible = v;
    skyDome.setNebulaeVisible(v);
    interstellarScene.setNebulaeVisible(v);
  },
  onToggleGrid: (v) => {
    gridVisible = v;
    interstellarScene.setGridVisible(v);
  },
  onToggleLabels: (v) => {
    if (xrManager.inXr) solarScene.setVrLabelsVisible(v);
  },
  onToggleConstellations: (v) => {
    constellationsVisible = v;
    skyDome.setConstellationsVisible(v);
  },
  onToggleStars: (v) => {
    skyDome.setStarsVisible(v);
    interstellarScene.setStarsVisible(v);
  },
  onToggleGalaxy: (v) => {
    skyDome.setMilkyWayVisible(v);
    interstellarScene.setMilkyWayVisible(v);
  },
  onGalaxyBrightness: (v) => {
    skyDome.setMilkyWayBrightness(v);
    interstellarScene.setMilkyWayBrightness(v);
  },
  onMilkyWayStyle: (style) => skyDome.setMilkyWayStyle(style),
  onToggleLightPulse: (v) => {
    if (v) {
      solarScene.lightPulse.start(1.0);
    } else {
      solarScene.lightPulse.stop();
    }
  },
  onSelectBody: (id) => {
    journeyCtrl.stop();
    cameraCtrl.focusBody(id);
  },
  onSelectLunarSite: (site) => {
    journeyCtrl.stop();
    cameraCtrl.focusLunarSite(site.id);
  },
  onSelectLandmark: (id) => {
    journeyCtrl.stop();
    selectLandmark(id);
  },
  onFlyToSelection: (sel) => {
    if (!sel) return;
    journeyCtrl.stop();
    if (sel.type === 'body') {
      cameraCtrl.focusBody(sel.id);
      return;
    }
    if (sel.type === 'sol') {
      requestDomainSwitch('solar-system');
      return;
    }
    if (sel.type === 'spacecraft') {
      if (domain !== 'solar-system') {
        requestDomainSwitch('solar-system', {
          onArrived: () => cameraCtrl.flyToSpacecraftShowcase(sel.id, 5.2),
        });
      } else {
        cameraCtrl.flyToSpacecraftShowcase(sel.id, 5.2);
      }
      return;
    }
    if (sel.type === 'lunarSite') {
      cameraCtrl.focusLunarSite(sel.site.id);
      return;
    }
    if (sel.type === 'exoticStar') {
      if (domain !== 'interstellar') {
        requestDomainSwitch('interstellar', {
          onArrived: () => cameraCtrl.flyToExoticStar(sel.exoticStar.id),
        });
      } else {
        cameraCtrl.flyToExoticStar(sel.exoticStar.id);
      }
      return;
    }
    if (sel.type === 'deepSkySculpture') {
      if (domain !== 'interstellar') {
        requestDomainSwitch('interstellar', {
          onArrived: () => cameraCtrl.flyToDeepSkySculpture(sel.sculpture.id),
        });
      } else {
        cameraCtrl.flyToDeepSkySculpture(sel.sculpture.id);
      }
      return;
    }
    if (sel.type === 'extremeCosmos') {
      if (domain !== 'interstellar') {
        requestDomainSwitch('interstellar', {
          onArrived: () => cameraCtrl.flyToExtremeCosmos(sel.object.id),
        });
      } else {
        cameraCtrl.flyToExtremeCosmos(sel.object.id);
      }
      return;
    }
    if (sel.type === 'nebula') {
      if (domain !== 'interstellar') {
        requestDomainSwitch('interstellar', {
          onArrived: () => cameraCtrl.flyToNebula(sel.nebula.id),
        });
      } else {
        cameraCtrl.flyToNebula(sel.nebula.id);
      }
      return;
    }
    if (sel.type === 'galactic') {
      if (domain !== 'interstellar') {
        requestDomainSwitch('interstellar', {
          onArrived: () => cameraCtrl.flyToGalactic(sel.id),
        });
      } else {
        cameraCtrl.flyToGalactic(sel.id);
      }
      return;
    }
    if (sel.type === 'galaxy') {
      if (domain !== 'interstellar') {
        requestDomainSwitch('interstellar', {
          onArrived: () => cameraCtrl.flyToNeighborGalaxy(sel.galaxy.id),
        });
      } else {
        cameraCtrl.flyToNeighborGalaxy(sel.galaxy.id);
      }
      return;
    }
    if (sel.type === 'star') {
      if (domain !== 'interstellar') {
        requestDomainSwitch('interstellar', {
          onArrived: () => cameraCtrl.flyToStar(sel.star),
        });
      } else {
        cameraCtrl.flyToStar(sel.star);
      }
    }
  },
  onFlyToSol: () => {
    journeyCtrl.stop();
    cameraCtrl.flyToSol();
  },
  onInterstellarOverview: () => {
    journeyCtrl.stop();
    cameraCtrl.flyToInterstellarOverview();
  },
  onGalaxyOverview: () => {
    journeyCtrl.stop();
    cameraCtrl.flyToGalactic('milky-way');
  },
  onLocalGroupOverview: () => {
    journeyCtrl.stop();
    cameraCtrl.flyToGalactic('local-group');
  },
  onCosmosOverview: () => {
    journeyCtrl.stop();
    cameraCtrl.flyToGalactic('cosmos-all');
  },
  onLaniakeaOverview: () => {
    journeyCtrl.stop();
    cameraCtrl.flyToGalactic('laniakea');
  },
  onCosmicWebOverview: () => {
    journeyCtrl.stop();
    cameraCtrl.flyToGalactic('cosmic-web');
  },
  onUniverseCmbOverview: () => {
    journeyCtrl.stop();
    cameraCtrl.flyToGalactic('observable-universe');
  },
  onClearInfo: () => {
    cameraCtrl.selectedStar = null;
    cameraCtrl.selectedNebula = null;
    lastSelection = null;
    hud.setSelection(null, new Date(simTimeMs));
  },
  onToggleSound: () => soundscape.toggle(),
  onStartVr: () => void xrManager.startSession('immersive-vr'),
  onStartMr: () => void xrManager.startSession('immersive-ar'),
  onEnterEarthOrbit: () => {
    journeyCtrl.stop();
    cameraCtrl.enterEarthOrbit();
  },
  onExitEarthOrbit: () => cameraCtrl.exitEarthOrbit(true),
  onIssOverridesChange: (patch) => {
    cameraCtrl.setIssOverrides(patch);
    hud.updateIssTelemetry(
      solarScene.latestIssState,
      solarScene.issElements.source,
      cameraCtrl.issOverrides,
      cameraCtrl.autoSunlitShifted
    );
  },
  onIssResetLive: () => {
    cameraCtrl.resetIssToLive();
    hud.syncIssOverrides(cameraCtrl.issOverrides, solarScene.latestIssState);
  },
  onIssJumpSunlit: () => {
    cameraCtrl.jumpToIssSunlit();
    hud.syncIssOverrides(cameraCtrl.issOverrides, solarScene.latestIssState);
  },
  onJourneyTogglePlay: () => journeyCtrl.togglePlayPause(),
  onJourneyStop: () => journeyCtrl.stop(),
  onJourneyPrev: () => journeyCtrl.prev(),
  onJourneyNext: () => journeyCtrl.next(),
  onJourneyReverse: () => journeyCtrl.startReverse(),
  onJourneySelectStage: (idx) => journeyCtrl.flySingleStage(idx),
  onSetJourneyPreset: (preset) => journeyCtrl.setPreset(preset),
  onToggleCinema: () => toggleCinemaMode(),
  onToggleCanopy: () => spaceshipCanopy.toggle(),
  onCycleQuality: () => cycleQualityPreset(),
  onLandGeltingDike: () => {
    journeyCtrl.stop();
    const hoppingFromEarthSite =
      cameraCtrl.groundMode === 'standing' && cameraCtrl.isEarthGroundSite(cameraCtrl.groundSite);
    shiftToGeltingDaySky(hoppingFromEarthSite ? 17 : 4.5);
    cameraCtrl.landOnGeltingDike(31.0);
  },
  onLaunchFromDike: () => {
    journeyCtrl.stop();
    cameraCtrl.launchFromGeltingDikeToOrbit(26.0);
  },
  onDikeDayMode: () => {
    shiftToGeltingDaySky();
  },
  onDikeSunsetMode: shiftToGeltingSunset,
  onDikeWeather: (mode) => geltingDikeScene.forecast.select(mode),
  onDikeNightMode: () => {
    shiftToGeltingNightSky();
  },
  onDikeLiveMode: () => {
    smoothSimTimeTransition = null;
    dikeNightBaseMs = null;
    simTimeMs = Date.now();
    dikeSkyMode = 'live';
  },
  onDikeSelectSpot: (spot) => {
    cameraCtrl.setGeltingStandSpot(spot);
  },
  onToggleDikeDrone: () => cameraCtrl.toggleGeltingDroneMode(),
  onDikeTimeOffsetHours: (offsetHours) => {
    smoothSimTimeTransition = null;
    if (dikeNightBaseMs === null) {
      dikeNightBaseMs = computeTonightNightDate(new Date(simTimeMs)).getTime();
    }
    simTimeMs = dikeNightBaseMs + offsetHours * 3_600_000;
    dikeSkyMode = 'night';
  },
  onToggleDikeAurora: () => {
    const next = !geltingDikeScene.isAuroraEnabled();
    geltingDikeScene.setAuroraEnabled(next);
    return next;
  },
  onUploadDikePano: (objUrl) => {
    geltingDikeScene.setCustomPanorama(objUrl);
    geltingDikeScene.setPanoramaEnabled(true);
  },
  onDikePanoYawChange: (deg) => {
    geltingDikeScene.setPanoramaYawOffset(deg);
  },
  onCycleDikeMapStyle: () => {
    const order = ['hybrid', 'satellite', 'osm'] as const;
    const labels: Record<(typeof order)[number], string> = {
      hybrid: '🗺️ Karte: Hybrid',
      satellite: '🛰️ Karte: Satellit',
      osm: '🗺️ Karte: OSM',
    };
    const cur = solarScene.getEarthMapStyle();
    const next = order[(order.indexOf(cur) + 1) % order.length];
    solarScene.setEarthMapStyle(next);
    solarScene.prewarmEarthLocation(GELTING_DIKE_LOCATION.latDeg, GELTING_DIKE_LOCATION.lonDeg);
    return labels[next];
  },
  onLandMarsRover: () => {
    journeyCtrl.stop();
    cameraCtrl.landOnMarsRover(8.5);
  },
  onLandMoonSite: (siteId) => {
    journeyCtrl.stop();
    moonSurfaceScene.setSite(siteId);
    cameraCtrl.landOnMoonSite(siteId, 7.5);
  },
  onLaunchFromMoon: () => {
    journeyCtrl.stop();
    cameraCtrl.launchFromMoonToOrbit(5.5);
  },
  onSelectMoonSurfaceSite: (siteId) => {
    journeyCtrl.stop();
    moonSurfaceScene.setSite(siteId);
    cameraCtrl.setMoonSurfaceSite(siteId);
  },
  onLandDustups: () => {
    journeyCtrl.stop();
    const hoppingFromEarthSite =
      cameraCtrl.groundMode === 'standing' && cameraCtrl.isEarthGroundSite(cameraCtrl.groundSite);
    const targetMs = nearestDayTime(computeSiteDayDate(new Date(simTimeMs), DUSTUPS_TEXAS_LOCATION));
    smoothSimTimeTransition = {
      startMs: simTimeMs,
      targetMs,
      elapsed: 0,
      duration: hoppingFromEarthSite ? 17 : 2.5,
    };
    cameraCtrl.landOnEarthSite('dustups', 21.0);
  },
  onIrhoudTime: active => {
    irhoudScene.setPrehistoric(active);
    cameraCtrl.lookAcrossIrhoud(!active, active);
  },
  onIrhoudView: face => {
    if (!irhoudScene.isPrehistoric) inspectFind(-1);
    cameraCtrl.lookAcrossIrhoud(face, irhoudScene.isPrehistoric);
  },
  onIrhoudFind: inspectFind,
  onLandIrhoud: () => {
    journeyCtrl.stop();
    const hoppingFromEarthSite =
      cameraCtrl.groundMode === 'standing' && cameraCtrl.isEarthGroundSite(cameraCtrl.groundSite);
    const targetMs = nearestDayTime(computeSiteDayDate(new Date(simTimeMs), JEBEL_IRHOUD_LOCATION));
    smoothSimTimeTransition = {
      startMs: simTimeMs,
      targetMs,
      elapsed: 0,
      duration: hoppingFromEarthSite ? 17 : 2.5,
    };
    cameraCtrl.landOnEarthSite('irhoud', 21.0);
  },
  onLaunchFromEarthSite: (site) => {
    journeyCtrl.stop();
    cameraCtrl.launchFromEarthSiteToOrbit(site, 14.0);
  },
  onEarthSiteDayMode: (site) => {
    const loc = site === 'dustups' ? DUSTUPS_TEXAS_LOCATION : JEBEL_IRHOUD_LOCATION;
    smoothSimTimeTransition = {
      startMs: simTimeMs,
      targetMs: computeSiteDayDate(new Date(simTimeMs), loc).getTime(),
      elapsed: 0,
      duration: 1.4,
    };
  },
  onEarthSiteSunsetMode: (site) => {
    const loc = site === 'dustups' ? DUSTUPS_TEXAS_LOCATION : JEBEL_IRHOUD_LOCATION;
    smoothSimTimeTransition = {
      startMs: simTimeMs,
      targetMs: computeSiteSunsetDate(new Date(simTimeMs), loc).getTime(),
      elapsed: 0,
      duration: 1.4,
    };
  },
  onEarthSiteNightMode: (site) => {
    const loc = site === 'dustups' ? DUSTUPS_TEXAS_LOCATION : JEBEL_IRHOUD_LOCATION;
    smoothSimTimeTransition = {
      startMs: simTimeMs,
      targetMs: computeSiteNightDate(new Date(simTimeMs), loc).getTime(),
      elapsed: 0,
      duration: 1.4,
    };
  },
  onEarthSiteLiveMode: () => {
    smoothSimTimeTransition = null;
    simTimeMs = Date.now();
  },
  onLaunchFromMars: () => {
    journeyCtrl.stop();
    cameraCtrl.launchFromMarsToOrbit(6.5);
  },
  onMarsDayMode: () => {
    marsSurfaceScene.setSunsetMode(false);
    cameraCtrl.panGroundView(8, 6);
  },
  onMarsSunsetMode: () => {
    marsSurfaceScene.setSunsetMode(true);
    cameraCtrl.panGroundView(298, 10);
  },
});

const dramaticMwExitDir = new THREE.Vector3(0.8, 0.24, 0.55)
  .normalize()
  .applyMatrix4(getGalacticToSceneMatrix());

const journeyCtrl: CosmicJourneyController = new CosmicJourneyController({
  flyToStage: (stage: JourneyStage, _fromStage: JourneyStage | null, cinematic: boolean) => {
    if (xrManager.inXr) {
      if (stage.id === 'solar-system') interstellarScene.ensureInitialized();
      xrManager.flyToJourneyStage(stage);
      return;
    }
    const durScale = cinematic ? 2.8 : 1.5;
    if (stage.domain === 'solar-system') {
      if (stage.solarMode === 'gelting-dike-land') {
        shiftToGeltingDaySky(4.5);
        cameraCtrl.landOnGeltingDike(cinematic ? stage.flightDurationSec : 18.5);
        return;
      }
      if (stage.solarMode === 'earth-orbit-align') {
        cameraCtrl.flyEarthFullOrbitToMoonAlign(cinematic ? stage.flightDurationSec : 12.0);
        return;
      }
      if (stage.solarMode === 'earth-launch-to-moon') {
        cameraCtrl.flyEarthLaunchToMoon(cinematic ? stage.flightDurationSec : 6.0);
        return;
      }
      if (stage.solarMode === 'l2-observatories') {
        if (domain !== 'solar-system') {
          cameraCtrl.transitionToSolarSystem({ trigger: 'button', instant: true });
        }
        cameraCtrl.flyToL2Showcase(cinematic ? stage.flightDurationSec : 5.8);
        return;
      }
      if (stage.solarMode === 'mars-rovers') {
        cameraCtrl.flyToMarsRoverShowcase(cinematic ? stage.flightDurationSec : 5.8);
        return;
      }
      if (stage.solarMode === 'mars-land') {
        marsSurfaceScene.setSunsetMode(false);
        cameraCtrl.landOnMarsRover(cinematic ? stage.flightDurationSec : 6.5);
        return;
      }
      if (stage.exoticSolarId) {
        if (domain !== 'solar-system') {
          cameraCtrl.transitionToSolarSystem({ trigger: 'button', instant: true });
        }
        cameraCtrl.focusBody(`exotic:${stage.exoticSolarId}`);
        return;
      }
      if (stage.solarMode === 'didymos-flyby') {
        cameraCtrl.flyToDidymosShowcase(cinematic ? stage.flightDurationSec : 6.5);
        return;
      }
      if (stage.id === 'solar-system') {
        interstellarScene.ensureInitialized();
      }
      if (
        stage.solarMode === 'planet-flyby' &&
        (stage.solarBodyId === 'jupiter' ||
          stage.solarBodyId === 'saturn' ||
          stage.solarBodyId === 'uranus' ||
          stage.solarBodyId === 'neptune')
      ) {
        cameraCtrl.flyToSolarPlanetShowcase(
          stage.solarBodyId,
          cinematic ? stage.flightDurationSec : 5.2
        );
        return;
      }
      if (domain !== 'solar-system') {
        cameraCtrl.transitionToSolarSystem({ trigger: 'button', durationScale: durScale });
      } else {
        cameraCtrl.flyToSolarJourneyView(cinematic ? stage.flightDurationSec : 3.2);
      }
      return;
    }

    if (stage.exoticStarId) {
      const targetDur = cinematic ? stage.flightDurationSec : 3.2;
      if (domain !== 'interstellar') {
        cameraCtrl.transitionToInterstellar({
          trigger: 'to-target',
          durationScale: cinematic ? 2.2 : 1.35,
          preferredDir: dramaticMwExitDir,
          onArrived: () => cameraCtrl.flyToExoticStar(stage.exoticStarId!, targetDur),
        });
      } else {
        cameraCtrl.flyToExoticStar(stage.exoticStarId, targetDur);
      }
    } else if (stage.deepSkySculptureId) {
      const targetDur = cinematic ? stage.flightDurationSec : 3.4;
      if (domain !== 'interstellar') {
        cameraCtrl.transitionToInterstellar({
          trigger: 'to-target',
          durationScale: cinematic ? 2.2 : 1.35,
          preferredDir: dramaticMwExitDir,
          onArrived: () => cameraCtrl.flyToDeepSkySculpture(stage.deepSkySculptureId!, targetDur),
        });
      } else {
        cameraCtrl.flyToDeepSkySculpture(stage.deepSkySculptureId, targetDur);
      }
    } else if (stage.extremeCosmosId) {
      const targetDur = cinematic ? stage.flightDurationSec : 3.6;
      if (domain !== 'interstellar') {
        cameraCtrl.transitionToInterstellar({
          trigger: 'to-target',
          durationScale: cinematic ? 2.2 : 1.35,
          preferredDir: dramaticMwExitDir,
          onArrived: () => cameraCtrl.flyToExtremeCosmos(stage.extremeCosmosId!, targetDur),
        });
      } else {
        cameraCtrl.flyToExtremeCosmos(stage.extremeCosmosId, targetDur);
      }
    } else if (stage.galacticId) {
      const targetDur = cinematic
        ? stage.flightDurationSec
        : Math.min(6.4, stage.flightDurationSec * 0.62);
      if (domain !== 'interstellar') {
        cameraCtrl.transitionToInterstellar({
          trigger: 'to-target',
          durationScale: cinematic ? 2.2 : 1.35,
          preferredDir: dramaticMwExitDir,
          onArrived: () => cameraCtrl.flyToGalactic(stage.galacticId!, targetDur),
        });
      } else {
        cameraCtrl.flyToGalactic(stage.galacticId, targetDur);
      }
    } else {
      if (domain !== 'interstellar') {
        cameraCtrl.transitionToInterstellar({
          trigger: 'button',
          durationScale: cinematic ? 3.1 : 1.75,
          arriveRadius: 1_450,
          preferredDir: dramaticMwExitDir,
        });
      } else {
        cameraCtrl.flyToNebulaCorridor(cinematic ? stage.flightDurationSec : 3.4);
      }
    }
  },
  prewarmStage: (stage: JourneyStage) => {
    if (stage.id === 'gelting-dike' || stage.id === 'earth-orbit') {
      solarScene.prewarmEarthLocation(GELTING_DIKE_LOCATION.latDeg, GELTING_DIKE_LOCATION.lonDeg);
      solarScene.prewarmSpacecraft(['iss', 'hubble']);
    } else if (stage.id === 'l2-observatories') {
      solarScene.prewarmSpacecraft(['jwst', 'roman', 'euclid', 'gaia', 'soho']);
    } else if (stage.id === 'mars-rovers' || stage.id === 'didymos-flyby') {
      marsSurfaceScene.ensureInitialized();
      solarScene.prewarmSpacecraft(['hera']);
    } else if (stage.id === 'jupiter-flyby' || stage.id === 'saturn-flyby') {
      solarScene.prewarmSpacecraft(['juno', 'europa-clipper']);
    } else if (stage.id === 'neptune-flyby' || stage.id === 'solar-system') {
      solarScene.prewarmSpacecraft(['new-horizons', 'voyager-1', 'voyager-2']);
      interstellarScene.ensureInitialized();
    } else if (stage.id === 'nebula-corridor') {
      interstellarScene.prewarmHeroTextures('nebulae');
    } else if (stage.id === 'milky-way' || stage.id === 'local-group') {
      interstellarScene.prewarmHeroTextures('galactic');
    } else if (
      stage.id === 'galaxy-neighbors' ||
      stage.id === 'deep-field' ||
      stage.id === 'laniakea' ||
      stage.id === 'cosmic-web' ||
      stage.id === 'observable-universe'
    ) {
      interstellarScene.prewarmHeroTextures('deepfield');
    }
  },
  pauseCameraMotion: () => {
    if (xrManager.inXr) xrManager.pauseJourneyMotion();
    else cameraCtrl.pauseJourneyMotion();
  },
  isCameraMoving: () => (xrManager.inXr ? xrManager.isJourneyMoving : cameraCtrl.isMoving),
  applyOrbitDrift: (dt, radPerSec, stage, dwellProgress) => {
    if (xrManager.inXr) return;
    cameraCtrl.applyGentleOrbitDrift(dt, radPerSec, stage?.dwellMotion ?? 'orbit', dwellProgress ?? 0);
  },
  onStateChange: (snap) => hud.updateJourneyUI(snap, journeyCtrl.activeStageIndex),
});

function inspectFind(index: number): void {
  const finds = irhoudScene.finds;
  if (!finds || irhoudScene.isPrehistoric) return;
  if (index < 0) finds.release();
  else finds.take(index, camera, true);
  hud.showIrhoudFind(index);
}

function canInspectFinds(): boolean {
  return !xrManager.inXr && cameraCtrl.groundMode === 'standing' && cameraCtrl.groundSite === 'irhoud'
    && !cameraCtrl.isGeltingDroneActive() && !irhoudScene.isPrehistoric;
}

const findRay = new THREE.Raycaster();
const findPointer = new THREE.Vector2();
let turningFind: number | null = null;
renderer.domElement.addEventListener('pointerdown', e => {
  if (!canInspectFinds() || e.button !== 0 || !irhoudScene.finds) return;
  if (irhoudScene.finds.selection < 0) {
    const rect = renderer.domElement.getBoundingClientRect();
    findPointer.set(2 * (e.clientX - rect.left) / rect.width - 1, 1 - 2 * (e.clientY - rect.top) / rect.height);
    findRay.setFromCamera(findPointer, camera);
    const index = irhoudScene.finds.pick(findRay.ray);
    if (index < 0) return;
    inspectFind(index);
  }
  e.stopImmediatePropagation();
  renderer.domElement.setPointerCapture(e.pointerId);
  turningFind = e.pointerId;
  findPointer.set(e.clientX, e.clientY);
}, true);
renderer.domElement.addEventListener('pointermove', e => {
  if (turningFind !== e.pointerId) return;
  irhoudScene.finds?.rotate(e.clientX - findPointer.x, e.clientY - findPointer.y);
  findPointer.set(e.clientX, e.clientY);
});
renderer.domElement.addEventListener('lostpointercapture', () => { turningFind = null; });

cameraCtrl.setUserInteractCallback(() => journeyCtrl.pauseOnUserInteraction());

cameraCtrl.setCallbacks(
  (sel) => {
    lastSelection = sel;
    hud.setSelection(sel, new Date(simTimeMs));
  },
  (next) => commitDomainSwap(next),
  (active) => hud.setEarthOrbitState(active),
  (overrides) => hud.syncIssOverrides(overrides, solarScene.latestIssState),
  () => {
    scaleSystem.setMode('overview');
    hud.syncScaleUI(scaleSystem);
  },
  (mode, site) => {
    if (mode !== 'standing' || site !== 'irhoud' || cameraCtrl.isGeltingDroneActive()) {
      irhoudScene.finds?.release();
      if (site === 'irhoud' && !irhoudScene.isPrehistoric) hud.showIrhoudFind(-1);
    }
    hud.setGroundState(mode, site);
    if (site === 'irhoud' && mode === 'standing') hud.syncIrhoudTime(irhoudScene.isPrehistoric);
  }
);

const XR_TIME_PRESETS: Array<{ factor: number; label: string }> = [
  { factor: 1, label: '1× Echt' },
  { factor: 3600, label: '1 Std/s' },
  { factor: 86400, label: '1 Tag/s' },
  { factor: 2_592_000, label: '1 Mon/s' },
];

function getTimeFactorLabel(f: number): string {
  const exact = XR_TIME_PRESETS.find((p) => Math.abs(p.factor - f) < 0.5);
  if (exact) return exact.label;
  if (f < 90) return `${Math.round(f)}×`;
  if (f < 5400) return `${Math.round(f / 60)} Min/s`;
  if (f < 129_600) return `${(f / 3600).toFixed(0)} Std/s`;
  if (f < 3_944_700) return `${(f / 86_400).toFixed(0)} Tag/s`;
  return `${(f / 2_629_800).toFixed(0)} Mon/s`;
}

function cycleTimeFactor(): void {
  const curIdx = XR_TIME_PRESETS.findIndex((p) => p.factor >= timeFactor * 0.99);
  const next = XR_TIME_PRESETS[(curIdx + 1) % XR_TIME_PRESETS.length];
  timeFactor = next.factor;
  if (paused) {
    paused = false;
    hud.setPauseState(false);
  }
}

const xrManager: XRManager = new XRManager(
  renderer,
  scene,
  camera,
  solarScene,
  interstellarScene,
  skyDome,
  scaleSystem,
  {
    onSwitchDomain: (next) => requestDomainSwitch(next, { instant: true }),
    onScaleMode: (mode) => {
      scaleSystem.setMode(mode);
      hud.syncScaleUI(scaleSystem);
    },
    onToggleOrbits: () => {
      orbitsVisible = !orbitsVisible;
      solarScene.setOrbitsVisible(orbitsVisible);
    },
    onToggleConstellations: () => {
      constellationsVisible = !constellationsVisible;
      skyDome.setConstellationsVisible(constellationsVisible);
    },
    onToggleNebulae: () => {
      nebulaeVisible = !nebulaeVisible;
      skyDome.setNebulaeVisible(nebulaeVisible);
      interstellarScene.setNebulaeVisible(nebulaeVisible);
    },
    onToggleGrid: () => {
      gridVisible = !gridVisible;
      interstellarScene.setGridVisible(gridVisible);
    },
    onTogglePause: () => {
      paused = !paused;
      hud.setPauseState(paused);
    },
    onToggleLightPulse: () => {
      if (solarScene.lightPulse.active) solarScene.lightPulse.stop();
      else solarScene.lightPulse.start(1.0);
    },
    onToggleCanopy: () => {
      const active = spaceshipCanopy.toggle();
      hud.setCanopyActive(active);
      return active;
    },
    onRecenterCanopy: () => {
      xrManager.getHeadLocalPose(tmpHeadPos, tmpHeadQuat);
      spaceshipCanopy.recenterSeat(tmpHeadPos, tmpHeadQuat);
    },
    onToggleDikeAurora: () => {
      const next = !geltingDikeScene.isAuroraEnabled();
      geltingDikeScene.setAuroraEnabled(next);
      return next;
    },
    onDikeDayMode: () => {
      shiftToGeltingDaySky();
    },
    onDikeSunsetMode: shiftToGeltingSunset,
    onCycleDikeWeather: () => {
      const forecast = geltingDikeScene.forecast;
      forecast.select(weatherModes[(weatherModes.indexOf(forecast.mode) + 1) % weatherModes.length]);
    },
    onDikeNightMode: () => {
      shiftToGeltingNightSky();
    },
    onDikeLiveMode: () => {
      smoothSimTimeTransition = null;
      dikeNightBaseMs = null;
      simTimeMs = Date.now();
      dikeSkyMode = 'live';
    },
    onSetMarsSunset: (sunset) => {
      marsSurfaceScene.setSunsetMode(sunset);
    },
    onCycleTimeFactor: () => {
      cycleTimeFactor();
    },
    onJourneyTogglePlay: () => {
      journeyCtrl.togglePlayPause();
    },
    onJourneyPrev: () => {
      journeyCtrl.prev();
    },
    onJourneyNext: () => {
      journeyCtrl.next();
    },
    onJourneyReverse: () => {
      journeyCtrl.startReverse();
    },
    onJourneySelectStage: (idx) => {
      journeyCtrl.flySingleStage(idx);
    },
    onToggleJourneyPreset: () => {
      journeyCtrl.setPreset(journeyCtrl.preset === 'extended' ? 'compact' : 'extended');
    },
    onGroundSiteChange: (site) => {
      irhoudScene.finds?.release();
      xrGroundSite = site === 'moon' ? 'none' : site;
      if (site === 'gelting') {
        shiftToGeltingDaySky();
      } else if (site === 'mars') {
        marsSurfaceScene.setSunsetMode(false);
      } else if (site === 'irhoud' || site === 'dustups') {
        const landmark = site === 'irhoud' ? irhoudScene : dustupsScene;
        landmark.ensureInitialized();
        smoothSimTimeTransition = null;
        simTimeMs = computeSiteDayDate(new Date(simTimeMs), landmark.location).getTime();
      }
    },
    onIrhoudTime: () => irhoudScene.setPrehistoric(!irhoudScene.isPrehistoric),
    onFindGrab: (ray, source) => {
      const finds = irhoudScene.finds;
      if (!finds || irhoudScene.isPrehistoric || finds.selection >= 0) return;
      const index = finds.pick(ray);
      if (index >= 0) finds.take(index, source, false);
    },
    onFindRelease: source => irhoudScene.finds?.release(source),
    onSelect: (sel) => {
      lastSelection = sel;
      if (sel?.type === 'body') {
        cameraCtrl.focusedId = sel.id;
      } else if (sel?.type === 'spacecraft') {
        cameraCtrl.focusedId = `sc:${sel.id}`;
      }
      hud.setSelection(sel, new Date(simTimeMs));
    },
    getPanelState: () => {
      const snap = journeyCtrl.getSnapshot();
      return {
        domain,
        scaleMode: scaleSystem.mode,
        orbits: orbitsVisible,
        constellations: constellationsVisible,
        nebulae: nebulaeVisible,
        grid: gridVisible,
        paused,
        lightPulse: solarScene.lightPulse.active,
        journeyRunning: snap.running,
        journeyPaused: snap.phase === 'paused',
        journeyDirection: snap.direction,
        journeyPreset: snap.preset,
        journeyStageCount: snap.stageCount,
        journeyStageIndex: snap.stageIndex,
        journeyLabel: `${snap.stage.shortLabel}`,
        dikeAurora: geltingDikeScene.isAuroraEnabled(),
        dikeWeather: geltingDikeScene.forecast.label,
        dikeSkyMode,
        marsSunset: marsSurfaceScene.isSunsetMode(),
        prehistoric: irhoudScene.isPrehistoric,
        timeFactorLabel: getTimeFactorLabel(timeFactor),
        canopyEnabled: spaceshipCanopy.isEnabled(),
        info: buildXrInfoSummary(),
      };
    },
    onSessionStateChange: (inXr) => {
      if (inXr && cameraCtrl.earthOrbitActive) {
        cameraCtrl.exitEarthOrbit(false);
      }
      if (!inXr) xrGroundSite = 'none';
      hud.setInXr(inXr);
      if (!inXr) {
        hud.syncControlsFromState({
          domain,
          scaleSystem,
          orbits: orbitsVisible,
          nebulae: nebulaeVisible,
          grid: gridVisible,
          constellations: constellationsVisible,
          paused,
          lightPulse: solarScene.lightPulse.active,
        });
        cameraCtrl.flyToOverview();
      }
    },
  }
);

void xrManager.checkSupport().then((sup) => hud.setXrSupport(sup));

function updateQualityBadge(): void {
  const label =
    qualityPreset === 'auto'
      ? '⚡ Auto'
      : qualityPreset === 'high'
        ? '✨ Hoch'
        : '🥽 Quest';
  const fpsSuffix = currentFps > 0 ? ` · ${currentFps} FPS` : '';
  hud.setQualityBadge(`${label}${fpsSuffix}`);
}

function applyQualityPreset(): void {
  const pr = getTargetPixelRatio();
  renderer.setPixelRatio(pr);
  if (qualityPreset !== 'high') {
    disposeComposer();
  }
  updateQualityBadge();
}

function cycleQualityPreset(): void {
  qualityPreset = qualityPreset === 'auto' ? 'high' : qualityPreset === 'high' ? 'quest' : 'auto';
  applyQualityPreset();
}

function toggleCinemaMode(): void {
  cinemaMode = !cinemaMode;
  hud.setCinemaMode(cinemaMode);
}

applyQualityPreset();

// Keyboard shortcuts
window.addEventListener('keydown', (e) => {
  if (e.target instanceof HTMLInputElement) return;
  if (e.code === 'Escape' && e.repeat) return;
  if (e.code === 'Escape' && canInspectFinds() && (irhoudScene.finds?.selection ?? -1) >= 0) {
    e.preventDefault();
    inspectFind(-1);
    return;
  }
  if (e.code === 'KeyH') {
    e.preventDefault();
    toggleCinemaMode();
  } else if (e.code === 'KeyC') {
    e.preventDefault();
    hud.setCanopyActive(spaceshipCanopy.toggle());
  } else if (e.code === 'KeyP' && journeyCtrl.phase !== 'idle') {
    e.preventDefault();
    journeyCtrl.togglePlayPause();
  } else if (
    e.code === 'Space' &&
    (journeyCtrl.phase === 'flying' ||
      journeyCtrl.phase === 'dwelling' ||
      journeyCtrl.phase === 'paused')
  ) {
    e.preventDefault();
    journeyCtrl.togglePlayPause();
  } else if (e.code === 'Space' && domain === 'solar-system') {
    e.preventDefault();
    paused = !paused;
    hud.setPauseState(paused);
  } else if (e.code === 'ArrowRight') {
    e.preventDefault();
    cameraCtrl.tourStep(1);
  } else if (e.code === 'ArrowLeft') {
    e.preventDefault();
    cameraCtrl.tourStep(-1);
  } else if (e.code === 'Escape') {
    if (cameraCtrl.groundMode === 'standing' || cameraCtrl.groundMode === 'landing') {
      if (cameraCtrl.groundSite === 'mars') cameraCtrl.launchFromMarsToOrbit(6.5);
      else if (cameraCtrl.groundSite === 'moon') cameraCtrl.launchFromMoonToOrbit(5.5);
      else if (cameraCtrl.groundSite === 'dustups' || cameraCtrl.groundSite === 'irhoud') {
        cameraCtrl.launchFromEarthSiteToOrbit(cameraCtrl.groundSite, 14.0);
      } else cameraCtrl.launchFromGeltingDikeToOrbit(26.0);
    } else if (cameraCtrl.earthOrbitActive) {
      cameraCtrl.exitEarthOrbit(true);
    } else {
      cameraCtrl.flyToOverview();
    }
  } else if (
    e.code === 'KeyF' &&
    cameraCtrl.groundMode === 'standing' &&
    (cameraCtrl.groundSite === 'gelting' ||
      cameraCtrl.groundSite === 'dustups' ||
      cameraCtrl.groundSite === 'irhoud')
  ) {
    e.preventDefault();
    cameraCtrl.toggleGeltingDroneMode();
  } else if (e.code === 'KeyR') {
    cameraCtrl.flyToOverview();
  } else if (domain === 'solar-system' && ['1', '2', '3', '4'].includes(e.key)) {
    const map: Record<string, ScaleMode> = {
      '1': 'overview',
      '2': 'true-distances',
      '3': 'true-1to1',
      '4': 'lineup',
    };
    const m = map[e.key];
    const prev = scaleSystem.getOuterRadius();
    scaleSystem.setMode(m);
    hud.syncScaleUI(scaleSystem);
    cameraCtrl.onScaleModeChanged(m, prev);
  }
});

window.addEventListener('resize', () => {
  if (xrManager.inXr) return;
  const pr = getTargetPixelRatio();
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.setPixelRatio(pr);
});

const timer = new THREE.Timer();
const camWorldPos = new THREE.Vector3();
const tmpCamForward = new THREE.Vector3();
const camGalPos = new THREE.Vector3();
const skyParallaxGal = new THREE.Vector3();
const drawBufSize = new THREE.Vector2();
const tmpSunFromMars = new THREE.Vector3();
const tmpSunFromMoon = new THREE.Vector3();
const tmpEarthFromMoon = new THREE.Vector3();
const handoffVeilEl = document.getElementById('handoffVeil') as HTMLElement | null;
let uiTimer = 0;
let shadowTimer = 0;
let wasShadowGround = false;
let fpsFrames = 0;
let fpsAccum = 0;
let loaderHidden = false;
let startupReady = false;
let settledFramesAfterReady = 0;

function hideLoader() {
  if (loaderHidden) return;
  loaderHidden = true;
  document.body.classList.remove('app-loading');
  const loader = document.getElementById('loader');
  if (!loader) return;
  loader.classList.add('hidden-fade');
  setTimeout(() => loader.remove(), 600);
}

solarScene.update(new Date(simTimeMs), 0, 0, timeFactor, scaleSystem, camera.position, null);
hud.syncScaleUI(scaleSystem);

async function initStartupOrbit() {
  const statusEl = document.getElementById('loaderStatus');
  if (statusEl) statusEl.textContent = 'Lade Erde, Wolken & Raumstation ISS …';
  const prewarmP = solarScene.prewarmSpacecraft(['iss', 'hubble']);
  await Promise.race([
    Promise.all([solarScene.liveIssReady, prewarmP, solarScene.whenEarthTexturesReady()]),
    new Promise<void>((resolve) => window.setTimeout(resolve, 4500)),
  ]);
  // Freeze orbital TLE at startup so late network responses cannot flip the ISS mid-hover
  solarScene.lockStartupIssOrbit();
  if (statusEl) statusEl.textContent = 'Positioniere Erdumlaufbahn …';
  cameraCtrl.enterEarthOrbit({
    instant: true,
    silentHud: true,
    speedMultiplier: 1,
  });
  const startupForward = new THREE.Vector3();
  camera.getWorldDirection(startupForward);
  solarScene.update(
    new Date(simTimeMs),
    0,
    0,
    timeFactor,
    scaleSystem,
    camera.position,
    cameraCtrl.focusedId,
    false,
    undefined,
    startupForward
  );
  startupReady = true;
}

void initStartupOrbit();

const backendRef = renderer.backend as { isWebGPUBackend?: boolean; trackTimestamp?: boolean };
const isWebGPUBackend = Boolean(backendRef?.isWebGPUBackend);
let resolvingTs = false;
let lastGpuMs = 0;
let smoothGpuMs = 0;
let lastCpuMs = 0;
let smoothCpuMs = 0;

(window as unknown as Record<string, unknown>).__perfDiag = () => ({
  calls: renderer.info.render.drawCalls ?? renderer.info.render.calls,
  triangles: renderer.info.render.triangles,
  points: renderer.info.render.points,
  lines: renderer.info.render.lines,
  geometries: renderer.info.memory.geometries,
  textures: renderer.info.memory.textures,
  programs: renderer.info.memory.programs,
  fps: currentFps,
  pixelRatio: renderer.getPixelRatio(),
  qualityPreset,
  domain,
  groundMode: cameraCtrl.groundMode,
  gpuMs: +smoothGpuMs.toFixed(2),
  lastGpuMs: +lastGpuMs.toFixed(2),
  cpuMs: +smoothCpuMs.toFixed(2),
  timerExt: Boolean(backendRef?.trackTimestamp),
  backend: isWebGPUBackend ? 'webgpu' : 'webgl2',
  reversedDepth: renderer.reversedDepthBuffer,
  computeActive: solarScene.asteroidBelt.isComputeActive,
  computeCalls: renderer.info.compute.frameCalls ?? renderer.info.compute.calls,
});

renderer.setAnimationLoop(() => {
  const frameCpuT0 = performance.now();
  timer.update();
  const dt = Math.min(timer.getDelta(), 0.1);
  const elapsed = timer.getElapsed();

  if (smoothSimTimeTransition) {
    smoothSimTimeTransition.elapsed += cameraCtrl.groundMode === 'launching' ? Math.min(dt, 1 / 30) : dt;
    const rawT = Math.min(1, smoothSimTimeTransition.elapsed / smoothSimTimeTransition.duration);
    const s = rawT * rawT * (3 - 2 * rawT);
    simTimeMs =
      smoothSimTimeTransition.startMs +
      (smoothSimTimeTransition.targetMs - smoothSimTimeTransition.startMs) * s;
    if (rawT >= 1) {
      simTimeMs = smoothSimTimeTransition.targetMs;
      smoothSimTimeTransition = null;
    }
  } else if (!paused) {
    simTimeMs += dt * timeFactor * 1000;
  }

  scaleSystem.step(dt);

  const simDate = new Date(simTimeMs);
  camera.getWorldPosition(camWorldPos);
  const camForwardDir = tmpCamForward;
  camera.getWorldDirection(camForwardDir);

  const standingOnGround =
    domain === 'solar-system' &&
    !xrManager.inXr &&
    cameraCtrl.groundMode === 'standing' &&
    (cameraCtrl.groundSite === 'gelting' ||
      cameraCtrl.groundSite === 'dustups' ||
      cameraCtrl.groundSite === 'irhoud' ||
      cameraCtrl.groundSite === 'mars' ||
      cameraCtrl.groundSite === 'moon') &&
    !cameraCtrl.isGeltingDroneHighAlt();

  if (domain === 'solar-system') {
    if (standingOnGround) {
      solarScene.updateHostBodyOnly(
        cameraCtrl.groundSite === 'mars' ? 'mars' : cameraCtrl.groundSite === 'moon' ? 'moon' : 'earth',
        simDate
      );
    } else {
      const focusedForOrigin = xrManager.inXr && xrManager.navMode === 'hologram' ? null : cameraCtrl.focusedId;
      solarScene.update(
        simDate,
        elapsed,
        dt,
        timeFactor,
        scaleSystem,
        camWorldPos,
        focusedForOrigin,
        paused,
        cameraCtrl.getIssDate(simDate),
        camForwardDir
      );
      solarScene.sunMesh.getWorldPosition(sunPoint.position);
    }
  } else {
    renderer.getDrawingBufferSize(drawBufSize);
    interstellarScene.update(elapsed, camWorldPos, drawBufSize.y);
  }

  const domainBeforeCtrl = domain;
  const earthBody = solarScene.bodyById.get('earth');
  const marsBody = solarScene.bodyById.get('mars');
  const moonBody = solarScene.bodyById.get('moon');

  if (xrManager.inXr) {
    xrManager.update(dt);
    journeyCtrl.update(dt);
  } else {
    cameraCtrl.update(dt, paused);
    journeyCtrl.update(dt);
    // Prewarm destination 1:1 scene during Phase 1 descent so handoff has zero shader/texture stall
    if (cameraCtrl.groundMode === 'landing') {
      const nowPrewarmMs = performance.now();
      if (cameraCtrl.groundSite === 'gelting') geltingDikeScene.ensureInitialized(qualityPreset === 'quest');
      else if (cameraCtrl.groundSite === 'dustups') {
        dustupsScene.ensureInitialized();
        groundLastActiveMs.dustups = nowPrewarmMs;
      } else if (cameraCtrl.groundSite === 'irhoud') {
        irhoudScene.ensureInitialized();
        groundLastActiveMs.irhoud = nowPrewarmMs;
      } else if (cameraCtrl.groundSite === 'mars') {
        marsSurfaceScene.ensureInitialized();
        groundLastActiveMs.mars = nowPrewarmMs;
      } else if (cameraCtrl.groundSite === 'moon') {
        moonSurfaceScene.setSite(cameraCtrl.getMoonSurfaceSite());
        moonSurfaceScene.ensureInitialized();
        groundLastActiveMs.moon = nowPrewarmMs;
      }
    }
  }

  const geltingMix = xrManager.inXr
    ? xrGroundSite === 'gelting'
      ? 1.0
      : 0.0
    : cameraCtrl.groundSite === 'gelting'
      ? cameraCtrl.groundMix
      : 0;
  const activeSite = xrManager.inXr ? xrGroundSite : cameraCtrl.groundSite;
  const siteMix = xrManager.inXr ? 1 : cameraCtrl.groundMix;
  const dustupsMix = activeSite === 'dustups' ? siteMix : 0;
  const irhoudMix = activeSite === 'irhoud' ? siteMix : 0;
  const marsMix = xrManager.inXr
    ? xrGroundSite === 'mars'
      ? 1.0
      : 0.0
    : cameraCtrl.groundSite === 'mars'
      ? cameraCtrl.groundMix
      : 0;
  const moonMix = !xrManager.inXr && cameraCtrl.groundSite === 'moon' ? cameraCtrl.groundMix : 0;

  const approachAltKm =
    domain === 'solar-system' && !xrManager.inXr ? cameraCtrl.getGeltingApproachAltitudeKm() : null;
  const landscapeMix = approachAltKm !== null ? cameraCtrl.geltingLandscapeMix : 0;
  const landmarkDissolveSite =
    domain === 'solar-system' &&
    !xrManager.inXr &&
    (cameraCtrl.groundSite === 'dustups' || cameraCtrl.groundSite === 'irhoud') &&
    cameraCtrl.landmarkLandscapeMix > 0
      ? cameraCtrl.groundSite
      : null;
  const landmarkMix = landmarkDissolveSite ? cameraCtrl.landmarkLandscapeMix : 0;
  const activeDissolveMix = landmarkMix > 0 ? landmarkMix : landscapeMix;
  const hoveringForPreload =
    !xrManager.inXr &&
    cameraCtrl.groundMode === 'landing' &&
    cameraCtrl.earthOverviewHoverMix > 0.05 &&
    Boolean(earthBody);

  // During the ~9.5 km aerial overview pause, finish tile uploads, allocate approachRt, and GPU-compile the 3D scene
  if (hoveringForPreload && earthBody) {
    solarScene.pumpEarthTilePrewarm(3);
    renderer.getDrawingBufferSize(drawBufSize);
    if (!approachRt || approachRt.width !== drawBufSize.x || approachRt.height !== drawBufSize.y) {
      approachRt?.dispose();
      approachRt = new RenderTarget(drawBufSize.x, drawBufSize.y);
      approachMapNode.value = approachRt.texture;
    }
    const gSite = cameraCtrl.groundSite;
    if (!precompiledGroundSites.has(gSite) && (gSite === 'gelting' || gSite === 'dustups' || gSite === 'irhoud')) {
      precompiledGroundSites.add(gSite);
      coastalCamera.fov = camera.fov;
      coastalCamera.aspect = camera.aspect;
      coastalCamera.updateProjectionMatrix();
      if (gSite === 'gelting') {
        geltingDikeScene.ensureInitialized(qualityPreset === 'quest');
        geltingDikeScene.update(
          elapsed,
          simDate,
          earthBody.mesh.quaternion,
          1,
          solarScene.issElements,
          cameraCtrl.getGeltingStandCoastPos(),
          qualityPreset === 'quest'
        );
        geltingDikeScene.group.visible = true;
        void renderer.compileAsync(geltingDikeScene.group, coastalCamera, scene);
        geltingDikeScene.group.visible = false;
      } else {
        const targetScene = gSite === 'dustups' ? dustupsScene : irhoudScene;
        targetScene.ensureInitialized();
        targetScene.update(elapsed, simDate, earthBody.mesh.quaternion, 1, qualityPreset === 'quest');
        targetScene.group.visible = true;
        void renderer.compileAsync(targetScene.group, coastalCamera, scene);
        targetScene.group.visible = false;
      }
    }
  }
  if (earthBody && approachAltKm !== null && approachAltKm < 12.0 && geltingMix < 0.015) {
    if (!approachFalshoftGroup) {
      approachFalshoftGroup = createApproachFalshoftLighthouseGroup(undefined, true);
      solarScene.solarRoot.add(approachFalshoftGroup);
    }
    const enu = computeLocalEnuFrame(
      GELTING_DIKE_LOCATION.latDeg,
      GELTING_DIKE_LOCATION.lonDeg,
      earthBody.mesh.quaternion
    );
    const meterToSolar = Math.max(0.015, earthBody.currentRadius) / 6_371_000;
    if (landscapeMix > 0) {
      // Same eye and viewing direction, but measured in metres relative to the virtual dike crest.
      geltingApproachEyeMeters(camera.position, enu.up, Math.max(0.015, earthBody.currentRadius), coastalCamera.position);
      coastalCamera.quaternion.copy(camera.quaternion);
      coastalCamera.fov = camera.fov;
      coastalCamera.aspect = camera.aspect;
      coastalCamera.updateProjectionMatrix();
    }
    // Align virtual dike crest (+78.55 m) + lighthouse plinth (-3.55 m) = +75.00 m above earthR (cleanly atop z=15 tiles at +70.08 m)
    const surfaceR =
      earthBody.currentRadius + (APPROACH_DIKE_CREST_OFFSET_M + FALSHOFT_BASE_Y_M) * meterToSolar;
    tmpApproachFalshoftOff
      .set(FALSHOFT_COAST_LOCAL.u, 0, FALSHOFT_COAST_LOCAL.z)
      .applyAxisAngle(approachUpAxis, DIKE_HEADING_OFFSET_RAD)
      .applyQuaternion(enu.basisQuat)
      .multiplyScalar(meterToSolar);
    approachFalshoftGroup.position
      .copy(earthBody.pivot.position)
      .addScaledVector(enu.up, surfaceR)
      .add(tmpApproachFalshoftOff);
    approachFalshoftGroup.quaternion.copy(enu.basisQuat).multiply(approachHeadingQuat);
    const fadeIn = THREE.MathUtils.smoothstep(12.0 - approachAltKm, 0.0, 7.0);
    setApproachFalshoftOpacity(approachFalshoftGroup, fadeIn);
    const boostT = THREE.MathUtils.smoothstep(approachAltKm, 1.2, 10.0);
    approachFalshoftGroup.scale.setScalar(meterToSolar * (1.0 + 1.4 * boostT));
    approachFalshoftGroup.visible = fadeIn > 0.002;
  } else if (approachFalshoftGroup) {
    approachFalshoftGroup.visible = false;
  }
  const showGelting = domain === 'solar-system' && Boolean(earthBody) && geltingMix > 0.0005;
  const showDustups = domain === 'solar-system' && Boolean(earthBody) && dustupsMix > 0.0005;
  const showIrhoud = domain === 'solar-system' && Boolean(earthBody) && irhoudMix > 0.0005;
  const showMars = domain === 'solar-system' && Boolean(marsBody) && marsMix > 0.0005;
  const showMoon = domain === 'solar-system' && Boolean(moonBody) && moonMix > 0.0005;
  const showGround = showGelting || showDustups || showIrhoud || showMars || showMoon;
  const nowResidencyMs = performance.now();
  if (
    showDustups ||
    landmarkDissolveSite === 'dustups' ||
    (cameraCtrl.groundMode === 'landing' && cameraCtrl.groundSite === 'dustups')
  ) {
    groundLastActiveMs.dustups = nowResidencyMs;
  } else if (dustupsScene.isInitialized() && nowResidencyMs - groundLastActiveMs.dustups > GROUND_IDLE_EVICT_MS) {
    dustupsScene.dispose();
    precompiledGroundSites.delete('dustups');
  }
  if (
    showIrhoud ||
    landmarkDissolveSite === 'irhoud' ||
    (cameraCtrl.groundMode === 'landing' && cameraCtrl.groundSite === 'irhoud')
  ) {
    groundLastActiveMs.irhoud = nowResidencyMs;
  } else if (irhoudScene.isInitialized() && nowResidencyMs - groundLastActiveMs.irhoud > GROUND_IDLE_EVICT_MS) {
    irhoudScene.dispose();
    precompiledGroundSites.delete('irhoud');
  }
  if (showMars || (cameraCtrl.groundMode === 'landing' && cameraCtrl.groundSite === 'mars')) {
    groundLastActiveMs.mars = nowResidencyMs;
  } else if (marsSurfaceScene.isInitialized() && nowResidencyMs - groundLastActiveMs.mars > GROUND_IDLE_EVICT_MS) {
    marsSurfaceScene.dispose();
    precompiledGroundSites.delete('mars');
  }
  if (showMoon || (cameraCtrl.groundMode === 'landing' && cameraCtrl.groundSite === 'moon')) {
    groundLastActiveMs.moon = nowResidencyMs;
  } else if (moonSurfaceScene.isInitialized() && nowResidencyMs - groundLastActiveMs.moon > GROUND_IDLE_EVICT_MS) {
    moonSurfaceScene.dispose();
    precompiledGroundSites.delete('moon');
  }

  const boundary = domain === 'solar-system' && !xrManager.inXr && earthBody &&
    cameraCtrl.groundSite === 'dustups' && cameraCtrl.groundMode === 'landing' && !showGround
    ? projectDustupsBoundary(camera, earthBody.mesh.quaternion, earthBody.currentRadius)
    : null;
  if (boundary) {
    ranchOverlay.hidden = false;
    ranchOverlay.style.opacity = String(boundary.alpha);
    ranchPath.setAttribute('d', boundary.path);
  } else if (!ranchOverlay.hidden) {
    ranchOverlay.hidden = true;
  }

  let geltingSky = null;
  if ((showGelting || landscapeMix > 0) && earthBody) {
    geltingSky = geltingDikeScene.update(
      elapsed,
      simDate,
      earthBody.mesh.quaternion,
      landscapeMix > 0 ? 1 : geltingMix,
      solarScene.issElements,
      cameraCtrl.getGeltingStandCoastPos(),
      xrManager.inXr || qualityPreset === 'quest',
      xrManager.inXr ? undefined : landscapeMix > 0 ? coastalCamera.position : camera.position
    );
    if (landscapeMix > 0) geltingDikeScene.group.visible = false;
  } else {
    geltingDikeScene.group.visible = false;
  }

  if (showDustups && earthBody) {
    dustupsScene.update(elapsed, simDate, earthBody.mesh.quaternion, dustupsMix, xrManager.inXr || qualityPreset === 'quest');
  } else if (landmarkDissolveSite === 'dustups' && earthBody) {
    const enu = computeLocalEnuFrame(
      DUSTUPS_TEXAS_LOCATION.latDeg,
      DUSTUPS_TEXAS_LOCATION.lonDeg,
      earthBody.mesh.quaternion
    );
    landmarkApproachEyeMeters(camera.position, enu.up, Math.max(0.015, earthBody.currentRadius), coastalCamera.position);
    coastalCamera.quaternion.copy(camera.quaternion);
    coastalCamera.fov = camera.fov;
    coastalCamera.aspect = camera.aspect;
    coastalCamera.updateProjectionMatrix();
    dustupsScene.update(elapsed, simDate, earthBody.mesh.quaternion, 1, qualityPreset === 'quest');
    dustupsScene.group.visible = false;
  } else {
    dustupsScene.group.visible = false;
  }

  if (showIrhoud && earthBody) {
    irhoudScene.update(elapsed, simDate, earthBody.mesh.quaternion, irhoudMix, xrManager.inXr || qualityPreset === 'quest');
  } else if (landmarkDissolveSite === 'irhoud' && earthBody) {
    const enu = computeLocalEnuFrame(
      JEBEL_IRHOUD_LOCATION.latDeg,
      JEBEL_IRHOUD_LOCATION.lonDeg,
      earthBody.mesh.quaternion
    );
    landmarkApproachEyeMeters(camera.position, enu.up, Math.max(0.015, earthBody.currentRadius), coastalCamera.position);
    coastalCamera.quaternion.copy(camera.quaternion);
    coastalCamera.fov = camera.fov;
    coastalCamera.aspect = camera.aspect;
    coastalCamera.updateProjectionMatrix();
    irhoudScene.update(elapsed, simDate, earthBody.mesh.quaternion, 1, qualityPreset === 'quest');
    irhoudScene.group.visible = false;
  } else {
    irhoudScene.group.visible = false;
  }

  let marsSky = null;
  if (showMars && marsBody) {
    tmpSunFromMars.set(-marsBody.worldPos.x, -marsBody.worldPos.y, -marsBody.worldPos.z);
    if (tmpSunFromMars.lengthSq() < 1e-8) tmpSunFromMars.set(1, 0, 0);
    tmpSunFromMars.normalize();
    marsSky = marsSurfaceScene.update(elapsed, marsBody.mesh.quaternion, tmpSunFromMars, marsMix);
  } else {
    marsSurfaceScene.group.visible = false;
  }

  let moonSky = null;
  if (showMoon && moonBody) {
    tmpSunFromMoon.set(-moonBody.worldPos.x, -moonBody.worldPos.y, -moonBody.worldPos.z);
    if (tmpSunFromMoon.lengthSq() < 1e-8) tmpSunFromMoon.set(1, 0, 0);
    tmpSunFromMoon.normalize();
    if (earthBody) {
      tmpEarthFromMoon.subVectors(earthBody.worldPos, moonBody.worldPos);
      if (tmpEarthFromMoon.lengthSq() < 1e-8) tmpEarthFromMoon.set(0, 0, -1);
      else tmpEarthFromMoon.normalize();
    } else {
      tmpEarthFromMoon.set(0, 0.36, -0.93).normalize();
    }
    moonSurfaceScene.setSite(cameraCtrl.getMoonSurfaceSite());
    moonSky = moonSurfaceScene.update(elapsed, moonBody.mesh.quaternion, tmpSunFromMoon, tmpEarthFromMoon, moonMix);
  } else {
    moonSurfaceScene.group.visible = false;
  }

  if (xrManager.inXr) {
    if (xrGroundSite === 'gelting' && geltingSky) {
      xrManager.syncGroundEnuFrame(geltingSky.enu.basisQuat);
    } else if (showIrhoud || showDustups) {
      xrManager.syncGroundEnuFrame((showIrhoud ? irhoudScene : dustupsScene).group.quaternion);
    } else if (xrGroundSite === 'mars' && marsSky) {
      xrManager.syncGroundEnuFrame(marsSky.enu.basisQuat);
    }
  } else {
    solarScene.solarRoot.visible = domain === 'solar-system' && !showGround;
    hud.updatePins(
      solarScene,
      interstellarScene,
      camera,
      cameraCtrl.focusedId,
      cameraCtrl.groundMix,
      geltingSky,
      marsSky,
      skyDome.constellations
    );
  }

  camera.getWorldPosition(camWorldPos);
  if (domain === 'interstellar') {
    skyDome.worldToGalactic(camWorldPos, camGalPos);
    const optics = computeInterstellarSkyOptics(camGalPos);
    computeInterstellarParallaxVec(camGalPos, optics.parallaxMag, skyParallaxGal);
    skyDome.setTransitionOptics({
      parallaxGal: skyParallaxGal,
      bandSqueeze: optics.bandSqueeze,
      modeBlend: xrManager.inXr ? 1.0 : cameraCtrl.skyTransition.modeBlend,
      sky2DFade: 0,
      interstellarFade: optics.skyFade,
    });
    const entryFade = xrManager.inXr ? 1.0 : cameraCtrl.skyTransition.interstellarEntryFade;
    interstellarScene.setEntryFade(entryFade);
    if (domainBeforeCtrl !== 'interstellar') {
      renderer.getDrawingBufferSize(drawBufSize);
      interstellarScene.update(elapsed, camWorldPos, drawBufSize.y);
    }
  } else if (xrManager.inXr) {
    const starVis =
      xrGroundSite === 'mars'
        ? 1.0 - marsSurfaceScene.getStarDimFactor()
        : xrGroundSite === 'gelting'
          ? 1.0 - geltingDikeScene.getStarDimFactor()
          : showIrhoud ? 1 - irhoudScene.getStarDimFactor()
            : showDustups ? 1 - dustupsScene.getStarDimFactor() : 1.0;
    skyDome.setGroundScintillation(elapsed, xrGroundSite === 'gelting' ? 1.0 : 0.0);
    skyDome.setTransitionOptics({
      parallaxWorldDir: null,
      parallaxMag: 0,
      bandSqueeze: 0,
      modeBlend: 0,
      sky2DFade: starVis,
      interstellarFade: starVis,
    });
  } else {
    const starVis =
      domain === 'solar-system'
        ? cameraCtrl.groundSite === 'mars'
          ? 1.0 - marsSurfaceScene.getStarDimFactor() * marsMix
          : cameraCtrl.groundSite === 'moon'
            ? 1.0 - moonSurfaceScene.getStarDimFactor() * moonMix
            : cameraCtrl.groundSite === 'dustups'
              ? 1.0 - dustupsScene.getStarDimFactor() * dustupsMix
              : cameraCtrl.groundSite === 'irhoud'
                ? 1.0 - irhoudScene.getStarDimFactor() * irhoudMix
                : 1.0 - geltingDikeScene.getStarDimFactor() * geltingMix
        : 1.0;
    skyDome.setGroundScintillation(elapsed, domain === 'solar-system' ? geltingMix : 0);
    skyDome.setTransitionOptics({
      parallaxWorldDir: cameraCtrl.skyTransition.recedeDirWorld,
      parallaxMag: cameraCtrl.skyTransition.recedeMag,
      bandSqueeze: cameraCtrl.skyTransition.bandSqueeze,
      modeBlend: cameraCtrl.skyTransition.modeBlend,
      sky2DFade: cameraCtrl.skyTransition.sky2DFade * starVis,
      interstellarFade: starVis,
    });
  }
  skyDome.update(camWorldPos);
  if (handoffVeilEl) {
    handoffVeilEl.style.opacity = cameraCtrl.handoffVeilOpacity.toFixed(3);
    if (cameraCtrl.handoffVeilOpacity > 0.001) {
      const veilLoc =
        cameraCtrl.groundSite === 'dustups'
          ? DUSTUPS_TEXAS_LOCATION
          : cameraCtrl.groundSite === 'irhoud'
            ? JEBEL_IRHOUD_LOCATION
            : GELTING_DIKE_LOCATION;
      const sunAltDeg = computeSunAltitudeDeg(simDate, veilLoc.latDeg, veilLoc.lonDeg);
      handoffVeilEl.style.background = computeHandoffVeilColors(sunAltDeg).background;
    }
  }
  warpStreaks.update(dt, camWorldPos, cameraCtrl.travelDirection, cameraCtrl.warpIntensity, xrManager.inXr);
  const soundMode = showGelting && geltingMix > 0.25 ? 'dike'
    : !xrManager.inXr && showMars && marsMix > 0.25 ? 'mars' : 'space';
  soundscape.setContext(soundMode, Math.min(1, cameraCtrl.warpIntensity), dt,
    soundscape.enabled && soundMode === 'dike' ? geltingDikeScene.coastalListener(camera) : undefined);

  uiTimer += dt;
  if (uiTimer >= 0.2) {
    uiTimer = 0;
    const pulseTxt = solarScene.lightPulse.active ? solarScene.lightPulse.getStatusText() : null;
    hud.updateClockAndInfo(
      simDate,
      pulseTxt,
      cameraCtrl.getCameraPosLy(),
      cameraCtrl.currentSpeedLyPerSec
    );
    hud.updateIssTelemetry(
      solarScene.latestIssState,
      solarScene.issElements.source,
      cameraCtrl.issOverrides,
      cameraCtrl.autoSunlitShifted
    );
    const groundSunAlt =
      cameraCtrl.groundSite === 'mars'
        ? marsSurfaceScene.lastSunAltDeg
        : cameraCtrl.groundSite === 'moon'
          ? moonSurfaceScene.lastSunAltDeg
          : cameraCtrl.groundSite === 'dustups'
            ? dustupsScene.lastSunAltDeg
            : cameraCtrl.groundSite === 'irhoud'
              ? irhoudScene.lastSunAltDeg
              : geltingDikeScene.lastSunAltDeg;
    hud.updateGroundTelemetry(
      cameraCtrl.getGroundTelemetry(),
      groundSunAlt,
      simDate,
      geltingDikeScene.forecast.mode,
      geltingDikeScene.forecast.label,
      moonSky?.siteId
    );
  }

  fpsFrames += 1;
  fpsAccum += dt;
  if (fpsAccum >= 0.5) {
    currentFps = Math.round(fpsFrames / fpsAccum);
    fpsFrames = 0;
    fpsAccum = 0;
    updateQualityBadge();
  }

  const inGroundScene = xrManager.inXr ? xrGroundSite !== 'none' : cameraCtrl.groundMix > 0.35;
  sunPoint.visible = !inGroundScene;
  beltAmbient.visible = !inGroundScene;

  const wantShadows = !xrManager.inXr && qualityPreset !== 'quest' && inGroundScene;
  if (showDustups) dustupsScene.setShadows(wantShadows);
  if (showIrhoud) irhoudScene.setShadows(wantShadows);
  if (wantShadows) {
    shadowTimer += dt;
    if (!wasShadowGround || shadowTimer >= 0.35) {
      shadowTimer = 0;
    }
  } else {
    shadowTimer = 0;
  }
  wasShadowGround = wantShadows;

  const useDirectRender = xrManager.inXr || qualityPreset !== 'high' || inGroundScene;

  // Update optional pearlescent spacecraft canopy right after camera/XR pose & ground mixes settle
  const canopyGroundFade = xrManager.inXr
    ? xrGroundSite !== 'none' || xrManager.navMode === 'hologram'
      ? 1.0
      : 0.0
    : Math.max(geltingMix, dustupsMix, irhoudMix, marsMix, moonMix, activeDissolveMix);
  if (xrManager.inXr) xrManager.getHeadLocalPose(tmpHeadPos, tmpHeadQuat);
  if (domain === 'solar-system') {
    tmpCanopySunDir.subVectors(sunPoint.position, camera.position);
    if (tmpCanopySunDir.lengthSq() > 1e-8) tmpCanopySunDir.normalize();
    else tmpCanopySunDir.set(0.4, 0.6, 0.7);
  } else {
    tmpCanopySunDir.set(0.35, 0.62, 0.70).normalize();
  }
  spaceshipCanopy.update({
    dt,
    elapsed,
    scene,
    camera,
    xrRig: xrManager.xrRig,
    inXr: xrManager.inXr,
    groundFade: canopyGroundFade,
    flightSpeed: xrManager.inXr
      ? xrManager.isJourneyMoving
        ? 0.85
        : 0
      : Math.min(1, cameraCtrl.warpIntensity + (cameraCtrl.isMoving ? 0.35 : 0)),
    camMoveActive: xrManager.inXr ? xrManager.isJourneyMoving : cameraCtrl.isMoving,
    xrHeadLocalPos: xrManager.inXr ? tmpHeadPos : undefined,
    xrHeadLocalQuat: xrManager.inXr ? tmpHeadQuat : undefined,
    sunDirWorld: tmpCanopySunDir,
  });

  if (activeDissolveMix > 0) {
    // Blend two live views without sharing depth between orbital and metre scales.
    renderer.getDrawingBufferSize(drawBufSize);
    if (!approachRt || approachRt.width !== drawBufSize.x || approachRt.height !== drawBufSize.y) {
      approachRt?.dispose();
      approachRt = new RenderTarget(drawBufSize.x, drawBufSize.y);
      approachMapNode.value = approachRt.texture;
    }
    renderer.setRenderTarget(approachRt);
    renderer.render(scene, camera);
    renderer.setRenderTarget(null);
    approachMixU.value = activeDissolveMix;
    solarScene.solarRoot.visible = sunPoint.visible = beltAmbient.visible = false;
    const dissolveGroup =
      landmarkDissolveSite === 'dustups'
        ? dustupsScene.group
        : landmarkDissolveSite === 'irhoud'
          ? irhoudScene.group
          : geltingDikeScene.group;
    dissolveGroup.visible = true;
    skyDome.update(coastalCamera.position);
    renderer.render(scene, coastalCamera);
    renderer.autoClear = false;
    approachQuad.render(renderer);
    renderer.autoClear = true;
    dissolveGroup.visible = false;
    solarScene.solarRoot.visible = sunPoint.visible = beltAmbient.visible = true;
  } else {
    if (approachRt && !hoveringForPreload) {
      approachRt.dispose();
      approachRt = null;
      approachMapNode.value = approachPlaceholder;
    }
    if (useDirectRender) {
      renderer.render(scene, camera);
    } else {
      ensureRenderPipeline().render();
    }
    if (!xrManager.inXr && spaceshipCanopy.isDesktopOverlayActive()) {
      renderer.autoClear = false;
      renderer.clearDepth();
      renderer.render(spaceshipCanopy.canopyScene, spaceshipCanopy.canopyCamera);
      renderer.autoClear = true;
    }
  }

  if (!resolvingTs && backendRef?.trackTimestamp && typeof renderer.resolveTimestampsAsync === 'function') {
    resolvingTs = true;
    void renderer.resolveTimestampsAsync(TimestampQuery.RENDER).then(
      (ms) => {
        if (typeof ms === 'number' && Number.isFinite(ms) && ms > 0) {
          lastGpuMs = ms;
          smoothGpuMs = smoothGpuMs === 0 ? lastGpuMs : smoothGpuMs * 0.85 + lastGpuMs * 0.15;
        }
      },
      () => {
        /* GPU timestamp query unavailable on this adapter */
      }
    ).finally(() => {
      resolvingTs = false;
    });
  }

  lastCpuMs = performance.now() - frameCpuT0;
  smoothCpuMs = smoothCpuMs === 0 ? lastCpuMs : smoothCpuMs * 0.85 + lastCpuMs * 0.15;
  if (startupReady) {
    settledFramesAfterReady++;
    if (settledFramesAfterReady >= 3) {
      hideLoader();
    }
  }
});
}

void startApp();
