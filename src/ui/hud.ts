import * as THREE from 'three';
import { getBodyLiveInfo } from '../astronomy/ephemeris.ts';
import { formatCompassDirDe } from '../astronomy/groundObserver.ts';
import { IRHOUD_FINDS } from '../scene/irhoudFinds.ts';
import {
  type IssOrbitOverrides,
  type IssOrbitalElements,
  type IssState,
  formatLatLonDe,
} from '../astronomy/issOrbit.ts';
import type { GroundMode, GroundSite, GroundTelemetry, Selection, SpaceDomain } from '../controls/cameraController.ts';
import {
  EXTENDED_JOURNEY_STAGES,
  JOURNEY_STAGES,
  type JourneyPreset,
  type JourneySnapshot,
} from '../controls/cosmicJourney.ts';
import { type Vec3D } from '../core/coordinates.ts';
import { type ScaleMode, ScaleSystem } from '../core/scaleSystem.ts';
import type { GeltingStandSpotId } from '../scene/geltingDikeScene.ts';
import { type GalaxyDefinition, NEIGHBOR_GALAXIES } from '../data/galaxiesData.ts';
import { NEBULA_KIND_LABELS, NEBULAE, type NebulaDefinition } from '../data/nebulaeData.ts';
import { PLANETS, SUN_DATA } from '../data/solarSystemData.ts';
import { MACRO_STRUCTURES } from '../scene/cosmicWebMath.ts';
import { DIDYMOS_INFO } from '../scene/detailAsteroidScene.ts';
import { DWARF_EXOTIC_CATALOG } from '../scene/dwarfAndExoticLayer.ts';
import { DEEP_SKY_SCULPTURES_CATALOG } from '../scene/deepSkySculpturesLayer.ts';
import { EXOTIC_STARS_CATALOG } from '../scene/exoticStarsLayer.ts';
import { EXTREME_COSMOS_CATALOG } from '../scene/extremeCosmosLayer.ts';
import type { GeltingSkyTelemetry } from '../scene/geltingDikeScene.ts';
import { weatherLabels, weatherModes, type WeatherMode } from '../scene/coastalWeather.ts';
import { INTERSTELLAR_LANDMARKS, type InterstellarScene } from '../scene/interstellarScene.ts';
import { LUNAR_LANDING_SITES, type LunarLandingSite } from '../scene/lunarSitesLayer.ts';
import { latLonToSphereLocal } from '../scene/earthTileMath.ts';
import type { MarsSkyTelemetry } from '../scene/marsSurfaceScene.ts';
import { MOON_SURFACE_SITES, type MoonSurfaceSiteId } from '../scene/moonSurfaceScene.ts';
import {
  GALACTIC_LANDMARKS,
  type GalacticLandmarkId,
  getGalacticCenterScenePos,
  getMagellanicCloudScenePos,
} from '../scene/milkyWay3D.ts';
import type { ConstellationEntry, MilkyWayStyle, NamedStar } from '../scene/skyDome.ts';
import type { SolarSystemScene } from '../scene/solarSystemScene.ts';
import { COMET_INFO } from '../scene/cometScene.ts';
import { L2_INFO, SPACECRAFT_CATALOG } from '../scene/spacecraftLayer.ts';
import {
  shouldShowInterstellarLabel,
  shouldShowSolarBodyLabel,
  shouldShowSolarSpacecraftLabel,
  shouldShowSolarSpecialLabel,
} from './labelContext.ts';

export interface HudCallbacks {
  onSwitchDomain: (domain: SpaceDomain) => void;
  onTogglePause: () => void;
  onResetNow: () => void;
  onOverview: () => void;
  onSpeedChange: (factor: number) => void;
  onScaleMode: (mode: ScaleMode) => void;
  onScaleSlider: (t: number) => void;
  onToggleOrbits: (v: boolean) => void;
  onToggleNebulae: (v: boolean) => void;
  onToggleGrid: (v: boolean) => void;
  onToggleLabels: (v: boolean) => void;
  onToggleConstellations: (v: boolean) => void;
  onToggleStars: (v: boolean) => void;
  onToggleGalaxy: (v: boolean) => void;
  onGalaxyBrightness: (v: number) => void;
  onMilkyWayStyle: (style: MilkyWayStyle) => void;
  onToggleLightPulse: (v: boolean) => void;
  onSelectBody: (id: string) => void;
  onSelectLunarSite: (site: LunarLandingSite) => void;
  onSelectLandmark: (landmarkId: string) => void;
  onFlyToSelection: (sel: Selection) => void;
  onFlyToSol: () => void;
  onInterstellarOverview: () => void;
  onGalaxyOverview: () => void;
  onLocalGroupOverview: () => void;
  onCosmosOverview: () => void;
  onLaniakeaOverview: () => void;
  onCosmicWebOverview: () => void;
  onUniverseCmbOverview: () => void;
  onClearInfo: () => void;
  onToggleSound: () => boolean;
  onStartVr: () => void;
  onStartMr: () => void;
  onEnterEarthOrbit: () => void;
  onExitEarthOrbit: () => void;
  onIssOverridesChange: (patch: Partial<IssOrbitOverrides>) => void;
  onIssResetLive: () => void;
  onIssJumpSunlit: () => void;
  onJourneyTogglePlay: () => void;
  onJourneyStop: () => void;
  onJourneyPrev: () => void;
  onJourneyNext: () => void;
  onJourneyReverse: () => void;
  onJourneySelectStage: (index: number) => void;
  onSetJourneyPreset: (preset: JourneyPreset) => void;
  onToggleCinema: () => void;
  onToggleCanopy: () => boolean;
  onCycleQuality: () => void;
  onLandGeltingDike: () => void;
  onLaunchFromDike: () => void;
  onDikeDayMode: () => void;
  onDikeSunsetMode: () => void;
  onDikeNightMode: () => void;
  onDikeLiveMode: () => void;
  onDikeSelectSpot: (spot: GeltingStandSpotId) => void;
  onToggleDikeDrone: () => boolean;
  onDikeTimeOffsetHours: (offsetHours: number) => void;
  onToggleDikeAurora: () => boolean;
  onDikeWeather: (mode: WeatherMode) => void;
  onUploadDikePano: (objectUrl: string) => void;
  onDikePanoYawChange: (deg: number) => void;
  onCycleDikeMapStyle: () => string;
  onLandMarsRover: () => void;
  onLaunchFromMars: () => void;
  onMarsDayMode: () => void;
  onMarsSunsetMode: () => void;
  onLandMoonSite: (siteId: MoonSurfaceSiteId) => void;
  onLaunchFromMoon: () => void;
  onSelectMoonSurfaceSite: (siteId: MoonSurfaceSiteId) => void;
  onLandDustups: () => void;
  onLandIrhoud: () => void;
  onIrhoudView: (face: boolean) => void;
  onIrhoudTime: (prehistoric: boolean) => void;
  onIrhoudFind: (index: number) => void;
  onLaunchFromEarthSite: (site: 'dustups' | 'irhoud') => void;
  onEarthSiteDayMode: (site: 'dustups' | 'irhoud') => void;
  onEarthSiteSunsetMode: (site: 'dustups' | 'irhoud') => void;
  onEarthSiteNightMode: (site: 'dustups' | 'irhoud') => void;
  onEarthSiteLiveMode: () => void;
}

type DockMenuId =
  | 'solar-small'
  | 'solar-probes'
  | 'inter-local'
  | 'inter-exotic-stars'
  | 'inter-deep-sky'
  | 'inter-extreme'
  | 'inter-galaxies'
  | 'inter-cosmos';

const INTER_LOCAL_IDS = new Set([
  'sol',
  'star:Rigil Kentaurus',
  'star:Sirius',
  'neb:pleiades',
  'neb:orion',
  'neb:carina',
  'gal:sgr-a',
  'gal:lmc',
  'gal:smc',
]);

const INTER_COSMOS_IDS = new Set([
  'gal:local-group',
  'gal:cosmos-all',
  'gal:deep-field',
  'gal:virgo',
  'gal:laniakea',
  'gal:cosmic-web',
  'gal:observable-universe',
]);

const DIKE_SPOT_LABELS: Record<GeltingStandSpotId, string> = {
  entrance: '📍 Vorplatz',
  dike: '📍 Deich',
  beach: '📍 Strand',
  pond: '📍 Teich',
  platz162: '🏕️ Platz 162',
};

export class Hud {
  private readonly uiRoot = document.getElementById('ui')!;
  private readonly togglePanelBtn = document.getElementById('togglePanel')!;
  private readonly domainPills = Array.from(document.querySelectorAll<HTMLButtonElement>('.domain-pill'));
  private readonly solarOnlyEls = Array.from(document.querySelectorAll<HTMLElement>('.solar-only'));
  private readonly interstellarOnlyEls = Array.from(document.querySelectorAll<HTMLElement>('.interstellar-only'));

  private readonly simDateEl = document.getElementById('simDate')!;
  private readonly simClockEl = document.getElementById('simClock')!;
  private readonly solDistVal = document.getElementById('solDistVal')!;
  private readonly travelSpeedVal = document.getElementById('travelSpeedVal')!;
  private readonly pauseBtn = document.getElementById('pauseBtn') as HTMLButtonElement;
  private readonly speedSlider = document.getElementById('speedSlider') as HTMLInputElement;
  private readonly speedVal = document.getElementById('speedVal')!;
  private readonly scaleSlider = document.getElementById('scaleSlider') as HTMLInputElement;
  private readonly scaleVal = document.getElementById('scaleVal')!;
  private readonly scaleNote = document.getElementById('scaleNote')!;
  private readonly modePills = Array.from(document.querySelectorAll<HTMLButtonElement>('.mode-pill'));

  private readonly orbitsToggle = document.getElementById('orbitsToggle') as HTMLInputElement;
  private readonly nebulaeToggle = document.getElementById('nebulaeToggle') as HTMLInputElement;
  private readonly gridToggle = document.getElementById('gridToggle') as HTMLInputElement;
  private readonly labelsToggle = document.getElementById('labelsToggle') as HTMLInputElement;
  private readonly constellationsToggle = document.getElementById('constellationsToggle') as HTMLInputElement;
  private readonly starsToggle = document.getElementById('starsToggle') as HTMLInputElement;
  private readonly galaxyToggle = document.getElementById('galaxyToggle') as HTMLInputElement;
  private readonly galaxyBright = document.getElementById('galaxyBright') as HTMLInputElement;
  private readonly stylePills = Array.from(document.querySelectorAll<HTMLButtonElement>('.style-pill'));
  private readonly lightPulseToggle = document.getElementById('lightPulseToggle') as HTMLInputElement;
  private readonly lightPulseStatus = document.getElementById('lightPulseStatus')!;

  private readonly infoCard = document.getElementById('infoCard')!;
  private readonly infoName = document.getElementById('infoName')!;
  private readonly infoSub = document.getElementById('infoSub')!;
  private readonly infoDesc = document.getElementById('infoDesc')!;
  private readonly infoLive = document.getElementById('infoLive')!;
  private readonly infoStatic = document.getElementById('infoStatic')!;
  private readonly infoActionBtn = document.getElementById('infoActionBtn') as HTMLButtonElement;

  private readonly canopyBtn = document.getElementById('canopyBtn') as HTMLButtonElement;
  private readonly cinemaModeBtn = document.getElementById('cinemaModeBtn') as HTMLButtonElement;
  private readonly qualityBtn = document.getElementById('qualityBtn') as HTMLButtonElement;
  private readonly cinemaExitBtn = document.getElementById('cinemaExitBtn') as HTMLButtonElement;
  private readonly soundToggleBtn = document.getElementById('soundToggleBtn') as HTMLButtonElement;
  private readonly vrBtn = document.getElementById('vrBtn') as HTMLButtonElement;
  private readonly mrBtn = document.getElementById('mrBtn') as HTMLButtonElement;

  private readonly dock = document.getElementById('dock')!;
  private readonly planetDock = document.getElementById('planetDock')!;
  private readonly moonDock = document.getElementById('moonDock')!;
  private readonly hintEl = document.getElementById('hint')!;
  private readonly pinsLayer = document.getElementById('pins-layer')!;

  private readonly issOrbitPanel = document.getElementById('issOrbitPanel')!;
  private readonly issSourceBadge = document.getElementById('issSourceBadge')!;
  private readonly issTelemetry = document.getElementById('issTelemetry')!;
  private readonly issSunlitBtn = document.getElementById('issSunlitBtn') as HTMLButtonElement;
  private readonly issResetBtn = document.getElementById('issResetBtn') as HTMLButtonElement;
  private readonly issExitBtn = document.getElementById('issExitBtn') as HTMLButtonElement;
  private readonly issSpeedPills = Array.from(document.querySelectorAll<HTMLButtonElement>('.iss-speed-pill'));
  private readonly issPhaseSlider = document.getElementById('issPhaseSlider') as HTMLInputElement;
  private readonly issPhaseVal = document.getElementById('issPhaseVal')!;
  private readonly issAltSlider = document.getElementById('issAltSlider') as HTMLInputElement;
  private readonly issAltVal = document.getElementById('issAltVal')!;
  private readonly issIncSlider = document.getElementById('issIncSlider') as HTMLInputElement;
  private readonly issIncVal = document.getElementById('issIncVal')!;

  private readonly journeyToggleStages = document.getElementById('journeyToggleStages') as HTMLButtonElement;
  private readonly journeyStagesDrawer = document.getElementById('journeyStagesDrawer')!;
  private readonly journeyPresetCompact = document.getElementById('journeyPresetCompact') as HTMLButtonElement;
  private readonly journeyPresetExtended = document.getElementById('journeyPresetExtended') as HTMLButtonElement;
  private readonly journeyPlayBtn = document.getElementById('journeyPlayBtn') as HTMLButtonElement;
  private readonly journeyPrevBtn = document.getElementById('journeyPrevBtn') as HTMLButtonElement;
  private readonly journeyNextBtn = document.getElementById('journeyNextBtn') as HTMLButtonElement;
  private readonly journeyStopBtn = document.getElementById('journeyStopBtn') as HTMLButtonElement;
  private readonly journeyReverseBtn = document.getElementById('journeyReverseBtn') as HTMLButtonElement;
  private readonly journeyStageGrid = document.getElementById('journeyStageGrid')!;
  private readonly solarControlsGroup = document.getElementById('solarControlsGroup') as HTMLDetailsElement;
  private readonly journeyBanner = document.getElementById('journeyBanner')!;
  private readonly jbStep = document.getElementById('jbStep')!;
  private readonly jbScale = document.getElementById('jbScale')!;
  private readonly jbTitle = document.getElementById('jbTitle')!;
  private readonly jbCaption = document.getElementById('jbCaption')!;
  private readonly jbDetail = document.getElementById('jbDetail')!;
  private readonly jbPills = document.getElementById('jbPills')!;
  private readonly jbProgressFill = document.getElementById('jbProgressFill')!;
  private readonly jbPrev = document.getElementById('jbPrev') as HTMLButtonElement;
  private readonly jbPlayPause = document.getElementById('jbPlayPause') as HTMLButtonElement;
  private readonly jbNext = document.getElementById('jbNext') as HTMLButtonElement;
  private readonly jbClose = document.getElementById('jbClose') as HTMLButtonElement;
  private readonly journeyStageBtns: HTMLButtonElement[] = [];
  private journeyStagesOpen = false;
  private journeyPreset: JourneyPreset = 'compact';
  private lastJourneyPillStageId: string | null = null;

  private readonly geltingDikeBtn = document.getElementById('geltingDikeBtn') as HTMLButtonElement;
  private readonly geltingDikePanel = document.getElementById('geltingDikePanel')!;
  private readonly dikeTelemetry = document.getElementById('dikeTelemetry')!;
  private readonly dikeDayBtn = document.getElementById('dikeDayBtn') as HTMLButtonElement;
  private readonly dikeSunsetBtn = document.getElementById('dikeSunsetBtn') as HTMLButtonElement;
  private readonly dikeNightBtn = document.getElementById('dikeNightBtn') as HTMLButtonElement;
  private readonly dikeLiveBtn = document.getElementById('dikeLiveBtn') as HTMLButtonElement;
  private readonly dikeSpotsMenuBtn = document.getElementById('dikeSpotsMenuBtn') as HTMLButtonElement;
  private readonly dikeDroneBtn = document.getElementById('dikeDroneBtn') as HTMLButtonElement;
  private readonly dikeExtrasMenuBtn = document.getElementById('dikeExtrasMenuBtn') as HTMLButtonElement;
  private readonly dikeSubmenuDrawer = document.getElementById('dikeSubmenuDrawer')!;
  private readonly dikeSpotsPane = document.getElementById('dikeSpotsPane')!;
  private readonly dikeExtrasPane = document.getElementById('dikeExtrasPane')!;
  private readonly dikeSpotBtn = document.getElementById('dikeSpotBtn') as HTMLButtonElement;
  private readonly dikeCenterBtn = document.getElementById('dikeCenterBtn') as HTMLButtonElement;
  private readonly dikeBeachBtn = document.getElementById('dikeBeachBtn') as HTMLButtonElement;
  private readonly dikePondBtn = document.getElementById('dikePondBtn') as HTMLButtonElement;
  private readonly dikePlatz162Btn = document.getElementById('dikePlatz162Btn') as HTMLButtonElement;
  private readonly dikeConstellationsBtn = document.getElementById('dikeConstellationsBtn') as HTMLButtonElement;
  private readonly dikeAuroraBtn = document.getElementById('dikeAuroraBtn') as HTMLButtonElement;
  private readonly dikeWeather = document.getElementById('dikeWeather') as HTMLSelectElement;
  private readonly dikeMapStyleBtn = document.getElementById('dikeMapStyleBtn') as HTMLButtonElement;
  private readonly dikePanoBtn = document.getElementById('dikePanoBtn') as HTMLButtonElement;
  private readonly dikePanoInput = document.getElementById('dikePanoInput') as HTMLInputElement;
  private readonly dikePanoYawWrap = document.getElementById('dikePanoYawWrap')!;
  private readonly dikePanoYawSlider = document.getElementById('dikePanoYawSlider') as HTMLInputElement;
  private readonly dikePanoYawVal = document.getElementById('dikePanoYawVal')!;
  private readonly dikeLaunchBtn = document.getElementById('dikeLaunchBtn') as HTMLButtonElement;
  private readonly dikeTimeSlider = document.getElementById('dikeTimeSlider') as HTMLInputElement;
  private readonly dikeTimeVal = document.getElementById('dikeTimeVal')!;
  private activeDikeMenu: 'spots' | 'extras' | null = null;
  private activeDikeSpot: GeltingStandSpotId = 'dike';

  private readonly marsLandBtn = document.getElementById('marsLandBtn') as HTMLButtonElement;
  private readonly marsSurfacePanel = document.getElementById('marsSurfacePanel')!;
  private readonly marsTelemetry = document.getElementById('marsTelemetry')!;
  private readonly marsDayBtn = document.getElementById('marsDayBtn') as HTMLButtonElement;
  private readonly marsSunsetBtn = document.getElementById('marsSunsetBtn') as HTMLButtonElement;
  private readonly marsLaunchBtn = document.getElementById('marsLaunchBtn') as HTMLButtonElement;

  private readonly moonLandBtn = document.getElementById('moonLandBtn') as HTMLButtonElement;
  private readonly moonSurfacePanel = document.getElementById('moonSurfacePanel')!;
  private readonly moonSiteTitle = document.getElementById('moonSiteTitle')!;
  private readonly moonSiteCoords = document.getElementById('moonSiteCoords')!;
  private readonly moonTelemetry = document.getElementById('moonTelemetry')!;
  private readonly moonLaunchBtn = document.getElementById('moonLaunchBtn') as HTMLButtonElement;
  private readonly moonSiteBtns = Array.from(
    document.querySelectorAll<HTMLButtonElement>('#moonSurfacePanel .moon-site-pill')
  );
  private activeMoonSurfaceSite: MoonSurfaceSiteId = 'apollo-11';

  private readonly dustupsLandBtn = document.getElementById('dustupsLandBtn') as HTMLButtonElement;
  private readonly irhoudLandBtn = document.getElementById('irhoudLandBtn') as HTMLButtonElement;
  private readonly earthSitePanel = document.getElementById('earthSitePanel')!;
  private readonly siteInfoBtn = document.getElementById('siteInfoBtn')!;
  private readonly journal = document.getElementById('siteJournal') as HTMLDialogElement;
  private readonly irhoudTimeBtn = document.getElementById('irhoudTimeBtn')!;
  private readonly irhoudObjects = document.getElementById('irhoudObjects')!;
  private readonly irhoudCaption = document.getElementById('irhoudCaption')!;
  private readonly earthSiteTitle = document.getElementById('earthSiteTitle')!;
  private readonly earthSiteCoords = document.getElementById('earthSiteCoords')!;
  private readonly earthSiteTelemetry = document.getElementById('earthSiteTelemetry')!;
  private readonly earthSiteDayBtn = document.getElementById('earthSiteDayBtn') as HTMLButtonElement;
  private readonly earthSiteSunsetBtn = document.getElementById('earthSiteSunsetBtn') as HTMLButtonElement;
  private readonly earthSiteNightBtn = document.getElementById('earthSiteNightBtn') as HTMLButtonElement;
  private readonly earthSiteLiveBtn = document.getElementById('earthSiteLiveBtn') as HTMLButtonElement;
  private readonly earthSiteDroneBtn = document.getElementById('earthSiteDroneBtn') as HTMLButtonElement;
  private readonly earthSiteLaunchBtn = document.getElementById('earthSiteLaunchBtn') as HTMLButtonElement;

  private groundMode: GroundMode = 'none';
  private groundSite: GroundSite = 'none';
  private readonly groundSkyPinEls = new Map<string, HTMLButtonElement>();

  private readonly solarPinEls = new Map<string, HTMLButtonElement>();
  private readonly lunarSitePinEls = new Map<string, HTMLButtonElement>();
  private readonly lunarSitesByPrio = [...LUNAR_LANDING_SITES].sort((a, b) => b.priority - a.priority);
  private readonly skyNebulaPinEls = new Map<string, HTMLButtonElement>();
  private readonly interstellarPinEls = new Map<
    string,
    {
      el: HTMLButtonElement;
      nameSpan: HTMLSpanElement;
      distSpan: HTMLSpanElement;
      fullLabel: string;
      shortLabel?: string;
      lastDistText?: string;
      lastActive?: boolean;
    }
  >();
  private readonly activeInterstellarKeys = new Set<string>();
  private lastJourneyUiKey = '';
  private lastJourneyProgressPct = -1;
  private readonly dockChips = new Map<string, HTMLButtonElement>();
  private readonly dockMenuTriggers = new Map<
    DockMenuId,
    { chip: HTMLButtonElement; baseLabel: string }
  >();

  private domain: SpaceDomain = 'solar-system';
  private labelsEnabled = true;
  private nebulaeEnabled = true;
  private earthOrbitActive = false;
  private inXr = false;
  private activeDockMenu: DockMenuId | null = null;
  private hoveredPinKey: string | null = null;
  private currentSelection: Selection = null;
  private interstellarPinsBuilt = false;

  private readonly numFmt = new Intl.NumberFormat('de-DE');
  private readonly dateFmt = new Intl.DateTimeFormat('de-DE', {
    day: '2-digit',
    month: 'long',
    year: 'numeric',
  });
  private readonly timeFmt = new Intl.DateTimeFormat('de-DE', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
  private readonly utcFmt = new Intl.DateTimeFormat('de-DE', {
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'UTC',
  });

  private readonly tmpWorld = new THREE.Vector3();
  private readonly tmpGroundDir = new THREE.Vector3();
  private readonly tmpMoonPos = new THREE.Vector3();
  private readonly tmpCamFromMoon = new THREE.Vector3();
  private readonly tmpSiteNorm = new THREE.Vector3();
  private readonly pinPosCache = new WeakMap<HTMLElement, { x: number; y: number; vis: boolean }>();

  private showPinAt(el: HTMLElement, x: number, y: number): void {
    const rec = this.pinPosCache.get(el);
    if (!rec) {
      el.style.display = 'inline-flex';
      el.style.setProperty('--px', `${x.toFixed(1)}px`);
      el.style.setProperty('--py', `${y.toFixed(1)}px`);
      this.pinPosCache.set(el, { x, y, vis: true });
      return;
    }
    if (!rec.vis) {
      el.style.display = 'inline-flex';
      rec.vis = true;
    }
    if (Math.abs(x - rec.x) >= 0.2 || Math.abs(y - rec.y) >= 0.2) {
      el.style.setProperty('--px', `${x.toFixed(1)}px`);
      el.style.setProperty('--py', `${y.toFixed(1)}px`);
      rec.x = x;
      rec.y = y;
    }
  }

  private hidePin(el: HTMLElement): void {
    const rec = this.pinPosCache.get(el);
    if (rec && !rec.vis) return;
    el.style.display = 'none';
    if (rec) {
      rec.vis = false;
    } else {
      this.pinPosCache.set(el, { x: -9999, y: -9999, vis: false });
    }
  }

  constructor(private readonly callbacks: HudCallbacks) {
    this.bindEvents();
    this.buildSolarPins();
    this.rebuildDock();
  }

  private bindEvents(): void {
    this.togglePanelBtn.addEventListener('click', () => {
      const collapsed = this.uiRoot.classList.toggle('collapsed');
      document.body.classList.toggle('ui-collapsed', collapsed);
      this.togglePanelBtn.textContent = collapsed ? '▸' : '▾';
    });

    for (const pill of this.domainPills) {
      pill.addEventListener('click', () => {
        const d = pill.dataset.domain as SpaceDomain;
        this.callbacks.onSwitchDomain(d);
      });
    }

    this.pauseBtn.addEventListener('click', () => this.callbacks.onTogglePause());
    document.getElementById('nowBtn')!.addEventListener('click', () => this.callbacks.onResetNow());
    document.getElementById('overviewBtn')!.addEventListener('click', () => this.callbacks.onOverview());
    document.getElementById('flySolBtn')!.addEventListener('click', () => this.callbacks.onFlyToSol());
    document
      .getElementById('interstellarOverviewBtn')!
      .addEventListener('click', () => this.callbacks.onInterstellarOverview());
    document
      .getElementById('galaxyOverviewBtn')!
      .addEventListener('click', () => this.callbacks.onGalaxyOverview());
    document
      .getElementById('localGroupBtn')!
      .addEventListener('click', () => this.callbacks.onLocalGroupOverview());
    document
      .getElementById('cosmosOverviewBtn')!
      .addEventListener('click', () => this.callbacks.onCosmosOverview());
    document
      .getElementById('laniakeaBtn')!
      .addEventListener('click', () => this.callbacks.onLaniakeaOverview());
    document
      .getElementById('cosmicWebBtn')!
      .addEventListener('click', () => this.callbacks.onCosmicWebOverview());
    document
      .getElementById('universeCmbBtn')!
      .addEventListener('click', () => this.callbacks.onUniverseCmbOverview());

    this.speedSlider.addEventListener('input', () => {
      const exp = parseFloat(this.speedSlider.value);
      const factor = Math.pow(10, exp);
      this.speedVal.textContent = this.formatSpeed(factor);
      this.callbacks.onSpeedChange(factor);
    });

    for (const pill of this.modePills) {
      pill.addEventListener('click', () => {
        const mode = pill.dataset.mode as ScaleMode;
        this.callbacks.onScaleMode(mode);
      });
    }

    this.scaleSlider.addEventListener('input', () => {
      this.callbacks.onScaleSlider(parseFloat(this.scaleSlider.value));
    });

    this.orbitsToggle.addEventListener('change', () => this.callbacks.onToggleOrbits(this.orbitsToggle.checked));
    this.nebulaeToggle.addEventListener('change', () => {
      this.nebulaeEnabled = this.nebulaeToggle.checked;
      this.callbacks.onToggleNebulae(this.nebulaeEnabled);
    });
    this.gridToggle.addEventListener('change', () => this.callbacks.onToggleGrid(this.gridToggle.checked));
    this.labelsToggle.addEventListener('change', () => {
      this.labelsEnabled = this.labelsToggle.checked;
      this.pinsLayer.classList.toggle('hidden', !this.labelsEnabled);
      this.callbacks.onToggleLabels(this.labelsEnabled);
    });
    this.constellationsToggle.addEventListener('change', () =>
      this.callbacks.onToggleConstellations(this.constellationsToggle.checked)
    );
    this.starsToggle.addEventListener('change', () => this.callbacks.onToggleStars(this.starsToggle.checked));
    this.galaxyToggle.addEventListener('change', () => this.callbacks.onToggleGalaxy(this.galaxyToggle.checked));
    this.galaxyBright.addEventListener('input', () =>
      this.callbacks.onGalaxyBrightness(parseFloat(this.galaxyBright.value))
    );
    for (const pill of this.stylePills) {
      pill.addEventListener('click', () => {
        const style = pill.dataset.mwstyle as MilkyWayStyle;
        for (const p of this.stylePills) p.classList.toggle('active', p === pill);
        this.callbacks.onMilkyWayStyle(style);
      });
    }
    this.lightPulseToggle.addEventListener('change', () => {
      this.lightPulseStatus.classList.toggle('hidden', !this.lightPulseToggle.checked);
      this.callbacks.onToggleLightPulse(this.lightPulseToggle.checked);
    });

    this.infoActionBtn.addEventListener('click', () => {
      if (!this.currentSelection) return;
      if (this.currentSelection.type === 'body' && this.currentSelection.id === 'earth') {
        if (this.earthOrbitActive) this.callbacks.onExitEarthOrbit();
        else this.callbacks.onEnterEarthOrbit();
        return;
      }
      if (this.currentSelection.type === 'body' && this.currentSelection.id === 'mars') {
        if (this.groundSite === 'mars' && this.groundMode !== 'none') this.callbacks.onLaunchFromMars();
        else this.callbacks.onLandMarsRover();
        return;
      }
      if (this.currentSelection.type === 'body' && this.currentSelection.id === 'moon') {
        if (this.groundSite === 'moon' && this.groundMode !== 'none') this.callbacks.onLaunchFromMoon();
        else this.callbacks.onLandMoonSite(this.activeMoonSurfaceSite);
        return;
      }
      this.callbacks.onFlyToSelection(this.currentSelection);
    });

    const triggerInfoAction = () => {
      if (!this.infoActionBtn.classList.contains('hidden')) {
        this.infoActionBtn.click();
      }
    };
    this.infoName.addEventListener('click', triggerInfoAction);
    this.infoSub.addEventListener('click', triggerInfoAction);
    this.infoDesc.addEventListener('click', triggerInfoAction);

    this.issSunlitBtn.addEventListener('click', () => this.callbacks.onIssJumpSunlit());
    this.issResetBtn.addEventListener('click', () => this.callbacks.onIssResetLive());
    this.issExitBtn.addEventListener('click', () => this.callbacks.onExitEarthOrbit());

    for (const pill of this.issSpeedPills) {
      pill.addEventListener('click', () => {
        const mult = parseFloat(pill.dataset.speed ?? '1');
        for (const p of this.issSpeedPills) p.classList.toggle('active', p === pill);
        this.callbacks.onIssOverridesChange({ speedMultiplier: mult });
      });
    }

    this.issPhaseSlider.addEventListener('input', () => {
      const deg = parseFloat(this.issPhaseSlider.value);
      this.issPhaseVal.textContent = `${deg >= 0 ? '+' : ''}${Math.round(deg)}°`;
      this.callbacks.onIssOverridesChange({ phaseOffsetDeg: deg });
    });

    this.issAltSlider.addEventListener('input', () => {
      const km = parseFloat(this.issAltSlider.value);
      this.issAltVal.textContent = `${Math.round(km).toLocaleString('de-DE')} km`;
      this.callbacks.onIssOverridesChange({ altitudeKm: km });
    });

    this.issIncSlider.addEventListener('input', () => {
      const deg = parseFloat(this.issIncSlider.value);
      this.issIncVal.textContent = `${deg.toFixed(1).replace('.', ',')}°`;
      this.callbacks.onIssOverridesChange({ inclinationDeg: deg });
    });

    document.getElementById('infoClose')!.addEventListener('click', () => this.callbacks.onClearInfo());
    this.canopyBtn.addEventListener('click', () => {
      const active = this.callbacks.onToggleCanopy();
      this.setCanopyActive(active);
    });
    this.cinemaModeBtn.addEventListener('click', () => this.callbacks.onToggleCinema());
    this.cinemaExitBtn.addEventListener('click', () => this.callbacks.onToggleCinema());
    this.qualityBtn.addEventListener('click', () => this.callbacks.onCycleQuality());
    this.soundToggleBtn.addEventListener('click', () => {
      const on = this.callbacks.onToggleSound();
      this.soundToggleBtn.textContent = on ? '🔊 Klang' : '🔇 Klang';
      this.soundToggleBtn.classList.toggle('active', on);
    });
    this.vrBtn.addEventListener('click', () => this.callbacks.onStartVr());
    this.mrBtn.addEventListener('click', () => this.callbacks.onStartMr());

    this.journeyPlayBtn.addEventListener('click', () => this.callbacks.onJourneyTogglePlay());
    this.journeyPrevBtn.addEventListener('click', () => this.callbacks.onJourneyPrev());
    this.journeyNextBtn.addEventListener('click', () => this.callbacks.onJourneyNext());
    this.journeyStopBtn.addEventListener('click', () => this.callbacks.onJourneyStop());
    this.journeyReverseBtn.addEventListener('click', () => this.callbacks.onJourneyReverse());
    this.journeyPresetCompact.addEventListener('click', () => this.callbacks.onSetJourneyPreset('compact'));
    this.journeyPresetExtended.addEventListener('click', () => this.callbacks.onSetJourneyPreset('extended'));
    this.journeyToggleStages.addEventListener('click', () => {
      this.journeyStagesOpen = !this.journeyStagesOpen;
      this.journeyStagesDrawer.classList.toggle('hidden', !this.journeyStagesOpen);
      const count = this.journeyPreset === 'extended' ? EXTENDED_JOURNEY_STAGES.length : JOURNEY_STAGES.length;
      this.journeyToggleStages.textContent = this.journeyStagesOpen
        ? `${count} Stufen ▾`
        : `${count} Stufen ▸`;
    });

    this.jbPrev.addEventListener('click', () => this.callbacks.onJourneyPrev());
    this.jbPlayPause.addEventListener('click', () => this.callbacks.onJourneyTogglePlay());
    this.jbNext.addEventListener('click', () => this.callbacks.onJourneyNext());
    this.jbClose.addEventListener('click', () => this.callbacks.onJourneyStop());

    this.rebuildJourneyStageGrid('compact');

    this.geltingDikeBtn.addEventListener('click', () => {
      if (this.groundSite === 'gelting' && (this.groundMode === 'standing' || this.groundMode === 'landing')) {
        this.callbacks.onLaunchFromDike();
      } else {
        this.callbacks.onLandGeltingDike();
      }
    });
    this.dustupsLandBtn.addEventListener('click', () => {
      if (this.groundSite === 'dustups' && (this.groundMode === 'standing' || this.groundMode === 'landing')) {
        this.callbacks.onLaunchFromEarthSite('dustups');
      } else {
        this.callbacks.onLandDustups();
      }
    });
    this.irhoudLandBtn.addEventListener('click', () => {
      if (this.groundSite === 'irhoud' && (this.groundMode === 'standing' || this.groundMode === 'landing')) {
        this.callbacks.onLaunchFromEarthSite('irhoud');
      } else {
        this.callbacks.onLandIrhoud();
      }
    });
    this.siteInfoBtn.addEventListener('click', () => {
      document.getElementById('journalTitle')!.textContent = this.earthSiteTitle.textContent;
      document.getElementById('dustupsNotes')!.hidden = this.groundSite !== 'dustups';
      document.getElementById('irhoudNotes')!.hidden = this.groundSite !== 'irhoud';
      this.journal.showModal();
      this.journal.scrollTop = 0;
    });
    this.journal.addEventListener('keydown', e => {
      if (e.code !== 'KeyH') e.stopPropagation();
    });
    for (const [i, find] of IRHOUD_FINDS.entries()) {
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = find.name;
      button.addEventListener('click', () => this.callbacks.onIrhoudFind(i));
      this.irhoudObjects.append(button);
    }
    const putBack = document.createElement('button');
    putBack.type = 'button';
    putBack.textContent = 'Zurücklegen (Esc)';
    putBack.addEventListener('click', () => this.callbacks.onIrhoudFind(-1));
    this.irhoudObjects.append(putBack);
    document.getElementById('irhoudFaceBtn')!.addEventListener('click', () => {
      this.callbacks.onIrhoudView(true);
      const ancient = this.irhoudTimeBtn.getAttribute('aria-pressed') === 'true';
      this.irhoudObjects.classList.toggle('hidden', ancient);
      if (ancient) this.irhoudCaption.textContent = 'Feuer am Fels · Die Hitze setzte die innere Uhr der Feuersteine zurück. Ihr letztes Erhitzen ließ sich rund 315.000 Jahre später datieren.';
    });
    document.getElementById('irhoudPlainBtn')!.addEventListener('click', () => {
      this.callbacks.onIrhoudView(false);
      this.irhoudObjects.classList.add('hidden');
      if (this.irhoudTimeBtn.getAttribute('aria-pressed') === 'true') this.syncIrhoudTime(true);
    });
    this.irhoudTimeBtn.addEventListener('click', () => {
      const active = this.irhoudTimeBtn.getAttribute('aria-pressed') !== 'true';
      this.callbacks.onIrhoudTime(active);
      this.syncIrhoudTime(active);
      this.irhoudObjects.classList.toggle('hidden', active);
    });
    this.earthSiteDayBtn.addEventListener('click', () => {
      if (this.groundSite === 'dustups' || this.groundSite === 'irhoud') {
        this.callbacks.onEarthSiteDayMode(this.groundSite);
      }
    });
    this.earthSiteSunsetBtn.addEventListener('click', () => {
      if (this.groundSite === 'dustups' || this.groundSite === 'irhoud') {
        this.callbacks.onEarthSiteSunsetMode(this.groundSite);
      }
    });
    this.earthSiteNightBtn.addEventListener('click', () => {
      if (this.groundSite === 'dustups' || this.groundSite === 'irhoud') {
        this.callbacks.onEarthSiteNightMode(this.groundSite);
      }
    });
    this.earthSiteLiveBtn.addEventListener('click', () => {
      this.callbacks.onEarthSiteLiveMode();
    });
    this.earthSiteDroneBtn.addEventListener('click', () => {
      const active = this.callbacks.onToggleDikeDrone();
      this.syncDikeDroneBtn(active);
    });
    this.earthSiteLaunchBtn.addEventListener('click', () => {
      if (this.groundSite === 'dustups' || this.groundSite === 'irhoud') {
        this.callbacks.onLaunchFromEarthSite(this.groundSite);
      }
    });
    this.dikeDayBtn.addEventListener('click', () => {
      this.dikeTimeSlider.value = '0';
      this.callbacks.onDikeDayMode();
    });
    this.dikeSunsetBtn.addEventListener('click', () => {
      this.dikeTimeSlider.value = '0';
      this.callbacks.onDikeSunsetMode();
    });
    this.dikeNightBtn.addEventListener('click', () => {
      this.dikeTimeSlider.value = '0';
      this.callbacks.onDikeNightMode();
    });
    this.dikeLiveBtn.addEventListener('click', () => {
      this.callbacks.onDikeLiveMode();
    });
    this.dikeSpotsMenuBtn.addEventListener('click', () => {
      this.openDikeMenu(this.activeDikeMenu === 'spots' ? null : 'spots');
    });
    this.dikeDroneBtn.addEventListener('click', () => {
      const active = this.callbacks.onToggleDikeDrone();
      this.syncDikeDroneBtn(active);
    });
    this.dikeExtrasMenuBtn.addEventListener('click', () => {
      this.openDikeMenu(this.activeDikeMenu === 'extras' ? null : 'extras');
    });
    this.dikeSpotBtn.addEventListener('click', () => {
      this.callbacks.onDikeSelectSpot('entrance');
      this.syncDikeSpotBtn('entrance');
      this.openDikeMenu(null);
    });
    this.dikeCenterBtn.addEventListener('click', () => {
      this.callbacks.onDikeSelectSpot('dike');
      this.syncDikeSpotBtn('dike');
      this.openDikeMenu(null);
    });
    this.dikeBeachBtn.addEventListener('click', () => {
      this.callbacks.onDikeSelectSpot('beach');
      this.syncDikeSpotBtn('beach');
      this.openDikeMenu(null);
    });
    this.dikePondBtn.addEventListener('click', () => {
      this.callbacks.onDikeSelectSpot('pond');
      this.syncDikeSpotBtn('pond');
      this.openDikeMenu(null);
    });
    this.dikePlatz162Btn.addEventListener('click', () => {
      this.callbacks.onDikeSelectSpot('platz162');
      this.syncDikeSpotBtn('platz162');
      this.openDikeMenu(null);
    });
    this.dikeConstellationsBtn.addEventListener('click', () => {
      this.constellationsToggle.checked = !this.constellationsToggle.checked;
      this.callbacks.onToggleConstellations(this.constellationsToggle.checked);
      this.syncDikeConstellationBtn();
    });
    for (const mode of weatherModes) {
      this.dikeWeather.add(new Option(weatherLabels[mode], mode));
    }
    this.dikeWeather.addEventListener('change', () => {
      this.callbacks.onDikeWeather(weatherModes[this.dikeWeather.selectedIndex]);
    });
    this.dikeAuroraBtn.addEventListener('click', () => {
      const active = this.callbacks.onToggleDikeAurora();
      this.dikeAuroraBtn.style.borderColor = active ? '#66f7b0' : '';
      this.dikeAuroraBtn.style.background = active ? 'rgba(65, 224, 148, 0.28)' : '';
    });
    this.dikeMapStyleBtn.addEventListener('click', () => {
      this.dikeMapStyleBtn.textContent = this.callbacks.onCycleDikeMapStyle();
    });
    this.dikePanoBtn.addEventListener('click', () => this.dikePanoInput.click());
    this.dikePanoInput.addEventListener('change', () => {
      const file = this.dikePanoInput.files?.[0];
      if (!file) return;
      const objUrl = URL.createObjectURL(file);
      this.callbacks.onUploadDikePano(objUrl);
      this.dikePanoYawWrap.classList.remove('hidden');
      this.dikePanoBtn.style.borderColor = 'var(--accent)';
      this.dikePanoBtn.style.background = 'rgba(120, 176, 255, 0.30)';
    });
    this.dikePanoYawSlider.addEventListener('input', () => {
      const deg = parseFloat(this.dikePanoYawSlider.value);
      this.dikePanoYawVal.textContent = `${Math.round(deg)}°`;
      this.callbacks.onDikePanoYawChange(deg);
    });
    this.dikeLaunchBtn.addEventListener('click', () => this.callbacks.onLaunchFromDike());
    this.dikeTimeSlider.addEventListener('input', () => {
      this.callbacks.onDikeTimeOffsetHours(parseFloat(this.dikeTimeSlider.value));
    });

    this.marsDayBtn.addEventListener('click', () => {
      this.callbacks.onMarsDayMode();
      this.marsDayBtn.style.borderColor = 'var(--accent)';
      this.marsSunsetBtn.style.borderColor = '';
    });
    this.marsSunsetBtn.addEventListener('click', () => {
      this.callbacks.onMarsSunsetMode();
      this.marsSunsetBtn.style.borderColor = 'var(--accent)';
      this.marsDayBtn.style.borderColor = '';
    });
    this.marsLaunchBtn.addEventListener('click', () => this.callbacks.onLaunchFromMars());
    this.marsLandBtn.addEventListener('click', () => {
      if (this.groundSite === 'mars' && (this.groundMode === 'standing' || this.groundMode === 'landing')) {
        this.callbacks.onLaunchFromMars();
      } else {
        this.callbacks.onLandMarsRover();
      }
    });

    this.moonLandBtn.addEventListener('click', () => {
      if (this.groundSite === 'moon' && (this.groundMode === 'standing' || this.groundMode === 'landing')) {
        this.callbacks.onLaunchFromMoon();
      } else {
        this.callbacks.onLandMoonSite(this.activeMoonSurfaceSite);
      }
    });
    this.moonLaunchBtn.addEventListener('click', () => this.callbacks.onLaunchFromMoon());
    for (const btn of this.moonSiteBtns) {
      btn.addEventListener('click', () => {
        const sid = btn.dataset.moonSite as MoonSurfaceSiteId | undefined;
        if (!sid || !MOON_SURFACE_SITES[sid]) return;
        this.syncMoonSurfaceSiteUi(sid);
        this.callbacks.onSelectMoonSurfaceSite(sid);
      });
    }

    // Close open submenu drawers cleanly when interacting with the 3D scene outside HUD docks
    window.addEventListener('pointerdown', (e) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.closest('#dock') || target.closest('#geltingDikePanel'))) return;
      if (this.activeDockMenu !== null) {
        this.activeDockMenu = null;
        this.renderDockSubmenu();
      }
      if (this.activeDikeMenu !== null) {
        this.openDikeMenu(null);
      }
    });
  }

  private openDikeMenu(menu: 'spots' | 'extras' | null): void {
    this.activeDikeMenu = menu;
    this.dikeSubmenuDrawer.classList.toggle('hidden', menu === null);
    this.dikeSpotsPane.classList.toggle('hidden', menu !== 'spots');
    this.dikeExtrasPane.classList.toggle('hidden', menu !== 'extras');
    this.dikeSpotsMenuBtn.classList.toggle('active', menu === 'spots');
    this.dikeExtrasMenuBtn.classList.toggle('active', menu === 'extras');
    this.dikeSpotsMenuBtn.textContent = `${DIKE_SPOT_LABELS[this.activeDikeSpot]} ${menu === 'spots' ? '▴' : '▾'}`;
    this.dikeExtrasMenuBtn.textContent =
      menu === 'extras' ? '⚙️ Himmel & Optionen ▴' : '⚙️ Himmel & Optionen ▾';
  }

  private syncDikeConstellationBtn(): void {
    this.dikeConstellationsBtn.style.borderColor = this.constellationsToggle.checked
      ? 'var(--accent)'
      : '';
    this.dikeConstellationsBtn.style.background = this.constellationsToggle.checked
      ? 'rgba(120, 176, 255, 0.34)'
      : '';
  }

  public syncDikeDroneBtn(active: boolean): void {
    this.dikeDroneBtn.textContent = active ? '🚶 Laufen (F)' : '🚁 Drohne (F)';
    this.dikeDroneBtn.style.borderColor = active ? '#66f7b0' : '';
    this.dikeDroneBtn.style.background = active ? 'rgba(65, 224, 148, 0.28)' : '';
    this.earthSiteDroneBtn.textContent = active ? '🚶 Laufen (F)' : '🚁 Drohne (F)';
    this.earthSiteDroneBtn.style.borderColor = active ? '#66f7b0' : '';
    this.earthSiteDroneBtn.style.background = active ? 'rgba(65, 224, 148, 0.28)' : '';
  }

  private buildSolarPins(): void {
    const createPin = (id: string, name: string, color: string) => {
      const btn = document.createElement('button');
      btn.className = 'planet-pin';
      btn.style.setProperty('--pin-color', color);
      btn.innerHTML = `<span class="dot"></span><span>${name}</span>`;
      btn.addEventListener('pointerdown', (e) => e.stopPropagation());
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        this.callbacks.onSelectBody(id);
      });
      if (id === 'earth') {
        btn.addEventListener('dblclick', (e) => {
          e.stopPropagation();
          this.callbacks.onEnterEarthOrbit();
        });
      }
      this.pinsLayer.appendChild(btn);
      this.solarPinEls.set(id, btn);
    };

    createPin('sun', SUN_DATA.name, '#ffd27a');
    for (const p of PLANETS) {
      createPin(p.id, p.name, p.orbitColor);
      for (const m of p.moons) {
        createPin(m.id, m.name, m.color);
      }
    }
    createPin('l2', 'L2 · Teleskope', '#8ad6ff');
    createPin('didymos', 'Didymos (DART)', '#e3be8a');
    createPin('comet', 'Komet', '#7ae4ff');
    for (const ex of DWARF_EXOTIC_CATALOG) {
      createPin(`exotic:${ex.id}`, ex.shortLabel, ex.color);
    }
    for (const sc of SPACECRAFT_CATALOG) {
      createPin(`sc:${sc.id}`, sc.name, sc.color);
    }
    for (const site of LUNAR_LANDING_SITES) {
      const btn = document.createElement('button');
      btn.className = 'planet-pin lunar-site-pin';
      btn.style.setProperty('--pin-color', site.accentColor);
      btn.innerHTML = `<span class="dot"></span><span>${site.shortLabel}</span>`;
      btn.addEventListener('pointerdown', (e) => e.stopPropagation());
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        this.callbacks.onSelectLunarSite(site);
      });
      this.pinsLayer.appendChild(btn);
      this.lunarSitePinEls.set(site.id, btn);
    }

    for (const neb of NEBULAE) {
      if (!neb.featuredInSky) continue;
      const btn = document.createElement('button');
      btn.className = 'planet-pin nebula-pin';
      btn.style.setProperty('--pin-color', neb.primaryColor);
      btn.innerHTML = `<span class="dot"></span><span>${neb.name}</span>`;
      btn.addEventListener('pointerdown', (e) => e.stopPropagation());
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const sel: Selection = { type: 'nebula', nebula: neb };
        this.setSelection(sel, new Date());
        this.callbacks.onFlyToSelection(sel);
      });
      this.pinsLayer.appendChild(btn);
      this.skyNebulaPinEls.set(neb.id, btn);
    }
  }

  public ensureInterstellarPins(interstellarScene: InterstellarScene): void {
    if (this.interstellarPinsBuilt) return;
    if (interstellarScene.starHandles.length === 0) return;
    this.interstellarPinsBuilt = true;

    const addPin = (
      key: string,
      label: string,
      color: string,
      cls: string,
      landmarkId: string,
      shortLabel?: string
    ) => {
      const btn = document.createElement('button');
      btn.className = `planet-pin ${cls}`;
      btn.style.setProperty('--pin-color', color);
      const nameSpan = document.createElement('span');
      nameSpan.textContent = label;
      const distSpan = document.createElement('span');
      distSpan.className = 'pin-dist';
      btn.append(document.createElement('span'), nameSpan, distSpan);
      btn.firstElementChild!.className = 'dot';
      btn.style.display = 'none';
      btn.addEventListener('pointerdown', (e) => e.stopPropagation());
      btn.addEventListener('pointerenter', () => {
        this.hoveredPinKey = key;
      });
      btn.addEventListener('pointerleave', () => {
        if (this.hoveredPinKey === key) this.hoveredPinKey = null;
      });
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        this.callbacks.onSelectLandmark(landmarkId);
      });
      this.pinsLayer.appendChild(btn);
      this.interstellarPinEls.set(key, {
        el: btn,
        nameSpan,
        distSpan,
        fullLabel: label,
        shortLabel,
      });
    };

    addPin('sol', 'Sol (Sonnensystem)', '#ffd27a', '', 'sol');
    addPin('gal:sgr-a', 'Sagittarius A* (Zentrum)', '#ffbd66', '', 'gal:sgr-a');
    addPin('gal:milky-way', 'Milchstraße', '#ffd98e', 'galaxy-home-pin', 'gal:milky-way');
    addPin('gal:lmc', 'Gr. Magellansche Wolke', '#9fc4ff', 'galaxy-pin', 'gal:lmc', 'LMC');
    addPin('gal:smc', 'Kl. Magellansche Wolke', '#9fc4ff', 'galaxy-pin', 'gal:smc', 'SMC');
    addPin('gal:virgo', 'Virgo-Haufen', '#ffc77d', 'galaxy-pin', 'gal:virgo', 'Virgo');
    addPin('gal:laniakea', 'Laniakea-Superhaufen', '#ffb469', 'galaxy-pin', 'gal:laniakea', 'Laniakea');
    addPin('gal:coma', 'Coma-Haufen', '#ffc77d', 'galaxy-pin', 'gal:coma', 'Coma');
    addPin('gal:shapley', 'Shapley-Superhaufen', '#ff9e5c', 'galaxy-pin', 'gal:shapley', 'Shapley');

    for (const g of interstellarScene.extragalacticScene.galaxyHandles) {
      addPin(
        `ext:${g.galaxy.id}`,
        g.galaxy.name,
        g.galaxy.primaryColor,
        'galaxy-pin',
        `ext:${g.galaxy.id}`,
        g.galaxy.shortLabel
      );
    }

    for (const n of interstellarScene.nebulaHandles) {
      addPin(`neb:${n.nebula.id}`, n.nebula.name, n.nebula.primaryColor, 'nebula-pin', `neb:${n.nebula.id}`);
    }

    // Register clickable pins for ALL 28 landmark stars (including Barnards Stern)
    for (const st of interstellarScene.starHandles) {
      addPin(`star:${st.star.name}`, st.labelDe, '#a6d2ff', 'star-pin', `star:${st.star.name}`);
    }

    // Register Paket 2 Sternen-Zoo pins
    for (const ex of EXOTIC_STARS_CATALOG) {
      addPin(`exstar:${ex.id}`, ex.shortLabel, ex.color, 'star-pin', `exstar:${ex.id}`);
    }

    // Register Paket 3 3D-Skulpturen pins
    for (const sc of DEEP_SKY_SCULPTURES_CATALOG) {
      addPin(`dsculpt:${sc.id}`, sc.shortLabel, sc.color, 'nebula-pin', `dsculpt:${sc.id}`);
    }

    // Register Paket 4 Extrem-Kosmos pins
    for (const ec of EXTREME_COSMOS_CATALOG) {
      addPin(`extcos:${ec.id}`, ec.shortLabel, ec.color, 'galaxy-pin', `extcos:${ec.id}`, ec.shortLabel);
    }
  }

  public setDomain(domain: SpaceDomain): void {
    this.domain = domain;
    this.hoveredPinKey = null;
    this.activeDockMenu = null;
    for (const pill of this.domainPills) {
      pill.classList.toggle('active', pill.dataset.domain === domain);
    }
    for (const el of this.solarOnlyEls) {
      if (el === this.lightPulseStatus) {
        el.classList.toggle('hidden', domain !== 'solar-system' || !this.lightPulseToggle.checked);
      } else {
        el.classList.toggle('hidden', domain !== 'solar-system');
      }
    }
    for (const el of this.interstellarOnlyEls) {
      el.classList.toggle('hidden', domain !== 'interstellar');
    }

    this.hintEl.textContent =
      domain === 'interstellar'
        ? 'Ziehen = drehen · Scrollen = zoomen · WASD / Q-E (+Shift) = Raumflug · Klick auf Stern/Nebel = hinfliegen · Esc = Übersicht'
        : this.earthOrbitActive
          ? 'Ziehen = in Kuppel umschauen · Scrollen = Flughöhe (weit heraus = verlassen) · Esc = ISS-Orbit verlassen'
          : 'Ziehen = drehen · Scrollen = zoomen · Klick auf Planet/Nebel/Stern = Fokus · Doppelklick Erde = ISS-Orbit · Esc = Übersicht';

    this.syncBottomPanels();
    this.rebuildDock();
    this.hideUnusedPins();
  }

  private syncBottomPanels(): void {
    if (this.inXr || this.groundMode !== 'standing') this.journal.close();
    if (this.inXr) {
      this.dock.classList.add('hidden');
      this.issOrbitPanel.classList.add('hidden');
      this.geltingDikePanel.classList.add('hidden');
      this.marsSurfacePanel.classList.add('hidden');
      this.moonSurfacePanel.classList.add('hidden');
      this.earthSitePanel.classList.add('hidden');
      return;
    }
    const standingGelting = this.groundMode === 'standing' && this.groundSite === 'gelting';
    const standingMars = this.groundMode === 'standing' && this.groundSite === 'mars';
    const standingMoon = this.groundMode === 'standing' && this.groundSite === 'moon';
    const standingEarthSite =
      this.groundMode === 'standing' && (this.groundSite === 'dustups' || this.groundSite === 'irhoud');
    const showIss =
      this.groundMode === 'none' && this.domain === 'solar-system' && this.earthOrbitActive;
    const showDock =
      this.groundMode === 'none' && !(this.domain === 'solar-system' && this.earthOrbitActive);

    this.geltingDikePanel.classList.toggle('hidden', !standingGelting);
    this.marsSurfacePanel.classList.toggle('hidden', !standingMars);
    this.moonSurfacePanel.classList.toggle('hidden', !standingMoon);
    this.earthSitePanel.classList.toggle('hidden', !standingEarthSite);
    this.issOrbitPanel.classList.toggle('hidden', !showIss);
    this.dock.classList.toggle('hidden', !showDock);
  }

  private hideUnusedPins(): void {
    this.hoveredPinKey = null;
    for (const el of this.groundSkyPinEls.values()) this.hidePin(el);
    for (const el of this.lunarSitePinEls.values()) this.hidePin(el);
    if (this.domain === 'interstellar') {
      for (const el of this.solarPinEls.values()) this.hidePin(el);
      for (const el of this.skyNebulaPinEls.values()) this.hidePin(el);
    } else {
      for (const p of this.interstellarPinEls.values()) this.hidePin(p.el);
    }
  }

  private toggleDockMenu(menuId: DockMenuId | null): void {
    this.activeDockMenu = this.activeDockMenu === menuId ? null : menuId;
    this.renderDockSubmenu();
  }

  private isSelectionInDockMenu(menuId: DockMenuId, sel: Selection): boolean {
    if (!sel) return false;
    switch (menuId) {
      case 'solar-small':
        return (
          sel.type === 'body' &&
          (sel.id === 'didymos' || sel.id === 'comet' || sel.id.startsWith('exotic:'))
        );
      case 'solar-probes':
        return sel.type === 'spacecraft' || (sel.type === 'body' && sel.id === 'l2');
      case 'inter-local': {
        const key =
          sel.type === 'sol'
            ? 'sol'
            : sel.type === 'star'
              ? `star:${sel.star.name}`
              : sel.type === 'nebula'
                ? `neb:${sel.nebula.id}`
                : sel.type === 'galactic'
                  ? `gal:${sel.id}`
                  : '';
        return INTER_LOCAL_IDS.has(key);
      }
      case 'inter-exotic-stars':
        return sel.type === 'exoticStar';
      case 'inter-deep-sky':
        return sel.type === 'deepSkySculpture';
      case 'inter-extreme':
        return sel.type === 'extremeCosmos';
      case 'inter-galaxies':
        return sel.type === 'galaxy';
      case 'inter-cosmos':
        return sel.type === 'galactic' && INTER_COSMOS_IDS.has(`gal:${sel.id}`);
    }
  }

  private rebuildDock(): void {
    this.planetDock.innerHTML = '';
    this.moonDock.classList.add('hidden');
    this.dockChips.clear();
    this.dockMenuTriggers.clear();

    const addChip = (id: string, label: string, extraCls: string, onClick: () => void) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `dock-chip ${extraCls}`.trim();
      btn.textContent = label;
      btn.addEventListener('click', onClick);
      this.planetDock.appendChild(btn);
      this.dockChips.set(id, btn);
      return btn;
    };

    const addMenuTrigger = (menuId: DockMenuId, baseLabel: string) => {
      const btn = addChip(`__menu:${menuId}`, `${baseLabel} ▾`, 'accent-chip menu-chip', () =>
        this.toggleDockMenu(menuId)
      );
      this.dockMenuTriggers.set(menuId, { chip: btn, baseLabel });
      return btn;
    };

    if (this.domain === 'solar-system') {
      addChip('sun', SUN_DATA.name, '', () => {
        this.activeDockMenu = null;
        this.callbacks.onSelectBody('sun');
      });
      for (const p of PLANETS) {
        addChip(p.id, p.name, '', () => {
          this.activeDockMenu = null;
          this.callbacks.onSelectBody(p.id);
        });
      }
      addMenuTrigger('solar-small', '☄️ Kleinkörper');
      addMenuTrigger('solar-probes', '🛰️ Sonden & L2');
      const earthChip = this.dockChips.get('earth');
      if (earthChip) {
        earthChip.addEventListener('dblclick', () => this.callbacks.onEnterEarthOrbit());
      }
      addChip('__starflight', '→ Sternenflug', 'accent-chip', () =>
        this.callbacks.onSwitchDomain('interstellar')
      );
    } else {
      addChip('__toSolar', '← Sonnensystem', 'accent-chip', () =>
        this.callbacks.onSwitchDomain('solar-system')
      );
      addChip('gal:milky-way', '🌌 Milchstraße', 'home-chip', () => {
        this.activeDockMenu = null;
        this.callbacks.onSelectLandmark('gal:milky-way');
      });
      addMenuTrigger('inter-local', '⭐ Nahraum');
      addMenuTrigger('inter-exotic-stars', '✨ Sternen-Zoo');
      addMenuTrigger('inter-deep-sky', '🎨 Skulpturen');
      addMenuTrigger('inter-extreme', '🕳️ Extrem');
      addMenuTrigger('inter-galaxies', '🔭 Galaxien');
      addMenuTrigger('inter-cosmos', '🌐 Kosmos');
    }

    this.renderDockSubmenu();
  }

  private renderDockSubmenu(): void {
    for (const [menuId, { chip, baseLabel }] of this.dockMenuTriggers) {
      const isOpen = this.activeDockMenu === menuId;
      const hasActive = this.isSelectionInDockMenu(menuId, this.currentSelection);
      chip.textContent = `${baseLabel} ${isOpen ? '▴' : '▾'}`;
      chip.classList.toggle('active', isOpen);
      chip.classList.toggle('has-active', !isOpen && hasActive);
    }

    if (this.activeDockMenu === null) {
      if (this.domain === 'solar-system' && this.currentSelection) {
        if (this.currentSelection.type === 'lunarSite') {
          this.renderPlanetMoonsInDock('moon');
          return;
        }
        if (this.currentSelection.type === 'body') {
          this.renderPlanetMoonsInDock(this.currentSelection.id);
          return;
        }
      }
      this.moonDock.classList.add('hidden');
      return;
    }

    type SubChipSpec = {
      label: string;
      title?: string;
      active: boolean;
      onClick: () => void;
    };
    let drawerTitle = '';
    const items: SubChipSpec[] = [];

    switch (this.activeDockMenu) {
      case 'solar-small': {
        drawerTitle = 'Kleinkörper, Zwergplaneten & Kometen';
        items.push({
          label: '☄️ Didymos & DART',
          active: this.currentSelection?.type === 'body' && this.currentSelection.id === 'didymos',
          onClick: () => this.callbacks.onSelectBody('didymos'),
        });
        items.push({
          label: '☄️ Komet 67P',
          active: this.currentSelection?.type === 'body' && this.currentSelection.id === 'comet',
          onClick: () => this.callbacks.onSelectBody('comet'),
        });
        for (const ex of DWARF_EXOTIC_CATALOG) {
          items.push({
            label: ex.shortLabel,
            title: ex.name,
            active:
              this.currentSelection?.type === 'body' &&
              this.currentSelection.id === `exotic:${ex.id}`,
            onClick: () => this.callbacks.onSelectBody(`exotic:${ex.id}`),
          });
        }
        break;
      }
      case 'solar-probes': {
        drawerTitle = `Raumsonden (${SPACECRAFT_CATALOG.length}) & Lagrange L2`;
        items.push({
          label: '🛰️ L2 Lagrange',
          title: L2_INFO.name,
          active: this.currentSelection?.type === 'body' && this.currentSelection.id === 'l2',
          onClick: () => this.callbacks.onSelectBody('l2'),
        });
        for (const sc of SPACECRAFT_CATALOG) {
          items.push({
            label: sc.name,
            title: `${sc.agency} · ${sc.subtitle}`,
            active: this.currentSelection?.type === 'spacecraft' && this.currentSelection.id === sc.id,
            onClick: () => this.callbacks.onSelectBody(`sc:${sc.id}`),
          });
        }
        break;
      }
      case 'inter-local': {
        drawerTitle = 'Sterne, Nebel & Lokale Milchstraße';
        const activeLocalKey =
          this.currentSelection?.type === 'sol'
            ? 'sol'
            : this.currentSelection?.type === 'star'
              ? `star:${this.currentSelection.star.name}`
              : this.currentSelection?.type === 'nebula'
                ? `neb:${this.currentSelection.nebula.id}`
                : this.currentSelection?.type === 'galactic'
                  ? `gal:${this.currentSelection.id}`
                  : '';
        for (const lm of INTERSTELLAR_LANDMARKS) {
          if (!INTER_LOCAL_IDS.has(lm.id)) continue;
          items.push({
            label: lm.label,
            active: lm.id === activeLocalKey,
            onClick: () => this.callbacks.onSelectLandmark(lm.id),
          });
        }
        break;
      }
      case 'inter-exotic-stars': {
        drawerTitle = `Sternen-Zoo (${EXOTIC_STARS_CATALOG.length})`;
        const activeId =
          this.currentSelection?.type === 'exoticStar' ? this.currentSelection.exoticStar.id : null;
        for (const ex of EXOTIC_STARS_CATALOG) {
          items.push({
            label: ex.shortLabel,
            title: `${ex.name} · ${ex.distLy.toLocaleString('de-DE')} Lj`,
            active: ex.id === activeId,
            onClick: () => this.callbacks.onSelectLandmark(`exstar:${ex.id}`),
          });
        }
        break;
      }
      case 'inter-deep-sky': {
        drawerTitle = `3D-Skulpturen (${DEEP_SKY_SCULPTURES_CATALOG.length})`;
        const activeId =
          this.currentSelection?.type === 'deepSkySculpture'
            ? this.currentSelection.sculpture.id
            : null;
        for (const sc of DEEP_SKY_SCULPTURES_CATALOG) {
          items.push({
            label: sc.shortLabel,
            title: `${sc.name} · ${sc.distLy.toLocaleString('de-DE')} Lj`,
            active: sc.id === activeId,
            onClick: () => this.callbacks.onSelectLandmark(`dsculpt:${sc.id}`),
          });
        }
        break;
      }
      case 'inter-extreme': {
        drawerTitle = `Extrem-Kosmos (${EXTREME_COSMOS_CATALOG.length})`;
        const activeId =
          this.currentSelection?.type === 'extremeCosmos' ? this.currentSelection.object.id : null;
        for (const ec of EXTREME_COSMOS_CATALOG) {
          items.push({
            label: ec.shortLabel,
            title: `${ec.name} · ${this.formatDistLy(ec.distLy)}`,
            active: ec.id === activeId,
            onClick: () => this.callbacks.onSelectLandmark(`extcos:${ec.id}`),
          });
        }
        break;
      }
      case 'inter-galaxies': {
        drawerTitle = `Nachbargalaxien (${NEIGHBOR_GALAXIES.length})`;
        const activeId =
          this.currentSelection?.type === 'galaxy' ? this.currentSelection.galaxy.id : null;
        for (const gal of NEIGHBOR_GALAXIES) {
          const mioStr = (gal.distLy / 1_000_000).toFixed(1).replace('.', ',');
          items.push({
            label: `${gal.shortLabel} · ${mioStr}M`,
            title: `${gal.name} (${gal.catalog}) – ${mioStr} Mio. Lj`,
            active: gal.id === activeId,
            onClick: () => this.callbacks.onSelectLandmark(`ext:${gal.id}`),
          });
        }
        break;
      }
      case 'inter-cosmos': {
        drawerTitle = 'Großskaliger Kosmos & Universum';
        const activeId =
          this.currentSelection?.type === 'galactic' ? `gal:${this.currentSelection.id}` : null;
        for (const lm of INTERSTELLAR_LANDMARKS) {
          if (!INTER_COSMOS_IDS.has(lm.id)) continue;
          items.push({
            label: lm.label,
            active: lm.id === activeId,
            onClick: () => this.callbacks.onSelectLandmark(lm.id),
          });
        }
        break;
      }
    }

    this.moonDock.innerHTML = '';
    const head = document.createElement('div');
    head.className = 'dock-drawer-head';
    const titleEl = document.createElement('span');
    titleEl.className = 'dock-drawer-title';
    titleEl.textContent = drawerTitle;
    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'dock-drawer-close';
    closeBtn.title = 'Untermenü schließen';
    closeBtn.textContent = '×';
    closeBtn.addEventListener('click', () => this.toggleDockMenu(null));
    head.append(titleEl, closeBtn);

    const chipsWrap = document.createElement('div');
    chipsWrap.className = 'dock-drawer-chips';
    for (const item of items) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `dock-chip ${item.active ? 'active' : ''}`.trim();
      btn.textContent = item.label;
      if (item.title) btn.title = item.title;
      btn.addEventListener('click', item.onClick);
      chipsWrap.appendChild(btn);
    }

    this.moonDock.append(head, chipsWrap);
    this.moonDock.classList.remove('hidden');
  }

  public setXrSupport(support: { vr: boolean; ar: boolean }): void {
    this.vrBtn.disabled = !support.vr;
    this.vrBtn.title = support.vr
      ? 'In Meta Quest VR starten'
      : 'Kein WebXR-VR-Headset auf diesem Browser erkannt (auf Quest 3 aktiv)';

    this.mrBtn.disabled = !support.ar;
    this.mrBtn.title = support.ar
      ? 'Als Hologramm im Raum (Quest 3 Passthrough)'
      : 'Kein WebXR Mixed-Reality-Passthrough erkannt (auf Quest 3 aktiv)';
  }

  public setInXr(inXr: boolean): void {
    this.inXr = inXr;
    const els = [
      this.uiRoot,
      this.journeyBanner,
      document.getElementById('topRight')!,
      this.pinsLayer,
    ];
    for (const el of els) {
      if (inXr) {
        el.classList.add('hidden');
      } else if (el === this.journeyBanner) {
        el.classList.toggle('hidden', this.journeyBanner.dataset.active !== '1');
      } else {
        el.classList.remove('hidden');
      }
    }
    this.syncBottomPanels();
  }

  public syncIrhoudTime(active: boolean): void {
    document.getElementById('irhoudFaceBtn')!.textContent = active ? 'Zur Feuerstelle' : 'Zur Fundstelle';
    this.irhoudTimeBtn.setAttribute('aria-pressed', String(active));
    this.irhoudTimeBtn.textContent = active ? 'Zurück zur Grabung' : 'Steinzeit rekonstruieren';
    this.irhoudObjects.classList.add('hidden');
    this.showIrhoudFind(-1);
    if (active) {
      this.irhoudCaption.classList.remove('hidden');
      this.irhoudCaption.textContent = 'Rekonstruktion (~315.000 Jahre) · Unten in der Savanne ziehen Gazellen, Zebras, Gnus und Strauße zwischen den Akazien. Wo die Geier dicht kreisen, liegt Beute – erste Spuren von Ursache und Wirkung. Mit W/↑ kannst du noch näher an die Felskante treten.';
    }
  }

  public showIrhoudFind(index: number): void {
    const find = IRHOUD_FINDS[index];
    this.irhoudObjects.classList.toggle('inspecting', Boolean(find));
    this.irhoudCaption.classList.toggle('hidden', !find);
    this.irhoudCaption.textContent = find ? `Replik · ${find.name} · ${find.note} Ziehen zum Drehen.` : '';
    if (find) this.irhoudObjects.classList.remove('hidden');
    this.irhoudObjects.lastElementChild?.classList.toggle('hidden', !find);
  }

  public setCanopyActive(active: boolean): void {
    this.canopyBtn.classList.toggle('active', active);
  }

  public setCinemaMode(active: boolean): void {
    if (active) this.journal.close();
    document.body.classList.toggle('cinema-mode', active);
    this.cinemaModeBtn.classList.toggle('active', active);
    this.cinemaExitBtn.classList.toggle('hidden', !active);
  }

  public setQualityBadge(text: string): void {
    this.qualityBtn.textContent = text;
  }

  private rebuildJourneyStageGrid(preset: JourneyPreset): void {
    this.journeyPreset = preset;
    const stages = preset === 'extended' ? EXTENDED_JOURNEY_STAGES : JOURNEY_STAGES;
    this.journeyPresetCompact.classList.toggle('active', preset === 'compact');
    this.journeyPresetExtended.classList.toggle('active', preset === 'extended');
    this.journeyToggleStages.textContent = this.journeyStagesOpen
      ? `${stages.length} Stufen ▾`
      : `${stages.length} Stufen ▸`;
    this.journeyStageGrid.innerHTML = '';
    this.journeyStageBtns.length = 0;
    stages.forEach((stage, idx) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'journey-stage-btn';
      btn.textContent = stage.shortLabel;
      btn.title = `${stage.title} (${stage.scaleLabel})`;
      btn.addEventListener('click', () => this.callbacks.onJourneySelectStage(idx));
      this.journeyStageGrid.appendChild(btn);
      this.journeyStageBtns.push(btn);
    });
  }

  public updateJourneyUI(snap: JourneySnapshot, activeStageIndex: number | null): void {
    if (snap.preset !== this.journeyPreset) {
      this.rebuildJourneyStageGrid(snap.preset);
    }
    const uiKey = `${snap.preset}|${snap.phase}|${snap.direction}|${snap.running ? 1 : 0}|${activeStageIndex ?? -1}|${snap.stage.id}`;
    const bannerActive = snap.phase !== 'idle';

    if (uiKey !== this.lastJourneyUiKey) {
      this.lastJourneyUiKey = uiKey;
      this.journeyStageBtns.forEach((btn, idx) => {
        btn.classList.toggle('active', idx === activeStageIndex);
      });

      const showStepCtrls = bannerActive;
      this.journeyPrevBtn.classList.toggle('hidden', !showStepCtrls);
      this.journeyNextBtn.classList.toggle('hidden', !showStepCtrls);
      this.journeyStopBtn.classList.toggle('hidden', !showStepCtrls);

      this.journeyPlayBtn.classList.toggle('running', snap.running);
      this.journeyReverseBtn.classList.toggle('active', snap.direction === 'reverse' && bannerActive);
      if (snap.phase === 'idle') {
        this.journeyPlayBtn.textContent = '▶ Reise ab Erde';
      } else if (snap.phase === 'paused') {
        this.journeyPlayBtn.textContent = '▶ Reise weiter';
      } else if (snap.phase === 'completed') {
        this.journeyPlayBtn.textContent = '↺ Neu starten';
      } else {
        this.journeyPlayBtn.textContent = snap.direction === 'reverse' ? '⏸ Rückflug · Pause' : '⏸ Pause · Umsehen';
      }

      this.journeyBanner.dataset.active = bannerActive ? '1' : '0';
      this.journeyBanner.classList.toggle('hidden', !bannerActive);
      if (bannerActive) {
        const dirPrefix = snap.direction === 'reverse' ? '↩ ' : '';
        this.jbStep.textContent = `${dirPrefix}Stufe ${snap.stage.index} / ${snap.stageCount}`;
        this.jbScale.textContent = snap.stage.scaleLabel;
        this.jbTitle.textContent = snap.stage.title;
        this.jbCaption.textContent =
          snap.phase === 'completed'
            ? `${snap.stage.caption} (Reise komplett – frei steuerbar)`
            : snap.phase === 'paused'
              ? `${snap.stage.caption} — Pausiert: frei umschauen & zoomen (Taste P / Weiter).`
              : snap.stage.caption;
        this.jbDetail.textContent = snap.stage.detail;
        if (this.lastJourneyPillStageId !== snap.stage.id) {
          this.lastJourneyPillStageId = snap.stage.id;
          this.jbPills.innerHTML = '';
          for (const h of snap.stage.highlights) {
            const chip = document.createElement('span');
            chip.className = 'jb-pill';
            chip.textContent = h;
            this.jbPills.appendChild(chip);
          }
        }
        this.jbPlayPause.classList.toggle('paused', snap.phase === 'paused');
        this.jbPlayPause.textContent = snap.running
          ? '⏸ Pause · Umsehen'
          : snap.phase === 'paused'
            ? '▶ Weiter'
            : snap.phase === 'completed'
              ? '↺ Neu starten'
              : '▶ Weiter';
      }
    }

    if (!bannerActive) {
      this.lastJourneyProgressPct = -1;
      return;
    }
    const pct = Math.round(snap.progress * 100);
    if (pct !== this.lastJourneyProgressPct) {
      this.lastJourneyProgressPct = pct;
      this.jbProgressFill.style.width = `${pct}%`;
    }
  }

  public setPauseState(paused: boolean): void {
    this.pauseBtn.textContent = paused ? 'Weiter' : 'Pause';
  }

  public syncControlsFromState(opts: {
    domain: SpaceDomain;
    scaleSystem: ScaleSystem;
    orbits: boolean;
    nebulae: boolean;
    grid: boolean;
    constellations: boolean;
    paused: boolean;
    lightPulse: boolean;
  }): void {
    this.setDomain(opts.domain);
    this.orbitsToggle.checked = opts.orbits;
    this.nebulaeToggle.checked = opts.nebulae;
    this.nebulaeEnabled = opts.nebulae;
    this.gridToggle.checked = opts.grid;
    this.constellationsToggle.checked = opts.constellations;
    this.lightPulseToggle.checked = opts.lightPulse;
    this.lightPulseStatus.classList.toggle('hidden', !opts.lightPulse);
    this.setPauseState(opts.paused);
    this.syncScaleUI(opts.scaleSystem);
  }

  public syncScaleUI(scaleSystem: ScaleSystem): void {
    for (const pill of this.modePills) {
      pill.classList.toggle('active', pill.dataset.mode === scaleSystem.mode);
    }
    this.scaleSlider.value = String(scaleSystem.targetScaleT);
    const { label, note } = scaleSystem.describe();
    this.scaleVal.textContent = label;
    this.scaleNote.textContent = note;
  }

  public setSelection(sel: Selection, simDate: Date): void {
    this.currentSelection = sel;

    for (const [id, chip] of this.dockChips) {
      const isMatch =
        (sel?.type === 'body' && sel.id === id) ||
        (sel?.type === 'spacecraft' && id === `sc:${sel.id}`) ||
        (sel?.type === 'sol' && id === 'sol') ||
        (sel?.type === 'nebula' && id === `neb:${sel.nebula.id}`) ||
        (sel?.type === 'galactic' && id === `gal:${sel.id}`) ||
        (sel?.type === 'galaxy' && id === `ext:${sel.galaxy.id}`) ||
        (sel?.type === 'star' && id === `star:${sel.star.name}`);
      chip.classList.toggle('active', Boolean(isMatch));
    }
    for (const [id, pin] of this.solarPinEls) {
      pin.classList.toggle(
        'active',
        (sel?.type === 'body' && sel.id === id) || (sel?.type === 'spacecraft' && id === `sc:${sel.id}`)
      );
    }
    for (const [id, pin] of this.skyNebulaPinEls) {
      pin.classList.toggle('active', sel?.type === 'nebula' && sel.nebula.id === id);
    }

    if (
      sel &&
      (sel.type === 'lunarSite' ||
        (sel.type === 'body' &&
          !this.isSelectionInDockMenu('solar-small', sel) &&
          !this.isSelectionInDockMenu('solar-probes', sel)))
    ) {
      this.activeDockMenu = null;
    }

    if (!sel) {
      this.infoCard.classList.remove('visible');
      this.renderDockSubmenu();
      this.infoDesc.classList.add('hidden');
      this.infoActionBtn.classList.add('hidden');
      this.syncInfoClickable();
      return;
    }

    if (sel.type === 'sol') {
      this.renderDockSubmenu();
      this.infoName.textContent = 'Sonnensystem (Sol)';
      this.infoSub.textContent = 'Unser Heimat-Sternsystem';
      this.infoDesc.textContent = 'Zentrum unseres 3D-Sternenkatalogs im Orion-Arm der Milchstraße.';
      this.infoDesc.classList.remove('hidden');
      this.infoLive.innerHTML = `<dt>Position</dt><dd>0,00 Lj (Ursprung)</dd>`;
      this.infoStatic.innerHTML = `<dt>Spektraltyp</dt><dd>G2V</dd><dt>Planeten</dt><dd>8</dd>`;
      this.infoActionBtn.textContent = 'Ins Sonnensystem eintauchen →';
      this.infoActionBtn.classList.remove('hidden');
      this.infoCard.classList.add('visible');
      this.syncInfoClickable();
      return;
    }

    if (sel.type === 'nebula') {
      this.renderDockSubmenu();
      this.renderNebulaInfo(sel.nebula);
      this.infoCard.classList.add('visible');
      this.syncInfoClickable();
      return;
    }

    if (sel.type === 'galactic') {
      this.renderDockSubmenu();
      this.renderGalacticInfo(sel.id);
      this.infoCard.classList.add('visible');
      this.syncInfoClickable();
      return;
    }

    if (sel.type === 'galaxy') {
      this.renderDockSubmenu();
      this.renderNeighborGalaxyInfo(sel.galaxy);
      this.infoCard.classList.add('visible');
      this.syncInfoClickable();
      return;
    }

    if (sel.type === 'star') {
      this.renderDockSubmenu();
      this.renderStarInfo(sel.star);
      this.infoCard.classList.add('visible');
      this.syncInfoClickable();
      return;
    }

    if (sel.type === 'exoticStar') {
      const ex = sel.exoticStar;
      this.renderDockSubmenu();
      this.infoName.textContent = ex.name;
      this.infoSub.textContent = ex.subtitle;
      this.infoDesc.textContent = ex.description;
      this.infoDesc.classList.remove('hidden');
      this.infoLive.innerHTML = `<dt>Entfernung</dt><dd>${ex.distLy.toLocaleString('de-DE')} Lichtjahre</dd><dt>Sternbild</dt><dd>${ex.con}</dd>`;
      this.infoStatic.innerHTML = Object.entries(ex.facts)
        .map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`)
        .join('');
      this.infoActionBtn.classList.add('hidden');
      this.infoCard.classList.add('visible');
      this.syncInfoClickable();
      return;
    }

    if (sel.type === 'deepSkySculpture') {
      const sc = sel.sculpture;
      this.renderDockSubmenu();
      this.infoName.textContent = sc.name;
      this.infoSub.textContent = sc.subtitle;
      this.infoDesc.textContent = sc.description;
      this.infoDesc.classList.remove('hidden');
      this.infoLive.innerHTML = `<dt>Entfernung</dt><dd>${sc.distLy.toLocaleString('de-DE')} Lichtjahre</dd><dt>Sternbild</dt><dd>${sc.con}</dd><dt>Katalog</dt><dd>${sc.catalog}</dd>`;
      this.infoStatic.innerHTML = Object.entries(sc.facts)
        .map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`)
        .join('');
      this.infoActionBtn.classList.add('hidden');
      this.infoCard.classList.add('visible');
      this.syncInfoClickable();
      return;
    }

    if (sel.type === 'extremeCosmos') {
      const ec = sel.object;
      this.renderDockSubmenu();
      this.infoName.textContent = ec.name;
      this.infoSub.textContent = ec.subtitle;
      this.infoDesc.textContent = ec.description;
      this.infoDesc.classList.remove('hidden');
      this.infoLive.innerHTML = `<dt>Entfernung</dt><dd>${this.formatDistLy(ec.distLy)}</dd><dt>Sternbild</dt><dd>${ec.con}</dd><dt>Katalog</dt><dd>${ec.catalog}</dd>`;
      this.infoStatic.innerHTML = Object.entries(ec.facts)
        .map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`)
        .join('');
      this.infoActionBtn.classList.add('hidden');
      this.infoCard.classList.add('visible');
      this.syncInfoClickable();
      return;
    }

    if (sel.type === 'spacecraft') {
      const sc = SPACECRAFT_CATALOG.find((s) => s.id === sel.id);
      if (sc) {
        this.infoName.textContent = sc.name;
        this.infoSub.textContent = `${sc.agency} · ${sc.subtitle}`;
        this.infoDesc.textContent = sc.description;
        this.infoDesc.classList.remove('hidden');
        this.infoLive.innerHTML = `<dt>Bereich</dt><dd>${sc.locationLabel}</dd>`;
        this.infoStatic.innerHTML = sc.facts.map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join('');
        this.infoActionBtn.textContent = 'Sonde näher ansehen';
        this.infoActionBtn.classList.remove('hidden');
        this.infoCard.classList.add('visible');
        this.syncInfoClickable();
      }
      this.renderDockSubmenu();
      return;
    }

    if (sel.type === 'lunarSite') {
      const site = sel.site;
      this.infoName.textContent = site.name;
      this.infoSub.textContent = `Mondlandeplatz · ${site.region} (${site.year})`;
      this.infoDesc.textContent = site.description;
      this.infoDesc.classList.remove('hidden');
      this.infoLive.innerHTML = `<dt>Mission / Gerät</dt><dd>${site.landerName}</dd>`;
      this.infoStatic.innerHTML = Object.entries(site.facts)
        .map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`)
        .join('');
      this.infoActionBtn.textContent = 'Landeplatz näher ansehen →';
      this.infoActionBtn.classList.remove('hidden');
      this.renderDockSubmenu();
      this.infoCard.classList.add('visible');
      this.syncInfoClickable();
      return;
    }

    this.infoDesc.classList.add('hidden');
    if (sel.id === 'l2' || sel.id === 'didymos' || sel.id === 'comet' || sel.id.startsWith('exotic:')) {
      const exoticDef = sel.id.startsWith('exotic:')
        ? DWARF_EXOTIC_CATALOG.find((e) => e.id === sel.id.slice(7))
        : null;
      const staticSpec = exoticDef
        ? {
            info: exoticDef,
            liveHtml: `<dt>Sonnenabstand</dt><dd>${exoticDef.au.toFixed(2).replace('.', ',')} AE</dd>`,
          }
        : sel.id === 'l2'
          ? {
              info: L2_INFO,
              liveHtml: '<dt>Position</dt><dd>Sun–Earth L2 (~1,5 Mio. km · 3,9× Monddistanz)</dd>',
            }
          : sel.id === 'comet'
            ? {
                info: COMET_INFO,
                liveHtml: `<dt>Sonnenabstand</dt><dd>${COMET_INFO.au.toFixed(2).replace('.', ',')} AE</dd>`,
              }
            : {
                info: DIDYMOS_INFO,
                liveHtml: `<dt>Sonnenabstand</dt><dd>${DIDYMOS_INFO.au.toFixed(2).replace('.', ',')} AE</dd>`,
              };
      this.infoName.textContent = staticSpec.info.name;
      this.infoSub.textContent = staticSpec.info.subtitle;
      this.infoDesc.textContent = staticSpec.info.description;
      this.infoDesc.classList.remove('hidden');
      this.infoLive.innerHTML = staticSpec.liveHtml;
      this.infoStatic.innerHTML = Object.entries(staticSpec.info.facts)
        .map(([k, v]) => `<dt>${k.replace('_', ' ')}</dt><dd>${v}</dd>`)
        .join('');
      this.infoActionBtn.classList.add('hidden');
      this.renderDockSubmenu();
      this.infoCard.classList.add('visible');
      this.syncInfoClickable();
      return;
    }
    if (sel.id === 'earth') {
      this.infoActionBtn.textContent = this.earthOrbitActive
        ? 'ISS-Umlaufbahn verlassen'
        : 'In ISS-Umlaufbahn fliegen →';
      this.infoActionBtn.classList.remove('hidden');
    } else if (sel.id === 'mars') {
      this.infoActionBtn.textContent =
        this.groundSite === 'mars' && this.groundMode !== 'none'
          ? 'Zurück in Mars-Orbit →'
          : '🤖 Bei Perseverance landen →';
      this.infoActionBtn.classList.remove('hidden');
    } else if (sel.id === 'moon') {
      this.infoActionBtn.textContent =
        this.groundSite === 'moon' && this.groundMode !== 'none'
          ? 'Zurück in Mond-Orbit →'
          : '🌕 Auf dem Mond landen (1:1) →';
      this.infoActionBtn.classList.remove('hidden');
    } else {
      this.infoActionBtn.classList.add('hidden');
    }
    this.renderDockSubmenu();
    this.updateBodyInfo(sel.id, simDate);
    this.infoCard.classList.add('visible');
    this.syncInfoClickable();
  }

  private syncInfoClickable(): void {
    const clickable = !this.infoActionBtn.classList.contains('hidden');
    for (const el of [this.infoName, this.infoSub, this.infoDesc]) {
      el.classList.toggle('info-clickable', clickable);
      if (clickable) el.title = 'Klicken zum Hinfliegen';
      else el.removeAttribute('title');
    }
  }

  public setGroundState(mode: GroundMode, site: GroundSite = 'none'): void {
    this.groundMode = mode;
    this.groundSite = site;
    const onGelting = site === 'gelting' && (mode === 'standing' || mode === 'landing');
    this.geltingDikeBtn.textContent = onGelting
      ? '🚀 Start in den Orbit'
      : '🌊 Landung Deich · Gelting';
    this.geltingDikeBtn.classList.toggle('airborne', onGelting);

    const onDustups = site === 'dustups' && (mode === 'standing' || mode === 'landing');
    this.dustupsLandBtn.textContent = onDustups ? '🚀 In den Orbit' : '🏜️ DUSTUPS · TX';
    this.dustupsLandBtn.classList.toggle('airborne', onDustups);

    const onIrhoud = site === 'irhoud' && (mode === 'standing' || mode === 'landing');
    this.irhoudLandBtn.textContent = onIrhoud ? '🚀 In den Orbit' : '⛰️ Jebel Irhoud';
    this.irhoudLandBtn.classList.toggle('airborne', onIrhoud);

    const onMoon = site === 'moon' && (mode === 'standing' || mode === 'landing');
    this.moonLandBtn.textContent = onMoon ? '🚀 Mond-Orbit' : '🌕 Mond · Apollo 11';
    this.moonLandBtn.classList.toggle('airborne', onMoon);
    if (onMoon) this.syncMoonSurfaceSiteUi(this.activeMoonSurfaceSite);

    const onMars = site === 'mars' && (mode === 'standing' || mode === 'landing');
    this.marsLandBtn.textContent = onMars ? '🚀 Mars-Orbit' : '🔴 Mars · Jezero';
    this.marsLandBtn.classList.toggle('airborne', onMars);
    document.getElementById('irhoudViews')!.classList.toggle('hidden', site !== 'irhoud');
    if (mode !== 'standing' || site !== 'irhoud') {
      this.irhoudObjects.classList.add('hidden');
      this.showIrhoudFind(-1);
    }
    this.siteInfoBtn.textContent = site === 'irhoud' ? 'Warum dieser Ort?' : 'Zur Ranch';

    if (site === 'dustups') {
      this.earthSiteTitle.textContent = 'DUSTUPS Ranch · West-Texas';
      this.earthSiteCoords.textContent = '30,82° N · 105,09° W';
    } else if (site === 'irhoud') {
      this.earthSiteTitle.textContent = 'Jebel Irhoud · Marokko';
      this.earthSiteCoords.textContent = '31,88° N · 8,87° W';
    }

    if (mode === 'standing') {
      this.solarControlsGroup.open = false;
    } else if (mode === 'none' && !this.earthOrbitActive && this.domain === 'solar-system') {
      this.solarControlsGroup.open = true;
    }

    this.syncDikeConstellationBtn();
    if (mode !== 'standing' || site !== 'gelting') {
      this.syncDikeSpotBtn('dike');
      this.openDikeMenu(null);
    }
    if (mode !== 'standing' || (site !== 'gelting' && site !== 'dustups' && site !== 'irhoud')) {
      this.syncDikeDroneBtn(false);
    }
    this.syncBottomPanels();

    if (mode !== 'standing') {
      for (const el of this.groundSkyPinEls.values()) this.hidePin(el);
    }
    if (this.domain === 'solar-system') {
      this.hintEl.textContent =
        mode === 'standing'
          ? site === 'mars'
            ? 'Ziehen = Umschauen · WASD/Pfeile = Mars-Spaziergang · Scrollen = Zoom · Esc = Mars-Orbit'
            : site === 'moon'
              ? 'Ziehen = Umschauen · WASD/Pfeile = Mondspaziergang · Scrollen = Zoom · Esc = Mond-Orbit'
              : 'Ziehen = Umschauen · WASD/Pfeile = Gehen · F oder Alt+Scroll = Drohnen-Zoom · Esc = Start in den Orbit'
          : this.earthOrbitActive
            ? 'Ziehen = in Kuppel umschauen · Scrollen = Flughöhe (weit heraus = verlassen) · Esc = ISS-Orbit verlassen'
            : 'Ziehen = drehen · Scrollen = zoomen · Klick auf Planet/Nebel/Stern = Fokus · Doppelklick Erde = ISS-Orbit · Esc = Übersicht';
    }
  }

  private syncMoonSurfaceSiteUi(siteId: MoonSurfaceSiteId): void {
    this.activeMoonSurfaceSite = siteId;
    const cfg = MOON_SURFACE_SITES[siteId];
    this.moonSiteTitle.textContent = cfg.title;
    this.moonSiteCoords.textContent = cfg.coordsBadge;
    for (const btn of this.moonSiteBtns) {
      btn.classList.toggle('active', btn.dataset.moonSite === siteId);
    }
  }

  public updateGroundTelemetry(
    tel: GroundTelemetry,
    sunAltDeg: number,
    simDate: Date,
    weather: WeatherMode,
    weatherText: string,
    moonSiteId?: MoonSurfaceSiteId
  ): void {
    if (this.groundMode !== 'standing') return;
    const comp = formatCompassDirDe(tel.azDeg);
    const elSign = tel.elDeg >= 0 ? '+' : '';
    if (tel.site === 'mars') {
      const mSky = sunAltDeg < 11 ? 'Blauer Mars-Abend' : 'Butterscotch-Himmel (Sol)';
      this.marsTelemetry.textContent = `Blick: ${comp} ${Math.round(tel.azDeg)}° · Höhe ${elSign}${Math.round(tel.elDeg)}° · ${mSky}`;
      return;
    }
    if (tel.site === 'moon') {
      if (moonSiteId && moonSiteId !== this.activeMoonSurfaceSite) {
        this.syncMoonSurfaceSiteUi(moonSiteId);
      }
      const lightLabel = sunAltDeg < 8 ? 'Polar-Streiflicht' : 'Mondtag';
      this.moonTelemetry.textContent = `Blick: ${comp} ${Math.round(tel.azDeg)}° · Höhe ${elSign}${Math.round(tel.elDeg)}° · ${lightLabel} (${sunAltDeg.toFixed(1).replace('.', ',')}°)`;
      return;
    }
    if (tel.site === 'dustups' || tel.site === 'irhoud') {
      this.syncDikeDroneBtn(Boolean(tel.droneActive));
      if (tel.droneActive) {
        const altM = Math.max(1.7, tel.droneAltM);
        const altLabel =
          altM < 1_000
            ? `${Math.round(altM)} m`
            : altM < 100_000
              ? `${(altM / 1_000).toFixed(1).replace('.', ',')} km`
              : `${Math.round(altM / 1_000).toLocaleString('de-DE')} km`;
        this.earthSiteTelemetry.textContent = `Drohnen-Zoom · Höhe ${altLabel} · Blick ${comp} ${Math.round(tel.azDeg)}°`;
        if (this.domain === 'solar-system') {
          this.hintEl.textContent =
            'WASD/Pfeile = Fliegen (Shift = Schnell) · Scrollen = Hoch/Runter · Ziehen = Drehen/Neigen · F = Laufen';
        }
      } else {
        const skyLabel = sunAltDeg > 5 ? 'Taghimmel' : sunAltDeg > 0 ? 'Goldene Stunde'
          : sunAltDeg > -6 ? 'Dämmerung' : sunAltDeg > -12 ? 'Blaue Stunde' : 'Nachthimmel';
        this.earthSiteTelemetry.textContent = `Blick: ${comp} ${Math.round(tel.azDeg)}° · Höhe ${elSign}${Math.round(tel.elDeg)}° · ${skyLabel}`;
        if (this.domain === 'solar-system') {
          this.hintEl.textContent = this.irhoudObjects.classList.contains('inspecting')
            ? 'Ziehen = Fund drehen · Scrollen = Zoom · Esc = Zurücklegen'
            : 'Ziehen = Umschauen · WASD/Pfeile = Gehen · F oder Alt+Scroll = Drohnen-Zoom · Esc = Start in den Orbit';
        }
      }
      const isDay = sunAltDeg > 5;
      const lowSun = !isDay && sunAltDeg > -5;
      this.earthSiteDayBtn.style.borderColor = isDay ? 'var(--accent)' : '';
      this.earthSiteDayBtn.style.background = isDay ? 'rgba(255, 204, 110, 0.24)' : '';
      this.earthSiteSunsetBtn.style.borderColor = lowSun ? 'var(--accent)' : '';
      this.earthSiteSunsetBtn.style.background = lowSun ? 'rgba(255, 140, 85, 0.26)' : '';
      this.earthSiteNightBtn.style.borderColor = !isDay && !lowSun ? 'var(--accent)' : '';
      this.earthSiteNightBtn.style.background = !isDay && !lowSun ? 'rgba(120, 176, 255, 0.26)' : '';
      return;
    }
    this.syncDikeDroneBtn(Boolean(tel.droneActive));
    if (this.dikeWeather.value !== weather) this.dikeWeather.value = weather;
    const auto = this.dikeWeather.options[weatherModes.indexOf('auto')];
    const label = weather === 'auto' ? weatherText : weatherLabels.auto;
    if (auto.text !== label) auto.text = label;
    if (tel.droneActive) {
      const altM = Math.max(1.7, tel.droneAltM);
      const altLabel =
        altM < 1_000
          ? `${Math.round(altM)} m`
          : altM < 100_000
            ? `${(altM / 1_000).toFixed(1).replace('.', ',')} km`
            : `${Math.round(altM / 1_000).toLocaleString('de-DE')} km`;
      this.dikeTelemetry.textContent = `Drohnen-Zoom · Höhe ${altLabel} · Blick ${comp} ${Math.round(tel.azDeg)}°`;
      if (this.domain === 'solar-system') {
        this.hintEl.textContent =
          'WASD/Pfeile = Fliegen (Shift = Schnell) · Scrollen = Hoch/Runter · Ziehen = Drehen/Neigen · F = Laufen';
      }
    } else {
      const skyLabel = sunAltDeg > 5 ? 'Taghimmel' : sunAltDeg > 0 ? 'Goldene Stunde'
        : sunAltDeg > -6 ? 'Dämmerung' : sunAltDeg > -12 ? 'Blaue Stunde' : 'Nachthimmel';
      this.dikeTelemetry.textContent = `Blick: ${comp} ${Math.round(tel.azDeg)}° · Höhe ${elSign}${Math.round(tel.elDeg)}° · ${skyLabel}`;
      if (this.domain === 'solar-system') {
        this.hintEl.textContent =
          'Ziehen = Umschauen · WASD/Pfeile = Gehen · F oder Alt+Scroll = Drohnen-Zoom · Esc = Start in den Orbit';
      }
    }
    const dd = String(simDate.getDate()).padStart(2, '0');
    const mon = String(simDate.getMonth() + 1).padStart(2, '0');
    const hh = String(simDate.getHours()).padStart(2, '0');
    const mm = String(simDate.getMinutes()).padStart(2, '0');
    this.dikeTimeVal.textContent = `${dd}.${mon}. · ${hh}:${mm} Uhr`;
    const isDay = sunAltDeg > 5;
    const lowSun = !isDay && sunAltDeg > -5;
    this.dikeDayBtn.style.borderColor = isDay ? 'var(--accent)' : '';
    this.dikeDayBtn.style.background = isDay ? 'rgba(255, 204, 110, 0.24)' : '';
    this.dikeSunsetBtn.style.borderColor = lowSun ? 'var(--accent)' : '';
    this.dikeSunsetBtn.style.background = lowSun ? 'rgba(255, 140, 85, 0.26)' : '';
    this.dikeNightBtn.style.borderColor = !isDay && !lowSun ? 'var(--accent)' : '';
    this.dikeNightBtn.style.background = !isDay && !lowSun ? 'rgba(120, 176, 255, 0.26)' : '';
  }

  public syncDikeSpotBtn(spot: GeltingStandSpotId): void {
    this.activeDikeSpot = spot;
    const entries: Array<[HTMLButtonElement, GeltingStandSpotId]> = [
      [this.dikeSpotBtn, 'entrance'],
      [this.dikeCenterBtn, 'dike'],
      [this.dikeBeachBtn, 'beach'],
      [this.dikePondBtn, 'pond'],
      [this.dikePlatz162Btn, 'platz162'],
    ];
    for (const [btn, id] of entries) {
      const active = spot === id;
      btn.style.borderColor = active ? 'var(--accent)' : '';
      btn.style.background = active ? 'rgba(120, 176, 255, 0.26)' : '';
    }
    this.dikeSpotsMenuBtn.textContent = `${DIKE_SPOT_LABELS[spot]} ${this.activeDikeMenu === 'spots' ? '▴' : '▾'}`;
  }

  public setEarthOrbitState(active: boolean): void {
    this.earthOrbitActive = active;
    this.syncBottomPanels();

    if (active) {
      for (const el of this.solarPinEls.values()) this.hidePin(el);
      for (const el of this.skyNebulaPinEls.values()) this.hidePin(el);
      for (const el of this.lunarSitePinEls.values()) this.hidePin(el);
      for (const el of this.groundSkyPinEls.values()) this.hidePin(el);
      for (const p of this.interstellarPinEls.values()) this.hidePin(p.el);
    }

    if (this.currentSelection?.type === 'body' && this.currentSelection.id === 'earth') {
      this.infoActionBtn.textContent = active
        ? 'ISS-Umlaufbahn verlassen'
        : 'In ISS-Umlaufbahn fliegen →';
      this.infoActionBtn.classList.remove('hidden');
    }

    if (this.domain === 'solar-system') {
      this.hintEl.textContent = active
        ? 'Ziehen = in Kuppel umschauen · Scrollen = Flughöhe (weit heraus = verlassen) · Esc = ISS-Orbit verlassen'
        : 'Ziehen = drehen · Scrollen = zoomen · Klick auf Planet/Nebel/Stern = Fokus · Doppelklick Erde = ISS-Orbit · Esc = Übersicht';
    }
  }

  public syncIssOverrides(overrides: IssOrbitOverrides, state: IssState | null): void {
    for (const pill of this.issSpeedPills) {
      pill.classList.toggle('active', parseFloat(pill.dataset.speed ?? '1') === overrides.speedMultiplier);
    }
    if (document.activeElement !== this.issPhaseSlider) {
      const ph = Math.round(overrides.phaseOffsetDeg);
      this.issPhaseSlider.value = String(ph);
      this.issPhaseVal.textContent = `${ph >= 0 ? '+' : ''}${ph}°`;
    }
    const altKm = Math.round(overrides.altitudeKm ?? state?.altitudeKm ?? 415);
    if (document.activeElement !== this.issAltSlider) {
      this.issAltSlider.value = String(THREE.MathUtils.clamp(altKm, 250, 2500));
      this.issAltVal.textContent = `${altKm.toLocaleString('de-DE')} km`;
    }
    const incDeg = overrides.inclinationDeg ?? state?.inclinationDeg ?? 51.6;
    if (document.activeElement !== this.issIncSlider) {
      this.issIncSlider.value = String(THREE.MathUtils.clamp(incDeg, 0, 90));
      this.issIncVal.textContent = `${incDeg.toFixed(1).replace('.', ',')}°`;
    }
  }

  public updateIssTelemetry(
    state: IssState | null,
    source: IssOrbitalElements['source'],
    overrides: IssOrbitOverrides,
    autoSunlitShifted = false
  ): void {
    if (!this.earthOrbitActive || !state) return;
    this.syncIssOverrides(overrides, state);

    const hasManualMods =
      overrides.altitudeKm !== null ||
      overrides.inclinationDeg !== null ||
      overrides.speedMultiplier !== 1 ||
      (!autoSunlitShifted && Math.abs(overrides.phaseOffsetDeg) > 0.5);

    this.issSourceBadge.classList.toggle('tweaked', hasManualMods);
    if (hasManualMods) {
      this.issSourceBadge.textContent = 'Angepasst';
    } else if (autoSunlitShifted) {
      this.issSourceBadge.textContent = 'ISS-Bahn · Tagseite';
    } else if (source === 'fallback-snapshot') {
      this.issSourceBadge.textContent = 'NORAD-Snapshot';
    } else {
      this.issSourceBadge.textContent = 'Live NORAD';
    }

    const altStr = `${Math.round(state.altitudeKm).toLocaleString('de-DE')} km`;
    const speedStr = `${Math.round(state.speedKmh).toLocaleString('de-DE')} km/h`;
    const coords = formatLatLonDe(state.latitudeDeg, state.longitudeDeg);
    const dayNight =
      state.sunDot > 0.05 ? 'Tagseite' : state.sunDot > -0.32 ? 'Dämmerung' : 'Nachtseite';
    this.issTelemetry.textContent = `${altStr} · ${speedStr} · ${coords} · ${dayNight}`;
  }

  private renderPlanetMoonsInDock(selectedId: string): void {
    const planet = PLANETS.find((p) => p.id === selectedId || p.moons.some((m) => m.id === selectedId));
    if (!planet || planet.moons.length === 0) {
      this.moonDock.classList.add('hidden');
      return;
    }

    this.moonDock.innerHTML = '';
    const head = document.createElement('div');
    head.className = 'dock-drawer-head';
    const titleEl = document.createElement('span');
    titleEl.className = 'dock-drawer-title';
    titleEl.textContent =
      selectedId === 'moon' || this.currentSelection?.type === 'lunarSite'
        ? `${planet.name} · Monde & Mondlandeplätze`
        : `${planet.name} · Monde`;
    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'dock-drawer-close';
    closeBtn.title = 'Schließen';
    closeBtn.textContent = '×';
    closeBtn.addEventListener('click', () => this.moonDock.classList.add('hidden'));
    head.append(titleEl, closeBtn);

    const chipsWrap = document.createElement('div');
    chipsWrap.className = 'dock-drawer-chips';

    const parentChip = document.createElement('button');
    parentChip.type = 'button';
    parentChip.className = `dock-chip ${selectedId === planet.id ? 'active' : ''}`;
    parentChip.textContent = planet.name;
    parentChip.addEventListener('click', () => this.callbacks.onSelectBody(planet.id));
    chipsWrap.appendChild(parentChip);

    for (const m of planet.moons) {
      const chip = document.createElement('button');
      chip.type = 'button';
      chip.className = `dock-chip ${selectedId === m.id ? 'active' : ''}`;
      chip.textContent = m.name;
      chip.addEventListener('click', () => this.callbacks.onSelectBody(m.id));
      chipsWrap.appendChild(chip);
    }

    if (selectedId === 'moon' || this.currentSelection?.type === 'lunarSite') {
      for (const site of LUNAR_LANDING_SITES) {
        const isActive =
          this.currentSelection?.type === 'lunarSite' && this.currentSelection.site.id === site.id;
        const chip = document.createElement('button');
        chip.type = 'button';
        chip.className = `dock-chip ${isActive ? 'active' : ''}`;
        chip.textContent = site.shortLabel;
        chip.title = `${site.name} (${site.region})`;
        chip.addEventListener('click', () => this.callbacks.onSelectLunarSite(site));
        chipsWrap.appendChild(chip);
      }
    }
    this.moonDock.append(head, chipsWrap);
    this.moonDock.classList.remove('hidden');
  }

  private updateBodyInfo(id: string, simDate: Date): void {
    const info = getBodyLiveInfo(id, simDate);
    if (!info) return;
    this.infoName.textContent = info.name;
    this.infoSub.textContent = info.subtitle;
    this.infoLive.innerHTML = info.liveMetrics.map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join('');
    this.infoStatic.innerHTML = info.staticFacts.map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join('');
  }

  private renderStarInfo(s: NamedStar): void {
    const displayName =
      s.name === 'Rigil Kentaurus'
        ? 'Alpha Centauri (Rigil Kentaurus)'
        : s.name === 'Ran'
          ? 'Epsilon Eridani (Ran)'
          : s.name === 'Tau Cet'
            ? 'Tau Ceti'
            : s.name === 'Vega'
              ? 'Wega (Vega)'
              : s.name === 'Arcturus'
                ? 'Arktur (Arcturus)'
                : s.name === 'Betelgeuse'
                  ? 'Beteigeuze'
                  : s.name;
    this.infoName.textContent = displayName;
    this.infoSub.textContent = s.bayer && s.bayer !== s.name ? `${s.bayer} · Sternbild ${s.con}` : `Sternbild ${s.con || '–'}`;
    this.infoDesc.classList.add('hidden');
    this.infoLive.innerHTML = [
      ['Entfernung zu Sol', `${s.distLy.toLocaleString('de-DE')} Lichtjahre`],
      ['Lichtlaufzeit', `${s.distLy.toLocaleString('de-DE')} Jahre`],
    ]
      .map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`)
      .join('');
    this.infoStatic.innerHTML = [
      ['Scheinb. Helligkeit', `${s.mag.toFixed(2).replace('.', ',')} mag`],
      ['Spektraltyp', s.spect || '–'],
      ['Abs. Helligkeit', s.absMag !== null ? `${s.absMag.toFixed(2).replace('.', ',')} mag` : '–'],
    ]
      .map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`)
      .join('');
    this.infoActionBtn.textContent =
      this.domain === 'interstellar' ? 'Stern anfliegen' : 'Hinfliegen (Sternenflug 3D) →';
    this.infoActionBtn.classList.remove('hidden');
  }

  private renderNebulaInfo(neb: NebulaDefinition): void {
    this.infoName.textContent = neb.name;
    this.infoSub.textContent = `${NEBULA_KIND_LABELS[neb.kind]} · ${neb.catalog}`;
    this.infoDesc.textContent = neb.description;
    this.infoDesc.classList.remove('hidden');
    this.infoLive.innerHTML = [
      ['Entfernung', `${neb.distLy.toLocaleString('de-DE')} Lichtjahre`],
      ['Lichtlaufzeit', `${neb.distLy.toLocaleString('de-DE')} Jahre`],
    ]
      .map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`)
      .join('');
    const staticRows: Array<[string, string]> = [
      ['Durchmesser', `~${neb.diameterLy.toLocaleString('de-DE')} Lj`],
      ['Sternbild', neb.con],
    ];
    if (neb.photoCredit) {
      staticRows.push(['Bildquelle', neb.photoCredit]);
    }
    this.infoStatic.innerHTML = staticRows
      .map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`)
      .join('');
    this.infoActionBtn.textContent =
      this.domain === 'interstellar' ? 'Nebel anfliegen' : 'Hinfliegen (Sternenflug 3D) →';
    this.infoActionBtn.classList.remove('hidden');
  }

  private renderGalacticInfo(id: GalacticLandmarkId): void {
    const g = GALACTIC_LANDMARKS[id];
    this.infoName.textContent = g.name;
    this.infoSub.textContent = g.subtitle;
    this.infoDesc.textContent = g.description;
    this.infoDesc.classList.remove('hidden');
    this.infoLive.innerHTML = [
      ['Entfernung zu Sol', this.formatDistLy(g.distFromSolLy)],
      ['Durchmesser', `~${this.formatDistLy(g.diameterLy)}`],
    ]
      .map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`)
      .join('');
    this.infoStatic.innerHTML = g.facts.map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join('');
    this.infoActionBtn.textContent =
      id === 'milky-way' ||
      id === 'local-group' ||
      id === 'cosmos-all' ||
      id === 'deep-field' ||
      id === 'laniakea' ||
      id === 'cosmic-web' ||
      id === 'observable-universe'
        ? 'Gesamtansicht zeigen'
        : 'Anfliegen';
    this.infoActionBtn.classList.remove('hidden');
  }

  private renderNeighborGalaxyInfo(gal: GalaxyDefinition): void {
    this.infoName.textContent = gal.name;
    this.infoSub.textContent = `${gal.kindLabel} · ${gal.catalog}`;
    this.infoDesc.textContent = gal.description;
    this.infoDesc.classList.remove('hidden');
    this.infoLive.innerHTML = [
      ['Entfernung zu Sol', this.formatDistLy(gal.distLy)],
      ['Lichtlaufzeit', `${(gal.distLy / 1_000_000).toFixed(2).replace('.', ',')} Mio. Jahre`],
    ]
      .map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`)
      .join('');
    const staticRows: Array<[string, string]> = [
      ['Durchmesser', `~${gal.diameterLy.toLocaleString('de-DE')} Lj`],
      ...gal.facts,
      ['Bildquelle', gal.photoCredit],
    ];
    this.infoStatic.innerHTML = staticRows.map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join('');
    this.infoActionBtn.textContent = 'Galaxie anfliegen';
    this.infoActionBtn.classList.remove('hidden');
  }

  public updateClockAndInfo(
    simDate: Date,
    lightPulseText: string | null,
    camPosLy: Vec3D,
    speedLyPerSec: number
  ): void {
    if (this.domain === 'solar-system') {
      this.simDateEl.textContent = this.dateFmt.format(simDate);
      this.simClockEl.textContent = `${this.timeFmt.format(simDate)} · ${this.utcFmt.format(simDate)} UTC`;

      if (lightPulseText) {
        this.lightPulseStatus.textContent = lightPulseText;
      }

      if (this.currentSelection?.type === 'body') {
        this.updateBodyInfo(this.currentSelection.id, simDate);
      }
    } else {
      const distSol = Math.hypot(camPosLy.x, camPosLy.y, camPosLy.z);
      this.solDistVal.textContent = this.formatDistLy(distSol);
      this.travelSpeedVal.textContent = this.formatSpeedLy(speedLyPerSec);
    }
  }

  public updatePins(
    solarScene: SolarSystemScene,
    interstellarScene: InterstellarScene,
    camera: THREE.Camera,
    focusedId: string | null,
    groundMix = 0,
    geltingSky: GeltingSkyTelemetry | null = null,
    marsSky: MarsSkyTelemetry | null = null,
    constellations?: ConstellationEntry[]
  ): void {
    if (!this.labelsEnabled || this.earthOrbitActive) return;

    const w = window.innerWidth;
    const h = window.innerHeight;
    const projY = camera.projectionMatrix.elements[5] * 0.5 * h;

    if (
      this.domain === 'solar-system' &&
      (groundMix > 0.02 ||
        this.groundMode === 'landing' ||
        this.groundMode === 'launching' ||
        (this.groundMode === 'standing' &&
          (this.groundSite === 'gelting' ||
            this.groundSite === 'dustups' ||
            this.groundSite === 'irhoud' ||
            this.groundSite === 'moon')))
    ) {
      for (const el of this.solarPinEls.values()) this.hidePin(el);
      for (const el of this.lunarSitePinEls.values()) this.hidePin(el);
      for (const el of this.skyNebulaPinEls.values()) this.hidePin(el);
      for (const p of this.interstellarPinEls.values()) this.hidePin(p.el);

      if (groundMix < 0.72 || (!geltingSky && !marsSky)) {
        for (const el of this.groundSkyPinEls.values()) this.hidePin(el);
        return;
      }

      const ensureGroundPin = (
        key: string,
        label: string,
        color: string,
        extraCls = ''
      ): HTMLButtonElement => {
        let el = this.groundSkyPinEls.get(key);
        if (!el) {
          el = document.createElement('button');
          el.className = `planet-pin ${extraCls}`.trim();
          el.style.setProperty('--pin-color', color);
          el.innerHTML = `<span class="dot"></span><span>${label}</span>`;
          el.style.pointerEvents = 'none';
          this.pinsLayer.appendChild(el);
          this.groundSkyPinEls.set(key, el);
        }
        return el;
      };

      const wantKeys = new Set<string>();
      const placeDir = (
        key: string,
        label: string,
        color: string,
        worldDir: THREE.Vector3,
        extraCls = ''
      ) => {
        this.tmpWorld.copy(camera.position).addScaledVector(worldDir, 2600).project(camera);
        if (this.tmpWorld.z < -1 || this.tmpWorld.z > 1) return;
        const x = (this.tmpWorld.x * 0.5 + 0.5) * w;
        const y = (-this.tmpWorld.y * 0.5 + 0.5) * h - 14;
        if (x < 60 || x > w - 60 || y < 36 || y > h - 105) return;
        const el = ensureGroundPin(key, label, color, extraCls);
        wantKeys.add(key);
        this.showPinAt(el, x, y);
      };

      if (marsSky) {
        const { enu } = marsSky;
        // Labels for Perseverance Rover, Ingenuity & Phobos
        const roverDir = this.tmpGroundDir.set(-0.6, 0.8, -8.5).applyQuaternion(enu.basisQuat).normalize();
        placeDir('ms:pers', 'Perseverance', '#6ce5ff', roverDir);
        const heliDir = this.tmpGroundDir.set(5.4, 2.2, -7.2).applyQuaternion(enu.basisQuat).normalize();
        placeDir('ms:heli', 'Ingenuity', '#ffcf78', heliDir);
        const phobosWorld = this.tmpGroundDir.copy(marsSky.phobosLocalDir).applyQuaternion(enu.basisQuat).normalize();
        placeDir('ms:phobos', 'Phobos', '#dfd2c6', phobosWorld);

        const horTilt = 0.04;
        placeDir('mdir:n', 'N (Jezero)', '#ffb990', this.tmpGroundDir.copy(enu.north).addScaledVector(enu.up, horTilt).normalize());
        placeDir('mdir:e', 'O', '#ffcf98', this.tmpGroundDir.copy(enu.east).addScaledVector(enu.up, horTilt).normalize());
        placeDir('mdir:s', 'S', '#ffcf98', this.tmpGroundDir.copy(enu.south).addScaledVector(enu.up, horTilt).normalize());
        placeDir('mdir:w', 'W', '#ffcf98', this.tmpGroundDir.copy(enu.east).negate().addScaledVector(enu.up, horTilt).normalize());

        for (const [k, el] of this.groundSkyPinEls) {
          if (!wantKeys.has(k)) this.hidePin(el);
        }
        return;
      }

      if (geltingSky) {
        const { enu } = geltingSky;
        for (const b of geltingSky.skyBodies) {
          if (b.kind === 'sun') continue;
          if (b.altDeg < 2.0) continue;
          placeDir(`gb:${b.id}`, b.name, b.color, b.sceneDir);
        }

        const polarWorld = this.tmpGroundDir.copy(geltingSky.polarLocalDir).applyQuaternion(enu.basisQuat).normalize();
        placeDir('gb:polaris', 'Polarstern', '#b9d8ff', polarWorld);

        if (geltingSky.andromedaAltDeg > 4.0 && geltingSky.sunAltDeg < -3.0) {
          const m31World = this.tmpGroundDir
            .copy(geltingSky.andromedaLocalDir)
            .applyQuaternion(enu.basisQuat)
            .normalize();
          placeDir('gb:m31', 'Andromeda (M31)', '#ffdcb0', m31World);
        }

        if (geltingSky.issPass && geltingSky.issPass.altDeg > 3.0) {
          const issWorld = this.tmpGroundDir.copy(geltingSky.issPass.localDir).applyQuaternion(enu.basisQuat).normalize();
          placeDir('gb:iss', 'ISS (Live)', '#7ef2ff', issWorld);
        }

        if (this.constellationsToggle.checked && constellations) {
          for (const c of constellations) {
            const dir = this.tmpGroundDir.set(c.center[0], c.center[1], c.center[2]).normalize();
            if (dir.dot(enu.up) > 0.16) {
              placeDir(`con:${c.id}`, c.nameDe, '#8ab4ff', dir, 'constellation-pin');
            }
          }
        }

        const horTilt = 0.035;
        placeDir('dir:n', 'N', '#8ab8ff', this.tmpGroundDir.copy(enu.north).addScaledVector(enu.up, horTilt).normalize());
        placeDir('dir:e', 'O (Ostsee)', '#6de6d8', this.tmpGroundDir.copy(enu.east).addScaledVector(enu.up, horTilt).normalize());
        placeDir('dir:s', 'S', '#ffd194', this.tmpGroundDir.copy(enu.south).addScaledVector(enu.up, horTilt).normalize());
        placeDir('dir:w', 'W (Deich)', '#a6d294', this.tmpGroundDir.copy(enu.east).negate().addScaledVector(enu.up, horTilt).normalize());

        for (const [k, el] of this.groundSkyPinEls) {
          if (!wantKeys.has(k)) this.hidePin(el);
        }
        return;
      }
    }

    for (const el of this.groundSkyPinEls.values()) this.hidePin(el);

    if (this.domain === 'interstellar') {
      for (const el of this.solarPinEls.values()) this.hidePin(el);
      for (const el of this.skyNebulaPinEls.values()) this.hidePin(el);
      for (const el of this.lunarSitePinEls.values()) this.hidePin(el);
      this.ensureInterstellarPins(interstellarScene);

      const placed: Array<{ x: number; y: number }> = [];
      const camDistSol = camera.position.length();
      const distTo = (wx: number, wy: number, wz: number): number =>
        Math.hypot(wx - camera.position.x, wy - camera.position.y, wz - camera.position.z);
      const solSelected = this.currentSelection?.type === 'sol';
      const sgrSelected = this.currentSelection?.type === 'galactic' && this.currentSelection.id === 'sgr-a';
      const mwSelected = this.currentSelection?.type === 'galactic' && this.currentSelection.id === 'milky-way';
      const lmcSelected = this.currentSelection?.type === 'galactic' && this.currentSelection.id === 'lmc';
      const smcSelected = this.currentSelection?.type === 'galactic' && this.currentSelection.id === 'smc';

      const candidates: Array<{
        key: string;
        wx: number;
        wy: number;
        wz: number;
        prio: number;
        radiusLy: number;
        isSel?: boolean;
      }> = [];

      if (shouldShowInterstellarLabel({ kind: 'sol', camDistSol, distObj: camDistSol, isSel: solSelected })) {
        candidates.push({
          key: 'sol',
          wx: 0,
          wy: 0,
          wz: 0,
          prio: solSelected ? 120 : 100,
          radiusLy: 0,
          isSel: solSelected,
        });
      }

      const sgrPos = getGalacticCenterScenePos();
      const distSgr = distTo(sgrPos.x, sgrPos.y, sgrPos.z);
      if (shouldShowInterstellarLabel({ kind: 'sgr-a', camDistSol, distObj: distSgr, isSel: sgrSelected })) {
        candidates.push({
          key: 'gal:sgr-a',
          wx: sgrPos.x,
          wy: sgrPos.y,
          wz: sgrPos.z,
          prio: sgrSelected ? 120 : 95,
          radiusLy: 2_800,
          isSel: sgrSelected,
        });
      }
      if (shouldShowInterstellarLabel({ kind: 'milky-way', camDistSol, distObj: distSgr, isSel: mwSelected })) {
        candidates.push({
          key: 'gal:milky-way',
          wx: sgrPos.x,
          wy: sgrPos.y,
          wz: sgrPos.z,
          prio: mwSelected ? 125 : 115,
          radiusLy: 52_000,
          isSel: mwSelected,
        });
      }
      const lmcPos = getMagellanicCloudScenePos('lmc');
      const distLmc = distTo(lmcPos.x, lmcPos.y, lmcPos.z);
      if (shouldShowInterstellarLabel({ kind: 'lmc', camDistSol, distObj: distLmc, isSel: lmcSelected })) {
        candidates.push({
          key: 'gal:lmc',
          wx: lmcPos.x,
          wy: lmcPos.y,
          wz: lmcPos.z,
          prio: lmcSelected ? 122 : 88,
          radiusLy: 14_000,
          isSel: lmcSelected,
        });
      }
      const smcPos = getMagellanicCloudScenePos('smc');
      const distSmc = distTo(smcPos.x, smcPos.y, smcPos.z);
      if (shouldShowInterstellarLabel({ kind: 'smc', camDistSol, distObj: distSmc, isSel: smcSelected })) {
        candidates.push({
          key: 'gal:smc',
          wx: smcPos.x,
          wy: smcPos.y,
          wz: smcPos.z,
          prio: smcSelected ? 122 : 86,
          radiusLy: 8_500,
          isSel: smcSelected,
        });
      }

      for (const macroId of ['virgo', 'laniakea', 'coma', 'shapley'] as const) {
        const isSel = this.currentSelection?.type === 'galactic' && this.currentSelection.id === macroId;
        const ms = MACRO_STRUCTURES[macroId];
        const distMacro = distTo(ms.posLy.x, ms.posLy.y, ms.posLy.z);
        if (shouldShowInterstellarLabel({ kind: 'macro', id: macroId, camDistSol, distObj: distMacro, isSel })) {
          candidates.push({
            key: `gal:${macroId}`,
            wx: ms.posLy.x,
            wy: ms.posLy.y,
            wz: ms.posLy.z,
            prio: isSel ? 124 : macroId === 'laniakea' ? 102 : 94,
            radiusLy: ms.radiusLy * 0.4,
            isSel,
          });
        }
      }

      for (const gh of interstellarScene.extragalacticScene.galaxyHandles) {
        const isSel =
          this.currentSelection?.type === 'galaxy' && this.currentSelection.galaxy.id === gh.galaxy.id;
        const distGal = distTo(gh.posLy.x, gh.posLy.y, gh.posLy.z);
        if (
          shouldShowInterstellarLabel({
            kind: 'neighbor-galaxy',
            id: gh.galaxy.id,
            galaxyGroup: gh.galaxy.group,
            camDistSol,
            distObj: distGal,
            isSel,
          })
        ) {
          const prio = isSel
            ? 122
            : gh.galaxy.group === 'local-group'
              ? 96
              : gh.galaxy.group === 'nearby'
                ? 86
                : 78;
          candidates.push({
            key: `ext:${gh.galaxy.id}`,
            wx: gh.posLy.x,
            wy: gh.posLy.y,
            wz: gh.posLy.z,
            prio,
            radiusLy: gh.visualWidth * 0.35,
            isSel,
          });
        }
      }

      for (const n of interstellarScene.nebulaHandles) {
        const isSel =
          this.currentSelection?.type === 'nebula' && this.currentSelection.nebula.id === n.nebula.id;
        const distNeb = distTo(n.posLy.x, n.posLy.y, n.posLy.z);
        if (
          this.nebulaeEnabled &&
          (n.nebula.featuredInSky || isSel) &&
          shouldShowInterstellarLabel({ kind: 'nebula', id: n.nebula.id, camDistSol, distObj: distNeb, isSel })
        ) {
          candidates.push({
            key: `neb:${n.nebula.id}`,
            wx: n.posLy.x,
            wy: n.posLy.y,
            wz: n.posLy.z,
            prio: isSel ? 120 : 60,
            radiusLy: n.visualSize * 0.38,
            isSel,
          });
        }
      }

      for (const [key] of this.interstellarPinEls) {
        if (key.startsWith('extcos:')) {
          const ecId = key.slice(7);
          const eh = interstellarScene.extremeCosmosLayer.byId.get(ecId as never);
          if (eh) {
            const isSel =
              this.currentSelection?.type === 'extremeCosmos' &&
              this.currentSelection.object.id === eh.def.id;
            const distEc = distTo(eh.posLy.x, eh.posLy.y, eh.posLy.z);
            if (!shouldShowInterstellarLabel({ kind: 'extreme-cosmos', id: eh.def.id, camDistSol, distObj: distEc, isSel })) {
              continue;
            }
            candidates.push({
              key,
              wx: eh.posLy.x,
              wy: eh.posLy.y,
              wz: eh.posLy.z,
              prio: isSel ? 124 : 90,
              radiusLy: eh.def.visualRadius,
              isSel,
            });
          }
          continue;
        }
        if (key.startsWith('dsculpt:')) {
          const scId = key.slice(8);
          const sh = interstellarScene.deepSkySculpturesLayer.byId.get(scId as never);
          if (sh) {
            const isSel =
              this.currentSelection?.type === 'deepSkySculpture' &&
              this.currentSelection.sculpture.id === sh.def.id;
            const distSc = distTo(sh.posLy.x, sh.posLy.y, sh.posLy.z);
            if (!shouldShowInterstellarLabel({ kind: 'deep-sky-sculpture', id: sh.def.id, camDistSol, distObj: distSc, isSel })) {
              continue;
            }
            candidates.push({
              key,
              wx: sh.posLy.x,
              wy: sh.posLy.y,
              wz: sh.posLy.z,
              prio: isSel ? 124 : 72,
              radiusLy: sh.def.visualRadius,
              isSel,
            });
          }
          continue;
        }
        if (key.startsWith('exstar:')) {
          const exId = key.slice(7);
          const eh = interstellarScene.exoticStarsLayer.byId.get(exId as never);
          if (eh) {
            const isSel =
              this.currentSelection?.type === 'exoticStar' &&
              this.currentSelection.exoticStar.id === eh.def.id;
            const distEx = distTo(eh.posLy.x, eh.posLy.y, eh.posLy.z);
            if (!shouldShowInterstellarLabel({ kind: 'exotic-star', id: eh.def.id, camDistSol, distObj: distEx, isSel })) {
              continue;
            }
            candidates.push({
              key,
              wx: eh.posLy.x,
              wy: eh.posLy.y,
              wz: eh.posLy.z,
              prio: isSel ? 124 : 74,
              radiusLy: eh.def.visualRadius,
              isSel,
            });
          }
          continue;
        }
        if (!key.startsWith('star:')) continue;
        const starName = key.slice(5);
        const st = interstellarScene.starByName.get(starName);
        if (st) {
          const isSel = this.currentSelection?.type === 'star' && this.currentSelection.star.name === starName;
          const distSt = distTo(st.posLy.x, st.posLy.y, st.posLy.z);
          if (!shouldShowInterstellarLabel({ kind: 'star', id: starName, camDistSol, distObj: distSt, isSel })) {
            continue;
          }
          candidates.push({
            key,
            wx: st.posLy.x,
            wy: st.posLy.y,
            wz: st.posLy.z,
            prio: isSel ? 120 : 40 - Math.min(20, st.star.distLy * 0.02),
            radiusLy: 0,
            isSel,
          });
        }
      }

      candidates.sort((a, b) => b.prio - a.prio);

      this.activeInterstellarKeys.clear();
      for (const c of candidates) this.activeInterstellarKeys.add(c.key);
      for (const [key, rec] of this.interstellarPinEls) {
        if (!this.activeInterstellarKeys.has(key)) {
          this.hidePin(rec.el);
        }
      }

      const uiCollapsed = this.uiRoot.classList.contains('collapsed');
      const leftSafe = uiCollapsed ? 40 : 312;
      const bottomSafe = this.activeDockMenu !== null ? 185 : 115;
      const isCosmicZoom = camDistSol > 15_000_000;
      const overlapX = isCosmicZoom ? 130 : camDistSol <= 250 ? 74 : 105;
      const overlapY = isCosmicZoom ? 26 : camDistSol <= 250 ? 20 : 24;

      for (const c of candidates) {
        const rec = this.interstellarPinEls.get(c.key);
        if (!rec) continue;

        const targetLabel = isCosmicZoom && rec.shortLabel ? rec.shortLabel : rec.fullLabel;
        if (rec.nameSpan.textContent !== targetLabel) {
          rec.nameSpan.textContent = targetLabel;
        }

        const distLy = Math.hypot(
          c.wx - camera.position.x,
          c.wy - camera.position.y,
          c.wz - camera.position.z
        );
        this.tmpWorld.set(c.wx, c.wy, c.wz).project(camera);
        if (this.tmpWorld.z < -1 || this.tmpWorld.z > 1) {
          this.hidePin(rec.el);
          continue;
        }
        const x = (this.tmpWorld.x * 0.5 + 0.5) * w;
        const y = (-this.tmpWorld.y * 0.5 + 0.5) * h;

        const offsetPx =
          c.radiusLy > 0
            ? Math.max(18, Math.min(h * 0.38, (c.radiusLy / Math.max(distLy, 1)) * projY + 14))
            : 12;
        let pinY = y - offsetPx;
        const isHovered = c.key === this.hoveredPinKey;
        const mustShow = Boolean(c.isSel || c.key === 'gal:milky-way' || isHovered);
        if (mustShow && y >= 0 && y <= h) {
          pinY = Math.max(36, Math.min(h - bottomSafe, pinY));
        }

        if (
          x < 40 ||
          x > w - 40 ||
          pinY < 24 ||
          pinY > h - bottomSafe ||
          (!mustShow && x < leftSafe && pinY < 470)
        ) {
          this.hidePin(rec.el);
          continue;
        }

        const cachedPos = this.pinPosCache.get(rec.el);
        const isActive = Boolean(c.isSel);
        if (isHovered && cachedPos?.vis) {
          placed.push({ x: cachedPos.x, y: cachedPos.y });
          if (rec.lastActive !== isActive) {
            rec.lastActive = isActive;
            rec.el.classList.toggle('active', isActive);
          }
          const distText = `· ${this.formatDistLy(distLy)}`;
          if (rec.lastDistText !== distText) {
            rec.lastDistText = distText;
            rec.distSpan.textContent = distText;
          }
          continue;
        }

        // Skip overlapping pins so Sol's neighborhood doesn't pile up from far away
        const overlaps = placed.some((p) => Math.abs(p.x - x) < overlapX && Math.abs(p.y - pinY) < overlapY);
        if (overlaps && c.prio < 110 && !isHovered) {
          this.hidePin(rec.el);
          continue;
        }

        placed.push({ x, y: pinY });
        this.showPinAt(rec.el, x, pinY);
        if (rec.lastActive !== isActive) {
          rec.lastActive = isActive;
          rec.el.classList.toggle('active', isActive);
        }
        const distText = `· ${this.formatDistLy(distLy)}`;
        if (rec.lastDistText !== distText) {
          rec.lastDistText = distText;
          rec.distSpan.textContent = distText;
        }
      }
      return;
    }

    for (const p of this.interstellarPinEls.values()) this.hidePin(p.el);
    for (const el of this.skyNebulaPinEls.values()) this.hidePin(el);

    const focusedBody = focusedId ? solarScene.bodyById.get(focusedId) : null;
    const activePlanetId = focusedBody ? focusedBody.parentId ?? focusedBody.id : null;
    let closeFocus = false;
    if (focusedBody) {
      focusedBody.pivot.getWorldPosition(this.tmpWorld);
      closeFocus =
        camera.position.distanceTo(this.tmpWorld) < Math.max(0.015, focusedBody.currentRadius) * 16;
    } else if (focusedId) {
      closeFocus = true;
    }

    for (const b of solarScene.bodies) {
      const el = this.solarPinEls.get(b.id);
      if (!el) continue;

      if (
        !shouldShowSolarBodyLabel({
          bodyId: b.id,
          kind: b.kind,
          parentId: b.parentId,
          focusedId,
          activePlanetId,
          closeFocus,
        })
      ) {
        this.hidePin(el);
        continue;
      }

      b.pivot.getWorldPosition(this.tmpWorld);
      this.tmpWorld.y += b.currentRadius * 1.15;
      this.tmpWorld.project(camera);

      if (this.tmpWorld.z < -1 || this.tmpWorld.z > 1) {
        this.hidePin(el);
        continue;
      }

      const x = (this.tmpWorld.x * 0.5 + 0.5) * w;
      const y = (-this.tmpWorld.y * 0.5 + 0.5) * h;

      if (x < -40 || x > w + 40 || y < -20 || y > h + 40) {
        this.hidePin(el);
        continue;
      }

      this.showPinAt(el, x, y);
    }

    // Special Solar landmarks: Sun–Earth L2 Halo, Didymos binary, active Comet
    const solarSpecials: Array<{
      id: 'l2' | 'didymos' | 'comet';
      obj: THREE.Object3D;
      yOff: number;
      show: boolean;
    }> = [
      {
        id: 'l2',
        obj: solarScene.spacecraftLayer.l2HitMesh,
        yOff: 0.72,
        show: shouldShowSolarSpecialLabel('l2', focusedId) && solarScene.spacecraftLayer.group.visible,
      },
      {
        id: 'didymos',
        obj: solarScene.detailAsteroid.pivot,
        yOff: 0.32,
        show: shouldShowSolarSpecialLabel('didymos', focusedId) && solarScene.detailAsteroid.pivot.visible,
      },
      {
        id: 'comet',
        obj: solarScene.comet.pivot,
        yOff: 0.38,
        show: shouldShowSolarSpecialLabel('comet', focusedId) && solarScene.comet.pivot.visible,
      },
    ];
    for (const item of solarSpecials) {
      const pin = this.solarPinEls.get(item.id);
      if (!pin) continue;
      if (!item.show) {
        this.hidePin(pin);
        continue;
      }
      item.obj.getWorldPosition(this.tmpWorld);
      this.tmpWorld.y += item.yOff;
      this.tmpWorld.project(camera);
      if (this.tmpWorld.z >= -1 && this.tmpWorld.z <= 1) {
        const x = (this.tmpWorld.x * 0.5 + 0.5) * w;
        const y = (-this.tmpWorld.y * 0.5 + 0.5) * h;
        if (x > 40 && x < w - 40 && y > 24 && y < h - 80) {
          this.showPinAt(pin, x, y);
        } else {
          this.hidePin(pin);
        }
      } else {
        this.hidePin(pin);
      }
    }

    // Dwarf planets & exotic Solar System worlds (only show pin when focused or flying close)
    for (const ex of solarScene.dwarfExoticLayer.handles) {
      const pin = this.solarPinEls.get(`exotic:${ex.def.id}`);
      if (!pin) continue;
      ex.pivot.getWorldPosition(this.tmpWorld);
      const dist = camera.position.distanceTo(this.tmpWorld);
      const showEx =
        solarScene.dwarfExoticLayer.group.visible &&
        (focusedId === `exotic:${ex.def.id}` ||
          dist < 14 ||
          (focusedId === 'neptune' && ex.def.id === 'pluto'));
      if (!showEx) {
        this.hidePin(pin);
        continue;
      }
      this.tmpWorld.y += ex.def.visualRadius * 1.45;
      this.tmpWorld.project(camera);
      if (this.tmpWorld.z >= -1 && this.tmpWorld.z <= 1) {
        const x = (this.tmpWorld.x * 0.5 + 0.5) * w;
        const y = (-this.tmpWorld.y * 0.5 + 0.5) * h;
        if (x > 40 && x < w - 40 && y > 24 && y < h - 85) {
          this.showPinAt(pin, x, y);
        } else {
          this.hidePin(pin);
        }
      } else {
        this.hidePin(pin);
      }
    }

    // Spacecraft pins (strictly filtered by active Solar System context)
    for (const sc of solarScene.spacecraftLayer.handles) {
      const pin = this.solarPinEls.get(`sc:${sc.def.id}`);
      if (!pin) continue;
      if (!solarScene.spacecraftLayer.group.visible || !shouldShowSolarSpacecraftLabel(sc.def.id, focusedId)) {
        this.hidePin(pin);
        continue;
      }
      sc.pivot.getWorldPosition(this.tmpWorld);
      this.tmpWorld.y += sc.def.modelRadius * 1.4;
      this.tmpWorld.project(camera);
      if (this.tmpWorld.z < -1 || this.tmpWorld.z > 1) {
        this.hidePin(pin);
        continue;
      }
      const x = (this.tmpWorld.x * 0.5 + 0.5) * w;
      const y = (-this.tmpWorld.y * 0.5 + 0.5) * h;
      if (x < 40 || x > w - 40 || y < 24 || y > h - 85) {
        this.hidePin(pin);
        continue;
      }
      this.showPinAt(pin, x, y);
    }

    // Lunar landing sites (visible when viewing Moon within 9.5 Moon radii, occluded on far hemisphere)
    const moonHandle = solarScene.bodyById.get('moon');
    const moonPlaced: Array<{ x: number; y: number }> = [];
    let showLunarPins = false;
    let moonR = 0.28;
    let camDistMoon = Infinity;
    if (moonHandle) {
      moonHandle.pivot.getWorldPosition(this.tmpMoonPos);
      moonR = Math.max(0.015, moonHandle.currentRadius);
      camDistMoon = camera.position.distanceTo(this.tmpMoonPos);
      showLunarPins = camDistMoon < moonR * 9.5;
      if (showLunarPins) {
        this.tmpCamFromMoon.subVectors(camera.position, this.tmpMoonPos).normalize();
      }
    }
    if (!showLunarPins || !moonHandle) {
      for (const el of this.lunarSitePinEls.values()) this.hidePin(el);
    } else {
      const checkOverlap = camDistMoon > moonR * 3.8;
      const activeSiteId =
        this.currentSelection?.type === 'lunarSite' ? this.currentSelection.site.id : null;
      for (const site of this.lunarSitesByPrio) {
        const pin = this.lunarSitePinEls.get(site.id);
        if (!pin) continue;
        const localDir = solarScene.lunarSitesLayer?.localDirs.get(site.id);
        if (localDir) {
          this.tmpSiteNorm.copy(localDir);
        } else {
          const [lx, ly, lz] = latLonToSphereLocal(
            THREE.MathUtils.degToRad(site.latDeg),
            THREE.MathUtils.degToRad(site.lonDeg),
            1
          );
          this.tmpSiteNorm.set(lx, ly, lz).normalize();
        }
        this.tmpSiteNorm.applyQuaternion(moonHandle.mesh.quaternion).normalize();
        if (this.tmpSiteNorm.dot(this.tmpCamFromMoon) <= 0.1) {
          this.hidePin(pin);
          continue;
        }
        this.tmpWorld
          .copy(this.tmpMoonPos)
          .addScaledVector(this.tmpSiteNorm, moonR * 1.015)
          .project(camera);
        if (this.tmpWorld.z < -1 || this.tmpWorld.z > 1) {
          this.hidePin(pin);
          continue;
        }
        const x = (this.tmpWorld.x * 0.5 + 0.5) * w;
        const y = (-this.tmpWorld.y * 0.5 + 0.5) * h - 6;
        if (x < 40 || x > w - 40 || y < 24 || y > h - 85) {
          this.hidePin(pin);
          continue;
        }
        const isSel = activeSiteId === site.id;
        if (
          checkOverlap &&
          !isSel &&
          moonPlaced.some((p) => Math.abs(p.x - x) < 58 && Math.abs(p.y - y) < 22)
        ) {
          this.hidePin(pin);
          continue;
        }
        moonPlaced.push({ x, y });
        pin.classList.toggle('active', isSel);
        this.showPinAt(pin, x, y);
      }
    }

    // Milky Way nebulae pins belong to the interstellar neighborhood, not the Solar System view
    for (const neb of NEBULAE) {
      const el = this.skyNebulaPinEls.get(neb.id);
      if (el) this.hidePin(el);
    }
  }

  private formatDistLy(ly: number): string {
    if (ly >= 999_500_000) {
      return `${(ly / 1_000_000_000).toFixed(2).replace('.', ',')} Mrd. Lj`;
    }
    if (ly >= 999_500) {
      return `${(ly / 1_000_000).toFixed(2).replace('.', ',')} Mio. Lj`;
    }
    return `${this.numFmt.format(Math.round(ly))} Lj`;
  }

  private formatSpeedLy(lyPerSec: number): string {
    if (lyPerSec < 0.5) return '0 Lj/s';
    if (lyPerSec >= 999_500_000) {
      return `${(lyPerSec / 1_000_000_000).toFixed(2).replace('.', ',')} Mrd. Lj/s`;
    }
    if (lyPerSec >= 999_500) {
      return `${(lyPerSec / 1_000_000).toFixed(2).replace('.', ',')} Mio. Lj/s`;
    }
    return `${lyPerSec < 10 ? lyPerSec.toFixed(1).replace('.', ',') : this.numFmt.format(Math.round(lyPerSec))} Lj/s`;
  }

  private formatSpeed(f: number): string {
    if (f < 1.5) return 'Echtzeit';
    if (f < 90) return `${Math.round(f)}×`;
    if (f < 5400) return `${Math.round(f / 60)} Min./s`;
    if (f < 129_600) return `${(f / 3600).toFixed(1).replace('.', ',')} Std./s`;
    if (f < 3_944_700) return `${(f / 86_400).toFixed(1).replace('.', ',')} Tage/s`;
    return `${(f / 2_629_800).toFixed(1).replace('.', ',')} Mon./s`;
  }
}
