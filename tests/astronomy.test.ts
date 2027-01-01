import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import * as Astronomy from 'astronomy-engine';
import * as THREE from 'three';
import {
  shouldShowInterstellarLabel,
  shouldShowSolarBodyLabel,
  shouldShowSolarSpacecraftLabel,
  shouldShowSolarSpecialLabel,
} from '../src/ui/labelContext.ts';
import {
  eqjToScene,
  getGalacticToSceneMatrix,
  getGalileanMoonsAU,
  getMoonPositionAU,
  getPlanetEphemeris,
} from '../src/astronomy/ephemeris.ts';
import {
  DUSTUPS_TEXAS_LOCATION,
  GELTING_DIKE_LOCATION,
  JEBEL_IRHOUD_LOCATION,
  computeAndromedaSkyFrame,
  computeGeocentricSkyBodies,
  computeGeltingSunsetView,
  computeLocalEnuFrame,
  computeSiteDayDate,
  computeSiteNightDate,
  computeSiteSunsetDate,
  computeSunAltitudeDeg,
  computeTodayDayDate,
  computeTonightNightDate,
  worldDirToLocalEnu,
} from '../src/astronomy/groundObserver.ts';
import {
  clampDustupsWalk,
  clampIrhoudWalk,
  dustupsArroyoCenterEastM,
  sampleDustupsHeightM,
  sampleIrhoudHeightM,
} from '../src/scene/earthLandmarkScene.ts';
import { dustupsBoundary, projectDustupsBoundary } from '../src/scene/dustupsBoundary.ts';
import { reliefHeight } from '../src/scene/landmarkRelief.ts';
import { IrhoudFinds } from '../src/scene/irhoudFinds.ts';
import { createSavanna, savannaHeading } from '../src/scene/irhoudSavanna.ts';
import {
  FALLBACK_ISS_ELEMENTS,
  computeIssState,
  findBestSunlitPhaseDeg,
  parseTleToElements,
} from '../src/astronomy/issOrbit.ts';
import {
  FISH_SPLASH_MAX_DIST_M,
  computeCoastalMix,
  computeFishSplashAttenuation,
} from '../src/audio/soundscape.ts';
import {
  GELTING_DRONE_HANDOFF_M,
  GELTING_DRONE_PREWARM_M,
  GELTING_DRONE_START_ALT_M,
  GELTING_DRONE_TOUCHDOWN_M,
  SOLAR_EXIT_RECEDE_END,
  SOLAR_EXIT_SQUEEZE_END,
  applyOriginShiftToFlightCurve,
  buildSmoothFlightCurve,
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
  computeHandoffVeilColors,
  computeInterstellarParallaxVec,
  computeInterstellarSkyOptics,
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
  geltingApproachEyeMeters,
  landmarkApproachEyeMeters,
  lerpLogRadius,
  shouldCoMoveWithSolarOrigin,
  slerpUnitVectors,
  smootherstep01,
  warpSkyRayDirection,
} from '../src/controls/flightMath.ts';
import { AU_KM, KM_PER_UNIT } from '../src/core/coordinates.ts';
import { OVERVIEW_BODY_SCALE, ScaleSystem } from '../src/core/scaleSystem.ts';
import { NEIGHBOR_GALAXIES } from '../src/data/galaxiesData.ts';
import { NEBULAE, type NebulaKind } from '../src/data/nebulaeData.ts';
import { PLANETS } from '../src/data/solarSystemData.ts';
import {
  MACRO_STRUCTURES,
  OBSERVABLE_UNIVERSE_RADIUS_LY,
  generateCosmicWebGeometry,
} from '../src/scene/cosmicWebMath.ts';
import { LUNAR_LANDING_SITES } from '../src/scene/lunarSitesLayer.ts';
import { OSTSEESONNE_MOTORHOMES } from '../src/scene/motorhomeModels.ts';
import {
  CAMPGROUND_ENTRY,
  CAMPGROUND_GRABEN_BRIDGES,
  CAMPGROUND_GRABEN_SEGMENTS,
  CAMPGROUND_GRABEN_WATER_Y,
  CAMPGROUND_ROADS,
  CAMPGROUND_TREE_ROW,
  CAMPGROUND_ZONES,
  DAUERSTELLPLATZ_PITCHES,
  OSTSEESONNE_PLATZ_162_LOCAL,
  SANITAER_2_LOCAL,
  gradeCampground,
} from '../src/scene/ostseesonneCampground.ts';
import {
  BIRK_CORRIDOR_ROADS,
  BIRK_DRAINAGE_DITCHES,
  BIRK_FIELD_PATCHES,
  BIRK_INNER_DIKE_POINTS,
  BIRK_LAGOONS,
} from '../src/scene/geltingBirkCorridor.ts';
import { addGeltingHinterland } from '../src/scene/geltingHinterland.ts';
import { textureCache } from '../src/core/textureCache.ts';
import {
  CosmicJourneyController,
  EXTENDED_JOURNEY_STAGES,
  JOURNEY_STAGES,
  type JourneySnapshot,
} from '../src/controls/cosmicJourney.ts';
import { COMET_INFO } from '../src/scene/cometScene.ts';
import { DIDYMOS_INFO } from '../src/scene/detailAsteroidScene.ts';
import { DWARF_EXOTIC_CATALOG } from '../src/scene/dwarfAndExoticLayer.ts';
import { DEEP_SKY_SCULPTURES_CATALOG } from '../src/scene/deepSkySculpturesLayer.ts';
import { EXOTIC_STARS_CATALOG } from '../src/scene/exoticStarsLayer.ts';
import { EXTREME_COSMOS_CATALOG } from '../src/scene/extremeCosmosLayer.ts';
import {
  AEROE_LIGHTHOUSE_SPEC,
  APPROACH_DIKE_CREST_OFFSET_M,
  BALTIC_DISTANT_COASTS,
  BALTIC_PORPOISE_ZONE,
  BALTIC_SAILBOATS,
  BALTIC_TERN_ZONE,
  BOAT_SLIP_RAMP_LOCAL,
  DIKE_HEADING_OFFSET_RAD,
  FALSHOFT_BASE_Y_M,
  FALSHOFT_COAST_LOCAL,
  GAMMELDAMM_PUMPHOUSE_LOCAL,
  GELTING_DACHSHUND_ZONE,
  GELTING_ENTRANCE_VIEW_COAST,
  GELTING_LAND_COAST_POINTS,
  GELTING_LAND_LOOK_POINTS,
  GELTING_STAND_SPOTS,
  GELTING_WALK_BOUNDS,
  HERON_HUNT_SPOTS,
  OPN_DIEK_PARASOLS,
  OPN_DIEK_STRANDKOERBE,
  OSTSEESONNE_RECEPTION_LOCAL,
  OSTSEESONNE_SCHRANKE_LOCAL,
  PLOVER_FLIGHT_VARIANTS,
  SE_BIG_BEACH_TRANSITION,
  SE_LILY_POND_LOCAL,
  SE_TRAMPELPFAD_BENCH_LOCAL,
  STRANDREGENPFEIFER_SPOTS,
  balticBeachWidthAtU,
  balticBeachYAt,
  balticBeachZAt,
  balticShoreZAt,
  buildPloverFlightCurve,
  canGrowDikeGrass,
  clampGeltingWalkPosition,
  computeAeroeLighthouseFlash,
  computeDachshundCompanionTarget,
  createApproachFalshoftLighthouseGroup,
  computeFalshoftLightFactor,
  evaluateHeronFlightArc,
  setApproachFalshoftOpacity,
  dikeHeightAtEnuXZ,
  evaluateBalticCoastHeightM,
  sampleGeltingWalkHeightM,
} from '../src/scene/geltingDikeScene.ts';
import { createGeltingVisitors, promenadePose } from '../src/scene/geltingVisitors.ts';
import { CoastalWeather, weatherLabels, weatherModes } from '../src/scene/coastalWeather.ts';
import { coastalSunlight, createCoastalUniforms } from '../src/shaders/geltingSky.ts';
import { animatePondSplash, createLilyPad, createPadLayers, createPondSpray } from '../src/scene/pondDetails.ts';
import { createBalticGeometry } from '../src/shaders/balticSea.ts';
import { INTERSTELLAR_LANDMARKS, computeSolBeaconVisuals } from '../src/scene/interstellarScene.ts';
import { MARS_ROVER_SITES } from '../src/scene/marsRoverLayer.ts';
import { marsTerrainHeightM } from '../src/scene/marsSurfaceScene.ts';
import { SPACECRAFT_GLB_PATHS } from '../src/scene/modelLoader.ts';
import {
  HUBBLE_ORBIT_SPEC,
  L2_INFO,
  L2_ORBIT_SPECS,
  type L2ObservatoryId,
  SPACECRAFT_CATALOG,
  SUN_EARTH_L2_KM,
  computeSunEarthLagrangeDistances,
  evaluateL2OrbitLocal,
} from '../src/scene/spacecraftLayer.ts';
import {
  BAR_ANGLE_RAD,
  GALACTIC_CENTER_DIST_LY,
  GALACTIC_LANDMARKS,
  type GalacticLandmarkId,
  evaluateSpiralArmRadius,
  getGalacticCenterScenePos,
  getMagellanicCloudScenePos,
} from '../src/scene/milkyWay3D.ts';
import {
  EARTH_MEAN_RADIUS_KM,
  computeCameraEarthTileFocus,
  decodeTerrariumMeters,
  latLonToSphereLocal,
  latLonToTileXY,
  selectVisibleTileKeys,
  sphereLocalToLatLon,
  tileXYToLatLon,
  tileXYToQuadkey,
} from '../src/scene/earthTileMath.ts';
import { makeRandom } from '../src/scene/proceduralTextures.ts';
import { computeNebulaPuffDepth } from '../src/shaders/nebulaVolumeShader.ts';

test('Earth Summer Solstice: Greenwich faces Sun and North Pole tilts ~23.4° toward Sun', () => {
  const solstice = new Date('2026-06-21T12:00:00Z');
  const eph = getPlanetEphemeris(Astronomy.Body.Earth, solstice);

  // Vector from Earth toward Sun in scene coordinates
  const toSun = new THREE.Vector3(-eph.posAU.x, -eph.posAU.y, -eph.posAU.z).normalize();

  // North pole (+Y in SphereGeometry local space)
  const northPole = new THREE.Vector3(0, 1, 0).applyQuaternion(eph.bodyQuaternion).normalize();
  const poleSunDot = northPole.dot(toSun);
  const poleSunAngleDeg = Math.acos(poleSunDot) * (180 / Math.PI);
  // At June solstice, Sun is ~23.44° north of equator -> angle to North Pole is ~66.56°
  assert.ok(
    Math.abs(poleSunAngleDeg - (90 - 23.44)) < 0.6,
    `Expected North Pole to Sun angle ~66.56°, got ${poleSunAngleDeg.toFixed(2)}°`
  );

  // Prime meridian (+X in SphereGeometry local space, u=0.5)
  const primeMeridian = new THREE.Vector3(1, 0, 0).applyQuaternion(eph.bodyQuaternion).normalize();
  // Project both primeMeridian and toSun onto equatorial plane (perpendicular to northPole)
  const pmEq = primeMeridian.clone().addScaledVector(northPole, -primeMeridian.dot(northPole)).normalize();
  const sunEq = toSun.clone().addScaledVector(northPole, -toSun.dot(northPole)).normalize();
  const lonDiffDeg = Math.acos(Math.min(1, Math.max(-1, pmEq.dot(sunEq)))) * (180 / Math.PI);
  assert.ok(lonDiffDeg < 3.0, `Expected Greenwich solar noon within 3°, got ${lonDiffDeg.toFixed(2)}°`);
});

test('Earth Winter Solstice: North Pole tilts ~23.4° away from Sun', () => {
  const solstice = new Date('2026-12-21T12:00:00Z');
  const eph = getPlanetEphemeris(Astronomy.Body.Earth, solstice);
  const toSun = new THREE.Vector3(-eph.posAU.x, -eph.posAU.y, -eph.posAU.z).normalize();
  const northPole = new THREE.Vector3(0, 1, 0).applyQuaternion(eph.bodyQuaternion).normalize();
  const angleDeg = Math.acos(northPole.dot(toSun)) * (180 / Math.PI);
  assert.ok(
    Math.abs(angleDeg - (90 + 23.44)) < 0.6,
    `Expected North Pole to Sun angle ~113.44°, got ${angleDeg.toFixed(2)}°`
  );
});

test('Venus retrograde and Uranus tilted rotation advance properly across time', () => {
  const t0 = new Date('2026-06-01T00:00:00Z');
  const t1 = new Date('2026-06-01T06:00:00Z');

  for (const body of [Astronomy.Body.Venus, Astronomy.Body.Uranus]) {
    const e0 = getPlanetEphemeris(body, t0);
    const e1 = getPlanetEphemeris(body, t1);
    const pm0 = new THREE.Vector3(1, 0, 0).applyQuaternion(e0.bodyQuaternion);
    const pm1 = new THREE.Vector3(1, 0, 0).applyQuaternion(e1.bodyQuaternion);
    const rotDeg = Math.acos(Math.min(1, Math.max(-1, pm0.dot(pm1)))) * (180 / Math.PI);
    assert.ok(rotDeg > 0.1, `Expected rotation > 0.1° over 6h for ${body}, got ${rotDeg}`);
  }
});

test('All 8 planets have orthonormal, wobble-free spin axes matching equator frame', () => {
  const t0 = new Date('2026-12-05T17:00:00Z');
  const t1 = new Date('2026-12-05T23:00:00Z');

  for (const p of PLANETS) {
    const e0 = getPlanetEphemeris(p.body, t0);
    const e1 = getPlanetEphemeris(p.body, t1);

    for (const q of [e0.bodyQuaternion, e0.equatorQuaternion]) {
      const x = new THREE.Vector3(1, 0, 0).applyQuaternion(q);
      const y = new THREE.Vector3(0, 1, 0).applyQuaternion(q);
      const z = new THREE.Vector3(0, 0, 1).applyQuaternion(q);
      assert.ok(Math.abs(x.dot(y)) < 1e-6, `${p.id}: X·Y not orthogonal (${x.dot(y)})`);
      assert.ok(Math.abs(y.dot(z)) < 1e-6, `${p.id}: Y·Z not orthogonal (${y.dot(z)})`);
      assert.ok(Math.abs(x.dot(z)) < 1e-6, `${p.id}: X·Z not orthogonal (${x.dot(z)})`);
    }

    const y0 = new THREE.Vector3(0, 1, 0).applyQuaternion(e0.bodyQuaternion);
    const y1 = new THREE.Vector3(0, 1, 0).applyQuaternion(e1.bodyQuaternion);
    const yEq = new THREE.Vector3(0, 1, 0).applyQuaternion(e0.equatorQuaternion);
    assert.ok(y0.dot(y1) > 0.999999, `${p.id}: spin axis wobbled (dot=${y0.dot(y1)})`);
    assert.ok(y0.dot(yEq) > 0.999999, `${p.id}: body axis differs from equator axis`);
  }
});

test('Earth-Moon real 1:1 distance and Galilean moons are accurate', () => {
  const now = new Date('2026-12-05T16:00:00Z');
  const moonAU = getMoonPositionAU(now);
  const moonKm = Math.hypot(moonAU.x, moonAU.y, moonAU.z) * AU_KM;
  assert.ok(moonKm > 350_000 && moonKm < 410_000, `Unexpected Moon distance: ${moonKm} km`);

  const scale = new ScaleSystem();
  scale.setMode('true-1to1');
  scale.scaleT = 1.0;
  const earth = PLANETS.find((p) => p.id === 'earth')!;
  const moon = earth.moons[0];
  const mappedMoon = scale.mapMoonOffset(moon, earth, moonAU);
  const mappedKm = Math.hypot(mappedMoon.x, mappedMoon.y, mappedMoon.z) * KM_PER_UNIT;
  assert.ok(
    Math.abs(mappedKm - moonKm) / moonKm < 0.001,
    `1:1 Moon distance mismatch: ${mappedKm} vs ${moonKm}`
  );

  const jm = getGalileanMoonsAU(now);
  const ioKm = Math.hypot(jm.io.x, jm.io.y, jm.io.z) * AU_KM;
  const calKm = Math.hypot(jm.callisto.x, jm.callisto.y, jm.callisto.z) * AU_KM;
  assert.ok(ioKm > 400_000 && ioKm < 445_000, `Unexpected Io distance: ${ioKm}`);
  assert.ok(calKm > 1_800_000 && calKm < 1_960_000, `Unexpected Callisto distance: ${calKm}`);
});

test('HYG star catalog assets contain expected stars with valid coordinates', () => {
  const binPath = path.join(process.cwd(), 'public', 'data', 'stars.bin');
  const namedPath = path.join(process.cwd(), 'public', 'data', 'stars-named.json');
  const constPath = path.join(process.cwd(), 'public', 'data', 'constellations.json');

  assert.ok(fs.existsSync(binPath), 'stars.bin missing');
  assert.ok(fs.existsSync(namedPath), 'stars-named.json missing');
  assert.ok(fs.existsSync(constPath), 'constellations.json missing');

  const named = JSON.parse(fs.readFileSync(namedPath, 'utf8')) as Array<{
    name: string;
    mag: number;
    distLy: number;
  }>;
  const byName = new Map(named.map((s) => [s.name, s]));
  for (const required of ['Sirius', 'Vega', 'Polaris']) {
    const s = byName.get(required);
    assert.ok(s !== undefined, `Missing star: ${required}`);
    assert.ok(s.distLy > 0, `Invalid distance for ${required}`);
  }
});

test('Nebulae catalog has 24 real objects aligned with Orion/Rigel sky directions', () => {
  assert.equal(NEBULAE.length, 24);
  for (const n of NEBULAE) {
    const len = Math.hypot(n.dir[0], n.dir[1], n.dir[2]);
    assert.ok(Math.abs(len - 1) < 1e-6, `${n.id} dir not normalized`);
    assert.ok(n.distLy > 100 && n.distLy <= 9000, `${n.id} unexpected distLy=${n.distLy}`);
  }

  const named = JSON.parse(
    fs.readFileSync(path.join(process.cwd(), 'public', 'data', 'stars-named.json'), 'utf8')
  ) as Array<{ name: string; dir: [number, number, number] }>;
  const rigel = named.find((s) => s.name === 'Rigel');
  const orion = NEBULAE.find((n) => n.id === 'orion');
  assert.ok(rigel !== undefined && orion !== undefined);
  const dot = rigel.dir[0] * orion.dir[0] + rigel.dir[1] * orion.dir[1] + rigel.dir[2] * orion.dir[2];
  const angleDeg = Math.acos(Math.min(1, Math.max(-1, dot))) * (180 / Math.PI);
  assert.ok(angleDeg < 8.0, `Expected Orion Nebula within 8° of Rigel, got ${angleDeg.toFixed(2)}°`);

  const starNames = new Set(named.map((s) => s.name));
  const nebIds = new Set(NEBULAE.map((n) => n.id));
  for (const lm of INTERSTELLAR_LANDMARKS) {
    if (lm.id.startsWith('star:')) {
      assert.ok(starNames.has(lm.id.slice(5)), `Landmark star missing in catalog: ${lm.id}`);
    } else if (lm.id.startsWith('neb:')) {
      assert.ok(nebIds.has(lm.id.slice(4)), `Landmark nebula missing in catalog: ${lm.id}`);
    } else if (lm.id.startsWith('gal:')) {
      assert.ok(lm.id.slice(4) in GALACTIC_LANDMARKS, `Landmark galactic target missing: ${lm.id}`);
    } else if (lm.id.startsWith('ext:')) {
      assert.ok(
        NEIGHBOR_GALAXIES.some((g) => g.id === lm.id.slice(4)),
        `Landmark neighbor galaxy missing: ${lm.id}`
      );
    }
  }
});

test('Gaia & ESO 6-face cubemaps and 23 nebula photos exist on disk', () => {
  for (const dir of ['milkyway-gaia', 'milkyway-eso']) {
    for (const face of ['px', 'nx', 'py', 'ny', 'pz', 'nz']) {
      const p = path.join(process.cwd(), 'public', 'textures', dir, `${face}.jpg`);
      assert.ok(fs.existsSync(p) && fs.statSync(p).size > 5000, `Missing/empty cubemap face: ${p}`);
    }
  }
  const photoNebs = NEBULAE.filter((n) => n.photoMap);
  assert.equal(photoNebs.length, 23);
  for (const n of photoNebs) {
    const p = path.join(process.cwd(), 'public', n.photoMap!.replace(/^\//, ''));
    assert.ok(fs.existsSync(p) && fs.statSync(p).size > 10_000, `Missing nebula photo: ${p}`);
  }
  for (const galFile of [
    'milkyway-top.jpg',
    'lmc.jpg',
    'smc.jpg',
    'andromeda.jpg',
    'triangulum.jpg',
    'barnards-galaxy.jpg',
    'sculptor.jpg',
    'm81.jpg',
    'm82.jpg',
    'centaurus-a.jpg',
    'whirlpool.jpg',
    'sombrero.jpg',
    'ngc300.jpg',
    'ic342.jpg',
    'ngc4945.jpg',
    'm83.jpg',
    'm64.jpg',
    'm101.jpg',
    'm106.jpg',
    'ngc6744.jpg',
    'm74.jpg',
    'leo-triplet.jpg',
    'antennae.jpg',
    'ngc1232.jpg',
    'ngc1300.jpg',
  ]) {
    const p = path.join(process.cwd(), 'public', 'textures', 'galaxies', galFile);
    assert.ok(fs.existsSync(p) && fs.statSync(p).size > 10_000, `Missing/empty galaxy photo: ${galFile}`);
  }

  for (const rel of [
    'textures/earth_clouds_2048.jpg',
    'textures/mars_4k.jpg',
    'textures/mars_mola_dem_4k.jpg',
    'textures/mars_normal_4k.jpg',
    'textures/mars_jezero_color.jpg',
    'textures/mars_jezero_2k.jpg',
    'textures/mars_jezero_dem.png',
    'textures/mars_gale_color.jpg',
    'textures/mars_gale_dem.png',
    'textures/mercury_2k.jpg',
    'textures/mercury_normal_2k.jpg',
    'textures/venus_atmosphere_2k.jpg',
    'textures/jupiter_4k.jpg',
    'textures/saturn_4k.jpg',
    'textures/uranus_2k.jpg',
    'textures/neptune_2k.jpg',
    'textures/hero/carina_4k.jpg',
    'textures/hero/orion_4k.jpg',
    'textures/hero/eagle_4k.jpg',
    'textures/hero/rho-ophiuchi_4k.jpg',
    'textures/hero/helix_4k.jpg',
    'textures/hero/andromeda_4k.jpg',
    'textures/hero/whirlpool_4k.jpg',
    'textures/hero/sombrero_4k.jpg',
    'textures/hero/centaurus-a_4k.jpg',
    'textures/hero/galactic-center_4k.jpg',
    'textures/hero/roman_fornax_a_2026.jpg',
    'textures/hero/roman_abell3128_2026.jpg',
    'textures/galaxies/fornax-a.jpg',
    'textures/moon_2k.jpg',
    'textures/moon_normal_2k.jpg',
    'textures/moons/phobos.jpg',
    'textures/moons/deimos.jpg',
    'textures/moons/io.jpg',
    'textures/moons/europa.jpg',
    'textures/moons/ganymede.jpg',
    'textures/moons/callisto.jpg',
    'textures/moons/enceladus.jpg',
    'textures/moons/titan.jpg',
    'textures/moons/titania.jpg',
    'textures/moons/triton.jpg',
  ]) {
    const p = path.join(process.cwd(), 'public', rel);
    assert.ok(fs.existsSync(p) && fs.statSync(p).size > 5_000, `Missing/empty asset: ${rel}`);
  }
});

test('Photo-to-3D nebula puff depths stay bounded with true 3D spread across morphologies', () => {
  const kinds: NebulaKind[] = ['planetary', 'supernova', 'emission', 'reflection'];
  for (const kind of kinds) {
    const rnd = makeRandom(42);
    const zs: number[] = [];
    for (let i = 0; i < 400; i++) {
      const ang = rnd() * Math.PI * 2;
      const rad = Math.sqrt(rnd()) * 0.85;
      const z = computeNebulaPuffDepth(kind, Math.cos(ang) * rad, Math.sin(ang) * rad, rnd(), rnd);
      assert.ok(Number.isFinite(z) && Math.abs(z) <= 0.55, `${kind} z out of bounds: ${z}`);
      zs.push(z);
    }
    const mean = zs.reduce((a, b) => a + b, 0) / zs.length;
    const stdDev = Math.sqrt(zs.reduce((s, v) => s + (v - mean) ** 2, 0) / zs.length);
    assert.ok(stdDev > 0.1, `${kind} expected 3D spread stdDev > 0.1, got ${stdDev.toFixed(3)}`);
  }
});

test('Direct nebula approach stays on near side and slerpUnitVectors stays normalized', () => {
  const target = new THREE.Vector3(100, -50, 200);
  const solNormal = new THREE.Vector3(-1, 0.5, -2).normalize();

  const camOffsets = [
    solNormal.clone().multiplyScalar(500),
    new THREE.Vector3(0.4, 0.9, -0.2).normalize().multiplyScalar(400),
    solNormal.clone().negate().multiplyScalar(450),
  ];
  for (const offset of camOffsets) {
    const camPos = target.clone().add(offset);
    const fromCamDir = camPos.clone().sub(target).normalize();
    const approach = computeNebulaApproachDir(camPos, target, solNormal);
    assert.ok(Math.abs(approach.length() - 1) < 1e-6);
    assert.ok(
      approach.dot(fromCamDir) > 0.5,
      `Approach flipped sides: dot=${approach.dot(fromCamDir).toFixed(3)}`
    );
  }

  const a = new THREE.Vector3(1, 0, 0);
  const b = new THREE.Vector3(0, 1, 0);
  const s0 = slerpUnitVectors(a, b, 0);
  const s5 = slerpUnitVectors(a, b, 0.5);
  const s1 = slerpUnitVectors(a, b, 1);
  assert.ok(s0.distanceTo(a) < 1e-6);
  assert.ok(s1.distanceTo(b) < 1e-6);
  assert.ok(Math.abs(s5.length() - 1) < 1e-6 && s5.x > 0.65 && s5.y > 0.65);

  const opp = slerpUnitVectors(a, a.clone().negate(), 0.5);
  assert.ok(Math.abs(opp.length() - 1) < 1e-6 && Math.abs(opp.x) < 1e-5);

  // Neighbor galaxy approaches always finish nearly face-on (|dot| >= 0.985) from the closer side
  const galTarget = new THREE.Vector3(10_000_000, -4_000_000, 6_000_000);
  const galNormal = new THREE.Vector3(0.2, 0.7, -0.68).normalize();
  const edgeOnTangent = new THREE.Vector3(0, 1, 0).cross(galNormal).normalize();
  const fromEdge = galTarget.clone().addScaledVector(edgeOnTangent, 2_000_000);
  const faceEdge = computeGalaxyFaceOnApproachDir(fromEdge, galTarget, galNormal);
  assert.ok(Math.abs(faceEdge.length() - 1) < 1e-6);
  assert.ok(
    Math.abs(faceEdge.dot(galNormal)) >= 0.985,
    `Edge-on approach did not end face-on: |dot|=${Math.abs(faceEdge.dot(galNormal)).toFixed(4)}`
  );

  const fromBack = galTarget.clone().addScaledVector(galNormal, -3_000_000).addScaledVector(edgeOnTangent, 1_500_000);
  const faceBack = computeGalaxyFaceOnApproachDir(fromBack, galTarget, galNormal);
  assert.ok(Math.abs(faceBack.length() - 1) < 1e-6);
  assert.ok(
    faceBack.dot(galNormal) <= -0.985,
    `Back-side approach flipped across galaxy plane: dot=${faceBack.dot(galNormal).toFixed(4)}`
  );

  // Full (> 360°) Earth-to-Moon alignment guarantees monotone prograde launch toward Moon
  const orbNorm = new THREE.Vector3(0.14, 0.98, 0.14).normalize();
  const startD = new THREE.Vector3(0.58, 0.36, 0.73).normalize();
  for (const angleDeg of [0, 45, 130, 210, 305]) {
    const moonD = new THREE.Vector3(
      Math.cos((angleDeg * Math.PI) / 180),
      0.08,
      Math.sin((angleDeg * Math.PI) / 180)
    ).normalize();
    const res = computeEarthOrbitToMoonAlign(startD, moonD, orbNorm);
    assert.ok(
      res.totalAngleRad >= Math.PI * 2 - 1e-6 && res.totalAngleRad < Math.PI * 4 + 1e-6,
      `Expected totalAngleRad in [2π, 4π), got ${res.totalAngleRad}`
    );
    const moonInPlane = moonD.clone().addScaledVector(orbNorm, -moonD.dot(orbNorm)).normalize();
    assert.ok(
      res.launchTangent.dot(moonInPlane) > 0.75,
      `Launch tangent not aiming toward Moon at deg=${angleDeg}: dot=${res.launchTangent.dot(moonInPlane)}`
    );
    const arrivedDir = res.startInPlane.clone().applyAxisAngle(orbNorm, res.totalAngleRad).normalize();
    assert.ok(
      arrivedDir.distanceTo(res.launchInPlane) < 1e-4,
      `Orbital sweep did not finish at launchInPlane (err=${arrivedDir.distanceTo(res.launchInPlane)})`
    );
  }

  // Near-sunlit planetary approach stays brightly sunlit and chooses the closer flank
  const sunD = new THREE.Vector3(1, 0, 0);
  const flankPos = computeNearSunlitApproachDir(new THREE.Vector3(0.4, 0.1, 0.9).normalize(), sunD, 0.25);
  const flankNeg = computeNearSunlitApproachDir(new THREE.Vector3(0.4, 0.1, -0.9).normalize(), sunD, 0.25);
  assert.ok(flankPos.dot(sunD) >= 0.45 && flankPos.z > 0);
  assert.ok(flankNeg.dot(sunD) >= 0.45 && flankNeg.z < 0);
});

test('ISS TLE parser and J2 orbit propagator match live NORAD telemetry and support overrides', () => {
  const line1 = '1 25544U 98067A   26338.94042905  .00007409  00000+0  13896-3 0  9994';
  const line2 = '2 25544  51.6302 175.0393 0007325  95.9538 264.2285 15.49720823598229';
  const parsed = parseTleToElements(line1, line2, 'ISS (ZARYA)');
  assert.ok(parsed !== null);
  assert.ok(Math.abs(parsed.inclinationDeg - 51.6302) < 1e-4);
  assert.ok(Math.abs(parsed.eccentricity - 0.0007325) < 1e-7);
  assert.ok(Math.abs(parsed.meanMotionRevPerDay - 15.49720823) < 1e-6);

  const checkDate = new Date(1796504104 * 1000);
  const earthEph = getPlanetEphemeris(Astronomy.Body.Earth, checkDate);
  const state = computeIssState(FALLBACK_ISS_ELEMENTS, checkDate, earthEph.bodyQuaternion);

  assert.ok(Math.abs(state.latitudeDeg - 16.673) < 1.0, `lat=${state.latitudeDeg}`);
  assert.ok(Math.abs(state.longitudeDeg - -51.65) < 1.0, `lon=${state.longitudeDeg}`);
  assert.ok(Math.abs(state.altitudeKm - 415.04) < 15.0, `alt=${state.altitudeKm}`);
  assert.ok(state.speedKmh > 27000 && state.speedKmh < 28000, `speed=${state.speedKmh}`);
  assert.ok(Math.abs(state.unitDirScene.length() - 1) < 1e-6);
  assert.ok(Math.abs(state.velocityDirScene.length() - 1) < 1e-6);
  assert.ok(Math.abs(state.unitDirScene.dot(state.velocityDirScene)) < 1e-6);

  // Tweaking altitude ("verschrubbeln") changes orbital speed & period via Kepler's law
  const highAlt = computeIssState(FALLBACK_ISS_ELEMENTS, checkDate, earthEph.bodyQuaternion, {
    altitudeKm: 1200,
  });
  assert.ok(Math.abs(highAlt.altitudeKm - 1200) < 0.1);
  assert.ok(highAlt.speedKmh < state.speedKmh);
  assert.ok(highAlt.periodMin > state.periodMin);

  // Phase offset +90° rotates ISS ~90° along orbit
  const shifted = computeIssState(FALLBACK_ISS_ELEMENTS, checkDate, earthEph.bodyQuaternion, {
    phaseOffsetDeg: 90,
  });
  assert.ok(Math.abs(state.unitDirScene.dot(shifted.unitDirScene)) < 0.05);

  // Polar inclination override -> orbit normal perpendicular to Earth's spin axis
  const polar = computeIssState(FALLBACK_ISS_ELEMENTS, checkDate, earthEph.bodyQuaternion, {
    inclinationDeg: 90,
  });
  const earthNorth = new THREE.Vector3(0, 1, 0).applyQuaternion(earthEph.bodyQuaternion).normalize();
  assert.ok(Math.abs(polar.orbitNormalScene.dot(earthNorth)) < 0.02);

  // Sunlit-point finder lands in bright daylight even when live ISS is on nightside
  const nightDate = new Date('2026-12-05T21:10:00Z');
  const nightEarthEph = getPlanetEphemeris(Astronomy.Body.Earth, nightDate);
  const sunDirFromEarth = new THREE.Vector3(
    -nightEarthEph.posAU.x,
    -nightEarthEph.posAU.y,
    -nightEarthEph.posAU.z
  ).normalize();
  const res = findBestSunlitPhaseDeg(
    FALLBACK_ISS_ELEMENTS,
    nightDate,
    nightEarthEph.bodyQuaternion,
    sunDirFromEarth
  );
  assert.equal(res.isLiveSunlit, false);
  const sunlitState = computeIssState(
    FALLBACK_ISS_ELEMENTS,
    nightDate,
    nightEarthEph.bodyQuaternion,
    { phaseOffsetDeg: res.phaseOffsetDeg },
    sunDirFromEarth
  );
  assert.ok(sunlitState.sunDot > 0.25, `Expected sunlit sunDot > 0.25, got ${sunlitState.sunDot}`);
});

test('Earth tile math: SphereGeometry alignment, Web-Mercator round-trip & Terrarium DEM decoding', () => {
  const [x0, y0, z0] = latLonToSphereLocal(0, 0, 1);
  assert.ok(Math.abs(x0 - 1) < 1e-9 && Math.abs(y0) < 1e-9 && Math.abs(z0) < 1e-9);

  const [xe, ye, ze] = latLonToSphereLocal(0, Math.PI / 2, 1);
  assert.ok(Math.abs(xe) < 1e-9 && Math.abs(ye) < 1e-9 && Math.abs(ze + 1) < 1e-9);

  const [xn, yn, zn] = latLonToSphereLocal(Math.PI / 2, 0, 1);
  assert.ok(Math.abs(xn) < 1e-9 && Math.abs(yn - 1) < 1e-9 && Math.abs(zn) < 1e-9);

  // Alps test point round-trip
  const tAlps = latLonToTileXY(46.5, 8.0, 7);
  const nw = tileXYToLatLon(7, tAlps.x, tAlps.y);
  const se = tileXYToLatLon(7, tAlps.x + 1, tAlps.y + 1);
  const alpsLatRad = 46.5 * (Math.PI / 180);
  const alpsLonRad = 8.0 * (Math.PI / 180);
  assert.ok(alpsLatRad <= nw.latRad && alpsLatRad >= se.latRad);
  assert.ok(alpsLonRad >= nw.lonRad && alpsLonRad <= se.lonRad);

  // Terrarium 0m = (128, 0, 0), Everest ~8848m = (162, 144, 0)
  assert.equal(decodeTerrariumMeters(128, 0, 0), 0);
  assert.equal(decodeTerrariumMeters(162, 144, 0), 8848);

  // Antimeridian wrapping selects 25 unique tiles for halfSpan=2
  const keys = selectVisibleTileKeys(10, 179.5, 6, 2);
  assert.equal(keys.length, 25);
  assert.equal(new Set(keys.map((k) => k.key)).size, 25);
  assert.ok(keys.some((k) => k.x === 0) && keys.some((k) => k.x === 63));
});

test('3D Milky Way coordinates, spiral arms, and Magellanic Clouds match galactic astronomy', () => {
  const sgrPos = getGalacticCenterScenePos();
  assert.ok(
    Math.abs(sgrPos.length() - GALACTIC_CENTER_DIST_LY) < 1e-3,
    `Expected Sgr A* distance ${GALACTIC_CENTER_DIST_LY}, got ${sgrPos.length()}`
  );
  const galMat = getGalacticToSceneMatrix();
  const negXAxis = new THREE.Vector3(-1, 0, 0).applyMatrix4(galMat).normalize();
  const sgrDir = sgrPos.clone().normalize();
  const angleDeg = Math.acos(Math.min(1, Math.max(-1, sgrDir.dot(negXAxis)))) * (180 / Math.PI);
  assert.ok(angleDeg < 0.01, `Expected Sgr A* along galactic -X within 0.01°, got ${angleDeg}`);

  const invGal = galMat.clone().invert();
  const lmcPos = getMagellanicCloudScenePos('lmc');
  const smcPos = getMagellanicCloudScenePos('smc');
  assert.ok(Math.abs(lmcPos.length() - 163_000) < 1);
  assert.ok(Math.abs(smcPos.length() - 200_000) < 1);
  const lmcGal = lmcPos.clone().applyMatrix4(invGal);
  const smcGal = smcPos.clone().applyMatrix4(invGal);
  assert.ok(lmcGal.y < -50_000, `Expected LMC in southern galactic hemisphere, gy=${lmcGal.y}`);
  assert.ok(smcGal.y < -50_000, `Expected SMC in southern galactic hemisphere, gy=${smcGal.y}`);

  // Perseus arm near Heart Nebula (~31,100–32,450 Lj at ~9.5°), Sagittarius-Carina near Lagoon/Eagle (~21,400–22,600 Lj at ~4.5°)
  const perseusR = evaluateSpiralArmRadius(BAR_ANGLE_RAD + Math.PI, 9.5 * (Math.PI / 180));
  const sagR = evaluateSpiralArmRadius(BAR_ANGLE_RAD + Math.PI * 0.5, 4.5 * (Math.PI / 180));
  assert.ok(perseusR > 29_500 && perseusR < 33_500, `Unexpected Perseus radius: ${perseusR}`);
  assert.ok(sagR > 20_000 && sagR < 23_500, `Unexpected Sagittarius-Carina radius: ${sagR}`);

  for (const lm of INTERSTELLAR_LANDMARKS) {
    if (lm.id.startsWith('gal:')) {
      const gid = lm.id.slice(4) as GalacticLandmarkId;
      assert.ok(GALACTIC_LANDMARKS[gid] !== undefined, `Missing galactic landmark ${gid}`);
    }
  }
});

test('Neighbor galaxies catalog matches J2000 Local Group and nearby extragalactic astronomy', () => {
  assert.equal(NEIGHBOR_GALAXIES.length, 23);
  let prevDist = 0;
  for (const g of NEIGHBOR_GALAXIES) {
    assert.ok(g.shortLabel.length > 0, `${g.id} missing shortLabel`);
    assert.ok(['local-group', 'nearby', 'extended'].includes(g.group), `${g.id} invalid group`);
    assert.ok(g.distLy >= prevDist && g.distLy <= 65_000_000, `${g.id} out of range/order: ${g.distLy}`);
    prevDist = g.distLy;
    const dirLen = Math.hypot(g.dir[0], g.dir[1], g.dir[2]);
    assert.ok(Math.abs(dirLen - 1) < 1e-6, `${g.id} dir not normalized`);
    const posLen = Math.hypot(g.posLy[0], g.posLy[1], g.posLy[2]);
    assert.ok(Math.abs(posLen - g.distLy) < 1, `${g.id} posLy distance mismatch`);
    const p = path.join(process.cwd(), 'public', g.photoMap.replace(/^\//, ''));
    assert.ok(fs.existsSync(p) && fs.statSync(p).size > 10_000, `${g.id} photo missing`);
  }

  assert.equal(NEIGHBOR_GALAXIES[0].id, 'barnards-galaxy');
  assert.equal(NEIGHBOR_GALAXIES[NEIGHBOR_GALAXIES.length - 1].id, 'ngc1300');

  const byId = new Map(NEIGHBOR_GALAXIES.map((g) => [g.id, g]));
  const m31 = byId.get('andromeda')!;
  const m33 = byId.get('triangulum')!;
  const m51 = byId.get('whirlpool')!;
  const m104 = byId.get('sombrero')!;
  const fornaxA = byId.get('fornax-a')!;
  const ngc1300 = byId.get('ngc1300')!;
  assert.equal(m31.distLy, 2_537_000);
  assert.equal(m33.distLy, 2_730_000);
  assert.equal(m51.distLy, 23_000_000);
  assert.equal(m104.distLy, 29_300_000);
  assert.equal(fornaxA.distLy, 60_500_000);
  assert.equal(ngc1300.distLy, 61_000_000);

  const dotM31M33 = m31.dir[0] * m33.dir[0] + m31.dir[1] * m33.dir[1] + m31.dir[2] * m33.dir[2];
  const sepDeg = Math.acos(Math.min(1, Math.max(-1, dotM31M33))) * (180 / Math.PI);
  assert.ok(sepDeg > 13.5 && sepDeg < 16.5, `Expected M31–M33 separation ~14.8°, got ${sepDeg.toFixed(2)}°`);

  assert.ok(GALACTIC_LANDMARKS['cosmos-all'] !== undefined);
  assert.ok(INTERSTELLAR_LANDMARKS.some((lm) => lm.id === 'gal:cosmos-all'));
});

test('Logarithmic radius easing, smootherstep, and warp helpers behave smoothly and symmetrically', () => {
  assert.equal(lerpLogRadius(2_537_000, 1.8, 0), 2_537_000);
  assert.ok(Math.abs(lerpLogRadius(2_537_000, 1.8, 1) - 1.8) < 1e-6);
  const mid = lerpLogRadius(2_537_000, 1.8, 0.5);
  const expectedGeomMean = Math.sqrt(2_537_000 * 1.8);
  assert.ok(Math.abs(mid - expectedGeomMean) < 1e-3, `Expected geometric mean ${expectedGeomMean}, got ${mid}`);

  assert.equal(smootherstep01(-0.2), 0);
  assert.equal(smootherstep01(0), 0);
  assert.equal(smootherstep01(0.5), 0.5);
  assert.equal(smootherstep01(1), 1);
  assert.equal(smootherstep01(1.4), 1);

  const origin = new THREE.Vector3(0, 0, 0);
  const customDir = computeTransitionDirection(new THREE.Vector3(30, 40, 0), origin);
  assert.ok(Math.abs(customDir.x - 0.6) < 1e-6 && Math.abs(customDir.y - 0.8) < 1e-6 && Math.abs(customDir.z) < 1e-6);
  const zeroFallback = computeTransitionDirection(origin, origin);
  assert.ok(Math.abs(zeroFallback.length() - 1) < 1e-6);

  assert.equal(computeWarpIntensity(0, 0), 0);
  assert.equal(computeWarpIntensity(10, 0), 0);
  const fast = computeWarpIntensity(25_000, 0);
  assert.ok(fast > 0.5 && fast <= 1.0, `Expected high speed warp > 0.5, got ${fast}`);
  assert.equal(computeWarpIntensity(0, 1.8), 1);
});

test('Universal C2 Cubic Bezier flight spline clears departure body & preserves shortest-arc quaternions', () => {
  const fromTarget = new THREE.Vector3(0, 0, 0);
  const fromPos = new THREE.Vector3(0, 0.2, 4.0);
  const toTarget = new THREE.Vector3(0, 0, -40);
  const toPos = new THREE.Vector3(4, 3, -34);
  const up = new THREE.Vector3(0, 1, 0);
  const fromQuat = computeLookAtQuaternion(fromPos, fromTarget, up, new THREE.Quaternion());
  const safeR = 2.6;

  const curve = buildSmoothFlightCurve({
    fromPos,
    fromTarget,
    fromQuat,
    fromUp: up,
    toPos,
    toTarget,
    toUp: up,
    fromSafeRadius: safeR,
    toSafeRadius: 1.5,
  });

  const pos0 = new THREE.Vector3();
  const pos1 = new THREE.Vector3();
  const quat0 = new THREE.Quaternion();
  const quat1 = new THREE.Quaternion();
  const tgt = new THREE.Vector3();

  evaluateSmoothFlightCurve(curve, 0, pos0, quat0, tgt);
  assert.ok(pos0.distanceTo(fromPos) < 1e-5, 'Expected exact start position at k=0');
  assert.ok(Math.abs(quat0.dot(fromQuat)) > 0.9999, 'Expected exact start quaternion at k=0');

  evaluateSmoothFlightCurve(curve, 1, pos1, quat1, tgt);
  assert.ok(pos1.distanceTo(toPos) < 1e-5, 'Expected exact end position at k=1');
  assert.ok(Math.abs(quat1.dot(curve.qEnd)) > 0.9999, 'Expected exact end quaternion at k=1');

  // Verify C2 zero velocity at endpoints vs mid-flight & no body penetration or quaternion flip
  const pStartStep = new THREE.Vector3();
  const pMidA = new THREE.Vector3();
  const pMidB = new THREE.Vector3();
  const pTmp = new THREE.Vector3();
  const qPrev = new THREE.Quaternion();
  const qCur = new THREE.Quaternion();
  evaluateSmoothFlightCurve(curve, 0.01, pStartStep, qCur, tgt);
  evaluateSmoothFlightCurve(curve, 0.49, pMidA, qCur, tgt);
  evaluateSmoothFlightCurve(curve, 0.50, pMidB, qCur, tgt);
  const startSpeed = pStartStep.distanceTo(pos0);
  const midSpeed = pMidB.distanceTo(pMidA);
  assert.ok(startSpeed < midSpeed * 0.08, `Expected gentle C2 start accel: ${startSpeed} vs ${midSpeed}`);

  qPrev.copy(quat0);
  for (let i = 1; i <= 50; i++) {
    const k = i / 50;
    evaluateSmoothFlightCurve(curve, k, pTmp, qCur, tgt);
    if (k < 0.85) {
      assert.ok(
        pTmp.distanceTo(fromTarget) >= safeR * 0.98,
        `Spline dipped inside departure safe sphere at k=${k}: ${pTmp.distanceTo(fromTarget)}`
      );
    }
    assert.ok(qPrev.dot(qCur) > 0.9, `Expected continuous quaternion step without flip at k=${k}`);
    qPrev.copy(qCur);
  }

  const dur = computeSmoothFlightDuration(45, 2.4, false, 160);
  assert.ok(dur >= 1.5 && dur <= 3.6, `Unexpected smooth duration ${dur}`);
});

test('Sky transition optics (pre-zoom, interstellar continuity, ray recede & galactic squeeze)', () => {
  const outer = 160;
  const trigger = outer * 5.8;
  assert.equal(computeSolarPreZoomProgress(145, outer, trigger), 0);
  assert.equal(computeSolarPreZoomProgress(outer * 2.15, outer, trigger), 0);
  const preMid = computeSolarPreZoomProgress((outer * 2.15 + trigger) * 0.5, outer, trigger);
  assert.ok(preMid > 0.35 && preMid < 0.65, `Expected midpoint pre-zoom ~0.5, got ${preMid}`);
  assert.equal(computeSolarPreZoomProgress(trigger, outer, trigger), 1);

  const atExit = computeInterstellarSkyOptics(new THREE.Vector3(0, 0.5, 1.73)); // ~1.8 Lj
  assert.ok(Math.abs(atExit.parallaxMag - SOLAR_EXIT_RECEDE_END) < 0.01);
  assert.ok(Math.abs(atExit.bandSqueeze - SOLAR_EXIT_SQUEEZE_END) < 0.02);
  assert.equal(atExit.skyFade, 1);

  const atMid = computeInterstellarSkyOptics(new THREE.Vector3(0, 2_800, 1_000));
  const atFar = computeInterstellarSkyOptics(new THREE.Vector3(0, 12_000, 4_000));
  assert.ok(atMid.parallaxMag > atExit.parallaxMag && atFar.parallaxMag >= atMid.parallaxMag);
  assert.ok(atMid.bandSqueeze > atExit.bandSqueeze && atFar.bandSqueeze >= atMid.bandSqueeze);
  assert.ok(
    atFar.parallaxMag <= 0.4,
    `Expected bounded 2D skybox parallax (<=0.40) to avoid star shear, got ${atFar.parallaxMag}`
  );
  assert.ok(atMid.skyFade > 0.2 && atMid.skyFade < 0.85, `Unexpected mid skyFade: ${atMid.skyFade}`);
  assert.equal(atFar.skyFade, 0);

  const zeroP = computeInterstellarParallaxVec(new THREE.Vector3(100, 200, 300), 0);
  assert.equal(zeroP.length(), 0);
  const sampleDir = new THREE.Vector3(0.4, 0.2, -0.89).normalize();
  const restRay = warpSkyRayDirection(sampleDir, new THREE.Vector3(), 0);
  assert.ok(restRay.distanceTo(sampleDir) < 1e-6);

  // Center ray opposite receding axis remains fixed
  const recedeAxis = new THREE.Vector3(0, 0, 1);
  const pRecede = recedeAxis.clone().multiplyScalar(0.32);
  const backRay = warpSkyRayDirection(new THREE.Vector3(0, 0, -1), pRecede, 0);
  assert.ok(backRay.distanceTo(new THREE.Vector3(0, 0, -1)) < 1e-6);

  // Off-axis ray samples larger angle around -recedeAxis (shrinking sky inward toward receding Sol)
  const offRay = new THREE.Vector3(Math.sin(0.5), 0, -Math.cos(0.5)).normalize();
  const warpedOff = warpSkyRayDirection(offRay, pRecede, 0);
  const origAngle = Math.acos(-offRay.z);
  const warpedAngle = Math.acos(-warpedOff.z);
  assert.ok(
    warpedAngle > origAngle + 0.05,
    `Expected inward pinch (warped sample angle ${warpedAngle.toFixed(3)} > ${origAngle.toFixed(3)})`
  );

  // Vertical galactic squeeze maps low screen |y| to higher sampled |y|, flattening the MW band
  const lowBandRay = new THREE.Vector3(0.8, 0.12, 0.588).normalize();
  const squeezedRay = warpSkyRayDirection(lowBandRay, new THREE.Vector3(), 0.8);
  assert.ok(Math.abs(squeezedRay.y) > Math.abs(lowBandRay.y));
  assert.ok(Math.abs(squeezedRay.length() - 1) < 1e-6);

  // Extreme parallax stays bounded, normalized, and NaN-free
  const extreme = warpSkyRayDirection(new THREE.Vector3(0.1, -0.9, 0.42), new THREE.Vector3(2, -1, 1), 1.5);
  assert.ok(Number.isFinite(extreme.x) && Number.isFinite(extreme.y) && Number.isFinite(extreme.z));
  assert.ok(Math.abs(extreme.length() - 1) < 1e-6);
});

test('Real 2MRS galaxy binary, Planck CMB map, macro-structures, and 3D Cosmic Web geometry are valid', () => {
  const binPath = path.join(process.cwd(), 'public', 'data', 'galaxies-2mrs.bin');
  assert.ok(fs.existsSync(binPath) && fs.statSync(binPath).size > 300_000, 'Missing/small galaxies-2mrs.bin');

  const rawBuf = fs.readFileSync(binPath);
  const raw = new Float32Array(rawBuf.buffer, rawBuf.byteOffset, rawBuf.byteLength / 4);
  assert.equal(raw.length % 6, 0);
  const count = raw.length / 6;
  assert.ok(count > 30_000, `Expected >30,000 real 2MRS galaxies, got ${count}`);

  const virgoPos = MACRO_STRUCTURES.virgo.posLy;
  let nearVirgo = 0;
  for (let i = 0; i < count; i++) {
    const x = raw[i * 6];
    const y = raw[i * 6 + 1];
    const z = raw[i * 6 + 2];
    const lum = raw[i * 6 + 3];
    const ba = raw[i * 6 + 4];
    const morph = raw[i * 6 + 5];
    assert.ok(
      Number.isFinite(x) &&
        Number.isFinite(y) &&
        Number.isFinite(z) &&
        Number.isFinite(lum) &&
        Number.isFinite(ba) &&
        Number.isFinite(morph),
      `Non-finite 2MRS entry at ${i}`
    );
    const dx = x - virgoPos.x;
    const dy = y - virgoPos.y;
    const dz = z - virgoPos.z;
    if (dx * dx + dy * dy + dz * dz < 16_000_000 ** 2) nearVirgo++;
  }
  assert.ok(nearVirgo > 100, `Expected dense real 2MRS Virgo concentration (>100), got ${nearVirgo}`);

  const cmbPath = path.join(process.cwd(), 'public', 'textures', 'galaxies', 'planck-cmb.jpg');
  assert.ok(fs.existsSync(cmbPath) && fs.statSync(cmbPath).size > 30_000, 'Missing/small planck-cmb.jpg');

  const atlasPath = path.join(process.cwd(), 'public', 'textures', 'galaxies', 'deepfield-atlas.jpg');
  assert.ok(fs.existsSync(atlasPath) && fs.statSync(atlasPath).size > 80_000, 'Missing/small deepfield-atlas.jpg');

  assert.ok(Math.abs(MACRO_STRUCTURES.virgo.posLy.length() - 53_800_000) < 10);
  assert.ok(Math.abs(MACRO_STRUCTURES.coma.posLy.length() - 321_000_000) < 10);
  assert.ok(Math.abs(MACRO_STRUCTURES.shapley.posLy.length() - 650_000_000) < 10);
  assert.equal(OBSERVABLE_UNIVERSE_RADIUS_LY, 46_500_000_000);

  for (const id of ['virgo', 'laniakea', 'coma', 'shapley', 'cosmic-web', 'observable-universe'] as const) {
    assert.ok(GALACTIC_LANDMARKS[id] !== undefined, `Missing landmark ${id}`);
  }

  const web = generateCosmicWebGeometry(202612);
  assert.equal(web.galaxyPositions.length, 72_000 * 3);
  assert.equal(web.puffPositions.length, 12_000 * 3);
  assert.equal(web.puffSeeds.length, 12_000);
  assert.equal(web.puffElongs.length, 12_000);
  for (let i = 0; i < 12_000; i++) {
    assert.ok(Number.isFinite(web.puffSeeds[i]), `Non-finite puffSeed at ${i}`);
    assert.ok(
      Number.isFinite(web.puffElongs[i]) && web.puffElongs[i] >= 1.0 && web.puffElongs[i] <= 3.5,
      `Out-of-range puffElong at ${i}: ${web.puffElongs[i]}`
    );
  }
  assert.ok(web.skeletonPositions.length >= 600);

  let maxR = 0;
  for (let i = 0; i < web.galaxyPositions.length; i += 3) {
    const gx = web.galaxyPositions[i];
    const gy = web.galaxyPositions[i + 1];
    const gz = web.galaxyPositions[i + 2];
    const r = Math.hypot(gx, gy, gz);
    assert.ok(Number.isFinite(r) && r < OBSERVABLE_UNIVERSE_RADIUS_LY * 0.98, `Web galaxy out of bounds: ${r}`);
    if (r > maxR) maxR = r;
  }
  assert.ok(maxR > 25_000_000_000, `Expected Cosmic Web to extend >25 Mrd. Lj, got ${maxR}`);

  // Confirm genuine cellular structure (non-uniform voids vs filaments in a 6x6x6 grid over +/- 6 Mrd. Lj)
  const cellCounts = new Int32Array(216);
  const span = 6_000_000_000;
  for (let i = 0; i < web.galaxyPositions.length; i += 3) {
    const gx = web.galaxyPositions[i];
    const gy = web.galaxyPositions[i + 1];
    const gz = web.galaxyPositions[i + 2];
    if (Math.abs(gx) >= span || Math.abs(gy) >= span || Math.abs(gz) >= span) continue;
    const ix = Math.floor(((gx + span) / (2 * span)) * 6);
    const iy = Math.floor(((gy + span) / (2 * span)) * 6);
    const iz = Math.floor(((gz + span) / (2 * span)) * 6);
    cellCounts[ix * 36 + iy * 6 + iz]++;
  }
  const emptyVoids = cellCounts.filter((c) => c <= 12).length;
  const richFilaments = cellCounts.filter((c) => c >= 120).length;
  assert.ok(
    emptyVoids >= 20 && richFilaments >= 15,
    `Expected structured voids (${emptyVoids}) & dense filaments (${richFilaments})`
  );
});

test('CosmicJourneyController stages, flight->dwell->advance lifecycle, pause/resume & standalone single-stage animations work cleanly', () => {
  assert.equal(JOURNEY_STAGES.length, 19);
  assert.equal(JOURNEY_STAGES[0].id, 'gelting-dike');
  assert.equal(JOURNEY_STAGES[0].solarMode, 'gelting-dike-land');
  assert.equal(JOURNEY_STAGES[0].dwellMotion, 'gelting-sky-pan');
  assert.equal(JOURNEY_STAGES[1].id, 'earth-orbit');
  assert.equal(JOURNEY_STAGES[1].solarMode, 'earth-orbit-align');
  assert.equal(JOURNEY_STAGES[2].id, 'moon-flyby');
  assert.equal(JOURNEY_STAGES[2].solarMode, 'earth-launch-to-moon');
  assert.equal(JOURNEY_STAGES[3].id, 'l2-observatories');
  assert.equal(JOURNEY_STAGES[3].solarBodyId, 'l2');
  assert.equal(JOURNEY_STAGES[3].solarMode, 'l2-observatories');
  assert.equal(JOURNEY_STAGES[3].dwellMotion, 'l2-tour');
  assert.equal(JOURNEY_STAGES[4].id, 'mars-rovers');
  assert.equal(JOURNEY_STAGES[4].solarMode, 'mars-land');
  assert.equal(JOURNEY_STAGES[4].dwellMotion, 'mars-sky-pan');
  assert.equal(JOURNEY_STAGES[5].id, 'didymos-flyby');
  assert.equal(JOURNEY_STAGES[5].solarMode, 'didymos-flyby');
  assert.equal(JOURNEY_STAGES[6].id, 'jupiter-flyby');
  assert.equal(JOURNEY_STAGES[6].dwellMotion, 'planet-moon-tour');
  assert.equal(JOURNEY_STAGES[7].id, 'saturn-flyby');
  assert.equal(JOURNEY_STAGES[7].dwellMotion, 'planet-moon-tour');
  assert.equal(JOURNEY_STAGES[8].id, 'uranus-flyby');
  assert.equal(JOURNEY_STAGES[8].solarBodyId, 'uranus');
  assert.equal(JOURNEY_STAGES[9].id, 'neptune-flyby');
  assert.equal(JOURNEY_STAGES[9].solarBodyId, 'neptune');
  assert.equal(JOURNEY_STAGES[10].id, 'solar-system');
  assert.equal(JOURNEY_STAGES[11].id, 'nebula-corridor');
  assert.equal(JOURNEY_STAGES[15].galacticId, 'deep-field');
  assert.equal(JOURNEY_STAGES[17].id, 'cosmic-web');
  assert.ok(JOURNEY_STAGES[17].dwellDurationSec >= 15);
  assert.ok(JOURNEY_STAGES[17].orbitSpeedRadPerSec >= 0.09);
  assert.equal(JOURNEY_STAGES[17].dwellMotion, 'foam-cruise');
  assert.equal(JOURNEY_STAGES[JOURNEY_STAGES.length - 1].galacticId, 'observable-universe');

  assert.equal(MARS_ROVER_SITES.length, 2);
  for (const site of MARS_ROVER_SITES) {
    assert.ok(site.latDeg >= site.latMinDeg && site.latDeg <= site.latMaxDeg);
    assert.ok(site.lonDeg >= site.lonMinDeg && site.lonDeg <= site.lonMaxDeg);
  }

  for (let i = 0; i < JOURNEY_STAGES.length; i++) {
    const s = JOURNEY_STAGES[i];
    assert.equal(s.index, i + 1);
    assert.ok(s.flightDurationSec >= 3.0 && s.dwellDurationSec >= 2.0);
    assert.ok(s.detail.length > 60, `Expected rich detail text for stage ${s.id}`);
    assert.equal(s.highlights.length, 3, `Expected 3 highlight pills for stage ${s.id}`);
    if (s.galacticId) {
      assert.ok(GALACTIC_LANDMARKS[s.galacticId] !== undefined, `Missing landmark ${s.galacticId}`);
    }
  }

  let moving = false;
  let driftTotal = 0;
  let lastDwellProgress = -1;
  let lastCinematic = false;
  let pauseCalls = 0;
  const flown: string[] = [];
  const prewarmed: string[] = [];
  let lastSnap: JourneySnapshot | null = null;

  const ctrl = new CosmicJourneyController({
    flyToStage: (stage, _from, cinematic) => {
      moving = true;
      lastCinematic = cinematic;
      flown.push(stage.id);
    },
    prewarmStage: (stage) => {
      prewarmed.push(stage.id);
    },
    pauseCameraMotion: () => {
      pauseCalls++;
      moving = false;
    },
    isCameraMoving: () => moving,
    applyOrbitDrift: (dt, rad, _stage, dwellProgress) => {
      driftTotal += dt * rad;
      lastDwellProgress = dwellProgress ?? -1;
    },
    onStateChange: (snap) => {
      lastSnap = snap;
    },
  });

  // Start guided journey from Stage 1 (Gelting Dike)
  ctrl.start(0);
  assert.equal(ctrl.phase, 'flying');
  assert.equal(ctrl.stageIndex, 0);
  assert.equal(lastCinematic, true);
  assert.deepEqual(flown, ['gelting-dike']);
  assert.ok(
    prewarmed.includes('gelting-dike') &&
      prewarmed.includes('earth-orbit') &&
      prewarmed.includes('moon-flyby'),
    `Expected look-ahead prewarm for upcoming stages, got ${prewarmed.join(', ')}`
  );

  // Still moving at 0.25s (< 0.35s guard) and before flight completes
  ctrl.update(0.2);
  assert.equal(ctrl.phase, 'flying');
  moving = false;
  ctrl.update(0.1); // elapsed=0.30 < 0.35 -> still flying
  assert.equal(ctrl.phase, 'flying');
  ctrl.update(0.1); // elapsed=0.40 >= 0.35 & !moving -> transitions cleanly into dwelling!
  assert.equal(ctrl.phase, 'dwelling');

  // Completing dwell (stepping 0.2s frames) automatically advances to Stage 2
  for (let t = 0; t < JOURNEY_STAGES[0].dwellDurationSec; t += 0.2) {
    ctrl.update(0.2);
  }
  assert.equal(ctrl.phase, 'flying');
  assert.equal(ctrl.stageIndex, 1);
  assert.deepEqual(flown, ['gelting-dike', 'earth-orbit']);

  // Dwell applies gentle orbit drift (check stage 3 Mars or stage 2+ with rad > 0)
  moving = false;
  ctrl.update(0.2);
  ctrl.update(0.2);
  assert.equal(ctrl.phase, 'dwelling');
  ctrl.flySingleStage(2); // fly to Moon flyby so orbitSpeedRadPerSec > 0
  ctrl.start(2);
  moving = false;
  ctrl.update(0.2);
  ctrl.update(0.2);
  assert.equal(ctrl.phase, 'dwelling');
  const prevDrift = driftTotal;
  ctrl.update(1.5);
  assert.ok(driftTotal > prevDrift);
  assert.ok(lastDwellProgress > 0 && lastDwellProgress <= 1);
  assert.ok(ctrl.getSnapshot().progress > 0.45);
  assert.ok(lastSnap !== null);

  // User interaction pauses cleanly and resumes cleanly
  ctrl.pauseOnUserInteraction();
  assert.equal(ctrl.phase, 'paused');
  ctrl.togglePlayPause();
  assert.equal(ctrl.phase, 'dwelling');

  // Explicit Pause button during flight calls pauseCameraMotion and resumes flight cleanly
  ctrl.next();
  assert.equal(ctrl.phase, 'flying');
  assert.equal(moving, true);
  const flownBeforePause = flown.length;
  ctrl.togglePlayPause();
  assert.equal(ctrl.phase, 'paused');
  assert.equal(pauseCalls, 1);
  assert.equal(moving, false);
  ctrl.togglePlayPause();
  assert.equal(ctrl.phase, 'flying');
  assert.equal(moving, true);
  assert.equal(flown.length, flownBeforePause + 1);

  // Prev / Stop / standalone single-stage animation
  ctrl.prev();
  assert.equal(ctrl.stageIndex, 2);
  ctrl.stop();
  assert.equal(ctrl.phase, 'idle');
  assert.equal(ctrl.activeStageIndex, null);

  ctrl.flySingleStage(15); // Galaxienmeer Deep-Field standalone
  assert.equal(ctrl.phase, 'flying');
  assert.equal(ctrl.stageIndex, 15);
  assert.equal(lastCinematic, false);
  moving = false;
  ctrl.update(0.2);
  ctrl.update(0.2);
  assert.equal(ctrl.phase, 'idle'); // Does not auto-advance when standalone
  assert.equal(ctrl.activeStageIndex, 15);

  // Reverse cosmic journey (CMB -> Gelting Dike) starts at last stage and steps downward
  ctrl.startReverse();
  assert.equal(ctrl.direction, 'reverse');
  assert.equal(ctrl.stageIndex, 18);
  moving = false;
  ctrl.update(0.2);
  ctrl.update(0.2);
  assert.equal(ctrl.phase, 'dwelling');
  for (let t = 0; t < JOURNEY_STAGES[18].dwellDurationSec; t += 0.2) {
    ctrl.update(0.2);
  }
  assert.equal(ctrl.phase, 'flying');
  assert.equal(ctrl.stageIndex, 17);
  assert.equal(ctrl.getSnapshot().direction, 'reverse');
  ctrl.stop();
  assert.equal(ctrl.direction, 'forward');

  // Entdecker-Reise (24 stages) preset includes 5 Top Highlights in ascending scale order
  assert.equal(EXTENDED_JOURNEY_STAGES.length, 24);
  for (let i = 0; i < EXTENDED_JOURNEY_STAGES.length; i++) {
    assert.equal(EXTENDED_JOURNEY_STAGES[i].index, i + 1);
    assert.ok(EXTENDED_JOURNEY_STAGES[i].shortLabel.startsWith(`${i + 1} · `));
  }
  const extIds = new Set(EXTENDED_JOURNEY_STAGES.map((s) => s.id));
  for (const hId of ['pluto-kuiper', 'trappist1-exoplanets', 'crab-pulsar-m1', 'tarantula-lmc', 'gw150914-merger']) {
    assert.ok(extIds.has(hId), `Missing Entdecker highlight stage ${hId}`);
  }
  assert.equal(EXTENDED_JOURNEY_STAGES[23].id, 'observable-universe');

  ctrl.setPreset('extended');
  assert.equal(ctrl.getStages().length, 24);
  assert.equal(ctrl.getSnapshot().stageCount, 24);
  assert.equal(ctrl.getSnapshot().preset, 'extended');
  ctrl.startReverse();
  assert.equal(ctrl.stageIndex, 23);
  ctrl.stop();
  ctrl.setPreset('compact');
  assert.equal(ctrl.getStages().length, 19);
  assert.equal(ctrl.getSnapshot().stageCount, 19);
});

test('Gelting sunset preset follows the descending Sun across seasons in the rendered ENU frame', () => {
  const { latDeg, lonDeg } = GELTING_DIKE_LOCATION;
  for (const month of [5, 11]) {
    const input = new Date(2026, month, 21, 23);
    const { date, azDeg } = computeGeltingSunsetView(input);
    assert.equal(date.getUTCDate(), 21);
    assert.equal(date.getUTCMonth(), month);
    const enu = computeLocalEnuFrame(latDeg, lonDeg, getPlanetEphemeris(Astronomy.Body.Earth, date).bodyQuaternion);
    const sun = computeGeocentricSkyBodies(date, enu).find(body => body.id === 'sun')!;
    const obs = new Astronomy.Observer(latDeg, lonDeg, GELTING_DIKE_LOCATION.elevationM);
    const eq = Astronomy.Equator(Astronomy.Body.Sun, date, obs, true, true);
    assert.ok(Math.abs(Astronomy.Horizon(date, obs, eq.ra, eq.dec).altitude - 2) < 0.001);
    assert.ok(sun.altDeg > 1 && sun.altDeg < 3);
    assert.ok(Math.abs(sun.azDeg - azDeg) < 0.01);
    assert.ok(month === 5 ? azDeg > 300 && azDeg < 320 : azDeg > 215 && azDeg < 235);
    assert.ok(computeSunAltitudeDeg(new Date(date.getTime() + 30 * 60_000), latDeg, lonDeg) < 0);
  }
});

test('Gelting Dike ENU frame & geocentric sky bodies match Astronomy.Horizon within 0.25 deg', () => {
  const obsDate = new Date('2026-12-08T21:00:00Z');
  const eph = getPlanetEphemeris(Astronomy.Body.Earth, obsDate);
  const enu = computeLocalEnuFrame(
    GELTING_DIKE_LOCATION.latDeg,
    GELTING_DIKE_LOCATION.lonDeg,
    eph.bodyQuaternion
  );
  assert.ok(Math.abs(enu.east.dot(enu.north)) < 1e-6);
  assert.ok(Math.abs(enu.east.dot(enu.up)) < 1e-6);
  assert.ok(Math.abs(enu.north.dot(enu.up)) < 1e-6);

  const bodies = computeGeocentricSkyBodies(obsDate, enu);
  const obs = new Astronomy.Observer(GELTING_DIKE_LOCATION.latDeg, GELTING_DIKE_LOCATION.lonDeg, 4.0);
  const astroTime = Astronomy.MakeTime(obsDate);

  for (const check of [
    { id: 'sun', body: Astronomy.Body.Sun },
    { id: 'moon', body: Astronomy.Body.Moon },
    { id: 'jupiter', body: Astronomy.Body.Jupiter },
    { id: 'saturn', body: Astronomy.Body.Saturn },
  ]) {
    const found = bodies.find((b) => b.id === check.id);
    assert.ok(found, `Missing body ${check.id}`);
    const eq = Astronomy.Equator(check.body, astroTime, obs, false, true);
    const ref = Astronomy.Horizon(astroTime, obs, eq.ra, eq.dec);
    const maxTol = 0.25;
    const dAlt = Math.abs(found.altDeg - ref.altitude);
    let dAz = Math.abs(found.azDeg - ref.azimuth);
    if (dAz > 180) dAz = 360 - dAz;
    assert.ok(dAlt < maxTol, `${check.id} alt err ${dAlt.toFixed(3)} deg`);
    assert.ok(dAz < maxTol + 0.1, `${check.id} az err ${dAz.toFixed(3)} deg`);
  }

  // Polaris in scene space aligns closely with North + 54.8 deg elevation
  const polRa = 2.5303 * 15 * (Math.PI / 180);
  const polDec = 89.2641 * (Math.PI / 180);
  const polScene = eqjToScene({
    x: Math.cos(polDec) * Math.cos(polRa),
    y: Math.cos(polDec) * Math.sin(polRa),
    z: Math.sin(polDec),
  });
  const polEnu = worldDirToLocalEnu(new THREE.Vector3(polScene.x, polScene.y, polScene.z).normalize(), enu);
  assert.ok(Math.abs(polEnu.altDeg - GELTING_DIKE_LOCATION.latDeg) < 1.0);
  assert.ok(polEnu.azDeg < 2 || polEnu.azDeg > 358);

  // Daytime <-> Evening toggle stays on the exact same calendar day and yields sun > +5° / < -10.5°
  const nightInput = new Date('2026-12-10T22:00:00+01:00');
  const dayShifted = computeTodayDayDate(nightInput);
  assert.equal(dayShifted.getDate(), nightInput.getDate());
  assert.ok(
    computeSunAltitudeDeg(dayShifted, GELTING_DIKE_LOCATION.latDeg, GELTING_DIKE_LOCATION.lonDeg) > 5.0
  );
  const dayDate = new Date('2026-12-10T12:30:00+01:00');
  const nightDate = computeTonightNightDate(dayDate);
  assert.equal(nightDate.getDate(), dayDate.getDate());
  assert.ok(
    computeSunAltitudeDeg(nightDate, GELTING_DIKE_LOCATION.latDeg, GELTING_DIKE_LOCATION.lonDeg) < -10.5
  );

  // Real Gelting evening stars (2026-12-10 22:00 MEZ) match expected seasonal compass regions
  const decNight = new Date('2026-12-10T21:00:00Z');
  const decEph = getPlanetEphemeris(Astronomy.Body.Earth, decNight);
  const decEnu = computeLocalEnuFrame(
    GELTING_DIKE_LOCATION.latDeg,
    GELTING_DIKE_LOCATION.lonDeg,
    decEph.bodyQuaternion
  );
  const decBodies = computeGeocentricSkyBodies(decNight, decEnu);
  const jup = decBodies.find((b) => b.id === 'jupiter')!;
  const sat = decBodies.find((b) => b.id === 'saturn')!;
  assert.ok(jup.altDeg > 0 && jup.azDeg > 55 && jup.azDeg < 85, `Jupiter ENE expected, got az=${jup.azDeg}`);
  assert.ok(sat.altDeg > 20 && sat.azDeg > 205 && sat.azDeg < 245, `Saturn SW expected, got az=${sat.azDeg}`);

  const namedStars = JSON.parse(
    fs.readFileSync(path.join(process.cwd(), 'public/data/stars-named.json'), 'utf8')
  ) as Array<{ name: string; dir: [number, number, number] }>;
  const betel = namedStars.find((s) => s.name === 'Betelgeuse')!;
  const sirius = namedStars.find((s) => s.name === 'Sirius')!;
  const vega = namedStars.find((s) => s.name === 'Vega')!;
  const betelHor = worldDirToLocalEnu(new THREE.Vector3(...betel.dir).normalize(), decEnu);
  const siriusHor = worldDirToLocalEnu(new THREE.Vector3(...sirius.dir).normalize(), decEnu);
  const vegaHor = worldDirToLocalEnu(new THREE.Vector3(...vega.dir).normalize(), decEnu);
  assert.ok(betelHor.altDeg > 25 && betelHor.azDeg > 110 && betelHor.azDeg < 145);
  assert.ok(siriusHor.altDeg > 1 && siriusHor.azDeg > 115 && siriusHor.azDeg < 145);
  assert.ok(vegaHor.altDeg > 10 && vegaHor.azDeg > 300 && vegaHor.azDeg < 340);

  // Leuchtturm Falshöft lighthouse sits ~568 m NW (~315-318°) along the coast from Gammeldamm dike
  const lhPos = new THREE.Vector3(FALSHOFT_COAST_LOCAL.u, 0, FALSHOFT_COAST_LOCAL.z).applyAxisAngle(
    new THREE.Vector3(0, 1, 0),
    DIKE_HEADING_OFFSET_RAD
  );
  const lhAzDeg = ((Math.atan2(lhPos.x, -lhPos.z) * 180) / Math.PI + 360) % 360;
  const lhDistM = Math.hypot(lhPos.x, lhPos.z);
  assert.ok(lhDistM > 540 && lhDistM < 600, `Expected Falshöft dist ~568 m, got ${lhDistM.toFixed(1)} m`);
  assert.ok(lhAzDeg > 312 && lhAzDeg < 322, `Expected Falshöft NW (~316°), got ${lhAzDeg.toFixed(1)}°`);

  // Real-world Gammeldamm NW->SE spatial ordering: Falshöft < Pump House < Vorplatz/Schranke <= Reception < Dike Observer (u=0)
  assert.ok(
    FALSHOFT_COAST_LOCAL.u < GAMMELDAMM_PUMPHOUSE_LOCAL.u &&
      GAMMELDAMM_PUMPHOUSE_LOCAL.u < GELTING_ENTRANCE_VIEW_COAST.u &&
      GELTING_ENTRANCE_VIEW_COAST.u < OSTSEESONNE_SCHRANKE_LOCAL.u &&
      OSTSEESONNE_SCHRANKE_LOCAL.u < OSTSEESONNE_RECEPTION_LOCAL.u &&
      OSTSEESONNE_RECEPTION_LOCAL.u < 0,
    'Expected NW->SE coastal ordering along Gammeldamm toward dike'
  );
  const recDistM = Math.hypot(OSTSEESONNE_RECEPTION_LOCAL.u, OSTSEESONNE_RECEPTION_LOCAL.z);
  assert.ok(recDistM > 30 && recDistM < 45, `Expected Ostseesonne reception ~35 m NW, got ${recDistM.toFixed(1)} m`);
  assert.ok(
    OSTSEESONNE_SCHRANKE_LOCAL.z > OSTSEESONNE_RECEPTION_LOCAL.z,
    'Expected barrier gate inland (larger +z) of reception pavilion'
  );
});

test('Spacecraft fleet catalog (18 probes), L2/Comet/Didymos metadata, and Mars Jezero 1:1 terrain heightfield are valid', () => {
  assert.equal(SPACECRAFT_CATALOG.length, 18);
  const expectedIds = [
    'iss',
    'hubble',
    'tiangong',
    'crew-dragon',
    'sentinel-2',
    'galileo',
    'jwst',
    'roman',
    'euclid',
    'gaia',
    'soho',
    'hera',
    'juno',
    'europa-clipper',
    'parker',
    'new-horizons',
    'voyager-1',
    'voyager-2',
  ];
  const ids = new Set(SPACECRAFT_CATALOG.map((s) => s.id));
  assert.equal(ids.size, 18);
  for (const id of expectedIds) {
    assert.ok(ids.has(id as (typeof SPACECRAFT_CATALOG)[number]['id']), `Missing spacecraft ${id}`);
  }
  for (const sc of SPACECRAFT_CATALOG) {
    assert.ok(sc.name.length > 0 && sc.description.length > 20 && sc.facts.length >= 2);
  }

  // Trimmed overview radii & subtle LEO spacecraft sizing while preserving exact 1:1 scales
  assert.ok(OVERVIEW_BODY_SCALE < 1.0 && OVERVIEW_BODY_SCALE >= 0.55);
  const scaleOverview = new ScaleSystem();
  const scaleReal = new ScaleSystem();
  scaleReal.setMode('true-1to1');
  scaleReal.scaleT = 1.0;
  const earthDef = PLANETS.find((p) => p.id === 'earth')!;
  assert.ok(earthDef.atmosphere && earthDef.atmosphere.scale <= 1.03, 'Expected tight Earth atmosphere shell');
  assert.ok(scaleOverview.getPlanetRadius(earthDef) < earthDef.artisticRadius);
  assert.ok(Math.abs(scaleReal.getPlanetRadius(earthDef) - earthDef.radiusKm / KM_PER_UNIT) < 1e-6);

  const issDef = SPACECRAFT_CATALOG.find((s) => s.id === 'iss')!;
  const hubbleDef = SPACECRAFT_CATALOG.find((s) => s.id === 'hubble')!;
  assert.ok(issDef.modelRadius < 0.045, `Expected sleek ISS scale, got ${issDef.modelRadius}`);
  assert.ok(
    hubbleDef.modelRadius <= 0.014 && hubbleDef.modelRadius < issDef.modelRadius * 0.5,
    `Expected smaller distant Hubble scale, got ${hubbleDef.modelRadius}`
  );
  assert.ok(HUBBLE_ORBIT_SPEC.radiusRatio >= 1.20, 'Hubble should orbit visibly further out than before');
  assert.ok(HUBBLE_ORBIT_SPEC.angularSpeed <= 0.08, 'Hubble angular speed should be calm');

  assert.equal(L2_INFO.id, 'l2');
  assert.ok(L2_INFO.description.length > 30);
  assert.ok(COMET_INFO.id === 'comet' && COMET_INFO.au > 1.5 && COMET_INFO.au < 4.0);
  assert.ok(DIDYMOS_INFO.au > 1.5 && DIDYMOS_INFO.au < 2.0, `Unexpected Didymos AU ${DIDYMOS_INFO.au}`);
  assert.ok(DIDYMOS_INFO.facts['DART-Einschlag'] !== undefined);

  assert.equal(DWARF_EXOTIC_CATALOG.length, 7);
  const exoticIds = new Set<string>(DWARF_EXOTIC_CATALOG.map((e) => e.id));
  for (const reqId of ['pluto', 'arrokoth', 'ceres', 'vesta', 'psyche', 'comet67p', 'oumuamua']) {
    assert.ok(exoticIds.has(reqId), `Missing exotic body ${reqId}`);
  }
  for (const exotic of DWARF_EXOTIC_CATALOG) {
    assert.ok(exotic.name.length > 0 && exotic.subtitle.length > 0 && exotic.description.length > 30);
    assert.ok(exotic.visualRadius > 0 && exotic.au > 0);
    assert.ok(Object.keys(exotic.facts).length >= 3);
  }

  const saturn = PLANETS.find((p) => p.id === 'saturn');
  const uranus = PLANETS.find((p) => p.id === 'uranus');
  assert.ok(saturn?.moons.some((m) => m.id === 'mimas'), 'Saturn should include mimas');
  assert.ok(saturn?.moons.some((m) => m.id === 'iapetus'), 'Saturn should include iapetus');
  assert.ok(uranus?.moons.some((m) => m.id === 'miranda'), 'Uranus should include miranda');

  assert.equal(EXOTIC_STARS_CATALOG.length, 5);
  const exoticStarIds = new Set<string>(EXOTIC_STARS_CATALOG.map((s) => s.id));
  for (const reqId of ['trappist1', 'betelgeuse', 'hltau', 'crab-pulsar', 'cygnus-x1']) {
    assert.ok(exoticStarIds.has(reqId), `Missing exotic star ${reqId}`);
  }
  for (const es of EXOTIC_STARS_CATALOG) {
    assert.ok(es.name.length > 0 && es.subtitle.length > 0 && es.description.length > 30);
    assert.ok(Object.keys(es.facts).length >= 3);
    const len = Math.hypot(es.posLy[0], es.posLy[1], es.posLy[2]);
    assert.ok(Math.abs(len - es.distLy) / es.distLy < 0.001, `Bad posLy distance for ${es.id}`);
  }
  const crabNeb = NEBULAE.find((n) => n.id === 'crab')!;
  const crabPulsar = EXOTIC_STARS_CATALOG.find((s) => s.id === 'crab-pulsar')!;
  const crabDelta = Math.hypot(
    crabPulsar.posLy[0] - crabNeb.posLy[0],
    crabPulsar.posLy[1] - crabNeb.posLy[1],
    crabPulsar.posLy[2] - crabNeb.posLy[2]
  );
  assert.ok(crabDelta < 0.1, `Expected crab-pulsar inside Crab Nebula M1, got delta ${crabDelta}`);

  assert.equal(DEEP_SKY_SCULPTURES_CATALOG.length, 4);
  const dsIds = new Set<string>(DEEP_SKY_SCULPTURES_CATALOG.map((s) => s.id));
  for (const reqId of ['omega-centauri', 'm13', 'butterfly-nebula', 'tarantula-nebula']) {
    assert.ok(dsIds.has(reqId), `Missing deep sky sculpture ${reqId}`);
  }
  for (const ds of DEEP_SKY_SCULPTURES_CATALOG) {
    assert.ok(ds.name.length > 0 && ds.subtitle.length > 0 && ds.description.length > 30);
    assert.ok(Object.keys(ds.facts).length >= 3);
    const len = Math.hypot(ds.posLy[0], ds.posLy[1], ds.posLy[2]);
    assert.ok(Math.abs(len - ds.distLy) / ds.distLy < 0.05, `Bad posLy distance for ${ds.id}`);
  }
  const tar = DEEP_SKY_SCULPTURES_CATALOG.find((s) => s.id === 'tarantula-nebula')!;
  const lmcC = getMagellanicCloudScenePos('lmc');
  const tarDelta = Math.hypot(tar.posLy[0] - lmcC.x, tar.posLy[1] - lmcC.y, tar.posLy[2] - lmcC.z);
  assert.ok(tarDelta < 5_000, `Expected tarantula inside LMC bar, got ${tarDelta}`);

  assert.equal(EXTREME_COSMOS_CATALOG.length, 7);
  const ecIds = new Set<string>(EXTREME_COSMOS_CATALOG.map((o) => o.id));
  for (const reqId of ['m87', 'cartwheel', 'hoags-object', 'gw150914', 'quasar-3c273', 'bullet-cluster', 'einstein-ring']) {
    assert.ok(ecIds.has(reqId), `Missing extreme cosmos object ${reqId}`);
  }
  for (const ec of EXTREME_COSMOS_CATALOG) {
    assert.ok(ec.name.length > 0 && ec.subtitle.length > 0 && ec.description.length > 30);
    assert.ok(Object.keys(ec.facts).length >= 3);
    assert.ok(ec.visualRadius / ec.distLy >= 0.001, `ULP ratio too small for ${ec.id}`);
    const len = Math.hypot(ec.posLy[0], ec.posLy[1], ec.posLy[2]);
    assert.ok(Math.abs(len - ec.distLy) / ec.distLy < 0.001, `Bad posLy distance for ${ec.id}`);
  }
  const m87 = EXTREME_COSMOS_CATALOG.find((o) => o.id === 'm87')!;
  const virgoC = MACRO_STRUCTURES.virgo.posLy;
  const m87Delta = Math.hypot(m87.posLy[0] - virgoC.x, m87.posLy[1] - virgoC.y, m87.posLy[2] - virgoC.z);
  assert.ok(m87Delta < 6_000_000, `Expected M87 inside Virgo Cluster, got delta ${m87Delta}`);

  // Validate official NASA 3D GLB assets & local Draco decoder on disk
  const expectedGlbs = [
    'perseverance.glb',
    'ingenuity.glb',
    'jwst.glb',
    'roman.glb',
    'hubble.glb',
    'iss.glb',
    'voyager.glb',
    'juno.glb',
    'parker.glb',
    'soho.glb',
    'new-horizons.glb',
  ];
  for (const file of expectedGlbs) {
    const abs = path.resolve(process.cwd(), 'public/models', file);
    assert.ok(fs.existsSync(abs), `Missing NASA GLB ${abs}`);
    const fd = fs.openSync(abs, 'r');
    const hdr = Buffer.alloc(4);
    fs.readSync(fd, hdr, 0, 4, 0);
    fs.closeSync(fd);
    assert.equal(hdr.toString('ascii'), 'glTF', `Invalid GLB header in ${file}`);
  }
  const glbKeys = Object.entries(SPACECRAFT_GLB_PATHS);
  assert.equal(glbKeys.length, 14);
  for (const [id, urlPath] of glbKeys) {
    assert.ok(typeof urlPath === 'string' && urlPath.startsWith('/models/'));
    const abs = path.resolve(process.cwd(), 'public', urlPath.slice(1));
    assert.ok(fs.existsSync(abs), `SPACECRAFT_GLB_PATHS[${id}] missing at ${abs}`);
  }
  for (const extraGlb of ['europa-clipper.glb', 'euclid.glb', 'gaia.glb', 'hera.glb', 'falshoft_lighthouse.glb', 'gelting_strandkorb.glb', 'gelting_motorhomes.glb']) {
    const abs = path.resolve(process.cwd(), 'public/models', extraGlb);
    assert.ok(fs.existsSync(abs), `Missing Blender GLB ${abs}`);
    const fd = fs.openSync(abs, 'r');
    const hdr = Buffer.alloc(4);
    fs.readSync(fd, hdr, 0, 4, 0);
    fs.closeSync(fd);
    assert.equal(hdr.toString('ascii'), 'glTF', `Invalid GLB header in ${extraGlb}`);
  }
  assert.ok(fs.existsSync(path.resolve(process.cwd(), 'public/draco/draco_decoder.wasm')));

  const hOrigin = marsTerrainHeightM(0, 0);
  const hNear = marsTerrainHeightM(3, 2);
  const hRim = marsTerrainHeightM(1600, 1200);
  assert.ok(Number.isFinite(hOrigin) && Math.abs(hOrigin) < 0.05);
  assert.ok(Number.isFinite(hNear) && Math.abs(hNear) < 1.5);
  assert.ok(Number.isFinite(hRim) && hRim > 20, `Expected elevated crater rim, got ${hRim}`);
});

test('Andromeda (M31) Gelting evening sky position and PA = 35 deg orientation match astronomical coordinates', () => {
  const m31Date = new Date('2026-12-10T21:00:00+01:00');
  const earthEph = getPlanetEphemeris(Astronomy.Body.Earth, m31Date);
  const enu = computeLocalEnuFrame(
    GELTING_DIKE_LOCATION.latDeg,
    GELTING_DIKE_LOCATION.lonDeg,
    earthEph.bodyQuaternion
  );
  const m31 = computeAndromedaSkyFrame(enu);

  const time = Astronomy.MakeTime(m31Date);
  const obs = new Astronomy.Observer(
    GELTING_DIKE_LOCATION.latDeg,
    GELTING_DIKE_LOCATION.lonDeg,
    GELTING_DIKE_LOCATION.elevationM
  );
  const hor = Astronomy.Horizon(time, obs, 0.71231, 41.2688, 'normal');

  assert.ok(Math.abs(m31.altDeg - hor.altitude) < 0.25, `M31 alt mismatch: ${m31.altDeg} vs ${hor.altitude}`);
  let dAz = Math.abs(m31.azDeg - hor.azimuth);
  if (dAz > 180) dAz = 360 - dAz;
  const skySepDeg =
    (Math.acos(
      Math.min(
        1,
        Math.max(
          -1,
          Math.sin(m31.altDeg * (Math.PI / 180)) * Math.sin(hor.altitude * (Math.PI / 180)) +
            Math.cos(m31.altDeg * (Math.PI / 180)) *
              Math.cos(hor.altitude * (Math.PI / 180)) *
              Math.cos(dAz * (Math.PI / 180))
        )
      )
    ) *
      180) /
    Math.PI;
  assert.ok(skySepDeg < 0.25, `M31 spherical sky mismatch: ${skySepDeg.toFixed(3)} deg (dAz=${dAz.toFixed(3)})`);

  const axX = new THREE.Vector3(1, 0, 0).applyQuaternion(m31.localBasisQuat).normalize();
  const axY = new THREE.Vector3(0, 1, 0).applyQuaternion(m31.localBasisQuat).normalize();
  const axZ = new THREE.Vector3(0, 0, 1).applyQuaternion(m31.localBasisQuat).normalize();
  const det = axX.clone().cross(axY).dot(axZ);
  assert.ok(Math.abs(det - 1.0) < 1e-4, `Expected right-handed basis det=1, got ${det}`);
  assert.ok(axZ.dot(m31.localDir.clone().negate()) > 0.9999);

  const invEnu = enu.basisQuat.clone().invert();
  const ra = 0.71231 * 15 * (Math.PI / 180);
  const dec = 41.2688 * (Math.PI / 180);
  const cosD = Math.cos(dec);
  const nScene = eqjToScene({ x: -Math.sin(dec) * Math.cos(ra), y: -Math.sin(dec) * Math.sin(ra), z: cosD });
  const eScene = eqjToScene({ x: -Math.sin(ra), y: Math.cos(ra), z: 0 });
  const nLocal = new THREE.Vector3(nScene.x, nScene.y, nScene.z).applyQuaternion(invEnu).normalize();
  const eLocal = new THREE.Vector3(eScene.x, eScene.y, eScene.z).applyQuaternion(invEnu).normalize();

  const imgAxis = new THREE.Vector3()
    .addScaledVector(axX, Math.cos(7 * (Math.PI / 180)))
    .addScaledVector(axY, Math.sin(7 * (Math.PI / 180)))
    .normalize();
  const paDeg = ((Math.atan2(imgAxis.dot(eLocal), imgAxis.dot(nLocal)) * 180) / Math.PI + 360) % 360;
  assert.ok(Math.abs(paDeg - 35.0) < 2.0, `Expected M31 major-axis PA ~35 deg E of N, got ${paDeg}`);
});

test('NASA 4K Moon LRO/LOLA textures exist and lunar landing sites match Near/Far Side & South Pole selenography', () => {
  for (const fname of ['moon_4k.jpg', 'moon_normal_4k.jpg', 'moon_lola_dem_4k.jpg']) {
    const abs = path.resolve(process.cwd(), 'public/textures', fname);
    assert.ok(fs.existsSync(abs), `Missing NASA Moon texture ${abs}`);
    assert.ok(fs.statSync(abs).size > 100_000, `Unexpected tiny Moon texture ${abs}`);
  }
  assert.equal(LUNAR_LANDING_SITES.length, 10);

  const apollo11 = LUNAR_LANDING_SITES.find((s) => s.id === 'apollo-11')!;
  const [a11x, a11y, a11z] = latLonToSphereLocal(
    apollo11.latDeg * (Math.PI / 180),
    apollo11.lonDeg * (Math.PI / 180),
    1
  );
  assert.ok(a11x > 0.85 && Math.abs(a11y) < 0.05 && a11z < -0.3, 'Apollo 11 should sit on Near Side NE (+X, -Z)');

  const change4 = LUNAR_LANDING_SITES.find((s) => s.id === 'change-4')!;
  const [c4x] = latLonToSphereLocal(
    change4.latDeg * (Math.PI / 180),
    change4.lonDeg * (Math.PI / 180),
    1
  );
  assert.ok(c4x < -0.5, "Chang'e 4 should sit on Far Side (-X)");

  const artemis3 = LUNAR_LANDING_SITES.find((s) => s.id === 'artemis-3')!;
  const [, a3y] = latLonToSphereLocal(
    artemis3.latDeg * (Math.PI / 180),
    artemis3.lonDeg * (Math.PI / 180),
    1
  );
  assert.ok(a3y < -0.99, 'Artemis III should sit at lunar South Pole (-Y)');
});

test('Sun-Earth L2/L1 sit strictly outside Moon orbit and use distinct 3D Coriolis CR3BP Halo/Lissajous orbits', () => {
  const moonDef = PLANETS[2].moons[0];
  const venus = PLANETS[1];
  const earth = PLANETS[2];
  const mars = PLANETS[3];

  // 1. Overview mode: L2 beyond Moon orbit (3.9) and cleanly inside Mars orbit gap (27.5 - 21.0 = 6.5)
  const ssOverview = new ScaleSystem();
  ssOverview.setMode('overview');
  const over = computeSunEarthLagrangeDistances(ssOverview, 1.0, moonDef.artisticDistance);
  assert.ok(
    over.l2Dist > moonDef.artisticDistance * 1.35,
    `Overview L2 (${over.l2Dist}) must sit well beyond Moon orbit (${moonDef.artisticDistance})`
  );
  assert.ok(
    over.l1Dist > moonDef.artisticDistance * 1.25,
    `Overview L1 (${over.l1Dist}) must sit well beyond Moon orbit (${moonDef.artisticDistance})`
  );
  assert.ok(over.l2Dist < mars.artisticDistance - earth.artisticDistance - 0.5, 'Overview L2 must stay inside Mars orbit');
  assert.ok(over.l1Dist < earth.artisticDistance - venus.artisticDistance - 0.5, 'Overview L1 must stay outside Venus orbit');

  // 2. True-distances & true 1:1 mode: L2 distance matches 1,507,600 km (~3.92x Moon distance)
  for (const mode of ['true-distances', 'true-1to1'] as const) {
    const ss = new ScaleSystem();
    ss.setMode(mode);
    ss.scaleT = ss.targetScaleT;
    const moonRealUnits = (moonDef.realSemiMajorKm / AU_KM) * (AU_KM / KM_PER_UNIT);
    const d = computeSunEarthLagrangeDistances(ss, 1.0, moonRealUnits);
    const l2Km = d.l2Dist * KM_PER_UNIT;
    assert.ok(Math.abs(l2Km - SUN_EARTH_L2_KM) / SUN_EARTH_L2_KM < 0.01, `${mode} L2 km=${l2Km}`);
    assert.ok(d.l2Dist > moonRealUnits * 3.85 && d.l2Dist < moonRealUnits * 4.05);
  }

  // 3. Ecliptic Coriolis motion is clockwise from Ecliptic North (dr*dtDot - dt*drDot < 0),
  //    Northern (Roman) vs Southern (JWST) Halo have opposite Earth-facing senses, and Gaia Lissajous is compact & distinct.
  const eps = 1e-4;
  const earthViewSense: Record<L2ObservatoryId, number> = { jwst: 0, roman: 0, euclid: 0, gaia: 0 };
  const maxRadii: Record<L2ObservatoryId, number> = { jwst: 0, roman: 0, euclid: 0, gaia: 0 };

  for (const id of ['jwst', 'roman', 'euclid', 'gaia'] as const) {
    for (let k = 0; k < 24; k++) {
      const th = (k / 24) * Math.PI * 2;
      const p = evaluateL2OrbitLocal(id, th);
      const p1 = evaluateL2OrbitLocal(id, th + eps);
      const p0 = evaluateL2OrbitLocal(id, th - eps);
      const drDot = (p1.dr - p0.dr) / (2 * eps);
      const dtDot = (p1.dt - p0.dt) / (2 * eps);
      const dnDot = (p1.dn - p0.dn) / (2 * eps);
      const eclLz = p.dr * dtDot - p.dt * drDot;
      assert.ok(eclLz < -0.02, `${id} ecliptic angular momentum should be negative (CW from North), got ${eclLz}`);
      earthViewSense[id] += p.dt * dnDot - p.dn * dtDot;
      maxRadii[id] = Math.max(maxRadii[id], Math.hypot(p.dr, p.dt, p.dn));
    }
  }

  assert.ok(
    earthViewSense.roman < 0 && earthViewSense.jwst > 0,
    `Roman Northern Halo (${earthViewSense.roman.toFixed(3)}) and JWST Southern Halo (${earthViewSense.jwst.toFixed(3)}) should loop oppositely from Earth`
  );
  assert.ok(
    maxRadii.gaia < maxRadii.jwst * 0.55,
    `Gaia Lissajous maxR (${maxRadii.gaia.toFixed(3)}) should be <55% of JWST (${maxRadii.jwst.toFixed(3)})`
  );
  assert.notEqual(L2_ORBIT_SPECS.gaia.zFreqRatio, 1);

  const speeds = new Set(Object.values(L2_ORBIT_SPECS).map((s) => s.angularSpeed));
  assert.equal(speeds.size, 4, 'All 4 L2 observatories should have distinct orbital speeds');
});

test('Gelting Baltic horizon shows thin Denmark (North), delicate Ærø (East), and offshore sailboats', () => {
  const north = evaluateBalticCoastHeightM(345);
  assert.ok(north.denmarkM > 15, `Denmark Förde/Als height at 345° should be > 15 m, got ${north.denmarkM}`);
  assert.equal(north.aeroeM, 0);
  const dkAngDeg = (Math.atan2(north.denmarkM, BALTIC_DISTANT_COASTS[0].distanceM) * 180) / Math.PI;
  assert.ok(dkAngDeg > 0.08 && dkAngDeg < 0.40, `Denmark horizon angular height out of delicate range: ${dkAngDeg.toFixed(3)} deg`);

  assert.ok(evaluateBalticCoastHeightM(305).denmarkM > 10, 'Denmark should extend left behind Ostseesonne Häuschen into Flensburger Förde');
  assert.equal(evaluateBalticCoastHeightM(24).denmarkM, 0, 'Denmark should end before 24° so open Ostsee remains clear');

  const gap = evaluateBalticCoastHeightM(30);
  assert.equal(gap.denmarkM, 0);
  assert.equal(gap.aeroeM, 0);

  const east = evaluateBalticCoastHeightM(59);
  assert.ok(east.aeroeM > 14, `Ærø height at 59° should be > 14 m, got ${east.aeroeM}`);
  assert.equal(east.denmarkM, 0);
  assert.equal(evaluateBalticCoastHeightM(82).aeroeM, 0, 'Ærø should be shifted northward clear of 82°');
  const aeAngDeg = (Math.atan2(east.aeroeM, BALTIC_DISTANT_COASTS[1].distanceM) * 180) / Math.PI;
  assert.ok(aeAngDeg > 0.08 && aeAngDeg < 0.28, `Ærø angular height out of delicate range: ${aeAngDeg.toFixed(3)} deg`);
  assert.ok(aeAngDeg < dkAngDeg, 'Ærø strip should look even more delicate than Denmark-North');

  const inland = evaluateBalticCoastHeightM(220);
  assert.equal(inland.denmarkM, 0);
  assert.equal(inland.aeroeM, 0);

  assert.ok(BALTIC_SAILBOATS.length >= 10);
  for (const b of BALTIC_SAILBOATS) {
    assert.ok(b.azDeg >= 330 || b.azDeg <= 122, `Boat az ${b.azDeg} not on open Baltic sector`);
    assert.ok(b.distanceM >= 1000 && b.distanceM <= 4500, `Boat distance ${b.distanceM} out of range`);
    assert.ok(b.mastHeightM >= 11 && b.mastHeightM <= 18, `Boat mast ${b.mastHeightM} out of range`);
  }
});

test('Dike grass reclaims the former stairs but keeps the road, bench and beach fork clear', () => {
  assert.ok(canGrowDikeGrass(0, -1.3));
  assert.ok(canGrowDikeGrass(0, 3));
  assert.ok(canGrowDikeGrass(150, -2));
  assert.ok(!canGrowDikeGrass(0, 0.7));
  assert.ok(canGrowDikeGrass(-9.5, 3));
  assert.ok(!canGrowDikeGrass(-34, 4));
  assert.ok(!canGrowDikeGrass(BOAT_SLIP_RAMP_LOCAL.u, -3));
  assert.ok(!canGrowDikeGrass(SE_TRAMPELPFAD_BENCH_LOCAL.benchU, SE_TRAMPELPFAD_BENCH_LOCAL.benchZ));
  assert.ok(!canGrowDikeGrass(141, -3.4));
  assert.ok(!canGrowDikeGrass(141, 0));
});

test('Baltic wave grid follows the actual beach at both walkable sites and on Quest', () => {
  const desktop = createBalticGeometry(balticShoreZAt, -4.05, false);
  const quest = createBalticGeometry(balticShoreZAt, -4.05, true);
  assert.ok(quest.getAttribute('position').count < desktop.getAttribute('position').count / 5);
  for (const grid of [desktop, quest]) {
    const pos = grid.getAttribute('position');
    const shore = grid.getAttribute('shoreZ');
    for (const u of [14, 185]) {
      let near = 0;
      for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i);
        if (Math.abs(x - u) > 2 || Math.abs(pos.getZ(i) - balticBeachZAt(x, 0.76)) > 2) continue;
        near++;
        assert.ok(Math.abs(shore.getX(i) - balticBeachZAt(x, 0.76)) < 0.001);
      }
      assert.ok(near >= 2, `Missing near-shore geometry at ${u}m`);
    }
    grid.dispose();
  }
});

test('Falshöft lighthouse light stays OFF in daytime, scene removes spiky grass, and includes Steinpackung', () => {
  assert.equal(computeFalshoftLightFactor(18), 0);
  assert.equal(computeFalshoftLightFactor(0.1), 0);
  assert.equal(computeFalshoftLightFactor(0), 0);
  assert.ok(computeFalshoftLightFactor(-3) > 0.2 && computeFalshoftLightFactor(-3) < 0.9);
  assert.ok(computeFalshoftLightFactor(-10) > 0.95);

  const src = fs.readFileSync(path.resolve(process.cwd(), 'src/scene/geltingDikeScene.ts'), 'utf8');
  assert.ok(!src.includes('buildInstancedGrass'), 'Spiky grass instancer should be removed');
  assert.ok(src.includes('buildFalshoftLighthouse'), 'Photo-accurate Falshöft builder missing');
  assert.ok(src.includes('buildDikeStoneRevetment'), 'Coastal Steinpackung revetment builder missing');
  assert.ok(src.includes('buildGammeldammSandBeach'), 'Gammeldamm Baltic beach sand builder missing');

  assert.ok(balticBeachWidthAtU(-180) >= 5.0, 'Gammeldamm approach before Hütte should have full sandy beach strip');
  assert.ok(balticBeachWidthAtU(-22) < 1.8, `Sand strip should narrow past Ostseesonne Hütte, got ${balticBeachWidthAtU(-22)}`);
  const sandTongueW = balticBeachWidthAtU(14);
  assert.ok(sandTongueW >= 3.2 && sandTongueW <= 4.6, `Expected small sand tongue at dike spot, got ${sandTongueW}`);
  assert.ok(balticBeachWidthAtU(85) < 1.2, `Further along dike should only have thin sand sliver, got ${balticBeachWidthAtU(85)}`);
  assert.ok(SE_BIG_BEACH_TRANSITION.stoneEndU > 100 && SE_BIG_BEACH_TRANSITION.rampStartU < SE_BIG_BEACH_TRANSITION.rampEndU);
  assert.ok(SE_BIG_BEACH_TRANSITION.maxU >= 10000, 'Wide SE beach should extend to the horizon');
  assert.ok(balticBeachWidthAtU(200) >= 20, `Wide SE beach should fan out past Steinpackung, got ${balticBeachWidthAtU(200)}`);
  assert.ok(balticBeachWidthAtU(4000) >= 20, `Wide SE beach should continue to horizon, got ${balticBeachWidthAtU(4000)}`);
  assert.ok(balticBeachZAt(200, 0) > -8.2, 'Dry upper SE sand should meet green dike toe cleanly');
  assert.ok(src.includes('buildSeBeachAccessRamp'), 'Missing buildSeBeachAccessRamp builder');
  const rampSlice = src.slice(
    src.indexOf('private buildSeBeachAccessRamp'),
    src.indexOf('private buildBoatSlipRamp')
  );
  assert.ok(!rampSlice.includes('fenceRailMat'), 'SE beach access path should run out smoothly onto sand with no railing');
  assert.ok(rampSlice.includes('b, b + 2, b + 1'), 'SE beach ramp must use upward (+Y) triangle winding');
  assert.ok(src.includes('rec.rotation.y = Math.PI / 2;'), 'Hütte must align parallel to Ostsee');
  assert.ok(src.includes('TorusGeometry(0.42'), 'Hütte Ostsee wall must include round window');
  assert.ok(src.includes('benchSeat') && src.includes('blockerRailGeo'), 'Expected wooden bench & 90°-rotated bicycle barrier');
  assert.ok(
    SE_BIG_BEACH_TRANSITION.rampEndU - SE_BIG_BEACH_TRANSITION.rampStartU >= 70,
    'SE beach path should curve gently across a long sweep down onto the sand'
  );
  assert.ok(
    BOAT_SLIP_RAMP_LOCAL.u < OSTSEESONNE_RECEPTION_LOCAL.u &&
      BOAT_SLIP_RAMP_LOCAL.startZ >= 0 &&
      BOAT_SLIP_RAMP_LOCAL.endZ <= -16,
    'Boat launch slip ramp must descend from the Vorplatz before the Hütte/barrier straight into the Ostsee'
  );
  assert.ok(src.includes('buildBoatSlipRamp'), 'Missing buildBoatSlipRamp builder');
  assert.ok(src.includes('this.vorhofMat'), 'Vorhof and downward ramps must share cohesive vorhofMat');
  const beachSlice = src.slice(
    src.indexOf('private buildGammeldammSandBeach'),
    src.indexOf('private buildCoastalFlora')
  );
  assert.ok(beachSlice.includes('bIdx.push(a, b, c, b, d, c)'), 'Sand beach triangles must face +Y upward');
  const slipSlice = src.slice(
    src.indexOf('private buildBoatSlipRamp'),
    src.indexOf('private buildDikeStoneRevetment')
  );
  assert.ok(
    !slipSlice.includes('curbMesh') && !slipSlice.includes('topBollardGeo'),
    'Boat slip ramp should have clean flush edges with no curbs or corner posts'
  );
});

test('Gelting northern landing corridor stays monotonic along coastline past Falshöft and main loop orders cameraCtrl.update before ground visibility swap', () => {
  assert.ok(GELTING_LAND_COAST_POINTS.length >= 6);
  for (let i = 1; i < GELTING_LAND_COAST_POINTS.length; i++) {
    const [u0, y0, z0] = GELTING_LAND_COAST_POINTS[i - 1];
    const [u1, y1, z1] = GELTING_LAND_COAST_POINTS[i];
    assert.ok(u1 > u0, `Coast path must advance strictly NW->SE: ${u0} -> ${u1}`);
    assert.ok(y1 < y0, `Coast path must descend smoothly: ${y0} -> ${y1}`);
    assert.ok(z1 >= z0, `Coast path must not zig-zag seaward/inland: ${z0} -> ${z1}`);
  }
  const falshoftPass = GELTING_LAND_COAST_POINTS.find(([u]) => Math.abs(u - FALSHOFT_COAST_LOCAL.u) < 40);
  assert.ok(falshoftPass, 'Landing path should have a waypoint cleanly abreast Falshöft Lighthouse');
  assert.ok(falshoftPass![2] < -18, 'Falshöft pass should stay cleanly seaward parallel to the coastline');

  const mainSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/main.ts'), 'utf8');
  const camUpIdx = mainSrc.indexOf('cameraCtrl.update(dt, paused);');
  const geltingUpIdx = mainSrc.indexOf('geltingDikeScene.update(');
  const solarVisIdx = mainSrc.lastIndexOf('solarScene.solarRoot.visible =');
  assert.ok(camUpIdx > 0 && geltingUpIdx > camUpIdx && solarVisIdx > camUpIdx, 'main.ts must step cameraCtrl before toggling solarRoot / updating geltingDikeScene');
});

test('Campingplatz Ostseesonne leaves open bays on the dike and inland meadows', () => {
  assert.ok(OSTSEESONNE_MOTORHOMES.length <= 12);
  const variants = new Set(OSTSEESONNE_MOTORHOMES.map((m) => m.variant));
  assert.deepEqual(variants, new Set(['semi-integrated', 'alcove', 'campervan']));

  const frontRow = OSTSEESONNE_MOTORHOMES.filter((m) => m.z >= 16 && m.z <= 22);
  const backRows = OSTSEESONNE_MOTORHOMES.filter((m) => m.z >= 30);
  assert.ok(frontRow.length >= 2 && frontRow.length <= 4);
  assert.ok(backRows.length >= 4);

  for (const m of OSTSEESONNE_MOTORHOMES) {
    assert.ok(Math.abs(m.yawRad) <= 0.15, `Motorhome windshield should face -Z Ostsee, got yawRad=${m.yawRad}`);
  }
});

function distToSeg(px: number, pz: number, s: { u0: number; z0: number; u1: number; z1: number }) {
  const du = s.u1 - s.u0;
  const dz = s.z1 - s.z0;
  const t = THREE.MathUtils.clamp(((px - s.u0) * du + (pz - s.z0) * dz) / (du * du + dz * dz), 0, 1);
  return Math.hypot(px - (s.u0 + t * du), pz - (s.z0 + t * dz));
}

test('Campingplatz Ostseesonne: the alder and willow row crosses the meadows without blocking lanes or pitches', () => {
  const row = CAMPGROUND_TREE_ROW;
  const hedge = DAUERSTELLPLATZ_PITCHES.filter(p => p.zoneId === 'mittlere-hecken-reihe');
  for (const pitch of hedge) {
    assert.ok(row.some(([u, z]) => Math.abs(u - pitch.u) < 4 && Math.abs(z - (pitch.z - 4.5)) < 1),
      `Missing tree beside the hedge at pitch ${pitch.id}`);
  }
  assert.deepEqual(new Set(row.map(t => t[3])), new Set(['alder', 'willow']));
  assert.ok(row[0][0] < -35 && row[row.length - 1][0] > 100);
  for (const [i, [u, z]] of row.entries()) {
    if (i) assert.ok(Math.hypot(u - row[i - 1][0], z - row[i - 1][1]) < 14);
    for (const r of CAMPGROUND_ROADS) {
      assert.ok(distToSeg(u, z, r) > r.widthM / 2 + 0.9, `${u},${z}: ${r.id}`);
    }
    for (const p of [...DAUERSTELLPLATZ_PITCHES, ...OSTSEESONNE_MOTORHOMES]) {
      assert.ok(Math.hypot(u - p.u, z - p.z) > 5, `Tree at ${u},${z} crowds pitch at ${p.u},${p.z}`);
    }
  }
});

test('Strandregenpfeifer: 2 walking adults + 2 tiny chicks along the Sandzunge beach', () => {
  assert.equal(STRANDREGENPFEIFER_SPOTS.length, 4);
  const adults = STRANDREGENPFEIFER_SPOTS.filter((p) => !p.isChick);
  const chicks = STRANDREGENPFEIFER_SPOTS.filter((p) => p.isChick);
  assert.equal(adults.length, 2);
  assert.equal(chicks.length, 2);

  for (const p of STRANDREGENPFEIFER_SPOTS) {
    assert.equal(p.mode, 'walking');
    assert.ok(p.fSea !== undefined && p.fSea >= 0.35 && p.fSea <= 0.72, `Beach bird fSea=${p.fSea} should be on Sandzunge beach`);
    assert.ok((p.walkRangeU ?? 0) > 0 && (p.walkSpeed ?? 1) <= 0.35, 'Beach birds should patrol calmly');
    const beachZ = balticBeachZAt(p.u, p.fSea!);
    const beachY = balticBeachYAt(p.u, p.fSea!);
    assert.ok(beachZ < -11.2, `Beach bird z=${beachZ.toFixed(2)} should clear Steinkante boulders`);
    assert.ok(beachY > -4.04 && beachY <= -3.84, `Beach bird y=${beachY.toFixed(3)} should stand on sand above water`);
  }

  const minAdultU = Math.min(...adults.map((a) => a.u));
  const maxAdultU = Math.max(...adults.map((a) => a.u));
  for (const ch of chicks) {
    assert.ok(ch.scale <= 0.55, `Chick scale=${ch.scale} should be tiny`);
    assert.equal(ch.canFly, false);
    assert.ok(
      ch.u >= minAdultU && ch.u <= maxAdultU,
      `Chick u=${ch.u} should mingle between guarding adults [${minAdultU}, ${maxAdultU}]`
    );
  }
  const flyers = STRANDREGENPFEIFER_SPOTS.filter((p) => p.canFly);
  assert.equal(flyers.length, 2);

  const deterministicRand = () => 0.42;
  const variantExtremes = new Map<string, { minU: number; maxU: number; maxY: number; dur: number }>();

  for (const variant of PLOVER_FLIGHT_VARIANTS) {
    for (const bird of adults) {
      const startZ = balticBeachZAt(bird.u, bird.fSea!);
      const startY = balticBeachYAt(bird.u, bird.fSea!) + 0.002;
      const { curve, durationSec } = buildPloverFlightCurve(
        bird.u,
        startY,
        startZ,
        bird.u,
        startY,
        startZ,
        variant,
        deterministicRand
      );
      const startPt = curve.getPoint(0);
      const endPt = curve.getPoint(1);
      assert.ok(Math.hypot(startPt.x - bird.u, startPt.y - startY, startPt.z - startZ) < 0.001);
      assert.ok(Math.hypot(endPt.x - bird.u, endPt.y - startY, endPt.z - startZ) < 0.001);

      let minU = Infinity;
      let maxU = -Infinity;
      let maxY = -Infinity;
      for (let i = 0; i <= 60; i++) {
        const t = i / 60;
        const pt = curve.getPoint(t);
        assert.ok(pt.y >= -4.05, `${variant} pt.y=${pt.y.toFixed(2)} must stay above water`);
        assert.ok(pt.z <= -10.75, `${variant} pt.z=${pt.z.toFixed(2)} must stay seaward`);
        if (t >= 0.15 && t <= 0.85) {
          assert.ok(pt.z <= -11.5, `${variant} mid-flight z=${pt.z.toFixed(2)} must stay seaward`);
        }
        if (pt.x < minU) minU = pt.x;
        if (pt.x > maxU) maxU = pt.x;
        if (pt.y > maxY) maxY = pt.y;
      }

      if (bird.mode === 'walking' && bird.u > 10) {
        variantExtremes.set(variant, { minU, maxU, maxY, dur: durationSec });
      }
    }
  }

  assert.ok(variantExtremes.get('nw-skim')!.minU < -8, 'nw-skim should sweep NW past u < -8');
  assert.ok(variantExtremes.get('se-arc')!.maxU > 20, 'se-arc should sweep SE past u > 20');
  assert.ok(variantExtremes.get('short-hop')!.dur < 8.5, 'short-hop duration should stay brief (< 8.5s)');
  assert.ok(variantExtremes.get('seaward-loop')!.dur > 9.5, 'seaward-loop duration should be longer (> 9.5s)');
  assert.ok(
    variantExtremes.get('seaward-loop')!.maxY > variantExtremes.get('short-hop')!.maxY,
    'seaward-loop should fly higher than short-hop'
  );
});

test("Café & Restaurant Op'n Diek Biergarten terrace, Strandkörbe, royal-blue parasols & coastal flora are configured", () => {
  assert.ok(OPN_DIEK_PARASOLS.length >= 4);
  for (const p of OPN_DIEK_PARASOLS) {
    assert.ok(p.size >= 2.8, `Parasol width should be realistic Biergarten size, got ${p.size}`);
    assert.ok(p.z >= 5.0, `Parasol z=${p.z} should sit on the +Z dike-facing terrace`);
  }
  assert.ok(OPN_DIEK_STRANDKOERBE.length >= 4);
  for (const sk of OPN_DIEK_STRANDKOERBE) {
    assert.ok(sk.z >= 5.0, `Strandkorb z=${sk.z} should line the +Z terrace outer rim`);
  }

  const src = fs.readFileSync(path.resolve(process.cwd(), 'src/scene/geltingDikeScene.ts'), 'utf8');
  assert.ok(src.includes('buildOpnDiekTerrace'), 'Missing buildOpnDiekTerrace builder');
  assert.ok(src.includes('buildCoastalFlora'), 'Missing buildCoastalFlora builder');
  assert.ok(!src.includes('buildInstancedGrass'), 'Spiky grass instancer must remain removed');
});

test('Startup loader prevents FOUC, waits for Earth/ISS readiness, and removes duplicate boxy ISS proxy', () => {
  const htmlSrc = fs.readFileSync(path.resolve(process.cwd(), 'index.html'), 'utf8');
  assert.ok(htmlSrc.includes('class="app-loading"'), 'index.html body must start with app-loading class');
  assert.ok(
    htmlSrc.includes('body.app-loading > :not(#loader)'),
    'index.html must include inline critical CSS hiding non-loader UI until ready'
  );

  const scSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/scene/spacecraftLayer.ts'), 'utf8');
  assert.ok(scSrc.includes("iss: '/models/iss.glb'") || fs.existsSync(path.resolve(process.cwd(), 'public/models/iss.glb')));
  assert.ok(
    scSrc.includes('Only render the real NASA /models/iss.glb model'),
    'spacecraftLayer.ts should omit the inferior boxy procedural ISS proxy'
  );

  const mainSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/main.ts'), 'utf8');
  assert.ok(mainSrc.includes('startupReady'), 'main.ts must gate hideLoader() on startupReady');
  assert.ok(mainSrc.includes('settledFramesAfterReady >= 3'), 'main.ts must let >=3 WebGL frames settle before unveiling');
});

test('Playful black-and-white Piebald Zwergdackel roams SE dike grass opposite Falshöft', () => {
  assert.ok(GELTING_DACHSHUND_ZONE.minU > 5, 'Dachshund stays opposite Falshöft (+u SE side)');
  assert.ok(GELTING_DACHSHUND_ZONE.roamMinU >= 24 && GELTING_DACHSHUND_ZONE.maxU >= 60);
  assert.ok(
    GELTING_DACHSHUND_ZONE.minZ >= -4.0 && GELTING_DACHSHUND_ZONE.maxZ <= 4.5,
    'Dachshund stays cleanly on green dike grass between Steinpackung and motorhomes'
  );
  const src = fs.readFileSync(path.resolve(process.cwd(), 'src/scene/geltingDikeScene.ts'), 'utf8');
  assert.ok(src.includes('buildGeltingDachshund'), 'Missing buildGeltingDachshund builder');
  assert.ok(src.includes('createPiebaldDachshundTexture'), 'Missing Piebald coat texture');
});

test('Baltic harbor porpoises (Schweinswale) and plunge-diving tern (Seeschwalbe) stay offshore off Gelting dike', () => {
  assert.ok(BALTIC_PORPOISE_ZONE.maxZ <= -28, 'Porpoises must stay well offshore from the dike and beach boulders');
  assert.ok(BALTIC_PORPOISE_ZONE.minZ < BALTIC_PORPOISE_ZONE.maxZ);
  assert.equal(BALTIC_PORPOISE_ZONE.waterY, -4.05);
  assert.equal(BALTIC_PORPOISE_ZONE.podCount, 1);
  assert.equal(BALTIC_PORPOISE_ZONE.maxPodSize, 2);

  assert.equal(BALTIC_TERN_ZONE.count, 1);
  assert.ok(BALTIC_TERN_ZONE.maxZ <= -16);
  assert.equal(BALTIC_TERN_ZONE.waterY, -4.05);
  assert.ok(
    BALTIC_TERN_ZONE.cruiseMinY > BALTIC_TERN_ZONE.waterY + 2.5,
    'Tern must patrol several meters above the water before hovering and plunge-diving'
  );

  const src = fs.readFileSync(path.resolve(process.cwd(), 'src/scene/geltingDikeScene.ts'), 'utf8');
  assert.ok(src.includes('buildBalticPorpoises'), 'Missing buildBalticPorpoises builder');
  assert.ok(src.includes('buildBalticTerns'), 'Missing buildBalticTerns builder');
  assert.ok(src.includes("t.state === 'hovering'") && src.includes("t.state === 'diving'"), 'Missing tern hover/dive phases');
});

test('Gelting walkable surface follows Vorhof, boat slip ramp, dike crest, and SE beach with waterline & Hütte collision', () => {
  assert.ok(GELTING_WALK_BOUNDS.minU <= -55 && GELTING_WALK_BOUNDS.maxU >= 250);
  assert.equal(sampleGeltingWalkHeightM(-39, 10), 0.105);
  assert.ok(Math.abs(sampleGeltingWalkHeightM(0, 0) - 0.08) < 1e-4);
  assert.ok(sampleGeltingWalkHeightM(-41.5, -10) < -2.5, 'Slip ramp should descend smoothly toward Ostsee');
  const beachPt = sampleGeltingWalkHeightM(GELTING_STAND_SPOTS.beach.u, GELTING_STAND_SPOTS.beach.z);
  assert.ok(beachPt > -4.05 && beachPt < -3.3, `SE beach standpoint height=${beachPt} should stand on dry sand`);

  const wetEdge = clampGeltingWalkPosition(15, -40);
  assert.ok(wetEdge.y >= -4.04 && wetEdge.z > -20, 'Seaward walk clamp must stop cleanly at waterline');

  const hutPush = clampGeltingWalkPosition(-34, 10);
  assert.ok(
    hutPush.u <= -37.8 || hutPush.u >= -30.2 || hutPush.z <= 1.9 || hutPush.z >= 18.0,
    `Hütte collision should push walker outside building walls, got (${hutPush.u}, ${hutPush.z})`
  );
});

test('Zero-snap ISS landing, early 3D Falshöft approach, SE Trampelpfad bench & lily pond wildlife', () => {
  assert.equal(GELTING_LAND_COAST_POINTS[0][1], 185);
  assert.equal(typeof createApproachFalshoftLighthouseGroup, 'function');
  assert.equal(GELTING_STAND_SPOTS.pond.u, SE_TRAMPELPFAD_BENCH_LOCAL.benchU);
  assert.ok(
    SE_TRAMPELPFAD_BENCH_LOCAL.startU >= 100 &&
      SE_TRAMPELPFAD_BENCH_LOCAL.endU >= 400 &&
      SE_TRAMPELPFAD_BENCH_LOCAL.endU > SE_TRAMPELPFAD_BENCH_LOCAL.benchU &&
      SE_TRAMPELPFAD_BENCH_LOCAL.benchZ > 0.5
  );
  assert.ok(SE_LILY_POND_LOCAL.u > 150 && SE_LILY_POND_LOCAL.z > 10 && SE_LILY_POND_LOCAL.waterY < -3.0);
  const cattailCheck = fs.readFileSync(path.resolve(process.cwd(), 'src/scene/geltingDikeScene.ts'), 'utf8');
  assert.ok(cattailCheck.includes('Rohrkolben'), 'Missing taller reed cattails (Rohrkolben)');

  const pondPush = clampGeltingWalkPosition(SE_LILY_POND_LOCAL.u, SE_LILY_POND_LOCAL.z);
  const normDist = Math.hypot(
    (pondPush.u - SE_LILY_POND_LOCAL.u) / SE_LILY_POND_LOCAL.rx,
    (pondPush.z - SE_LILY_POND_LOCAL.z) / SE_LILY_POND_LOCAL.rz
  );
  assert.ok(normDist >= 1.0, `Pond shoreline collision must keep walker outside water (norm=${normDist})`);

  const dikeSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/scene/geltingDikeScene.ts'), 'utf8');
  assert.ok(dikeSrc.includes('buildSeTrampelpfadAndBench'), 'Missing Trampelpfad & bench builder');
  assert.ok(dikeSrc.includes('buildSeLilyPond'), 'Missing lily pond builder');
  assert.ok(dikeSrc.includes('pondHeron') && dikeSrc.includes('pondFish'), 'Missing pond heron & leaping fish');

  const ctrlSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/controls/cameraController.ts'), 'utf8');
  assert.ok(ctrlSrc.includes('getGeltingApproachAltitudeKm') && ctrlSrc.includes('getGeltingStandCoastPos'));
  assert.ok(ctrlSrc.includes('const mapClar = 0.88;'), 'Phase 2 must hold clarity steady to prevent cloud popping');

  const cloudShaderSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/shaders/earthCloudShader.ts'), 'utf8');
  assert.ok(cloudShaderSrc.includes('uCloudOpacity'), 'Cloud shader must support smooth opacity fade');

  const audioSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/audio/soundscape.ts'), 'utf8');
  assert.ok(audioSrc.includes('playFishSplash'), 'Missing fish splash synthesizer');

  const htmlSrc = fs.readFileSync(path.resolve(process.cwd(), 'index.html'), 'utf8');
  assert.ok(htmlSrc.includes('id="dikePondBtn"'), 'Missing pond quick standpoint button');
});

test('Piebald Zwergdackel runs alongside walking observer (ahead, beside, behind) and leaves when idle', () => {
  const ahead = computeDachshundCompanionTarget(40, 0, 1, 0, 'ahead', 1);
  assert.ok(ahead.u > 42 && ahead.z > 0.5 && ahead.z < 2.0);

  const left = computeDachshundCompanionTarget(40, 0, 1, 0, 'beside-left', 1);
  assert.ok(Math.abs(left.u - 40.4) < 0.1 && left.z < -1.0);

  const right = computeDachshundCompanionTarget(40, 0, 1, 0, 'beside-right', 1);
  assert.ok(Math.abs(right.u - 40.4) < 0.1 && right.z > 1.0);

  const behind = computeDachshundCompanionTarget(40, 0, 1, 0, 'behind', -1);
  assert.ok(behind.u < 38.5 && behind.z < -0.5);

  const nearPond = computeDachshundCompanionTarget(SE_LILY_POND_LOCAL.u - 4, 11, 0, 1, 'ahead', 1);
  const normPond = Math.hypot(
    (nearPond.u - SE_LILY_POND_LOCAL.u) / SE_LILY_POND_LOCAL.rx,
    (nearPond.z - SE_LILY_POND_LOCAL.z) / SE_LILY_POND_LOCAL.rz
  );
  assert.ok(normPond >= 1.0, 'Companion target near pond must stay outside water');

  const dikeSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/scene/geltingDikeScene.ts'), 'utf8');
  assert.ok(dikeSrc.includes("d.state === 'companion'"), 'Missing companion follow state');
  assert.ok(dikeSrc.includes('idleLeaveSec'), 'Missing idle departure timer for dachshund');
});

test('Gelting starts sunny and clear and a manual change can interrupt a front without jumping', () => {
  const weather = new CoastalWeather();
  assert.equal(weather.mode, 'clear');
  assert.equal(weather.clearSky, 1);
  weather.advance(3600);
  assert.equal(weather.levels.length(), 0);
  assert.equal(weather.clearSky, 1);
  weather.select('storm');
  weather.advance(2.5);
  const midway = weather.levels.clone();
  assert.ok(midway.z > 0 && midway.z < 1 && midway.w > 0);
  weather.select('fog');
  weather.advance(0);
  assert.ok(weather.levels.equals(midway));
  weather.advance(5);
  assert.ok(weather.levels.y > 0.9 && weather.levels.z === 0 && weather.levels.w === 0);
  weather.advance(3600);
  assert.equal(weather.mode, 'fog');
});

test('Automatic Gelting weather cycles through rain, storm and fog until manually overridden', () => {
  const weather = new CoastalWeather();
  weather.select('auto');
  weather.advance(45);
  const front = weather.levels.clone();
  weather.advance(0.01);
  assert.ok(front.clone().sub(weather.levels).length() < 0.001);
  weather.advance(20);
  assert.ok(weather.levels.z > 0.4);
  weather.advance(45);
  assert.ok(weather.levels.w > 0.9);
  weather.advance(135);
  assert.ok(weather.levels.y > 0.9);
  weather.advance(45);
  assert.equal(weather.levels.length(), 0);
  weather.advance(45);
  assert.ok(front.equals(weather.levels));
  weather.select('fair');
  weather.advance(120);
  assert.equal(weather.levels.length(), 0);
});

test('Gelting clear (Sonnig) weather clears sky clouds and keeps full summer sunlight', () => {
  assert.ok(weatherModes.includes('clear'));
  assert.equal(weatherLabels.clear, 'Sonnig');
  const weather = new CoastalWeather();
  assert.equal(weather.clearSky, 1);
  weather.select('fair');
  weather.advance(2.5);
  assert.ok(weather.clearSky > 0.4 && weather.clearSky < 0.6, `Expected mid ramp, got ${weather.clearSky}`);
  assert.equal(weather.levels.length(), 0);
  weather.advance(2.5);
  assert.equal(weather.clearSky, 0);
  assert.equal(weather.levels.length(), 0);
  weather.select('clear');
  weather.advance(5);
  assert.equal(weather.clearSky, 1);

  const uniforms = createCoastalUniforms();
  uniforms.uSunDirLocal.value.set(0.3, 0.7, 0.6).normalize();
  assert.equal(uniforms.uClearSky.value, 1);
  assert.equal(coastalSunlight(uniforms, 0, 0), 1);
});

test('Gelting promenade turns stay clear of barriers and keep the gait continuous across laps', () => {
  for (const activity of ['walk', 'ride'] as const) {
    let prev = promenadePose(activity, 0);
    let turned = false;
    for (let i = 1; i <= 5000; i++) {
      const pose = promenadePose(activity, i * 0.05);
      const du = pose.u - prev.u;
      const dz = pose.z - prev.z;
      const travel = pose.distance - prev.distance;
      assert.ok(travel > 0 && travel <= (activity === 'ride' ? 0.21 : 0.065));
      assert.ok(Math.abs(travel - Math.hypot(du, dz)) < 0.001);
      assert.ok(du * Math.sin(pose.yaw) + dz * Math.cos(pose.yaw) > 0.99 * travel);
      if (activity === 'walk') {
        assert.ok(pose.u > -31 && pose.u < 105 && Math.abs(pose.z) < 0.875);
      } else {
        assert.ok(pose.u < CAMPGROUND_ENTRY.u - CAMPGROUND_ENTRY.width / 2 - 1 && Math.abs(pose.z) < 1.8);
      }
      if (du < 0) turned = true;
      prev = pose;
    }
    assert.ok(turned);
  }
});

test('Gelting visitors animate locally, scale down on Quest and leave at night', () => {
  const visitors = createGeltingVisitors(new THREE.Vector3(-34, 0.105, 12), Math.PI / 2, OPN_DIEK_PARASOLS, () => 0.115);
  const batches = visitors.group.children.filter((mesh) => mesh instanceof THREE.InstancedMesh);
  const triangles = () => batches.reduce((sum, mesh) => sum + mesh.count * mesh.geometry.index.count / 3, 0);
  visitors.update(2, -40, 0, false, 1);
  const full = triangles();
  const initial = batches.map(mesh => mesh.instanceMatrix.array.slice());
  visitors.update(2.2, -40, 0, false, 1);
  assert.ok(batches.some((mesh, i) => mesh.instanceMatrix.array.some((v, j) => v !== initial[i][j])));
  visitors.update(2.2, -40, 0, true, 1);
  assert.ok(triangles() > 0 && triangles() < full);
  visitors.update(60, 75, 0, false, 1);
  assert.equal(triangles(), 0, 'The footpath east of the café should be free of walkers');
  visitors.update(2.2, 300, 0, false, 1);
  assert.equal(triangles(), 0);
  visitors.update(2.2, -40, 0, false, 0);
  assert.equal(visitors.group.visible, false);
});

test('Curled lily pads clear the water and overlapping neighbours without lifting the whole bed', () => {
  const pad = createLilyPad();
  pad.computeBoundingBox();
  const { min, max } = pad.boundingBox!;
  const height = createPadLayers();
  const first = height(0, 0, 0.34);
  const second = height(0.4, 0, 0.34);
  const third = height(0.8, 0, 0.34);
  assert.ok(first + min.y > 0);
  assert.ok(first + max.y + 0.001 < second + min.y);
  assert.equal(third, first);
});

test('Pond impacts leave a spreading wave after the drops fall and clear it when finished', () => {
  const spray = createPondSpray();
  const ripple = new THREE.Vector3();
  spray.position.set(161, -3.43, 17);
  for (const fish of [true, false]) {
    animatePondSplash(spray, ripple, 0.21, 1, fish);
    assert.ok(spray.visible);
    assert.deepEqual([ripple.x, ripple.y], [161, 17]);
    const initialRadius = ripple.z;
    animatePondSplash(spray, ripple, 0.75, 1, fish);
    assert.ok(!spray.visible && ripple.z > initialRadius);
    assert.equal(animatePondSplash(spray, ripple, 1.5, 1, fish), -1);
    assert.ok(ripple.z < 0);
  }
});

test('Fish splash audio only plays when standing right at the pond and attenuates smoothly', () => {
  assert.equal(FISH_SPLASH_MAX_DIST_M, 30);
  assert.ok(computeFishSplashAttenuation(10) > 0.5, 'Splash should be clearly audible right beside pond');
  assert.ok(computeFishSplashAttenuation(20) > 0.1, 'Splash should remain audible from bench');
  assert.equal(computeFishSplashAttenuation(30), 0);
  assert.equal(computeFishSplashAttenuation(135), 0);
});

test('Gelting launch lifts off from current standing coast position (e.g. bench) and arrives seamlessly at ISS orbit', () => {
  const ctrlSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/controls/cameraController.ts'), 'utf8');
  assert.ok(ctrlSrc.includes('fromCoastPos?: THREE.Vector3;'), 'GroundTransitionState must record launch coast offset');
  assert.ok(ctrlSrc.includes('const fromCoastPos = this.groundStandCoastCur.clone();'), 'Launch must start from current coast position');
  assert.ok(ctrlSrc.includes('this.orbitTimeOffsetSec = 0;'), 'Launch must zero orbitTimeOffsetSec before ascent');
  assert.ok(ctrlSrc.includes('const desiredNear = THREE.MathUtils.lerp(0.001, 0.0004, s3);'), 'Phase 3 must match ISS near plane smoothly');
  assert.ok(ctrlSrc.includes('this.clearGroundMode(false, false);'), 'Completion must preserve near/fov before enterEarthOrbit');
  assert.ok(ctrlSrc.includes('reuseLatestIssState: true,'), 'Arrival must reuse Phase 3 ISS state for zero final snap');
});

test('Context-aware label visibility hides Milky Way, Solar System & neighbor-galaxy leaks in Galaxienmeer and across all cosmic scales', () => {
  // 1. Galaxienmeer (~225 Mio. Lj): ONLY milky-way, clusters/superclusters, and extreme ring galaxies
  const gm = 225_000_000;
  assert.equal(shouldShowInterstellarLabel({ kind: 'milky-way', camDistSol: gm, distObj: gm }), true);
  assert.equal(shouldShowInterstellarLabel({ kind: 'macro', id: 'virgo', camDistSol: gm, distObj: 243_000_000 }), true);
  assert.equal(shouldShowInterstellarLabel({ kind: 'macro', id: 'laniakea', camDistSol: gm, distObj: 180_000_000 }), true);
  assert.equal(shouldShowInterstellarLabel({ kind: 'macro', id: 'coma', camDistSol: gm, distObj: 200_000_000 }), true);
  assert.equal(shouldShowInterstellarLabel({ kind: 'macro', id: 'shapley', camDistSol: gm, distObj: 450_000_000 }), true);
  assert.equal(shouldShowInterstellarLabel({ kind: 'extreme-cosmos', id: 'cartwheel', camDistSol: gm, distObj: 500_000_000 }), true);
  assert.equal(shouldShowInterstellarLabel({ kind: 'extreme-cosmos', id: 'hoags-object', camDistSol: gm, distObj: 600_000_000 }), true);

  for (const forbidden of [
    { kind: 'sol' as const, distObj: gm, isSel: true },
    { kind: 'sgr-a' as const, distObj: gm, isSel: true },
    { kind: 'lmc' as const, distObj: gm, isSel: true },
    { kind: 'smc' as const, distObj: gm, isSel: true },
    { kind: 'star' as const, id: 'Sirius', distObj: gm, isSel: true },
    { kind: 'nebula' as const, id: 'orion', distObj: gm, isSel: true },
    { kind: 'exotic-star' as const, id: 'betelgeuse', distObj: gm, isSel: true },
    { kind: 'deep-sky-sculpture' as const, id: 'omega-centauri', distObj: gm, isSel: true },
    { kind: 'neighbor-galaxy' as const, id: 'andromeda', galaxyGroup: 'local-group' as const, distObj: gm, isSel: true },
    { kind: 'neighbor-galaxy' as const, id: 'ngc300', galaxyGroup: 'nearby' as const, distObj: gm, isSel: true },
    { kind: 'neighbor-galaxy' as const, id: 'sombrero', galaxyGroup: 'extended' as const, distObj: gm, isSel: true },
    { kind: 'extreme-cosmos' as const, id: 'm87', distObj: 243_000_000, isSel: true },
    { kind: 'extreme-cosmos' as const, id: 'gw150914', distObj: 1_300_000_000, isSel: false },
    { kind: 'extreme-cosmos' as const, id: 'quasar-3c273', distObj: 2_443_000_000, isSel: false },
    { kind: 'extreme-cosmos' as const, id: 'bullet-cluster', distObj: 3_700_000_000, isSel: false },
    { kind: 'extreme-cosmos' as const, id: 'einstein-ring', distObj: 3_600_000_000, isSel: false },
  ]) {
    assert.equal(
      shouldShowInterstellarLabel({ ...forbidden, camDistSol: gm }),
      false,
      `Did not expect ${forbidden.kind}:${forbidden.id ?? ''} in Galaxienmeer`
    );
  }

  // 2. Milchstraße (~123k Lj): Sol, Sgr A*, Magellanic Clouds, no distant galaxies or local stars/nebulae
  const mw = 123_000;
  assert.equal(shouldShowInterstellarLabel({ kind: 'sol', camDistSol: mw, distObj: mw }), true);
  assert.equal(shouldShowInterstellarLabel({ kind: 'sgr-a', camDistSol: mw, distObj: 135_000 }), true);
  assert.equal(shouldShowInterstellarLabel({ kind: 'lmc', camDistSol: mw, distObj: 280_000 }), true);
  assert.equal(shouldShowInterstellarLabel({ kind: 'star', id: 'Sirius', camDistSol: mw, distObj: mw }), false);
  assert.equal(shouldShowInterstellarLabel({ kind: 'nebula', id: 'orion', camDistSol: mw, distObj: mw }), false);
  assert.equal(shouldShowInterstellarLabel({ kind: 'exotic-star', id: 'crab-pulsar', camDistSol: mw, distObj: mw }), false);
  assert.equal(shouldShowInterstellarLabel({ kind: 'deep-sky-sculpture', id: 'tarantula-nebula', camDistSol: mw, distObj: 280_000 }), false);
  assert.equal(shouldShowInterstellarLabel({ kind: 'neighbor-galaxy', id: 'andromeda', galaxyGroup: 'local-group', camDistSol: mw, distObj: 2_500_000 }), false);

  // 3. Lokale Gruppe (~2,95 Mio. Lj)
  const lg = 2_950_000;
  assert.equal(shouldShowInterstellarLabel({ kind: 'milky-way', camDistSol: lg, distObj: lg }), true);
  assert.equal(shouldShowInterstellarLabel({ kind: 'neighbor-galaxy', id: 'andromeda', galaxyGroup: 'local-group', camDistSol: lg, distObj: 4_300_000 }), true);
  assert.equal(shouldShowInterstellarLabel({ kind: 'neighbor-galaxy', id: 'triangulum', galaxyGroup: 'local-group', camDistSol: lg, distObj: 4_900_000 }), true);
  assert.equal(shouldShowInterstellarLabel({ kind: 'sol', camDistSol: lg, distObj: lg }), false);
  assert.equal(shouldShowInterstellarLabel({ kind: 'lmc', camDistSol: lg, distObj: lg }), false);
  assert.equal(shouldShowInterstellarLabel({ kind: 'neighbor-galaxy', id: 'sculptor', galaxyGroup: 'nearby', camDistSol: lg, distObj: 13_600_000 }), false);
  assert.equal(shouldShowInterstellarLabel({ kind: 'macro', id: 'virgo', camDistSol: lg, distObj: 55_000_000 }), false);

  // 4. Alle Galaxien (~108 Mio. Lj): nearby + extended + Milky Way + Virgo + M87, no Local Group small dwarfs or Superclusters
  const ag = 108_000_000;
  assert.equal(shouldShowInterstellarLabel({ kind: 'milky-way', camDistSol: ag, distObj: ag }), true);
  assert.equal(shouldShowInterstellarLabel({ kind: 'neighbor-galaxy', id: 'sombrero', galaxyGroup: 'extended', camDistSol: ag, distObj: 98_000_000 }), true);
  assert.equal(shouldShowInterstellarLabel({ kind: 'macro', id: 'virgo', camDistSol: ag, distObj: 98_000_000 }), true);
  assert.equal(shouldShowInterstellarLabel({ kind: 'extreme-cosmos', id: 'm87', camDistSol: ag, distObj: 97_000_000 }), true);
  assert.equal(shouldShowInterstellarLabel({ kind: 'neighbor-galaxy', id: 'andromeda', galaxyGroup: 'local-group', camDistSol: ag, distObj: 106_000_000 }), false);
  assert.equal(shouldShowInterstellarLabel({ kind: 'macro', id: 'laniakea', camDistSol: ag, distObj: 180_000_000 }), false);
  assert.equal(shouldShowInterstellarLabel({ kind: 'extreme-cosmos', id: 'gw150914', camDistSol: ag, distObj: 1_300_000_000 }), false);

  // 5. Kosmischer Schaum (~3,8 Mrd. Lj)
  const cw = 3_800_000_000;
  assert.equal(shouldShowInterstellarLabel({ kind: 'macro', id: 'laniakea', camDistSol: cw, distObj: 3_790_000_000 }), true);
  assert.equal(shouldShowInterstellarLabel({ kind: 'macro', id: 'coma', camDistSol: cw, distObj: 3_900_000_000 }), true);
  assert.equal(shouldShowInterstellarLabel({ kind: 'macro', id: 'shapley', camDistSol: cw, distObj: 4_080_000_000 }), true);
  assert.equal(shouldShowInterstellarLabel({ kind: 'extreme-cosmos', id: 'quasar-3c273', camDistSol: cw, distObj: 5_520_000_000 }), true);
  assert.equal(shouldShowInterstellarLabel({ kind: 'milky-way', camDistSol: cw, distObj: cw }), false);
  assert.equal(shouldShowInterstellarLabel({ kind: 'macro', id: 'virgo', camDistSol: cw, distObj: 3_820_000_000 }), false);
  assert.equal(shouldShowInterstellarLabel({ kind: 'extreme-cosmos', id: 'cartwheel', camDistSol: cw, distObj: 3_660_000_000 }), false);

  // 6. Universum CMB (~34 Mrd. Lj): zero pins even if selected
  const cmb = 34_000_000_000;
  assert.equal(shouldShowInterstellarLabel({ kind: 'macro', id: 'shapley', camDistSol: cmb, distObj: cmb, isSel: true }), false);
  assert.equal(shouldShowInterstellarLabel({ kind: 'extreme-cosmos', id: 'einstein-ring', camDistSol: cmb, distObj: cmb, isSel: true }), false);

  // 7. Solar System context filtering
  assert.equal(shouldShowSolarSpacecraftLabel('voyager-1', null), true);
  assert.equal(shouldShowSolarSpacecraftLabel('iss', null), false);
  assert.equal(shouldShowSolarSpacecraftLabel('jwst', null), false);
  assert.equal(shouldShowSolarSpacecraftLabel('iss', 'earth'), true);
  assert.equal(shouldShowSolarSpacecraftLabel('jwst', 'earth'), false);
  assert.equal(shouldShowSolarSpacecraftLabel('jwst', 'l2'), true);
  assert.equal(shouldShowSolarSpacecraftLabel('juno', 'jupiter'), true);
  assert.equal(shouldShowSolarSpacecraftLabel('juno', 'mars'), false);

  assert.equal(shouldShowSolarSpecialLabel('l2', null), true);
  assert.equal(shouldShowSolarSpecialLabel('didymos', 'mars'), false);
  assert.equal(shouldShowSolarSpecialLabel('comet', 'mars'), false);

  assert.equal(
    shouldShowSolarBodyLabel({ bodyId: 'jupiter', kind: 'planet', focusedId: 'mars', activePlanetId: 'mars', closeFocus: true }),
    false
  );
  assert.equal(
    shouldShowSolarBodyLabel({ bodyId: 'mars', kind: 'planet', focusedId: 'mars', activePlanetId: 'mars', closeFocus: true }),
    true
  );
  assert.equal(
    shouldShowSolarBodyLabel({ bodyId: 'europa', kind: 'moon', parentId: 'jupiter', focusedId: 'jupiter', activePlanetId: 'jupiter', closeFocus: true }),
    true
  );

  const hudSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/ui/hud.ts'), 'utf8');
  assert.ok(hudSrc.includes('shouldShowInterstellarLabel'), 'HUD must use scale-gated label helper');
  assert.ok(
    hudSrc.includes('for (const neb of NEBULAE)') &&
      hudSrc.includes('Milky Way nebulae pins belong to the interstellar neighborhood'),
    'Solar System must keep skyNebulaPinEls hidden'
  );
});

test('Laniakea, Coma, Virgo & Shapley superclusters exhibit strong local galaxy & nebular puff concentration in Cosmic Web', () => {
  const web = generateCosmicWebGeometry(202612);
  const countGalaxiesNear = (target: THREE.Vector3, radiusLy: number): number => {
    const r2 = radiusLy * radiusLy;
    let count = 0;
    for (let i = 0; i < web.galaxyPositions.length; i += 3) {
      const dx = web.galaxyPositions[i] - target.x;
      const dy = web.galaxyPositions[i + 1] - target.y;
      const dz = web.galaxyPositions[i + 2] - target.z;
      if (dx * dx + dy * dy + dz * dz <= r2) count++;
    }
    return count;
  };
  const countHeroPuffsNear = (target: THREE.Vector3, radiusLy: number): number => {
    const r2 = radiusLy * radiusLy;
    let count = 0;
    for (let i = 0; i < 960; i++) {
      const dx = web.puffPositions[i * 3] - target.x;
      const dy = web.puffPositions[i * 3 + 1] - target.y;
      const dz = web.puffPositions[i * 3 + 2] - target.z;
      if (dx * dx + dy * dy + dz * dz <= r2) count++;
    }
    return count;
  };

  assert.ok(
    countGalaxiesNear(MACRO_STRUCTURES.laniakea.posLy, 180_000_000) > 1_200,
    'Expected dense Laniakea galaxy basin'
  );
  assert.ok(
    countGalaxiesNear(MACRO_STRUCTURES.coma.posLy, 95_000_000) > 900,
    'Expected dense Coma cluster'
  );
  assert.ok(
    countGalaxiesNear(MACRO_STRUCTURES.shapley.posLy, 135_000_000) > 1_000,
    'Expected dense Shapley supercluster'
  );
  assert.ok(
    countGalaxiesNear(MACRO_STRUCTURES.virgo.posLy, 55_000_000) > 600,
    'Expected dense Virgo cluster'
  );

  assert.ok(
    countHeroPuffsNear(MACRO_STRUCTURES.laniakea.posLy, 240_000_000) > 80,
    'Expected strong Laniakea nebular puffs inside hero range'
  );
  assert.ok(
    countHeroPuffsNear(MACRO_STRUCTURES.coma.posLy, 150_000_000) > 80,
    'Expected strong Coma nebular puffs inside hero range'
  );
  assert.ok(
    countHeroPuffsNear(MACRO_STRUCTURES.shapley.posLy, 200_000_000) > 80,
    'Expected strong Shapley nebular puffs inside hero range'
  );

  const webSceneSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/scene/cosmicWebScene.ts'), 'utf8');
  assert.ok(
    !webSceneSrc.includes('if (dist > 2500000000.0'),
    'Cosmic Web puffs must not be hard-clipped at 2.5 Mrd. Lj'
  );
  assert.ok(
    webSceneSrc.includes('dist.greaterThan(64000000000.0)') && webSceneSrc.includes('centerEq'),
    'Cosmic Web shaders should equalize central vs outer foam brightness across deep scroll depths'
  );
  assert.ok(
    webSceneSrc.includes('1_100_000_000, 3_600_000_000'),
    'Local 2MRS catalog must taper smoothly into equalized Cosmic Web view'
  );

  // Confirm full-screen outer Cosmic Web hubs (2 Mrd. – 14 Mrd. Lj) populate all 8 octants with galaxies & puffs
  const octantGalaxies = new Int32Array(8);
  const octantPuffs = new Int32Array(8);
  for (let i = 0; i < web.galaxyPositions.length; i += 3) {
    const x = web.galaxyPositions[i];
    const y = web.galaxyPositions[i + 1];
    const z = web.galaxyPositions[i + 2];
    const r = Math.hypot(x, y, z);
    if (r >= 2_000_000_000 && r <= 14_000_000_000) {
      const oct = (x >= 0 ? 1 : 0) | (y >= 0 ? 2 : 0) | (z >= 0 ? 4 : 0);
      octantGalaxies[oct]++;
    }
  }
  for (let i = 960; i < 10_500; i++) {
    const x = web.puffPositions[i * 3];
    const y = web.puffPositions[i * 3 + 1];
    const z = web.puffPositions[i * 3 + 2];
    const r = Math.hypot(x, y, z);
    if (r >= 2_000_000_000 && r <= 14_000_000_000) {
      const oct = (x >= 0 ? 1 : 0) | (y >= 0 ? 2 : 0) | (z >= 0 ? 4 : 0);
      octantPuffs[oct]++;
    }
  }
  for (let oct = 0; oct < 8; oct++) {
    assert.ok(octantGalaxies[oct] > 2_000, `Expected > 2,000 galaxies in outer octant ${oct}, got ${octantGalaxies[oct]}`);
    assert.ok(octantPuffs[oct] > 300, `Expected > 300 puffs in outer octant ${oct}, got ${octantPuffs[oct]}`);
  }
});

test('Didymos & Dimorphos feature high-res rubble-pile geometry, 1024 PBR relief, Hera 2026 flattened crater & swarm, and sunlit framing', () => {
  const src = fs.readFileSync(path.resolve(process.cwd(), 'src/scene/detailAsteroidScene.ts'), 'utf8');
  assert.ok(src.includes('buildBodyGeometry(rMain, 160, 120,'), 'Didymos must use high-res indexed SphereGeometry (160x120)');
  assert.ok(src.includes('buildBodyGeometry(rMoon, 96, 72,'), 'Dimorphos must use high-res indexed SphereGeometry (96x72)');
  assert.ok(src.includes('geo.computeTangents();'), 'Asteroid bodies must compute vertex tangents for seam-free normal maps');
  assert.ok(src.includes('buildFracturedBoulderGeo'), 'Boulders must use fractured monolith geometry');
  assert.ok(!src.includes('DodecahedronGeometry'), 'Raw DodecahedronGeometry boulders must be replaced');
  assert.ok(!src.includes('craterGlow'), 'Artificial flat craterGlow ring must be removed');
  assert.ok(src.includes('const S = 1024;') && src.includes('normalMap') && src.includes('roughnessMap'), 'Missing 1024x1024 PBR normal/roughness maps');
  assert.ok(src.includes('boulderSwarmMesh') && src.includes('splitTailMesh'), 'Missing Hera 2026 boulder swarm or dual dust tail');
  assert.ok(src.includes('cigar') && src.includes('dimorphosBody.rotation.set'), 'Missing Hera 2026 reshaped crater ridge and chaotic tumble');

  const ctrlSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/controls/cameraController.ts'), 'utf8');
  assert.ok(
    ctrlSrc.includes("if (id === 'didymos')") &&
      ctrlSrc.includes('applyAxisAngle(UP_Y, THREE.MathUtils.degToRad(40))'),
    'Clicking Didymos must orient camera on a sunlit 3/4 phase angle'
  );
});

test('Gelting sound follows the shoreline, head turn, weather, night and drone altitude', () => {
  const listener = { inlandM: 7, heightM: 2, rightZ: 1, daylight: 1, rain: 0, storm: 0, fog: 0 };
  const beach = computeCoastalMix(listener);
  const camp = computeCoastalMix({ ...listener, inlandM: 145 });
  assert.ok(beach.surf > 6 * camp.surf && beach.breeze > camp.breeze);
  assert.ok(beach.pan < 0 && computeCoastalMix({ ...listener, rightZ: -1 }).pan === -beach.pan);
  assert.ok(beach.gull > 0 && computeCoastalMix({ ...listener, daylight: 0 }).gull === 0);
  assert.ok(computeCoastalMix({ ...listener, heightM: 300 }).altitude < 0.04);
  const storm = computeCoastalMix({ ...listener, rain: 1, storm: 1 });
  assert.ok(storm.surf > beach.surf && storm.breeze > beach.breeze);
  assert.ok(storm.thunder > 0 && storm.rain > 0 && storm.gull === 0);
  assert.equal(computeCoastalMix({ ...listener, rain: 0.58, storm: 0.33 }).thunder, 0);
});

test('Gelting approach keeps the shoreline registered throughout the live map dissolve', () => {
  const enu = computeLocalEnuFrame(54.76, 9.97, new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), 1.85));
  const local = new THREE.Vector3(-568, 12, 12)
    .applyAxisAngle(new THREE.Vector3(0, 1, 0), DIKE_HEADING_OFFSET_RAD).applyQuaternion(enu.basisQuat);
  for (const bodyR of [0.015, 6.371]) {
    const orbital = local.clone().multiplyScalar(bodyR / 6_371_000)
      .addScaledVector(enu.up, bodyR * (1 + APPROACH_DIKE_CREST_OFFSET_M / 6_371_000));
    let last = 0;
    let blended = 0;
    for (let i = 0; i <= 100; i++) {
      const eye = new THREE.Vector3();
      const { landscapeMix, crestAltKm } = computeGeltingPhase2CameraPose(
        { p2: i / 100, bodyR, enu }, eye, new THREE.Vector3(), new THREE.Vector3()
      );
      assert.ok(landscapeMix >= last && landscapeMix - last < 0.1);
      if (landscapeMix > 0 && landscapeMix < 1) {
        blended++;
        const coastEye = geltingApproachEyeMeters(eye, enu.up, bodyR, new THREE.Vector3());
        const ray = orbital.clone().sub(eye).normalize();
        assert.ok(ray.distanceTo(local.clone().sub(coastEye).normalize()) < 1e-8);
        assert.ok(Math.abs(coastEye.dot(enu.up) - crestAltKm * 1000) < 1);
      }
      last = landscapeMix;
    }
    assert.ok(blended >= 15);
    assert.equal(last, 1);
  }
});

test('Gelting Phase 2 -> Phase 3 Falshoft lighthouse handoff has sub-pixel NDC continuity and smooth opacity fade', () => {
  const earthQuat = new THREE.Quaternion().setFromEuler(new THREE.Euler(0.31, -1.18, 0.14, 'YXZ'));
  const enu = computeLocalEnuFrame(
    GELTING_DIKE_LOCATION.latDeg,
    GELTING_DIKE_LOCATION.lonDeg,
    earthQuat
  );
  const bodyR = 6.371;
  const meterToSolar = bodyR / 6_371_000;
  const headingQuat = new THREE.Quaternion().setFromAxisAngle(
    new THREE.Vector3(0, 1, 0),
    DIKE_HEADING_OFFSET_RAD
  );

  // 1. Phase 2 end camera (p2 = 1.0) + orbital approachFalshoftGroup at exact virtual dike crest + base offset
  const p2Pos = new THREE.Vector3();
  const p2Look = new THREE.Vector3();
  const p2Up = new THREE.Vector3();
  const p2Pose = computeGeltingPhase2CameraPose(
    {
      p2: 1.0,
      bodyR,
      planetRadiusKm: 6371,
      northApproachAltKm: 520,
      approachStartHorizKm: 95,
      enu,
      phase1EndUp: enu.north.clone().lerp(enu.up, 0.45).normalize(),
    },
    p2Pos,
    p2Look,
    p2Up
  );
  assert.ok(
    Math.abs(p2Pose.crestAltKm - 0.185) < 1e-6,
    `Expected Phase 2 crestAltKm = 0.185 km at handoff, got ${p2Pose.crestAltKm}`
  );

  const cam2 = new THREE.PerspectiveCamera(50, 16 / 9, 0.000001, 100);
  cam2.position.copy(p2Pos);
  cam2.up.copy(p2Up);
  cam2.lookAt(p2Pos.clone().addScaledVector(p2Look, 0.1));
  cam2.updateMatrixWorld(true);

  const lh2Matrix = new THREE.Matrix4().compose(
    enu.up
      .clone()
      .multiplyScalar(bodyR + (APPROACH_DIKE_CREST_OFFSET_M + FALSHOFT_BASE_Y_M) * meterToSolar)
      .add(
        new THREE.Vector3(FALSHOFT_COAST_LOCAL.u, 0, FALSHOFT_COAST_LOCAL.z)
          .applyQuaternion(headingQuat)
          .applyQuaternion(enu.basisQuat)
          .multiplyScalar(meterToSolar)
      ),
    enu.basisQuat.clone().multiply(headingQuat),
    new THREE.Vector3(meterToSolar, meterToSolar, meterToSolar)
  );

  // 2. Phase 3 start camera (v = 0.0) + 1:1 Falshöft lighthouse inside GeltingDikeScene
  const p3Pos = new THREE.Vector3(...GELTING_LAND_COAST_POINTS[0])
    .applyQuaternion(headingQuat)
    .applyQuaternion(enu.basisQuat);
  const p3LookTarget = new THREE.Vector3(...GELTING_LAND_LOOK_POINTS[0])
    .applyQuaternion(headingQuat)
    .applyQuaternion(enu.basisQuat);
  const cam3 = new THREE.PerspectiveCamera(50, 16 / 9, 0.25, 250_000);
  cam3.position.copy(p3Pos);
  cam3.up.copy(enu.up);
  cam3.lookAt(p3LookTarget);
  cam3.updateMatrixWorld(true);

  const lh3Matrix = new THREE.Matrix4().compose(
    new THREE.Vector3(FALSHOFT_COAST_LOCAL.u, FALSHOFT_BASE_Y_M, FALSHOFT_COAST_LOCAL.z)
      .applyQuaternion(headingQuat)
      .applyQuaternion(enu.basisQuat),
    enu.basisQuat.clone().multiply(headingQuat),
    new THREE.Vector3(1, 1, 1)
  );

  const approachGroup = createApproachFalshoftLighthouseGroup(undefined, true);
  const groundTower = createApproachFalshoftLighthouseGroup();
  const towerBounds = new THREE.Box3().setFromObject(approachGroup, true);
  assert.ok(towerBounds.equals(new THREE.Box3().setFromObject(groundTower, true)));
  const landmarks = [
    { name: 'base', local: new THREE.Vector3(0, 0, 0) },
    { name: 'spireTip', local: new THREE.Vector3(0, towerBounds.max.y, 0) },
    { name: 'galleryRim', local: new THREE.Vector3(3.0, 17.5, 0) },
  ];
  for (const lm of landmarks) {
    const ndc2 = lm.local.clone().applyMatrix4(lh2Matrix).project(cam2);
    const ndc3 = lm.local.clone().applyMatrix4(lh3Matrix).project(cam3);
    const dx = Math.abs(ndc2.x - ndc3.x);
    const dy = Math.abs(ndc2.y - ndc3.y);
    assert.ok(
      dx < 0.001 && dy < 0.001,
      `Landmark ${lm.name} NDC jump (${dx.toFixed(6)}, ${dy.toFixed(6)}) exceeds sub-pixel 0.001 threshold`
    );
    assert.ok(
      Math.abs(ndc3.x) < 0.05 && Math.abs(ndc3.y) < 0.25,
      `Landmark ${lm.name} expected near viewport center, got NDC (${ndc3.x.toFixed(3)}, ${ndc3.y.toFixed(3)})`
    );
  }

  // 3. Verify setApproachFalshoftOpacity alpha states (opaque + transparent glass materials)
  const entries = new Map<THREE.Material, { opacity: number; transparent: boolean }>();
  approachGroup.traverse((part) => {
    if (!(part instanceof THREE.Mesh)) return;
    assert.equal(part.renderOrder, 25, 'The entire tower must render after Earth tiles');
    const mat: THREE.Material = part.material;
    entries.set(mat, { opacity: mat.opacity, transparent: mat.transparent });
  });
  assert.ok([...entries.values()].some(e => e.transparent && e.opacity < 1), 'Missing lantern glass');
  assert.ok([...entries.values()].some(e => !e.transparent), 'Missing opaque tower');

  setApproachFalshoftOpacity(approachGroup, 0);
  for (const mat of entries.keys()) {
    assert.equal(mat.opacity, 0);
    assert.equal(mat.transparent, true);
  }

  setApproachFalshoftOpacity(approachGroup, 0.5);
  for (const [mat, base] of entries) {
    assert.equal(mat.opacity, base.opacity * 0.5);
    assert.equal(mat.transparent, true);
    assert.equal(mat.depthWrite, false);
  }

  setApproachFalshoftOpacity(approachGroup, 1.0);
  for (const [mat, base] of entries) {
    assert.equal(mat.opacity, base.opacity);
    assert.equal(mat.transparent, base.transparent);
    assert.equal(mat.depthWrite, !base.transparent);
  }

  // 4. Static check that src/main.ts and src/scene/geltingDikeScene.ts wire the shared alignment & opacity helpers
  const mainSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/main.ts'), 'utf8');
  assert.ok(
    mainSrc.includes('APPROACH_DIKE_CREST_OFFSET_M') &&
      mainSrc.includes('FALSHOFT_BASE_Y_M') &&
      mainSrc.includes('setApproachFalshoftOpacity'),
    'src/main.ts must align orbital Falshöft lighthouse using shared constants and smooth opacity fade'
  );
  const geltingSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/scene/geltingDikeScene.ts'), 'utf8');
  assert.ok(
    geltingSrc.includes('FALSHOFT_COAST_LOCAL.u, FALSHOFT_BASE_Y_M, FALSHOFT_COAST_LOCAL.z'),
    'The ground tower must use the same base height and coastal location as the approach'
  );
});

test('Multi-spectral 6-color Aurora Borealis (green, yellow-gold, crimson, magenta-pink, cyan, violet) & Baltic sea reflection are configured', () => {
  const geltingSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/scene/geltingDikeScene.ts'), 'utf8');
  for (const token of [
    'magentaFringe',
    'emeraldGreen',
    'goldenYellow',
    'cyanBlue',
    'crimsonRed',
    'royalViolet',
    'goldWave',
    'redWave',
    'pinkWave',
    'cyanWave',
    'uAuroraOpacity',
  ]) {
    assert.ok(geltingSrc.includes(token), `geltingDikeScene.ts aurora shader missing spectral token: ${token}`);
  }
  const seaSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/shaders/balticSea.ts'), 'utf8');
  assert.ok(seaSrc.includes('auroraWaterCol') && seaSrc.includes('uAuroraOpacity'));
  assert.ok(
    geltingSrc.includes('this.seaMat.uniforms.uAuroraOpacity.value = auroraOp;'),
    'geltingDikeScene.ts update() must wire uAuroraOpacity onto Baltic seaMat'
  );

  const solarSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/scene/solarSystemScene.ts'), 'utf8');
  for (const token of [
    'emerald',
    'goldenYellow',
    'crimsonRed',
    'magentaPink',
    'cyanBlue',
    'royalViolet',
    'goldSurge',
    'redSurge',
    'goldPhase',
    'redPhase',
    'cyanPhase',
  ]) {
    assert.ok(solarSrc.includes(token), `solarSystemScene.ts Earth aurora oval missing spectral token: ${token}`);
  }
});

test('Calmer phased northern Aurora bounds and Ærø North tip (Skjoldnæs Fyr) night-only flashing beacon', () => {
  const geltingSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/scene/geltingDikeScene.ts'), 'utf8');
  assert.ok(
    geltingSrc.includes('float northFocus = smoothstep(0.18, 0.78, -d.z);') &&
      geltingSrc.includes('if (d.y < 0.075 || d.y > 0.78) return vec4(0.0);') &&
      geltingSrc.includes('light.a.lessThan(0.004)') &&
      geltingSrc.includes('Discard()') &&
      geltingSrc.includes('goldPhase') &&
      geltingSrc.includes('redPhase') &&
      geltingSrc.includes('cyanPhase'),
    'Aurora must stay tightened to northern sky above horizon with calm slow phased color cycles'
  );

  // Ærø north tip azimuth sits cleanly at north end of Ærø horizon strip
  assert.ok(
    AEROE_LIGHTHOUSE_SPEC.azDeg >= 44 && AEROE_LIGHTHOUSE_SPEC.azDeg <= 49,
    `Expected Ærø north-tip lighthouse azDeg in [44, 49], got ${AEROE_LIGHTHOUSE_SPEC.azDeg}`
  );

  // Daytime: strictly off even directly at flash instant
  for (const altDeg of [25, 4, 0, -0.5, -1.0]) {
    assert.equal(
      computeAeroeLighthouseFlash(AEROE_LIGHTHOUSE_SPEC.flashOffsetSec, altDeg),
      0,
      `Expected Ærø lighthouse OFF at sunAltDeg=${altDeg}`
    );
  }

  // Deep night: crisp flash at flashOffsetSec and +periodSec, dark in between
  const peak1 = computeAeroeLighthouseFlash(AEROE_LIGHTHOUSE_SPEC.flashOffsetSec, -15);
  const peak2 = computeAeroeLighthouseFlash(
    AEROE_LIGHTHOUSE_SPEC.flashOffsetSec + AEROE_LIGHTHOUSE_SPEC.periodSec,
    -15
  );
  assert.ok(peak1 > 0.98 && peak2 > 0.98, `Expected crisp ~1.0 night flash, got ${peak1}, ${peak2}`);
  assert.equal(computeAeroeLighthouseFlash(6.0, -15), 0);
  assert.equal(computeAeroeLighthouseFlash(10.0, -15), 0);
});

test('Unified HUD submenus, single-source-of-truth panel visibility & responsive overflow protection', () => {
  const htmlSrc = fs.readFileSync(path.resolve(process.cwd(), 'index.html'), 'utf8');
  for (const id of [
    'geltingDikePanel',
    'dikeDayBtn',
    'dikeNightBtn',
    'dikeLiveBtn',
    'dikeSpotBtn',
    'dikeCenterBtn',
    'dikeBeachBtn',
    'dikePondBtn',
    'dikeConstellationsBtn',
    'dikeAuroraBtn',
    'dikeMapStyleBtn',
    'dikePanoBtn',
    'dikeLaunchBtn',
    'dikeSpotsMenuBtn',
    'dikeExtrasMenuBtn',
    'dikeSubmenuDrawer',
    'dikeSpotsPane',
    'dikeExtrasPane',
    'journeyStagesDrawer',
    'solarControlsGroup',
    'interstellarTargetsGroup',
    'displayTogglesGroup',
  ]) {
    assert.ok(htmlSrc.includes(`id="${id}"`), `index.html missing required element id="${id}"`);
  }

  const cssSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/style.css'), 'utf8');
  assert.ok(
    cssSrc.includes('--bottom-shift') &&
      cssSrc.includes('body.ui-collapsed') &&
      cssSrc.includes('.dike-primary-bar') &&
      cssSrc.includes('flex-wrap: wrap'),
    'src/style.css must provide safe-area centering (--bottom-shift / ui-collapsed) and wrapping on action bars'
  );

  const hudSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/ui/hud.ts'), 'utf8');
  assert.ok(
    hudSrc.includes('private syncBottomPanels()') &&
      hudSrc.includes('private activeDockMenu: DockMenuId | null = null') &&
      hudSrc.includes('private journeyStagesOpen = false') &&
      hudSrc.includes('openDikeMenu('),
    'src/ui/hud.ts must unify panel visibility (syncBottomPanels), dock submenus (activeDockMenu), and dike submenus'
  );
  assert.ok(
    !hudSrc.includes('galaxyBarOpen') &&
      !hudSrc.includes('probesBarOpen') &&
      !hudSrc.includes('exoticsBarOpen') &&
      !hudSrc.includes('exoticStarsBarOpen') &&
      !hudSrc.includes('deepSkyBarOpen') &&
      !hudSrc.includes('extremeCosmosBarOpen'),
    'Old separate 6-bar boolean flags in src/ui/hud.ts must be replaced by unified activeDockMenu'
  );
});

test('Point-to-point moon & planet flights rebase origin before startRawFlight and stay locked onto moving target', () => {
  // 1. Simulate flying from Jupiter (origin J) to Europa (offset E - J = (6.2, 0.3, -4.1))
  const camAtJupiter = new THREE.Vector3(2.8, 1.5, 4.2);
  const deltaJtoE = new THREE.Vector3(6.2, 0.3, -4.1);
  // After rebasing origin to Europa at t=0, departure sits at camAtJupiter - deltaJtoE, destination sits at offsetE relative to (0,0,0)
  const startInEFrame = camAtJupiter.clone().sub(deltaJtoE);
  const offsetE = new THREE.Vector3(0.18, 0.06, 0.24);
  const curve = buildSmoothFlightCurve({
    fromPos: startInEFrame,
    fromTarget: deltaJtoE.clone().negate(),
    fromQuat: new THREE.Quaternion(),
    fromUp: new THREE.Vector3(0, 1, 0),
    toPos: offsetE,
    toTarget: new THREE.Vector3(0, 0, 0),
    toUp: new THREE.Vector3(0, 1, 0),
    fromSafeRadius: 2.0,
    toSafeRadius: 0.05,
  });

  // Simulate Europa orbiting by (dx, dy, dz) mid-flight with originAnchoredTarget = true
  const dx = 0.08;
  const dy = -0.01;
  const dz = 0.05;
  applyOriginShiftToFlightCurve(curve, dx, dy, dz, true);

  const outPos = new THREE.Vector3();
  const outQuat = new THREE.Quaternion();
  const outTarget = new THREE.Vector3();

  evaluateSmoothFlightCurve(curve, 0, outPos, outQuat, outTarget);
  assert.ok(
    outPos.distanceTo(startInEFrame.clone().sub(new THREE.Vector3(dx, dy, dz))) < 1e-6,
    'k=0 must follow shifted inertial departure point smoothly'
  );

  evaluateSmoothFlightCurve(curve, 1, outPos, outQuat, outTarget);
  assert.ok(
    outPos.distanceTo(offsetE) < 1e-6 && outTarget.length() < 1e-6,
    `Expected arrival strictly locked onto Europa (0,0,0) + offsetE, got pos=${outPos.toArray()} target=${outTarget.toArray()}`
  );

  // 2. Non-anchored curve (originAnchoredTarget = false) shifts both departure & arrival points uniformly
  const curveLineup = buildSmoothFlightCurve({
    fromPos: new THREE.Vector3(5, 1, 8),
    fromTarget: new THREE.Vector3(0, 0, 0),
    fromQuat: new THREE.Quaternion(),
    fromUp: new THREE.Vector3(0, 1, 0),
    toPos: new THREE.Vector3(20, 3.5, 40),
    toTarget: new THREE.Vector3(20, 0, 0),
    toUp: new THREE.Vector3(0, 1, 0),
  });
  applyOriginShiftToFlightCurve(curveLineup, 2, -1, 3, false);
  evaluateSmoothFlightCurve(curveLineup, 1, outPos, outQuat, outTarget);
  assert.ok(
    outPos.distanceTo(new THREE.Vector3(18, 4.5, 37)) < 1e-6 &&
      outTarget.distanceTo(new THREE.Vector3(18, 1, -3)) < 1e-6,
    'Non-anchored curve must shift arrival target & pos together'
  );

  // 3. Static verification of cameraController.ts & main.ts invariants
  const ctrlSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/controls/cameraController.ts'), 'utf8');
  assert.ok(
    ctrlSrc.includes('const fromSafeRadius = this.switchSolarOriginInstant(id);') &&
      ctrlSrc.includes('this.switchSolarOriginToWorldPos(') &&
      ctrlSrc.includes('applyOriginShiftToFlightCurve(') &&
      ctrlSrc.includes('this.liftFromGroundToHostOrbit();'),
    'cameraController.ts must rebase floating origin before startRawFlight and preserve anchored targets'
  );
  const mainSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/main.ts'), 'utf8');
  assert.ok(
    /onSelectBody:\s*\([^)]*\)\s*=>\s*\{\s*journeyCtrl\.stop\(\);/.test(mainSrc) &&
      /onSelectLandmark:\s*\([^)]*\)\s*=>\s*\{\s*journeyCtrl\.stop\(\);/.test(mainSrc) &&
      mainSrc.includes('onFlyToSelection: (sel) => {') &&
      mainSrc.includes('journeyCtrl.stop();'),
    'main.ts manual navigation callbacks must stop active journeyCtrl cleanly'
  );
});

test('Universe-wide natural-hemisphere approach, anti-whip curve guard, and domain transition invariants hold', () => {
  // 1. computeNaturalApproachOffset preserves camera hemisphere and elevation from opposite sides
  const virgoPos = new THREE.Vector3(38_000_000, -12_000_000, 35_000_000);
  const dist = 32_000_000;
  const elevDeg = 20;
  const expectedY = dist * Math.sin(THREE.MathUtils.degToRad(elevDeg));

  for (const relFrom of [
    new THREE.Vector3(90_000_000, 10_000_000, 0),
    new THREE.Vector3(-90_000_000, -5_000_000, 0),
    new THREE.Vector3(0, 15_000_000, 90_000_000),
    new THREE.Vector3(0, -15_000_000, -90_000_000),
    new THREE.Vector3(-120, 40, 200),
  ]) {
    const camPos = virgoPos.clone().add(relFrom);
    const offset = computeNaturalApproachOffset(camPos, virgoPos, dist, elevDeg);
    assert.ok(Math.abs(offset.length() - dist) < 1e-3, `Expected length ${dist}, got ${offset.length()}`);
    assert.ok(Math.abs(offset.y - expectedY) < 1e-3, `Expected y=${expectedY}, got ${offset.y}`);

    const relHoriz = new THREE.Vector3(relFrom.x, 0, relFrom.z).normalize();
    const offHoriz = new THREE.Vector3(offset.x, 0, offset.z).normalize();
    assert.ok(
      relHoriz.dot(offHoriz) > 0.999,
      `Approach offset wrapped around horizontally: dot=${relHoriz.dot(offHoriz)}`
    );
  }

  // 2. preserveHemisphere = true around tilted galactic up vector
  const galUp = new THREE.Vector3(0.25, 0.92, -0.3).normalize();
  const galTarget = new THREE.Vector3(26_000, -5_000, 10_000);
  const northCam = galTarget.clone().addScaledVector(galUp, 40_000).add(new THREE.Vector3(80_000, 0, 0));
  const southCam = galTarget.clone().addScaledVector(galUp, -40_000).add(new THREE.Vector3(80_000, 0, 0));
  const offNorth = computeNaturalApproachOffset(northCam, galTarget, 135_000, 42, 0.75, galUp, true);
  const offSouth = computeNaturalApproachOffset(southCam, galTarget, 135_000, 42, 0.75, galUp, true);
  assert.ok(offNorth.dot(galUp) > 0, 'Expected northern galactic approach to stay north of plane');
  assert.ok(offSouth.dot(galUp) < 0, 'Expected southern galactic approach to stay south of plane');

  // 3. Degenerate fromPos === targetPos falls back cleanly without NaN
  const fallbackOffset = computeNaturalApproachOffset(virgoPos, virgoPos, dist, 24, THREE.MathUtils.degToRad(38));
  assert.ok(Number.isFinite(fallbackOffset.x) && Number.isFinite(fallbackOffset.y) && Number.isFinite(fallbackOffset.z));
  assert.ok(Math.abs(fallbackOffset.length() - dist) < 1e-3);

  // 4. Anti-whip guard in evaluateSmoothFlightCurve when fromTarget causes outTarget to pass through outPos mid-flight
  const upY = new THREE.Vector3(0, 1, 0);
  const p0 = new THREE.Vector3(0, 0, 0);
  const p3 = new THREE.Vector3(0, 0, 100);
  // Choose fromTarget behind p0 along flight axis so lerp(fromTarget, toTarget, 0.5) crosses p(0.5) ~ (0, *, 50)
  const fromTarget = new THREE.Vector3(0, 0, 200);
  const toTarget = new THREE.Vector3(0, 0, -100);
  const curve = buildSmoothFlightCurve({
    fromPos: p0,
    fromTarget,
    fromQuat: computeLookAtQuaternion(p0, fromTarget, upY),
    fromUp: upY,
    toPos: p3,
    toTarget,
    toUp: upY,
    overviewScale: 0.65,
  });

  const samplePos = new THREE.Vector3();
  const sampleQuat = new THREE.Quaternion();
  const prevQuat = new THREE.Quaternion();
  const sampleTarget = new THREE.Vector3();
  let maxAngStep = 0;

  const steps = 60;
  for (let i = 0; i <= steps; i++) {
    const k = i / steps;
    evaluateSmoothFlightCurve(curve, k, samplePos, sampleQuat, sampleTarget);
    assert.ok(
      Number.isFinite(samplePos.x) &&
        Number.isFinite(samplePos.y) &&
        Number.isFinite(samplePos.z) &&
        Number.isFinite(sampleQuat.w),
      `Non-finite flight sample at k=${k}`
    );
    if (i > 0) {
      const dot = THREE.MathUtils.clamp(Math.abs(prevQuat.dot(sampleQuat)), 0, 1);
      const ang = 2 * Math.acos(dot);
      if (ang > maxAngStep) maxAngStep = ang;
    }
    prevQuat.copy(sampleQuat);
  }
  assert.ok(
    maxAngStep < 0.25,
    `Expected smooth angular velocity without mid-flight whip/flip (<0.25 rad/step), got max=${maxAngStep}`
  );
  evaluateSmoothFlightCurve(curve, 1, samplePos, sampleQuat, sampleTarget);
  assert.ok(samplePos.distanceTo(p3) < 1e-6 && sampleTarget.distanceTo(toTarget) < 1e-6);

  // 5. Static invariants in cameraController.ts & main.ts
  const ctrlSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/controls/cameraController.ts'), 'utf8');
  assert.ok(
    ctrlSrc.includes('computeNaturalApproachOffset(') &&
      ctrlSrc.includes('ensureInterstellarOrQueue(') &&
      ctrlSrc.includes('transitionToInterstellar(') &&
      ctrlSrc.includes('this.clearGroundMode();\n    this.switchSolarOriginToWorldPos(vec3d(0, 0, 0), null);') &&
      ctrlSrc.includes("this.transitionToSolarSystem({\n        trigger: 'button',\n        onArrived: () => this.focusBody(id),"),
    'cameraController.ts must preserve origin when departing Solar System and route all Universe flights naturally'
  );

  const mainSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/main.ts'), 'utf8');
  assert.ok(
    mainSrc.includes("if (sel.type === 'body')") &&
      mainSrc.includes("if (sel.type === 'exoticStar')") &&
      mainSrc.includes("if (sel.type === 'deepSkySculpture')") &&
      mainSrc.includes("if (sel.type === 'extremeCosmos')"),
    'main.ts onFlyToSelection must handle body, exoticStar, deepSkySculpture, and extremeCosmos'
  );
});

test('Direct ISS-orbit departure to L2 preserves exact Frame-0 ISS pose, clears Earth, and lands smoothly', () => {
  const earthR = 1.05;
  // Place L2 at origin in shifted L2-centered frame, and Earth behind it at (0, 0, 2.2)
  const earthCenterInL2Frame = new THREE.Vector3(0, 0, 2.2);
  // ISS wingman sits on the far (Sun-facing) side of Earth relative to L2, at 1.07 * earthR with tilted radial up
  const radialUp = new THREE.Vector3(0.18, 0.35, 0.92).normalize();
  const issCamPos = earthCenterInL2Frame.clone().addScaledVector(radialUp, earthR * 1.07);
  // Horizon-looking wingman quaternion (not pointing at Earth center)
  const lookFwd = new THREE.Vector3(0.85, -0.35, -0.39).normalize();
  const wingmanTarget = issCamPos.clone().addScaledVector(lookFwd, 0.8);
  const issQuat = computeLookAtQuaternion(issCamPos, wingmanTarget, radialUp);

  const l2Offset = new THREE.Vector3(-1.3, 0.96, -1.7);
  const upY = new THREE.Vector3(0, 1, 0);
  const curve = buildSmoothFlightCurve({
    fromPos: issCamPos,
    fromTarget: earthCenterInL2Frame,
    fromQuat: issQuat,
    fromUp: radialUp,
    toPos: l2Offset,
    toTarget: new THREE.Vector3(0, 0, 0),
    toUp: upY,
    fromSafeRadius: earthR * 1.18,
    toSafeRadius: 0.75,
  });

  const pos = new THREE.Vector3();
  const quat = new THREE.Quaternion();
  const target = new THREE.Vector3();

  // Frame 0 (k=0): must start at the exact ISS position and orientation (zero pop into Earth orbit)
  evaluateSmoothFlightCurve(curve, 0, pos, quat, target);
  assert.ok(
    pos.distanceTo(issCamPos) < 1e-6,
    `Frame-0 position jumped from ISS by ${pos.distanceTo(issCamPos)}`
  );
  const qDot0 = Math.abs(quat.dot(issQuat));
  assert.ok(qDot0 > 0.999999, `Frame-0 orientation snapped from ISS (dot=${qDot0})`);

  // Full flight must clear Earth's radius with bounded angular velocity
  const prevQ = quat.clone();
  let maxStep = 0;
  const N = 80;
  for (let i = 1; i <= N; i++) {
    evaluateSmoothFlightCurve(curve, i / N, pos, quat, target);
    const distFromEarth = pos.distanceTo(earthCenterInL2Frame);
    assert.ok(
      distFromEarth >= earthR * 0.999,
      `Flight clipped through Earth at step ${i}: r=${distFromEarth} < ${earthR}`
    );
    const stepAng = 2 * Math.acos(THREE.MathUtils.clamp(Math.abs(prevQ.dot(quat)), 0, 1));
    if (stepAng > maxStep) maxStep = stepAng;
    prevQ.copy(quat);
  }
  assert.ok(maxStep < 0.14, `Expected calm angular rate without snap (<0.14 rad/step), got ${maxStep}`);

  evaluateSmoothFlightCurve(curve, 1, pos, quat, target);
  assert.ok(pos.distanceTo(l2Offset) < 1e-6 && target.length() < 1e-6);

  // Static invariants on cameraController.ts
  const ctrlSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/controls/cameraController.ts'), 'utf8');
  assert.ok(
    ctrlSrc.includes('private flushControlsDampingPreservingPose(): void') &&
      ctrlSrc.includes('public exitEarthOrbit(flyOut = true, resetUp = false, resetNear = true): void') &&
      ctrlSrc.includes('this.controls.target.copy(earth.pivot.position);') &&
      ctrlSrc.includes('this.flushControlsDampingPreservingPose();'),
    'cameraController.ts must preserve exact ISS camera pose on departure and use Earth center as fromTarget'
  );
});

test('Spacecraft, telescope, L2, moon, and planet focus locks into co-moving formation flight after arrival', () => {
  // Active formation lock when arrived on sc:hubble, sc:jwst, l2, or moon
  for (const id of ['sc:hubble', 'sc:jwst', 'l2', 'sc:parker', 'moon', 'didymos']) {
    assert.equal(
      shouldCoMoveWithSolarOrigin({
        focusedId: id,
        lastOriginFocusId: id,
        hasActiveFlight: false,
        hasActiveTransition: false,
        hasSolarCruise: false,
        earthOrbitActive: false,
        groundModeActive: false,
      }),
      true,
      `Expected co-moving formation lock for ${id} when settled`
    );
  }

  // Must stay unlocked during flight, target switch, overview (null), earthOrbitActive, or ground mode
  assert.equal(
    shouldCoMoveWithSolarOrigin({
      focusedId: 'sc:hubble',
      lastOriginFocusId: 'sc:hubble',
      hasActiveFlight: true,
      hasActiveTransition: false,
      hasSolarCruise: false,
      earthOrbitActive: false,
      groundModeActive: false,
    }),
    false
  );
  assert.equal(
    shouldCoMoveWithSolarOrigin({
      focusedId: 'sc:jwst',
      lastOriginFocusId: 'sc:hubble',
      hasActiveFlight: false,
      hasActiveTransition: false,
      hasSolarCruise: false,
      earthOrbitActive: false,
      groundModeActive: false,
    }),
    false
  );
  assert.equal(
    shouldCoMoveWithSolarOrigin({
      focusedId: null,
      lastOriginFocusId: null,
      hasActiveFlight: false,
      hasActiveTransition: false,
      hasSolarCruise: false,
      earthOrbitActive: false,
      groundModeActive: false,
    }),
    false
  );
  assert.equal(
    shouldCoMoveWithSolarOrigin({
      focusedId: 'earth',
      lastOriginFocusId: 'earth',
      hasActiveFlight: false,
      hasActiveTransition: false,
      hasSolarCruise: false,
      earthOrbitActive: true,
      groundModeActive: false,
    }),
    false
  );

  const ctrlSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/controls/cameraController.ts'), 'utf8');
  assert.ok(
    ctrlSrc.includes('private lastOriginFocusId: string | null = null;') &&
      ctrlSrc.includes('const coMovingLock = shouldCoMoveWithSolarOrigin(') &&
      ctrlSrc.includes('if (!coMovingLock) {') &&
      ctrlSrc.includes('this.lastOriginFocusId = nextFocusedId;'),
    'cameraController.ts must keep camera locked to moving floating origin after arrival'
  );
});

test('Night launch from Gelting Dike suppresses daytime tile washout & tints handoff veil dark', () => {
  // 1. computeHandoffVeilColors returns dark midnight indigo at night, smooth twilight, and sky-blue in daytime
  const night = computeHandoffVeilColors(-18);
  assert.equal(night.dayMix, 0);
  assert.ok(night.background.includes('rgba(5, 10, 22, 0.92)') && night.background.includes('rgba(2, 5, 13, 0.96)'));

  const twilight = computeHandoffVeilColors(0);
  assert.ok(twilight.dayMix > 0.45 && twilight.dayMix < 0.55);

  const day = computeHandoffVeilColors(25);
  assert.equal(day.dayMix, 1);
  assert.ok(day.background.includes('rgba(196, 224, 250, 0.92)') && day.background.includes('rgba(160, 200, 238, 0.96)'));

  // 2. Shader & main wiring preserve night darkness and city lights during launch clarity fades
  const tileShaderSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/shaders/earthTileShader.ts'), 'utf8');
  assert.ok(
    tileShaderSrc.includes('const localDay = smoothstep(-0.12, 0.14, ndotlGeom).mul(eclipse);') &&
      tileShaderSrc.includes('const dayClar = clar.mul(localDay);') &&
      tileShaderSrc.includes('const nightMask = float(1.0).sub(smoothstep(-0.18, 0.05, ndotlGeom)).mul(float(1.0).sub(dayClar));'),
    'earthTileShader.ts must gate bright clarity boost and nightMask suppression to local daytime'
  );

  const mainSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/main.ts'), 'utf8');
  assert.ok(
    mainSrc.includes('computeHandoffVeilColors(sunAltDeg).background') &&
      mainSrc.includes('computeSunAltitudeDeg('),
    'main.ts must tint #handoffVeil dynamically according to local solar elevation'
  );
});

test('ISS startup and Earth orbit entry use 100% real live NORAD position & altitude (phaseOffsetDeg=0)', () => {
  const ctrlSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/controls/cameraController.ts'), 'utf8');
  assert.ok(
    ctrlSrc.includes('phaseOffsetDeg: 0,\n      };\n      this.autoSunlitShifted = false;') &&
      ctrlSrc.includes('public jumpToIssSunlit(): void'),
    'enterEarthOrbit must default to exact live NORAD phaseOffsetDeg=0 and reserve sunlit shift for jumpToIssSunlit'
  );

  const mainSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/main.ts'), 'utf8');
  const startupMatch = mainSrc.match(/function initStartupOrbit\(\)[\s\S]*?enterEarthOrbit\(\{[\s\S]*?\}\);/);
  assert.ok(startupMatch && !startupMatch[0].includes('altitudeKm: 620'), 'Startup ISS orbit must use live NORAD altitude');
});

test('Grey Heron far lateral landing onto shore, wading into lily-pad pond, 3/4-side hunting & far horizon disappearance work cleanly', () => {
  const bankU = 162.5;
  const bankY = -3.26;
  const bankZ = 28.4;
  const baseYaw = -2.7;
  const huntYawRight = baseYaw + 0.98;
  const landYawRight = baseYaw + 1.12;
  const wadeU = 161.3;
  const wadeY = SE_LILY_POND_LOCAL.waterY - 0.16;
  const wadeZ = 26.0;

  // 1. Far lateral landing approach (>100 m out, >16 m high, non-frontal mirrored for approachSide = 1 vs -1)
  const startRight = evaluateHeronFlightArc('landing', 0, bankU, bankY, bankZ, landYawRight, 1, 0);
  const startLeft = evaluateHeronFlightArc('landing', 0, bankU, bankY, bankZ, baseYaw - 1.12, -1, 0);
  const rightHoriz = Math.hypot(startRight.u - bankU, startRight.z - bankZ);
  const leftHoriz = Math.hypot(startLeft.u - bankU, startLeft.z - bankZ);
  assert.ok(rightHoriz > 100 && startRight.y > bankY + 16.0, `Expected far high landing start, got dist=${rightHoriz}, y=${startRight.y}`);
  assert.ok(leftHoriz > 100 && Math.hypot(startRight.u - startLeft.u, startRight.z - startLeft.z) > 150, 'Approach sides must mirror laterally across horizon');
  assert.ok(startRight.legPitch > 1.0 && startRight.wingSpread > 0.9 && startRight.farScale < 0.5);

  const flarePose = evaluateHeronFlightArc('landing', 0.85, bankU, bankY, bankZ, landYawRight, 1, 0);
  assert.ok(
    flarePose.bodyPitch < -0.15,
    `Expected nose-up air-brake flare at p=0.85, got bodyPitch=${flarePose.bodyPitch}`
  );
  assert.ok(
    flarePose.legPitch < startRight.legPitch - 1.0,
    `Expected legs swinging forward for shore touchdown, got legPitch=${flarePose.legPitch}`
  );

  const touchPose = evaluateHeronFlightArc('landing', 1, bankU, bankY, bankZ, landYawRight, 1, 0);
  assert.ok(
    Math.hypot(touchPose.u - bankU, touchPose.y - bankY, touchPose.z - bankZ) < 1e-4,
    'Landing must terminate at exact shore bank spot'
  );
  assert.ok(Math.abs(touchPose.legPitch) < 1e-3 && touchPose.wingSpread < 1e-3);

  // 2. Taking-off sweeps along a long right-hand curve (Rechtskurve, >140 m away) seen obliquely from the side
  assert.ok(HERON_HUNT_SPOTS.length >= 4 && new Set(HERON_HUNT_SPOTS).size >= 4, 'Expected at least 4 distinct shore bays');
  const liftStart = evaluateHeronFlightArc('taking-off', 0, wadeU, wadeY, wadeZ, huntYawRight, 1, 0);
  assert.ok(Math.hypot(liftStart.u - wadeU, liftStart.y - wadeY, liftStart.z - wadeZ) < 1e-4);
  const climbMid = evaluateHeronFlightArc('taking-off', 0.55, wadeU, wadeY, wadeZ, huntYawRight, 1, 0);
  assert.ok(climbMid.bankRoll > 0.1, `Expected positive right-turn bankRoll mid-turn, got ${climbMid.bankRoll}`);
  const climbEnd = evaluateHeronFlightArc('taking-off', 1, wadeU, wadeY, wadeZ, huntYawRight, 1, 0);
  const climbHoriz = Math.hypot(climbEnd.u - wadeU, climbEnd.z - wadeZ);
  // True bench screen-right unit vector R = (-sZ, +sU) = (-0.920, +0.391)
  const rightDot = (climbEnd.u - wadeU) * -0.92 + (climbEnd.z - wadeZ) * 0.391;
  assert.ok(
    rightDot > 80 && climbHoriz > 140 && climbEnd.y > wadeY + 18.0 && climbEnd.legPitch > 1.0 && climbEnd.farScale < 0.3,
    `Expected far-right Rechtskurve disappearance, got rightDot=${rightDot}, dist=${climbHoriz}, y=${climbEnd.y}, scale=${climbEnd.farScale}`
  );

  // 3. Scene invariants: 4 shore bays, articulated lower bill + crosswise-to-headfirst Rotauge catch, multi-turn & states
  const dikeSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/scene/geltingDikeScene.ts'), 'utf8');
  for (const token of [
    "primary: 'green-bay'",
    'bankY: -3.26',
    'wadeY: waterY - 0.16',
    'caughtFishPivot',
    'lowerBillPivot',
    'Math.PI * 0.5',
    'leftOuterWing',
    'rightOuterWing',
    'leftLegPivot',
    "h.state === 'landing'",
    "h.state === 'settling'",
    "h.state === 'wading'",
    "h.state === 'standing'",
    "h.state === 'stalking'",
    "h.state === 'striking'",
    "h.state === 'handling'",
    "h.state === 'resting'",
    'h.approachSide',
    'h.spotIdx',
    'h.huntFacing',
    'h.stateDurationSec = 11.5',
    'firstApproachTriggered',
  ]) {
    assert.ok(dikeSrc.includes(token), `Missing Grey Heron scene element: ${token}`);
  }
});

test('Ostseesonne slopes from one metre below the crest to Platz 162 without changing the seaward face', () => {
  const group = new THREE.Group();
  gradeCampground(group);
  const crest = dikeHeightAtEnuXZ(0, 0);
  assert.ok(Math.abs(crest - 0.08) < 1e-4);
  assert.ok(dikeHeightAtEnuXZ(0, -18) < -3);
  assert.ok(Math.abs(crest - dikeHeightAtEnuXZ(0, 18) - 1) < 0.1);
  assert.ok(Math.abs(crest - sampleGeltingWalkHeightM(0, 14) - 1) < 0.1);
  assert.equal(sampleGeltingWalkHeightM(0, -9), sampleGeltingWalkHeightM(-150, -9));
  assert.equal(sampleGeltingWalkHeightM(0, -5), sampleGeltingWalkHeightM(152, -5));
  assert.ok(sampleGeltingWalkHeightM(152, 10.5) < -3.5);
  let previous = crest;
  for (const z of [14, 40, 82, 110, OSTSEESONNE_PLATZ_162_LOCAL.standZ]) {
    const foot = group.localToWorld(new THREE.Vector3(OSTSEESONNE_PLATZ_162_LOCAL.standU, -3.55, z));
    const y = sampleGeltingWalkHeightM(foot.x, z);
    assert.ok(y < previous && Math.abs(foot.y - y) < 1e-6);
    assert.equal(foot.z, z);
    previous = y;
  }
  assert.ok(Math.abs(previous + 3.55) < 1e-6);
});

test('The right turn before reception runs straight through the barrier to the campground road', () => {
  const { u, width, endZ } = CAMPGROUND_ENTRY;
  const main = CAMPGROUND_ROADS.find(r => r.id === 'hauptweg-asphalt')!;
  assert.equal(main.u0, OSTSEESONNE_SCHRANKE_LOCAL.u);
  assert.equal(main.z0, endZ);
  assert.ok(u + width / 2 < -37.8);
  let last = sampleGeltingWalkHeightM(u, 0);
  for (let z = 0; z <= endZ; z += 0.25) {
    const pos = clampGeltingWalkPosition(u, z);
    assert.equal(pos.u, u);
    assert.equal(pos.z, z);
    assert.ok(pos.y <= last + 1e-6 && last - pos.y < 0.05);
    last = pos.y;
  }
  assert.ok(Math.abs(last - sampleGeltingWalkHeightM(u, endZ + 0.1)) < 0.08);
});

test('Campingplatz Ostseesonne structure: Wege, Wiesen vs Dauerstellplätze, Sanitär II & Platz 162', () => {
  // 1. Road network covers asphalt Hauptweg, gravel cross/longitudinal lanes & meadow spurs
  assert.ok(CAMPGROUND_ROADS.length >= 12, `Expected >= 12 road segments, got ${CAMPGROUND_ROADS.length}`);
  const surfaces = new Set(CAMPGROUND_ROADS.map((r) => r.surface));
  assert.deepEqual(surfaces, new Set(['asphalt', 'gravel', 'spur']));
  for (const reqId of ['hauptweg-asphalt', 'querweg-2-mitte', 'aeusserer-randweg']) {
    assert.ok(CAMPGROUND_ROADS.some((r) => r.id === reqId), `Missing road segment ${reqId}`);
  }

  // 2. Distinct zone types: open summer Wiesen vs hedged Dauerstellplätze & Sportfeld
  const wiesen = CAMPGROUND_ZONES.filter((z) => z.kind === 'wiese');
  const dauerZones = CAMPGROUND_ZONES.filter((z) => z.kind === 'dauerstellplatz');
  assert.ok(wiesen.length >= 4, `Expected >= 4 summer Wiesen, got ${wiesen.length}`);
  assert.ok(dauerZones.length >= 5, `Expected >= 5 Dauerstellplatz sectors, got ${dauerZones.length}`);
  assert.ok(CAMPGROUND_ZONES.some((z) => z.kind === 'sportfeld'));

  // 3. Permanent Dauerstellplatz pitches include Platz 162, stay clear of main roads & motorhomes
  assert.ok(DAUERSTELLPLATZ_PITCHES.length >= 45, `Expected >= 45 Dauerstellplätze, got ${DAUERSTELLPLATZ_PITCHES.length}`);
  const platz162 = DAUERSTELLPLATZ_PITCHES.find((p) => p.isUserPitch);
  assert.ok(platz162 && platz162.id === '162', 'Missing user Platz 162 pitch');
  assert.equal(platz162.u, OSTSEESONNE_PLATZ_162_LOCAL.u);
  assert.equal(platz162.z, OSTSEESONNE_PLATZ_162_LOCAL.z);

  const mainRoads = CAMPGROUND_ROADS.filter((r) => r.surface !== 'spur');
  for (const pitch of DAUERSTELLPLATZ_PITCHES) {
    for (const seg of mainRoads) {
      const d = distToSeg(pitch.u, pitch.z, seg);
      assert.ok(d >= 4.0, `Pitch ${pitch.id} (${pitch.u}, ${pitch.z}) too close (${d.toFixed(1)} m) to road ${seg.id}`);
    }
    for (const rv of OSTSEESONNE_MOTORHOMES) {
      const d = Math.hypot(pitch.u - rv.u, pitch.z - rv.z);
      assert.ok(d >= 4.5, `Pitch ${pitch.id} overlaps summer motorhome at (${rv.u}, ${rv.z}), dist=${d.toFixed(1)} m`);
    }
  }

  // 4. Walkable campground navigation: Platz 162 stand spot & Sanitär II collision
  const p162Stand = clampGeltingWalkPosition(GELTING_STAND_SPOTS.platz162.u, GELTING_STAND_SPOTS.platz162.z);
  assert.ok(
    Math.hypot(p162Stand.u - GELTING_STAND_SPOTS.platz162.u, p162Stand.z - GELTING_STAND_SPOTS.platz162.z) < 1e-4,
    'Platz 162 stand spot must be unobstructed inside walkable zone'
  );
  assert.ok(p162Stand.y < -3.0 && p162Stand.y > -4.0, `Expected campground elevation ~-3.55 m, got ${p162Stand.y}`);

  const sanPush = clampGeltingWalkPosition(SANITAER_2_LOCAL.u, SANITAER_2_LOCAL.z);
  assert.ok(
    Math.abs(sanPush.u - SANITAER_2_LOCAL.u) >= SANITAER_2_LOCAL.widthM * 0.5 - 1e-4 ||
      Math.abs(sanPush.z - SANITAER_2_LOCAL.z) >= SANITAER_2_LOCAL.depthM * 0.5 - 1e-4,
    'Sanitärgebäude II footprint should push walker outside building walls'
  );

  // 5. Complete 3-sided perimeter Graben (above terrain, continuous NW -> SW -> SE chain, crossings & clearance)
  assert.ok(CAMPGROUND_GRABEN_SEGMENTS.length >= 6, `Expected >= 6 Graben segments, got ${CAMPGROUND_GRABEN_SEGMENTS.length}`);
  assert.ok(CAMPGROUND_GRABEN_WATER_Y > -3.50, `Graben water (${CAMPGROUND_GRABEN_WATER_Y}) must sit above flat meadow`);
  const perimeter = CAMPGROUND_GRABEN_SEGMENTS.slice(0, 5);
  assert.ok(perimeter[0].z0 <= 16 && perimeter[4].z1 <= 16, 'Graben perimeter must close to both NW and SE dike toes');
  for (let i = 0; i < perimeter.length - 1; i++) {
    assert.equal(perimeter[i].u1, perimeter[i + 1].u0, `Graben vertex U mismatch at ${perimeter[i].id}`);
    assert.equal(perimeter[i].z1, perimeter[i + 1].z0, `Graben vertex Z mismatch at ${perimeter[i].id}`);
  }
  assert.ok(
    CAMPGROUND_GRABEN_BRIDGES.some((b) => b.id === 'bridge-wertstoffhof') &&
      CAMPGROUND_GRABEN_BRIDGES.some((b) => b.id === 'bridge-wilde-wiese'),
    'Expected culvert crossings at Wertstoffhof and Wilde Wiese'
  );

  for (const pitch of DAUERSTELLPLATZ_PITCHES) {
    for (const seg of CAMPGROUND_GRABEN_SEGMENTS) {
      const d = distToSeg(pitch.u, pitch.z, seg);
      assert.ok(d >= 4.0, `Pitch ${pitch.id} too close (${d.toFixed(1)} m) to Graben ${seg.id}`);
    }
  }
  for (const rv of OSTSEESONNE_MOTORHOMES) {
    for (const seg of CAMPGROUND_GRABEN_SEGMENTS) {
      const d = distToSeg(rv.u, rv.z, seg);
      assert.ok(d >= 4.0, `Motorhome at (${rv.u}, ${rv.z}) too close (${d.toFixed(1)} m) to Graben ${seg.id}`);
    }
  }
});

test('Cloud-free Bing Aerial tiles, low-altitude atmosphere fade & flash-free Gelting landing handoff', () => {
  // 1. Quadkey encoding matches standard Web-Mercator quadtree digits
  assert.equal(tileXYToQuadkey(1, 1, 0), '1');
  assert.equal(tileXYToQuadkey(2, 2, 1), '12');
  const q15 = tileXYToQuadkey(15, 17291, 10401);
  assert.equal(q15.length, 15);
  assert.match(q15, /^[0-3]{15}$/);

  // 2. Primary satellite tile loader prefers cloudless Bing Aerial over cloudy Esri World Imagery
  const tileSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/scene/earthTileLayer.ts'), 'utf8');
  const bingPos = tileSrc.indexOf('BING_AERIAL_URL(tile.z, tile.x, tile.y)');
  const esriPos = tileSrc.indexOf('ESRI_IMAGERY_URL(tile.z, tile.x, tile.y)');
  assert.ok(bingPos > 0 && esriPos > bingPos, 'Bing Aerial must load before Esri World Imagery fallback');

  // 3. Additive BackSide atmosphere shell fades out at low altitude to prevent white handoff washout
  const solarSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/scene/solarSystemScene.ts'), 'utf8');
  assert.ok(
    solarSrc.includes('b.atmosphereMaterial.uniforms.uIntensity.value = p.atmosphere.intensity * atmosAltFade') &&
      solarSrc.includes('THREE.MathUtils.smoothstep(this.tileOverride.altitudeKm, 18, 175)'),
    'solarSystemScene.ts must fade low-altitude atmosphere additive scatter cleanly before ground handoff'
  );

  // 4. Gelting landing Phase 2 -> Phase 3 does not spike #handoffVeil with a pale white flash
  const ctrlSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/controls/cameraController.ts'), 'utf8');
  const geltingLandingMatch = ctrlSrc.match(
    /if \(gt\.dir === 'land'\) \{\s*if \(!(?:isMars|isOrbitalSite)\) \{[\s\S]*?onGroundStateChange\('standing', gt\.site\);/
  );
  assert.ok(geltingLandingMatch, 'Missing Gelting landing branch');
  assert.ok(
    !geltingLandingMatch[0].includes('0.24 *'),
    'Gelting landing must keep handoffVeilOpacity = 0 to avoid a white flash before Falshöft'
  );
});

test('Gelting: only replace the schematic fields after decoding, keeping pitches and tidal marsh level', async t => {
  const terrain = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshStandardMaterial());
  const positions = new THREE.Float32BufferAttribute([
    -568, 0, 12, 2, -3.5, 126, 49, -3.5, 153, -2400, -3.5, 560, -310, -3.5, 840, 375, -3.5, 840,
  ], 3);
  terrain.geometry.setAttribute('position', positions);
  const schematic = new THREE.Group();
  const pending = Promise.resolve(new THREE.Texture());
  t.mock.method(textureCache, 'load', () => pending);
  const shelter = addGeltingHinterland(terrain, schematic, false);
  assert.ok(schematic.visible && !shelter.visible);
  assert.equal(positions.getY(4), -3.5);
  await pending;
  assert.ok(!schematic.visible && shelter.visible);
  assert.deepEqual([0, 1, 2, 3].map(i => positions.getY(i)), [0, -3.5, -3.5, -3.5]);
  assert.ok(positions.getY(4) > 0 && positions.getY(5) > 0);
  assert.notEqual(positions.getY(4), positions.getY(5));
});

test('Geltinger Birk & Falshöft NW coastal approach corridor: roads, ring dike, lagoons, fields & clearance', () => {
  // 1. Road network extends far NW into Geltinger Birk (u <= -2200) and includes inland roads + reserve trails
  assert.ok(BIRK_CORRIDOR_ROADS.length >= 9, `Expected >= 9 Birk corridor roads, got ${BIRK_CORRIDOR_ROADS.length}`);
  const minRoadU = Math.min(...BIRK_CORRIDOR_ROADS.flatMap((r) => r.points.map(([u]) => u)));
  assert.ok(minRoadU <= -2200, `Dike/trail network must reach into Geltinger Birk (minU=${minRoadU})`);
  for (const id of ['birk-deichweg-nw', 'niebyer-strasse', 'falshoefter-dorfstrasse', 'birk-lagunen-weg']) {
    assert.ok(BIRK_CORRIDOR_ROADS.some((r) => r.id === id), `Missing corridor road ${id}`);
  }

  // 2. Inner protective Birk ring dike curves continuously from coastal dike inland into NW reserve
  assert.ok(BIRK_INNER_DIKE_POINTS.length >= 5);
  assert.ok(
    BIRK_INNER_DIKE_POINTS[0][1] <= 20 && BIRK_INNER_DIKE_POINTS[BIRK_INNER_DIKE_POINTS.length - 1][0] <= -2200,
    'Birk ring dike must connect coastal dike to western Geltinger Birk'
  );

  // 3. Field patches cover all 5 landscape types without overlapping Ostseesonne campground or Falshöft lighthouse
  const crops = new Set(BIRK_FIELD_PATCHES.map((p) => p.crop));
  assert.deepEqual(crops, new Set(['raps', 'getreide', 'weide', 'salzwiese', 'wald']));
  for (const fp of BIRK_FIELD_PATCHES) {
    const overlapsOstseesonne =
      fp.maxU > -85 && fp.minU < 130 && fp.maxZ > 12 && fp.minZ < 168;
    assert.ok(!overlapsOstseesonne, `Field patch ${fp.id} overlaps Campingplatz Ostseesonne`);
    const lhDist = Math.hypot(
      Math.max(fp.minU, Math.min(FALSHOFT_COAST_LOCAL.u, fp.maxU)) - FALSHOFT_COAST_LOCAL.u,
      Math.max(fp.minZ, Math.min(FALSHOFT_COAST_LOCAL.z, fp.maxZ)) - FALSHOFT_COAST_LOCAL.z
    );
    assert.ok(lhDist >= 24, `Field patch ${fp.id} too close (${lhDist.toFixed(1)} m) to Falshöft lighthouse`);
  }

  // 4. Lagoons and polder drainage ditches sit cleanly inside NW zone
  assert.ok(BIRK_LAGOONS.length >= 3 && BIRK_LAGOONS.every((l) => l.u < -1150));
  assert.ok(BIRK_DRAINAGE_DITCHES.length >= 3);
});

test('Global 8K Earth Day/Night textures, look-point tile focus, VIIRS night overlay & seamless horizon', () => {
  // 1. Stitched NASA GIBS 8K Earth Day & Night maps + refreshed 4K Quest night map exist on disk
  for (const [name, minBytes] of [
    ['public/textures/earth_day_8192.jpg', 1_500_000],
    ['public/textures/earth_night_8192.jpg', 1_000_000],
    ['public/textures/earth_night_4096.jpg', 300_000],
  ] as const) {
    const p = path.resolve(process.cwd(), name);
    assert.ok(fs.existsSync(p), `Missing texture ${name}`);
    assert.ok(fs.statSync(p).size >= minBytes, `${name} unexpectedly small`);
  }

  // 2. sphereLocalToLatLon roundtrips latLonToSphereLocal accurately
  for (const [latDeg, lonDeg] of [
    [54.78, 9.89],
    [0, 0],
    [-33.87, 151.21],
    [40.71, -74.01],
  ] as const) {
    const [x, y, z] = latLonToSphereLocal((latDeg * Math.PI) / 180, (lonDeg * Math.PI) / 180, 1.07);
    const back = sphereLocalToLatLon(x, y, z);
    assert.ok(Math.abs(back.latDeg - latDeg) < 1e-6);
    assert.ok(Math.abs(back.lonDeg - lonDeg) < 1e-6);
  }

  // 3. Camera look-point tile focus tracks gaze across Earth instead of staying locked to ISS nadir
  const rIss = 1 + 420 / EARTH_MEAN_RADIUS_KM;
  const nadirPos = latLonToSphereLocal((54 * Math.PI) / 180, (10 * Math.PI) / 180, rIss);
  const straightDownDir: [number, number, number] = [-nadirPos[0], -nadirPos[1], -nadirPos[2]];
  const fNadir = computeCameraEarthTileFocus(nadirPos, straightDownDir, 0, 0);
  assert.ok(Math.abs(fNadir.latDeg - 54) < 0.01 && Math.abs(fNadir.lonDeg - 10) < 0.01);
  assert.ok(Math.abs(fNadir.effectiveAltKm - 420) < 2);

  // Looking southeast toward northern Italy shifts streamed tile center well south & east of nadir
  const italySurf = latLonToSphereLocal((45 * Math.PI) / 180, (12 * Math.PI) / 180, 1);
  const obliqueDir: [number, number, number] = [
    italySurf[0] - nadirPos[0],
    italySurf[1] - nadirPos[1],
    italySurf[2] - nadirPos[2],
  ];
  const fOblique = computeCameraEarthTileFocus(nadirPos, obliqueDir, 54, 10);
  assert.ok(fOblique.latDeg < 48 && fOblique.lonDeg > 11, `Expected focus near northern Italy, got ${JSON.stringify(fOblique)}`);

  // Looking sideways/away from Earth falls back cleanly to camera nadir
  const awayDir: [number, number, number] = [nadirPos[0], nadirPos[1], nadirPos[2]];
  const fAway = computeCameraEarthTileFocus(nadirPos, awayDir, 0, 0);
  assert.ok(Math.abs(fAway.latDeg - 54) < 0.01 && Math.abs(fAway.lonDeg - 10) < 0.01);

  // 4. Seamlessly wider horizon carpet (z=4..9), VIIRS Black Marble night tiles & 8K Desktop cap
  const tileSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/scene/earthTileLayer.ts'), 'utf8');
  assert.ok(tileSrc.includes('selectVisibleTileKeys(subLatDeg, subLonDeg, 4, outerHalfSpan)'));
  assert.ok(tileSrc.includes('z: 6, halfSpan: 2') && tileSrc.includes('z: 8, halfSpan: 2'));
  assert.ok(tileSrc.includes('GIBS_BLACK_MARBLE_URL') && tileSrc.includes('VIIRS_Black_Marble'));

  const earthShaderSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/shaders/earthShader.ts'), 'utf8');
  const tileShaderSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/shaders/earthTileShader.ts'), 'utf8');
  assert.ok(earthShaderSrc.includes('nightCityMask') && earthShaderSrc.includes('smoothstep'));
  assert.ok(tileShaderSrc.includes('uHasTileNight') && tileShaderSrc.includes('uTileNightMap'));

  const solarSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/scene/solarSystemScene.ts'), 'utf8');
  assert.ok(solarSrc.includes('this.use8kEarth') && solarSrc.includes('/textures/earth_day_8192.jpg'));
  assert.ok(solarSrc.includes('/textures/earth_night_8192.jpg') && solarSrc.includes('computeCameraEarthTileFocus'));
});

test('Sol beacon stays a crisp star near Solar System, fades gently far out, and scroll zoom-out glides smoothly', () => {
  // 1. Local solar neighborhood (1.8 .. 350 Lj): zero yellow highlight halo or pulse ring
  for (const d of [1.8, 42, 200, 350]) {
    const v = computeSolBeaconVisuals(d, 1);
    assert.equal(v.visible, true);
    assert.equal(v.highlightFade, 0, `Expected no yellow highlight at ${d} Lj`);
    assert.equal(v.ringVisible, false, `Expected pulse ring hidden at ${d} Lj`);
    assert.equal(v.ringMaxOpacity, 0);
    assert.ok(v.spriteScale <= 2.2, `Expected pinpoint star scale <= 2.2 at ${d} Lj, got ${v.spriteScale}`);
  }

  // 2. Deep Milky Way distances (3,000 & 25,000 Lj): subtle, tasteful Sol landmark (~2.4 deg max, thin low-alpha ring)
  for (const d of [3_000, 25_000]) {
    const v = computeSolBeaconVisuals(d, 1);
    assert.equal(v.visible, true);
    assert.ok(v.highlightFade > 0.85, `Expected landmark visible at ${d} Lj`);
    assert.equal(v.ringVisible, true);
    assert.ok(v.ringMaxOpacity <= 0.25);
    assert.ok(v.glowOpacity <= 0.6);
    assert.ok(v.spriteScale / d <= 0.05, `Sol landmark angular size too large at ${d} Lj`);
  }

  // 3. Far extragalactic (> 700,000 Lj): hidden cleanly
  const far = computeSolBeaconVisuals(750_000, 1);
  assert.equal(far.visible, false);

  // 4. CameraController protects zoom coast into Interstellar, ramps zoomSpeed, and auto-releases focused planets
  const ctrlSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/controls/cameraController.ts'), 'utf8');
  assert.ok(ctrlSrc.includes('keepInterstellarZoomCoast') && ctrlSrc.includes('this.camera.position.length() < 28'));
  assert.ok(ctrlSrc.includes('releaseDist = Math.max(260, this.scaleSystem.getOuterRadius() * 3.1)'));
  assert.ok(ctrlSrc.includes('this.controls.zoomSpeed = 1.25 + 0.35 * midT + 0.25 * macroT'));
  assert.ok(ctrlSrc.includes('this.controls.zoomSpeed = THREE.MathUtils.lerp(1.05, 1.5, solarOutT)'));
});

test('Gelting Drone-Zoom: vertical hover phases, satellite prewarm, handoff & touchdown wiring', () => {
  // 1. Low hover (12 m): full 1:1 ground scene over standing spot, zero veil, zero nadir override
  const low = computeGeltingDronePhase(GELTING_DRONE_START_ALT_M);
  assert.equal(low.inGroundScene, true);
  assert.equal(low.groundMix, 1);
  assert.equal(low.needSolarUpdate, false);
  assert.equal(low.handoffVeilOpacity, 0);
  assert.equal(low.centerPull, 0);
  assert.equal(low.nadirBlend, 0);

  // 2. Prewarm climb (150 m >= GELTING_DRONE_PREWARM_M): keeps ground scene while streaming orbital tiles early
  const pre = computeGeltingDronePhase(GELTING_DRONE_PREWARM_M + 40);
  assert.equal(pre.inGroundScene, true);
  assert.equal(pre.needSolarUpdate, true);
  assert.equal(pre.handoffVeilOpacity, 0);

  // 3. Seamless handoff peak (460 m = GELTING_DRONE_HANDOFF_M): transitions to satellite map & globe
  const handoff = computeGeltingDronePhase(GELTING_DRONE_HANDOFF_M);
  assert.equal(handoff.inGroundScene, false);
  assert.equal(handoff.groundMix, 0);
  assert.equal(handoff.needSolarUpdate, true);
  assert.ok(Math.abs(handoff.handoffVeilOpacity - 0.34) < 0.01);
  assert.ok(handoff.mapClarity > 0.75);

  // 4. High aerial map (50 km) & outer globe view (12,000 km)
  const aerial = computeGeltingDronePhase(50_000);
  assert.equal(aerial.inGroundScene, false);
  assert.equal(aerial.handoffVeilOpacity, 0);
  assert.equal(aerial.nadirBlend, 1);
  assert.ok(aerial.mapClarity > 0.75 && Math.abs(aerial.altKm - 50) < 0.01);

  const space = computeGeltingDronePhase(12_000_000);
  assert.equal(space.inGroundScene, false);
  assert.equal(space.mapClarity, 0);
  assert.equal(space.altKm, 12_000);

  // 5. Key F, Alt/Shift+Scroll trigger, HUD button & high-alt solarScene update wiring
  const ctrlSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/controls/cameraController.ts'), 'utf8');
  assert.ok(ctrlSrc.includes('e.altKey || e.shiftKey') && ctrlSrc.includes('enterGeltingDroneMode'));
  assert.ok(ctrlSrc.includes('GELTING_DRONE_TOUCHDOWN_M') && ctrlSrc.includes('exitGeltingDroneToWalk'));

  const mainSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/main.ts'), 'utf8');
  assert.ok(mainSrc.includes("e.code === 'KeyF'") && mainSrc.includes('toggleGeltingDroneMode'));
  assert.ok(mainSrc.includes('!cameraCtrl.isGeltingDroneHighAlt()'));

  const hudSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/ui/hud.ts'), 'utf8');
  const htmlSrc = fs.readFileSync(path.resolve(process.cwd(), 'index.html'), 'utf8');
  assert.ok(htmlSrc.includes('id="dikeDroneBtn"') && hudSrc.includes('onToggleDikeDrone'));
  assert.ok(hudSrc.includes('Drohnen-Zoom · Höhe'));
  assert.ok(GELTING_DRONE_TOUCHDOWN_M < GELTING_DRONE_START_ALT_M);

  // 6. Calm, deltaY-normalized & altitude-progressive Drone-Zoom scroll curve
  const microTick = computeDroneWheelNextAltM(12, 5, 0);
  assert.ok(microTick > 12 && microTick < 12.06, `Trackpad micro-tick jumped too fast: ${microTick}`);
  const lowStep = computeDroneWheelNextAltM(12, 100, 0) / 12;
  const highStep = computeDroneWheelNextAltM(100_000, 100, 0) / 100_000;
  assert.ok(lowStep > 1.05 && lowStep < 1.09, `Low hover 100px step unexpected: ${lowStep}`);
  assert.ok(highStep > lowStep * 1.15 && highStep < 1.35, `High alt step unexpected: ${highStep}`);
  const downStep = computeDroneWheelNextAltM(12, -100, 0);
  assert.ok(downStep < 12 && downStep >= 1.67);
  assert.equal(computeDroneWheelNextAltM(1.7, -500, 0), 1.67);
  assert.ok(computeDroneWheelNextAltM(18_000_000, 500, 0) <= 18_000_000);

  // 7. WASD directional drone flight speed scaling, radial bounds & touchdown clamping
  const lowSpd = computeDroneFlySpeedMps(12, false);
  const highSpd = computeDroneFlySpeedMps(150, false);
  const sprintSpd = computeDroneFlySpeedMps(12, true);
  assert.ok(lowSpd > 8 && lowSpd < 10, `Low drone speed unexpected: ${lowSpd}`);
  assert.ok(highSpd > 38 && highSpd < 46, `High drone speed unexpected: ${highSpd}`);
  assert.ok(Math.abs(sprintSpd / lowSpd - 2.2) < 1e-6);
  assert.ok(computeDroneFlySpeedMps(10_000, true) <= 140 * 2.2 + 1e-6);
  const inside = clampDroneHorizontalM(120, -240);
  assert.deepEqual(inside, { x: 120, z: -240 });
  const outside = clampDroneHorizontalM(1200, 900);
  assert.ok(Math.abs(Math.hypot(outside.x, outside.z) - DRONE_MAX_FLY_RADIUS_M) < 1e-6);
  assert.ok(ctrlSrc.includes('computeDroneFlySpeedMps') && ctrlSrc.includes('clampDroneHorizontalM'));
  assert.ok(hudSrc.includes('WASD/Pfeile = Fliegen'));
});

test('Irhoud replicas can be picked in a rotated ENU scene and returned by the holding controller only', () => {
  const finds = new IrhoudFinds(42);
  finds.group.rotation.set(.3, 1.7, -.77);
  const source = new THREE.Group();
  for (const [index, anchor] of finds.group.children.entries()) {
    const model = anchor.children[0];
    const target = anchor.getWorldPosition(new THREE.Vector3());
    const origin = finds.group.localToWorld(new THREE.Vector3(-.75, 43.5, 0));
    const ray = new THREE.Ray(origin, target.clone().sub(origin).normalize());
    assert.equal(finds.pick(ray), index);
    assert.equal(finds.pick(ray.clone().recast(-10)), -1);
    finds.take(index, source, false);
    assert.equal(anchor.children.length, 0);
    finds.rotate(45, -70);
    finds.release(new THREE.Group());
    assert.equal(finds.selection, index);
    finds.release(source);
    assert.equal(source.children.length, 0);
    assert.equal(model.parent, anchor);
    assert.ok(model.getWorldPosition(new THREE.Vector3()).distanceTo(target) < 1e-9);
    assert.ok(model.quaternion.angleTo(new THREE.Quaternion()) < 1e-9);
  }
});

test('Savanna herds move with the terrain, retaining valid instance data across quality changes', () => {
  const scene = new THREE.Group();
  const update = createSavanna(scene, sampleIrhoudHeightM);
  const herd = scene.children[0] as THREE.InstancedMesh;
  update(0, sampleIrhoudHeightM, true);
  const liteCount = herd.count;
  const start = new THREE.Matrix4(), moved = new THREE.Matrix4();
  herd.getMatrixAt(0, start);
  update(4, sampleIrhoudHeightM, false);
  herd.getMatrixAt(0, moved);
  assert.notEqual(start.elements[14], moved.elements[14]);
  assert.ok(herd.count > liteCount && herd.count <= herd.instanceMatrix.count);
  update(4, (x, z) => sampleIrhoudHeightM(x, z) - 8, true);
  herd.getMatrixAt(0, start);
  assert.ok(Math.abs(moved.elements[13] - start.elements[13] - 8) < .0001);
  assert.ok(herd.instanceMatrix.array.every(Number.isFinite));
  const faunaNames = scene.children.map((c) => c.name);
  assert.ok(faunaNames.includes('IrhoudPleistoceneFauna'), 'Missing Pleistocene megafauna InstancedMesh');
  assert.ok(faunaNames.includes('IrhoudVultureKettle'), 'Missing vulture kettle InstancedMesh');
  const mega = scene.children.find((c) => c.name === 'IrhoudPleistoceneFauna') as THREE.InstancedMesh;
  assert.ok(mega.count > 100 && mega.instanceMatrix.array.every(Number.isFinite));

  // Verify exact forward heading alignment across 8 compass directions (local +X -> (vx, 0, vz))
  for (let i = 0; i < 8; i++) {
    const theta = (i / 8) * Math.PI * 2;
    const vx = Math.cos(theta) * 3.2;
    const vz = Math.sin(theta) * 3.2;
    const yaw = savannaHeading(vx, vz);
    const fwd = new THREE.Vector3(1, 0, 0).applyAxisAngle(new THREE.Vector3(0, 1, 0), yaw);
    const target = new THREE.Vector3(vx, 0, vz).normalize();
    assert.ok(fwd.distanceTo(target) < 1e-6, `Heading mismatch for angle ${theta}: fwd=${fwd.toArray()} target=${target.toArray()}`);
  }
  const landmarkSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/scene/earthLandmarkScene.ts'), 'utf8');
  assert.ok(landmarkSrc.includes('streamE') && landmarkSrc.includes('waterMask'), 'Missing Pleistocene savanna stream/watering hole shader');
});

test('Earth lift keeps a local view at takeoff, dissolves continuously and ends north-up', () => {
  const eye = new THREE.Vector3(), rotation = new THREE.Quaternion();
  const from = new THREE.Quaternion().setFromEuler(new THREE.Euler(-.25, 1.54, 0, 'YXZ'));
  for (const start of [new THREE.Vector3(12.2, 42, 0), new THREE.Vector3(-5, -.3, 6)]) {
    let previous = from.clone(), prevMix = 1, lastY = -Infinity;
    for (let i = 0; i <= 1080; i++) {
      const mix = earthLiftPose(i / 1080, start, 1.67, 1750, from, eye, rotation);
      if (!i) {
        assert.ok(eye.distanceTo(start.clone().add(new THREE.Vector3(0, 1.67, 0))) < 1e-10);
        assert.ok(rotation.angleTo(from) < 1e-7);
      }
      assert.ok(eye.y > lastY && mix <= prevMix && prevMix - mix < .02);
      assert.ok(previous.angleTo(rotation) < THREE.MathUtils.degToRad(.35));
      previous.copy(rotation);
      prevMix = mix;
      lastY = eye.y;
    }
    assert.ok(eye.distanceTo(new THREE.Vector3(0, 1_750_000, 0)) < 1e-6);
    assert.ok(new THREE.Vector3(0, 0, -1).applyQuaternion(rotation).y < -.999999);
    assert.ok(new THREE.Vector3(0, 1, 0).applyQuaternion(rotation).z < -.999999);
  }
});

test('DUSTUPS map descent reaches the same 175 m eye as the local glide', () => {
  const enu = computeLocalEnuFrame(30.817, -105.0899, new THREE.Quaternion());
  const eye = new THREE.Vector3(), ground = sampleDustupsHeightM(0, 0);
  const bodyR = .32;
  computeLandmarkPhase2CameraPose({
    p2: 1, bodyR, enu, targetEastM: 0, groundY0M: ground,
    approachFromEastUnit: -Math.sin(Math.PI / 10), approachFromNorthUnit: -Math.cos(Math.PI / 10),
  }, eye, new THREE.Vector3(), new THREE.Vector3());
  const local = landmarkApproachEyeMeters(eye, enu.up, bodyR, new THREE.Vector3());
  assert.ok(Math.abs(local.dot(enu.up) - (ground + 175)) < 1e-6);
  assert.ok(Math.abs(local.clone().projectOnPlane(enu.up).length() - 460) < 1e-6);
});

test('DUSTUPS approach frames the complete CAD footprint at the overview and fades before touchdown', () => {
  const area = dustupsBoundary.reduce((total, ring) => total + Math.abs(ring.reduce((sum, p, i) => {
    const q = ring[(i + 1) % ring.length];
    return sum + (p.x * q.z - p.z * q.x) / 2;
  }, 0)), 0);
  // The mapped area (UTM 13N) differs from the nominal 320 acres.
  assert.ok(Math.abs(area - 1_328_378) < 4000);
  const earth = new THREE.Quaternion().setFromEuler(new THREE.Euler(.4, -.88, .02));
  const enu = computeLocalEnuFrame(DUSTUPS_TEXAS_LOCATION.latDeg, DUSTUPS_TEXAS_LOCATION.lonDeg, earth);
  const cam = new THREE.PerspectiveCamera(50, 4 / 3);
  const look = new THREE.Vector3();
  const project = (p2: number) => {
    computeLandmarkPhase2CameraPose({
      p2, bodyR: 6.371, targetEastM: 0, groundY0M: sampleDustupsHeightM(0, 0),
      approachFromEastUnit: -Math.sin(Math.PI / 10), approachFromNorthUnit: -Math.cos(Math.PI / 10), enu,
    }, cam.position, look, cam.up);
    cam.lookAt(look.add(cam.position));
    return projectDustupsBoundary(cam, earth, 6.371);
  };
  assert.equal(project(0), null);
  const overview = project(.65);
  assert.ok(overview && overview.alpha === 1);
  assert.equal(overview.path.match(/Z/g)?.length, 2, 'do not fill in the road');
  const pixels = overview.path.split(/[MLZ ]/).filter(Boolean).map(Number);
  assert.ok(pixels.every(v => v > 0 && v < 1000));
  assert.equal(project(1), null);
});

test('Delivered north-up terrain grids place the observer at the terraces and high above the Moroccan plain', () => {
  for (const [site, location] of [['irhoud', JEBEL_IRHOUD_LOCATION], ['dustups', DUSTUPS_TEXAS_LOCATION]] as const) {
    const bytes = fs.readFileSync(path.resolve('public/textures', `${site}.dem`));
    const dem = new Uint16Array(bytes.buffer, bytes.byteOffset, bytes.byteLength / 2);
    assert.equal(dem.length, 512 * 512);
    const center = reliefHeight(dem, 0, 0);
    assert.ok(Math.abs(center - location.elevationM) < 3);
    if (site === 'irhoud') assert.ok(center - reliefHeight(dem, 1200, 0) > 220);
    else assert.ok(reliefHeight(dem, 6000, 0) > center + 140);
  }
});

test('DUSTUPS Ranch (West Texas) & Jebel Irhoud (Morocco): coordinates, local solar presets, terrain & wiring', () => {
  // 1. Real regional coordinates
  assert.ok(DUSTUPS_TEXAS_LOCATION.latDeg > 30 && DUSTUPS_TEXAS_LOCATION.latDeg < 31.5);
  assert.ok(DUSTUPS_TEXAS_LOCATION.lonDeg > -106 && DUSTUPS_TEXAS_LOCATION.lonDeg < -104);
  assert.ok(Math.abs(JEBEL_IRHOUD_LOCATION.latDeg - 31.87972) < 0.002);
  assert.ok(Math.abs(JEBEL_IRHOUD_LOCATION.lonDeg + 8.87055) < 0.002);

  // 2. Longitude-aware day, golden-hour sunset & night presets yield physically right Sun altitudes
  const ref = new Date('2026-12-20T12:00:00Z');
  for (const loc of [DUSTUPS_TEXAS_LOCATION, JEBEL_IRHOUD_LOCATION]) {
    const dayAlt = computeSunAltitudeDeg(computeSiteDayDate(ref, loc), loc.latDeg, loc.lonDeg);
    const sunsetAlt = computeSunAltitudeDeg(computeSiteSunsetDate(ref, loc), loc.latDeg, loc.lonDeg);
    const nightAlt = computeSunAltitudeDeg(computeSiteNightDate(ref, loc), loc.latDeg, loc.lonDeg);
    assert.ok(dayAlt > 20, `${loc.name} day sun too low: ${dayAlt}`);
    assert.ok(sunsetAlt > 1 && sunsetAlt < 12, `${loc.name} sunset alt unexpected: ${sunsetAlt}`);
    assert.ok(nightAlt < -12, `${loc.name} night sun too high: ${nightAlt}`);
  }

  // 3. DUSTUPS terrain: carved arroyo depression lower than bank & walk radius clamped to 185 m (NW plateau reachable)
  const arroyoE = dustupsArroyoCenterEastM(-20);
  assert.ok(sampleDustupsHeightM(arroyoE, -20) < sampleDustupsHeightM(arroyoE + 14, -20) - 1.0);
  const cDust = clampDustupsWalk(240, 0);
  assert.ok(Math.hypot(cDust.eastM, cDust.southM) <= 185.01);
  const cPlateau = clampDustupsWalk(-40, -108);
  assert.equal(cPlateau.eastM, -40);
  assert.equal(cPlateau.southM, -108);

  // 4. Walkable terrace and low plain in the procedural fallback before the DEM arrives.
  const terraceY = sampleIrhoudHeightM(0, 0);
  const plainY = sampleIrhoudHeightM(200, 0);
  const farPlainY = sampleIrhoudHeightM(1200, 0);
  assert.ok(terraceY > 38 && plainY < 6 && terraceY - plainY > 34, `Unexpected Irhoud relief: terrace=${terraceY}, plain=${plainY}`);
  assert.ok(farPlainY < 6, `Unexpected far Irhoud savanna height: ${farPlainY}`);
  const cIrh = clampIrhoudWalk(80, 90);
  assert.ok(cIrh.eastM <= 26.5 && cIrh.eastM > 20 && Math.abs(cIrh.southM) <= 26);

  const landmarkSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/scene/earthLandmarkScene.ts'), 'utf8');
  const irhoudStart = landmarkSrc.indexOf('private buildIrhoudLandscape()');
  const irhoudEnd = landmarkSrc.indexOf('public getStarDimFactor()', irhoudStart);
  assert.ok(irhoudStart !== -1 && irhoudEnd > irhoudStart);
  const irhoudSection = landmarkSrc.slice(irhoudStart, irhoudEnd);
  assert.ok(!irhoudSection.includes('createMountainRing'), 'Jebel Irhoud savanna horizon should not render a mountain ring');

  // 5. Full wiring across cameraController, HUD, main & index.html
  const ctrlSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/controls/cameraController.ts'), 'utf8');
  assert.ok(ctrlSrc.includes('landOnEarthSite') && ctrlSrc.includes('launchFromEarthSiteToOrbit'));
  assert.ok(ctrlSrc.includes('isEarthGroundSite'));

  const htmlSrc = fs.readFileSync(path.resolve(process.cwd(), 'index.html'), 'utf8');
  assert.ok(htmlSrc.includes('id="dustupsLandBtn"') && htmlSrc.includes('id="irhoudLandBtn"'));
  assert.ok(htmlSrc.includes('id="earthSitePanel"') && htmlSrc.includes('id="earthSiteDroneBtn"'));

  const mainSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/main.ts'), 'utf8');
  assert.ok(mainSrc.includes("new EarthLandmarkScene('dustups')") && mainSrc.includes("new EarthLandmarkScene('irhoud')"));
});

test('Earth landings pause at crisp aerial overview (~9.5 km) and fly point-to-point around Earth between sites', () => {
  // 1. Aerial overview hover pause curves (Gelting hoverP=0.51 with bias 0.28, Landmark hoverP=0.57 with bias 0)
  for (const [hoverP, bias, topKm, botKm] of [
    [0.51, 0.28, 520, 0.185],
    [0.57, 0, 580, 0.45],
  ] as const) {
    const start = computeEarthDescentWithOverviewPause(0, hoverP, bias);
    const early = computeEarthDescentWithOverviewPause(0.02, hoverP, bias);
    const end = computeEarthDescentWithOverviewPause(1, hoverP, bias);
    assert.equal(start.progress, 0);
    assert.ok(early.progress < 0.005, `Expected slow C2 start, got ${early.progress}`);
    assert.equal(end.progress, 1);

    let prev = -1;
    for (let i = 0; i <= 100; i++) {
      const r = computeEarthDescentWithOverviewPause(i / 100, hoverP, bias);
      assert.ok(r.progress >= prev - 1e-9, `Descent progress must stay monotonic at u=${i / 100}`);
      prev = r.progress;
    }

    const hoverStart = computeEarthDescentWithOverviewPause(0.44, hoverP, bias);
    const hoverMid = computeEarthDescentWithOverviewPause(0.56, hoverP, bias);
    const hoverEnd = computeEarthDescentWithOverviewPause(0.68, hoverP, bias);
    assert.ok(hoverMid.hoverMix > 0.9, `Expected strong hoverMix at midpoint, got ${hoverMid.hoverMix}`);
    assert.ok(hoverEnd.progress - hoverStart.progress <= 0.025, 'Hover span should stay calm and tight');
    const altHoverKm = lerpLogRadius(topKm, botKm, hoverMid.progress);
    assert.ok(
      altHoverKm >= 7.5 && altHoverKm <= 11.8,
      `Expected crisp ~9.5 km aerial overview altitude (inside z=15 <= 12 km), got ${altHoverKm.toFixed(2)} km`
    );
  }

  // 2. Orbital arc around Earth between sites stays clear & matches endpoints exactly
  assert.equal(computeEarthOrbitalArcAltKm(1200, 580, 1.36, 0), 1200);
  assert.equal(computeEarthOrbitalArcAltKm(1200, 580, 1.36, 1), 580);
  const geltingToTexasMid = computeEarthOrbitalArcAltKm(1200, 580, (78 * Math.PI) / 180, 0.5);
  assert.ok(geltingToTexasMid > 1500, `Expected high cross-globe arch, got ${geltingToTexasMid}`);
  const antipodalMid = computeEarthOrbitalArcAltKm(1200, 580, Math.PI, 0.5);
  assert.ok(antipodalMid > 2800, `Expected tall antipodal arch, got ${antipodalMid}`);
  const nearbyMid = computeEarthOrbitalArcAltKm(500, 580, 0.05, 0.5);
  assert.ok(Math.abs(nearbyMid - lerpLogRadius(500, 580, 0.5)) < 1e-6, 'Nearby approach should stay direct');

  // 3. Static wiring checks
  const ctrlSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/controls/cameraController.ts'), 'utf8');
  assert.ok(ctrlSrc.includes('preparePointToPointEarthLanding'));
  assert.ok(ctrlSrc.includes('computeEarthDescentWithOverviewPause'));
  assert.ok(ctrlSrc.includes('computeEarthOrbitalArcAltKm'));
  assert.ok(ctrlSrc.includes('hopAltKm'));

  const tileSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/scene/earthTileLayer.ts'), 'utf8');
  assert.ok(tileSrc.includes('{ z: 15, span: 2 }'));
  assert.ok(tileSrc.includes('detailLevels.push({ z: 15, halfSpan: 2, spanScale: 1.45 });'));
});

test('Smooth orbital arc orientation, hover precompilation & overland landmark dissolve work cleanly', () => {
  // 1. De Casteljau SO(3) orbital arc orientation: exact endpoints, smooth motion across 150° and 180° arcs
  for (const sepDeg of [150, 180]) {
    const sepRad = (sepDeg * Math.PI) / 180;
    const fromDir = new THREE.Vector3(0, 0.25, 1).normalize();
    const endDir = fromDir.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), sepRad).normalize();
    const fromPos = fromDir.clone().multiplyScalar(1.2);
    const endPos = endDir.clone().multiplyScalar(1.1);
    const midPos = slerpUnitVectors(fromDir, endDir, 0.5).multiplyScalar(1.55);
    const qFrom = computeLookAtQuaternion(fromPos, new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, 1, 0));
    const qEnd = computeLookAtQuaternion(endPos, new THREE.Vector3(0, 0, 0), new THREE.Vector3(0.2, 1, -0.1).normalize());

    const q0 = computeOrbitalArcOrientation(qFrom, qEnd, fromPos, midPos, 0);
    const q1 = computeOrbitalArcOrientation(qFrom, qEnd, endPos, midPos, 1);
    assert.ok(q0.angleTo(qFrom) < 1e-6, `Start quat drift at sep=${sepDeg}°: ${q0.angleTo(qFrom)}`);
    assert.ok(q1.angleTo(qEnd) < 1e-6, `End quat drift at sep=${sepDeg}°: ${q1.angleTo(qEnd)}`);

    let prev = q0.clone();
    let maxStep = 0;
    for (let i = 1; i <= 40; i++) {
      const p = i / 40;
      const curPos = slerpUnitVectors(fromDir, endDir, p).multiplyScalar(1.3);
      const q = computeOrbitalArcOrientation(qFrom, qEnd, curPos, midPos, p);
      maxStep = Math.max(maxStep, prev.angleTo(q));
      prev = q;
    }
    assert.ok(maxStep < 0.28, `Unexpected orientation whip at sep=${sepDeg}°: maxStep=${maxStep}`);
  }

  // 2. Landmark overland Phase 2 pose + sub-pixel registration + Jebel Irhoud SSE terrain clearance
  const earthQuat = new THREE.Quaternion().setFromEuler(new THREE.Euler(0.25, -0.8, 0.1, 'YXZ'));
  const enu = computeLocalEnuFrame(JEBEL_IRHOUD_LOCATION.latDeg, JEBEL_IRHOUD_LOCATION.lonDeg, earthQuat);
  const bodyR = 6.371;
  const targetEastM = 12.2;
  const groundY0M = sampleIrhoudHeightM(targetEastM, 0);
  const aE = 0.42;
  const aN = -0.9075;
  const targetLocal = new THREE.Vector3(targetEastM, groundY0M, 0);
  const targetWorldOnSphere = enu.up
    .clone()
    .multiplyScalar(bodyR + (groundY0M / 6_371_000) * bodyR)
    .addScaledVector(enu.east, (targetEastM / 6_371_000) * bodyR);

  let lastMix = 0;
  let blended = 0;
  for (let i = 0; i <= 80; i++) {
    const p2 = i / 80;
    const eye = new THREE.Vector3();
    const look = new THREE.Vector3();
    const up = new THREE.Vector3();
    const pose = computeLandmarkPhase2CameraPose(
      {
        p2,
        bodyR,
        targetEastM,
        groundY0M,
        approachFromEastUnit: aE,
        approachFromNorthUnit: aN,
        enu,
      },
      eye,
      look,
      up
    );
    assert.ok(pose.landscapeMix >= lastMix - 1e-6);
    if (pose.landscapeMix > 0 && pose.landscapeMix < 1) {
      blended++;
      const eyeM = landmarkApproachEyeMeters(eye, enu.up, bodyR, new THREE.Vector3());
      const rayOrb = targetWorldOnSphere.clone().sub(eye).normalize();
      const targetEnuWorld = enu.east
        .clone()
        .multiplyScalar(targetLocal.x)
        .addScaledVector(enu.up, targetLocal.y);
      const rayLoc = targetEnuWorld.clone().sub(eyeM).normalize();
      assert.ok(rayOrb.distanceTo(rayLoc) < 1e-6, 'Orbital & 1:1 landmark rays must stay registered');
    }
    lastMix = pose.landscapeMix;
  }
  assert.ok(blended >= 5 && lastMix === 1);

  // Jebel Irhoud Phase 3 SSE glide path stays strictly above terrain
  for (let i = 0; i <= 40; i++) {
    const v = i / 40;
    const curE = THREE.MathUtils.lerp(targetEastM + aE * 460, targetEastM, v);
    const curS = THREE.MathUtils.lerp(-aN * 460, 0, v);
    const surfY = sampleIrhoudHeightM(curE, curS);
    const eyeAltM = Math.max(surfY + 1.67, groundY0M + lerpLogRadius(175, 1.67, v));
    assert.ok(eyeAltM >= surfY + 1.66, `SSE glide clipped terrain at v=${v}`);
  }

  // 3. Static wiring checks for hover precompile & live dissolve
  const mainSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/main.ts'), 'utf8');
  assert.ok(mainSrc.includes('earthOverviewHoverMix'));
  assert.ok(mainSrc.includes('precompiledGroundSites'));
  assert.ok(mainSrc.includes('renderer.compileAsync('));
  assert.ok(mainSrc.includes('landmarkApproachEyeMeters'));
});

test('Blender-crafted Umbrella Acacia GLB exists, is compact glTF binary, and is wired into Jebel Irhoud', () => {
  const glbPath = path.resolve(process.cwd(), 'public/models/acacia_umbrella.glb');
  assert.ok(fs.existsSync(glbPath), 'Missing public/models/acacia_umbrella.glb');
  const buf = fs.readFileSync(glbPath);
  assert.ok(buf.byteLength > 20_000 && buf.byteLength < 2_000_000, `Unexpected GLB size: ${buf.byteLength} bytes`);
  assert.equal(buf.subarray(0, 4).toString('ascii'), 'glTF', 'GLB header magic must be glTF');
  const glbText = buf.toString('latin1');
  for (const variant of ['AcaciaV0', 'AcaciaV1', 'AcaciaV2']) {
    assert.ok(glbText.includes(variant), `Missing variant ${variant} in acacia_umbrella.glb`);
  }

  const src = fs.readFileSync(path.resolve(process.cwd(), 'src/scene/earthLandmarkScene.ts'), 'utf8');
  assert.ok(src.includes("loadNormalizedGlb('/models/acacia_umbrella.glb'"), 'earthLandmarkScene must load acacia GLB');
  assert.ok(src.includes('AcaciaV${vi}_TrunkInst') && src.includes('AcaciaV${vi}_FoliageInst'), 'earthLandmarkScene must instance all 3 acacia variants');
  assert.ok(src.includes('new THREE.InstancedMesh(tGeo'), 'earthLandmarkScene must use GPU InstancedMesh for acacias');
});

test('Jebel Irhoud finds (Zenodo CC-BY-4.0 + Blender) and native Moroccan flora GLBs are compact and wired', () => {
  const findsPath = path.resolve(process.cwd(), 'public/models/irhoud_finds.glb');
  assert.ok(fs.existsSync(findsPath), 'Missing public/models/irhoud_finds.glb');
  const findsBuf = fs.readFileSync(findsPath);
  assert.ok(findsBuf.byteLength > 50_000 && findsBuf.byteLength < 2_200_000, `Unexpected finds GLB size: ${findsBuf.byteLength}`);
  assert.equal(findsBuf.subarray(0, 4).toString('ascii'), 'glTF');
  const findsText = findsBuf.toString('latin1');
  for (const name of ['Find0_Irhoud10', 'Find1_Irhoud11', 'Find2_Irhoud13', 'Find3_Levallois']) {
    assert.ok(findsText.includes(name), `Missing ${name} in irhoud_finds.glb`);
  }

  const floraPath = path.resolve(process.cwd(), 'public/models/irhoud_flora.glb');
  assert.ok(fs.existsSync(floraPath), 'Missing public/models/irhoud_flora.glb');
  const floraBuf = fs.readFileSync(floraPath);
  assert.ok(floraBuf.byteLength > 20_000 && floraBuf.byteLength < 1_500_000, `Unexpected flora GLB size: ${floraBuf.byteLength}`);
  assert.equal(floraBuf.subarray(0, 4).toString('ascii'), 'glTF');
  const floraText = floraBuf.toString('latin1');
  for (const name of ['Flora_Chamaerops', 'Flora_Ziziphus', 'Flora_Stipa']) {
    assert.ok(floraText.includes(name), `Missing ${name} in irhoud_flora.glb`);
  }

  const findsSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/scene/irhoudFinds.ts'), 'utf8');
  assert.ok(findsSrc.includes("loadNormalizedGlb('/models/irhoud_finds.glb'"));
  const landmarkSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/scene/earthLandmarkScene.ts'), 'utf8');
  assert.ok(landmarkSrc.includes("loadNormalizedGlb('/models/irhoud_flora.glb'"));

  const wlPath = path.resolve(process.cwd(), 'public/models/irhoud_wildlife.glb');
  assert.ok(fs.existsSync(wlPath), 'Missing public/models/irhoud_wildlife.glb');
  const wlBuf = fs.readFileSync(wlPath);
  assert.ok(wlBuf.byteLength > 20_000 && wlBuf.byteLength < 600_000, `Unexpected irhoud_wildlife GLB size: ${wlBuf.byteLength}`);
  assert.equal(wlBuf.subarray(0, 4).toString('ascii'), 'glTF');
  const wlText = wlBuf.toString('latin1');
  for (const name of ['Animal_Gazelle', 'Animal_Zebra', 'Animal_Wildebeest', 'Animal_Ostrich', 'Animal_Hyena', 'Animal_Lion', 'Animal_Vulture']) {
    assert.ok(wlText.includes(name), `Missing ${name} in irhoud_wildlife.glb`);
  }
  const savannaSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/scene/irhoudSavanna.ts'), 'utf8');
  assert.ok(savannaSrc.includes("loadRawGlbTemplate('/models/irhoud_wildlife.glb'"));
});

test('DUSTUPS Eagle Mountains rocks & Chihuahuan Desert flora GLBs are compact and wired', () => {
  const rocksPath = path.resolve(process.cwd(), 'public/models/dustups_rocks.glb');
  assert.ok(fs.existsSync(rocksPath), 'Missing public/models/dustups_rocks.glb');
  const rocksBuf = fs.readFileSync(rocksPath);
  assert.ok(rocksBuf.byteLength > 20_000 && rocksBuf.byteLength < 1_300_000, `Unexpected dustups_rocks GLB size: ${rocksBuf.byteLength}`);
  assert.equal(rocksBuf.subarray(0, 4).toString('ascii'), 'glTF');
  const rocksText = rocksBuf.toString('latin1');
  for (const name of ['Rock_Slab', 'Rock_Rhyolite', 'Rock_Caliche']) {
    assert.ok(rocksText.includes(name), `Missing ${name} in dustups_rocks.glb`);
  }

  const floraPath = path.resolve(process.cwd(), 'public/models/dustups_flora.glb');
  assert.ok(fs.existsSync(floraPath), 'Missing public/models/dustups_flora.glb');
  const floraBuf = fs.readFileSync(floraPath);
  assert.ok(floraBuf.byteLength > 20_000 && floraBuf.byteLength < 1_600_000, `Unexpected dustups_flora GLB size: ${floraBuf.byteLength}`);
  assert.equal(floraBuf.subarray(0, 4).toString('ascii'), 'glTF');
  const floraText = floraBuf.toString('latin1');
  for (const name of ['Dust_Creosote', 'Dust_Yucca', 'Dust_Agave', 'Dust_Opuntia', 'Dust_Ocotillo', 'Dust_Mesquite']) {
    assert.ok(floraText.includes(name), `Missing ${name} in dustups_flora.glb`);
  }

  const campPath = path.resolve(process.cwd(), 'public/models/dustups_camp.glb');
  assert.ok(fs.existsSync(campPath), 'Missing public/models/dustups_camp.glb');
  const campBuf = fs.readFileSync(campPath);
  assert.ok(campBuf.byteLength > 20_000 && campBuf.byteLength < 600_000, `Unexpected dustups_camp GLB size: ${campBuf.byteLength}`);
  assert.equal(campBuf.subarray(0, 4).toString('ascii'), 'glTF');

  const src = fs.readFileSync(path.resolve(process.cwd(), 'src/scene/earthLandmarkScene.ts'), 'utf8');
  assert.ok(src.includes("loadNormalizedGlb('/models/dustups_rocks.glb'"));
  assert.ok(src.includes("loadNormalizedGlb('/models/dustups_flora.glb'"));
  assert.ok(src.includes("loadRawGlbTemplate('/models/dustups_camp.glb'"));
  assert.ok(src.includes("loadNormalizedGlb('/models/dustups_cultivation.glb'"));
  assert.ok(src.includes('uCore') && src.includes('uCoreReady'));

  const reliefSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/scene/landmarkRelief.ts'), 'utf8');
  assert.ok(reliefSrc.includes("photo('dustups-core', 'uCore')"));

  for (const [rel, minBytes, maxBytes] of [
    ['public/textures/dustups-ranch.webp', 300_000, 4_000_000],
    ['public/textures/dustups-core.webp', 300_000, 4_000_000],
  ] as const) {
    const texPath = path.resolve(process.cwd(), rel);
    assert.ok(fs.existsSync(texPath), `Missing ${rel}`);
    const sz = fs.statSync(texPath).size;
    assert.ok(sz > minBytes && sz < maxBytes, `Unexpected ${rel} size: ${sz}`);
  }

  const cultPath = path.resolve(process.cwd(), 'public/models/dustups_cultivation.glb');
  assert.ok(fs.existsSync(cultPath), 'Missing public/models/dustups_cultivation.glb');
  const cultBuf = fs.readFileSync(cultPath);
  assert.ok(cultBuf.byteLength > 20_000 && cultBuf.byteLength < 400_000, `Unexpected dustups_cultivation GLB size: ${cultBuf.byteLength}`);
  assert.equal(cultBuf.subarray(0, 4).toString('ascii'), 'glTF');
  const cultText = cultBuf.toString('latin1');
  for (const name of ['Melon_Patch', 'Swale_GreenGrass', 'Young_Sapling_Mulch']) {
    assert.ok(cultText.includes(name), `Missing ${name} in dustups_cultivation.glb`);
  }
});

test('Apollo 11/15/17 & Artemis III lunar landing GLB and terrain helpers are valid', async () => {
  const glbPath = path.resolve(process.cwd(), 'public/models/apollo_landing.glb');
  assert.ok(fs.existsSync(glbPath), 'Missing public/models/apollo_landing.glb');
  const glbBuf = fs.readFileSync(glbPath);
  assert.ok(glbBuf.byteLength > 20_000 && glbBuf.byteLength < 600_000, `Unexpected apollo_landing GLB size: ${glbBuf.byteLength}`);
  assert.equal(glbBuf.subarray(0, 4).toString('ascii'), 'glTF');
  const glbText = glbBuf.toString('latin1');
  for (const name of ['Apollo_LM', 'Apollo_Flag', 'Apollo_LRV', 'Apollo_Experiments']) {
    assert.ok(glbText.includes(name), `Missing ${name} in apollo_landing.glb`);
  }

  const { MOON_SURFACE_SITE_ORDER, MOON_SURFACE_SITES, clampMoonWalk, moonTerrainHeightM } = await import(
    '../src/scene/moonSurfaceScene.ts'
  );
  assert.equal(MOON_SURFACE_SITE_ORDER.length, 4);
  for (const siteId of MOON_SURFACE_SITE_ORDER) {
    assert.ok(MOON_SURFACE_SITES[siteId], `Missing site config for ${siteId}`);
    const h0 = moonTerrainHeightM(0, 0, siteId);
    const hLm = moonTerrainHeightM(0, -11.5, siteId);
    assert.ok(Number.isFinite(h0) && Number.isFinite(hLm), `Non-finite terrain height for ${siteId}`);
    // Walking straight into the LM at (0, -11.5) must be clamped outside the descent-stage clearance radius
    const clamped = clampMoonWalk(0, -11.5, siteId);
    const distFromLm = Math.hypot(clamped.x, clamped.z + 11.5);
    assert.ok(distFromLm >= 5.19, `Expected LM exclusion >= 5.19 m for ${siteId}, got ${distFromLm.toFixed(3)}`);
  }
  // Apollo 15 Mons Hadley Delta & Apollo 17 Taurus-Littrow Massifs must rise steeply in the distance
  assert.ok(
    moonTerrainHeightM(500, -1500, 'apollo-15') > 100 || moonTerrainHeightM(-1200, -1400, 'apollo-15') > 100,
    'Expected Apollo 15 Hadley mountain relief > 100 m'
  );
  assert.ok(
    moonTerrainHeightM(0, -1600, 'apollo-17') > 100 || moonTerrainHeightM(-1200, -1300, 'apollo-17') > 100,
    'Expected Apollo 17 Taurus-Littrow massif relief > 100 m'
  );
});

test('Mars Jezero Crater props GLB and clampMarsWalk are valid', async () => {
  const glbPath = path.resolve(process.cwd(), 'public/models/mars_jezero_props.glb');
  assert.ok(fs.existsSync(glbPath), 'Missing public/models/mars_jezero_props.glb');
  const glbBuf = fs.readFileSync(glbPath);
  assert.ok(glbBuf.byteLength > 20_000 && glbBuf.byteLength < 600_000, `Unexpected mars_jezero_props GLB size: ${glbBuf.byteLength}`);
  assert.equal(glbBuf.subarray(0, 4).toString('ascii'), 'glTF');
  const glbText = glbBuf.toString('latin1');
  for (const name of [
    'Mars_Mesa_Butte',
    'Mars_Layered_Outcrop',
    'Mars_Ventifact_Boulder',
    'Mars_Flat_Slab',
    'Mars_Sample_Tube',
    'Mars_Aeroshell_Debris',
  ]) {
    assert.ok(glbText.includes(name), `Missing ${name} in mars_jezero_props.glb`);
  }

  const { clampMarsWalk, marsTerrainHeightM } = await import('../src/scene/marsSurfaceScene.ts');
  assert.ok(Number.isFinite(marsTerrainHeightM(0, 0)));
  const clamped = clampMarsWalk(-0.6, -8.5);
  const dRover = Math.hypot(clamped.x + 0.6, clamped.z + 8.5);
  assert.ok(dRover >= 2.79, `Expected Perseverance exclusion >= 2.79 m, got ${dRover.toFixed(3)}`);
  assert.ok(Number.isFinite(clamped.y));
});

test('ESA flagship probes (Euclid, Gaia, Hera) & Gelting wildlife GLB pack are compact and wired', () => {
  for (const probe of ['euclid.glb', 'gaia.glb', 'hera.glb']) {
    const p = path.resolve(process.cwd(), 'public/models', probe);
    assert.ok(fs.existsSync(p), `Missing public/models/${probe}`);
    const b = fs.readFileSync(p);
    assert.ok(b.byteLength > 20_000 && b.byteLength < 500_000, `Unexpected ${probe} size: ${b.byteLength}`);
    assert.equal(b.subarray(0, 4).toString('ascii'), 'glTF');
  }
  const gwPath = path.resolve(process.cwd(), 'public/models/gelting_wildlife.glb');
  assert.ok(fs.existsSync(gwPath), 'Missing public/models/gelting_wildlife.glb');
  const gwBuf = fs.readFileSync(gwPath);
  assert.ok(gwBuf.byteLength > 20_000 && gwBuf.byteLength < 500_000, `Unexpected gelting_wildlife GLB size: ${gwBuf.byteLength}`);
  assert.equal(gwBuf.subarray(0, 4).toString('ascii'), 'glTF');
  const gwText = gwBuf.toString('latin1');
  for (const name of [
    'Gelting_Porpoise',
    'Gelting_Tern_Body',
    'Gelting_Tern_WingL',
    'Gelting_Tern_WingR',
    'Gelting_Heron_Body',
    'Gelting_Heron_Head',
    'Gelting_Dachshund_Body',
    'Gelting_Dachshund_Head',
    'Gelting_Dachshund_Tail',
  ]) {
    assert.ok(gwText.includes(name), `Missing ${name} in gelting_wildlife.glb`);
  }
  const src = fs.readFileSync(path.resolve(process.cwd(), 'src/scene/geltingDikeScene.ts'), 'utf8');
  assert.ok(src.includes("loadRawGlbTemplate('/models/gelting_wildlife.glb'"));
});

test('Gelting sculpted alders & weeping willows GLB pack is compact, compressed and wired', () => {
  const glbPath = path.resolve(process.cwd(), 'public/models/gelting_trees.glb');
  assert.ok(fs.existsSync(glbPath), 'Missing public/models/gelting_trees.glb');
  const glbBuf = fs.readFileSync(glbPath);
  assert.ok(glbBuf.byteLength > 50_000 && glbBuf.byteLength < 1_500_000, `Unexpected gelting_trees GLB size: ${glbBuf.byteLength}`);
  assert.equal(glbBuf.subarray(0, 4).toString('ascii'), 'glTF');
  const glbText = glbBuf.toString('latin1');
  for (const name of [
    'Gelting_Alder_A_Trunk',
    'Gelting_Alder_A_Foliage',
    'Gelting_Alder_B_Trunk',
    'Gelting_Alder_B_Foliage',
    'Gelting_Willow_A_Trunk',
    'Gelting_Willow_A_Foliage',
    'Gelting_Willow_B_Trunk',
    'Gelting_Willow_B_Foliage',
  ]) {
    assert.ok(glbText.includes(name), `Missing ${name} in gelting_trees.glb`);
  }
  assert.ok(glbText.includes('EXT_meshopt_compression'), 'Expected Meshopt compression in gelting_trees.glb');
  assert.ok(glbText.includes('KHR_texture_basisu'), 'Expected KTX2 BasisU compression in gelting_trees.glb');
  const campSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/scene/ostseesonneCampground.ts'), 'utf8');
  assert.ok(campSrc.includes("loadRawGlbTemplate('/models/gelting_trees.glb', true)"));
});

test('Pearlescent spacecraft canopy GLB, default-OFF behavior & Desktop/Quest toggle wiring are valid', async () => {
  const glbPath = path.resolve(process.cwd(), 'public/models/spaceship_canopy.glb');
  assert.ok(fs.existsSync(glbPath), 'Missing public/models/spaceship_canopy.glb');
  const glbBuf = fs.readFileSync(glbPath);
  assert.ok(glbBuf.byteLength > 20_000 && glbBuf.byteLength < 600_000, `Unexpected spaceship_canopy GLB size: ${glbBuf.byteLength}`);
  assert.equal(glbBuf.subarray(0, 4).toString('ascii'), 'glTF');
  const glbText = glbBuf.toString('latin1');
  for (const name of [
    'Canopy_Shell_Pearl',
    'Canopy_Seat_Pearl',
    'Canopy_Cove_Glow',
    'Canopy_Glass_Dome',
  ]) {
    assert.ok(glbText.includes(name), `Missing ${name} in spaceship_canopy.glb`);
  }
  assert.ok(glbText.includes('EXT_meshopt_compression'), 'Expected Meshopt compression in spaceship_canopy.glb');
  assert.ok(glbText.includes('KHR_texture_basisu'), 'Expected KTX2 BasisU compression in spaceship_canopy.glb');

  const html = fs.readFileSync(path.resolve(process.cwd(), 'index.html'), 'utf8');
  assert.ok(html.includes('id="canopyBtn"'), 'Missing canopyBtn in index.html');
  const hudSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/ui/hud.ts'), 'utf8');
  assert.ok(hudSrc.includes('onToggleCanopy'), 'Missing onToggleCanopy in hud.ts');
  const xrPanelSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/xr/xrPanel.ts'), 'utf8');
  assert.ok(xrPanelSrc.includes("'canopy:toggle'") && xrPanelSrc.includes("'canopy:recenter'"));
  const mainSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/main.ts'), 'utf8');
  assert.ok(mainSrc.includes('new SpaceshipCanopy()') && mainSrc.includes("e.code === 'KeyC'"));

  const canopySrc = fs.readFileSync(path.resolve(process.cwd(), 'src/scene/spaceshipCanopy.ts'), 'utf8');
  assert.ok(canopySrc.includes('public enabled = false'), 'Canopy must default to OFF');
});

test('SkyDome tracks applied fade values to prevent epsilon-drift blacking out Milky Way & stars', () => {
  const skySrc = fs.readFileSync(path.resolve(process.cwd(), 'src/scene/skyDome.ts'), 'utf8');
  assert.ok(skySrc.includes('appliedInterstellarBrightFade'), 'SkyDome must compare against last applied brightness fade');
  assert.ok(skySrc.includes('appliedInterstellarVisFade'), 'SkyDome must compare against last applied visibility fade');
  assert.ok(skySrc.includes('appliedSky2DFade'), 'SkyDome must compare against last applied 2D sky fade');
  assert.ok(skySrc.includes('mergeable: boolean }).mergeable = false'), 'CubeTextureNode must disable UUID merging');
  assert.ok(skySrc.includes('const showSky = this.milkyWayVisible && !this.arPassthrough && skyFadeVis;'));

  // Simulate 1500 tiny ramp steps (< 0.001 per frame) down to 0 and back up to 1
  let modeBlend = 0, sky2DFade = 1, interstellarFade = 1;
  let appliedMode = NaN, applied2D = NaN, appliedBright = NaN, appliedVis = NaN;
  let uBrightness = 0.72 * 1.15;
  let cubemapVis = true;
  const changed = (next: number, applied: number) =>
    !(Math.abs(next - applied) <= 0.0005) || ((next === 0 || next === 1) && next !== applied);
  const step = (next2D: number, nextFade: number) => {
    const bCh = changed(modeBlend, appliedMode) || changed(nextFade, appliedBright);
    const vCh = changed(next2D, applied2D) || changed(nextFade, appliedVis);
    sky2DFade = next2D;
    interstellarFade = nextFade;
    if (bCh) {
      uBrightness = 0.72 * 1.15 * interstellarFade;
      appliedMode = modeBlend;
      appliedBright = interstellarFade;
    }
    if (vCh) {
      cubemapVis = interstellarFade > 0.005;
      applied2D = sky2DFade;
      appliedVis = interstellarFade;
    }
  };
  for (let i = 1; i <= 1500; i++) step(1 - i / 1500, 1 - i / 1500);
  assert.equal(uBrightness, 0);
  assert.equal(cubemapVis, false);
  for (let i = 1; i <= 1500; i++) step(i / 1500, i / 1500);
  assert.ok(uBrightness > 0.8, `Expected restored Milky Way brightness, got ${uBrightness}`);
  assert.equal(cubemapVis, true);
  assert.equal(sky2DFade, 1);
});

test('Milky Way cubemap orientation & Gelting horizon astronomy match reality year-round', async () => {
  const galMat = getGalacticToSceneMatrix();
  const invGal = galMat.clone().invert();
  const gcScene = new THREE.Vector3(-1, 0, 0).applyMatrix4(galMat).normalize();
  const acScene = new THREE.Vector3(1, 0, 0).applyMatrix4(galMat).normalize();

  // 1. Gelting (54.76° N, 9.97° E) year-round horizon bounds: GC never climbs above ~6.3°
  let maxGcAlt = -90;
  let maxGcAz = 0;
  for (let day = 0; day < 365; day += 15) {
    for (let hour = 0; hour < 24; hour++) {
      const d = new Date(Date.UTC(2026, 0, 1 + day, hour, 0, 0));
      const earthEph = getPlanetEphemeris(Astronomy.Body.Earth, d);
      const enu = computeLocalEnuFrame(
        GELTING_DIKE_LOCATION.latDeg,
        GELTING_DIKE_LOCATION.lonDeg,
        earthEph.bodyQuaternion
      );
      const altDeg = THREE.MathUtils.radToDeg(Math.asin(THREE.MathUtils.clamp(gcScene.dot(enu.up), -1, 1)));
      if (altDeg > maxGcAlt) {
        maxGcAlt = altDeg;
        const north = gcScene.dot(enu.north);
        const east = gcScene.dot(enu.east);
        maxGcAz = (THREE.MathUtils.radToDeg(Math.atan2(east, north)) + 360) % 360;
      }
    }
  }
  assert.ok(maxGcAlt <= 6.5 && maxGcAlt >= 5.0, `Expected Gelting max GC altitude ~6°, got ${maxGcAlt.toFixed(2)}°`);
  assert.ok(maxGcAz >= 168 && maxGcAz <= 192, `Expected Gelting max GC near South, got az=${maxGcAz.toFixed(1)}°`);

  // Late December evening: GC is deep below horizon, Anticenter is high overhead
  const decDate = new Date('2026-12-31T21:00:00Z');
  const decEarth = getPlanetEphemeris(Astronomy.Body.Earth, decDate);
  const decEnu = computeLocalEnuFrame(
    GELTING_DIKE_LOCATION.latDeg,
    GELTING_DIKE_LOCATION.lonDeg,
    decEarth.bodyQuaternion
  );
  const decGcAlt = THREE.MathUtils.radToDeg(Math.asin(THREE.MathUtils.clamp(gcScene.dot(decEnu.up), -1, 1)));
  const decAcAlt = THREE.MathUtils.radToDeg(Math.asin(THREE.MathUtils.clamp(acScene.dot(decEnu.up), -1, 1)));
  assert.ok(decGcAlt < -40, `Expected GC deep below horizon in Dec evening, got ${decGcAlt.toFixed(1)}°`);
  assert.ok(decAcAlt > 55, `Expected Anticenter high overhead in Dec evening, got ${decAcAlt.toFixed(1)}°`);

  // 2. Catalog nebula-to-cubemap-face alignment (local galactic axes: -X=GC/nx, +X=AC/px, +Z=Cygnus/pz, -Z=Carina/nz)
  const nebLocal = (id: string) => {
    const n = NEBULAE.find((x) => x.id === id);
    assert.ok(n, `Missing nebula ${id}`);
    return new THREE.Vector3(n.dir[0], n.dir[1], n.dir[2]).applyMatrix4(invGal).normalize();
  };
  for (const id of ['lagoon', 'trifid', 'eagle', 'omega', 'rho-ophiuchi']) {
    const v = nebLocal(id);
    assert.ok(v.x < -0.85, `Expected ${id} on -X (nx/GC) face, got x=${v.x.toFixed(3)}`);
  }
  for (const id of ['orion', 'crab', 'rosette', 'pleiades', 'california']) {
    const v = nebLocal(id);
    assert.ok(v.x > 0.65, `Expected ${id} on +X (px/AC) face, got x=${v.x.toFixed(3)}`);
  }
  for (const id of ['north-america', 'veil', 'elephant-trunk']) {
    const v = nebLocal(id);
    assert.ok(v.z > 0.75, `Expected ${id} on +Z (pz/Cygnus) face, got z=${v.z.toFixed(3)}`);
  }
  assert.ok(nebLocal('carina').z < -0.85, 'Expected carina on -Z (nz) face');

  // 3. Cubemap face pixel brightness guard: nx.jpg (GC) must be markedly brighter than px.jpg (Anticenter)
  const { default: sharp } = await import('sharp');
  const centerMeanLuma = async (relPath: string) => {
    const imgPath = path.resolve(process.cwd(), relPath);
    const meta = await sharp(imgPath).metadata();
    const w = meta.width!;
    const h = meta.height!;
    const { data, info } = await sharp(imgPath)
      .extract({ left: Math.floor(w * 0.25), top: Math.floor(h * 0.35), width: Math.floor(w * 0.5), height: Math.floor(h * 0.3) })
      .raw()
      .toBuffer({ resolveWithObject: true });
    let sum = 0;
    const ch = info.channels;
    for (let i = 0; i < data.length; i += ch) {
      sum += 0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2];
    }
    return sum / (data.length / ch);
  };
  for (const style of ['milkyway-gaia', 'milkyway-eso']) {
    const gcLuma = await centerMeanLuma(`public/textures/${style}/nx.jpg`);
    const acLuma = await centerMeanLuma(`public/textures/${style}/px.jpg`);
    assert.ok(
      gcLuma > acLuma * 1.8,
      `Expected ${style}/nx.jpg (GC=${gcLuma.toFixed(1)}) > 1.8x px.jpg (AC=${acLuma.toFixed(1)})`
    );
  }

  // 4. TSL CubeTextureNode.setupUV() compensation guard (fails if Three.js changes convention!)
  const skySrc = fs.readFileSync(path.resolve(process.cwd(), 'src/scene/skyDome.ts'), 'utf8');
  assert.ok(
    skySrc.includes('const sampleDir = vec3(dir.x.negate(), dir.y, dir.z);') &&
      skySrc.includes('uCubeMap.sample(sampleDir)'),
    'skyDome.ts must negate dir.x to cancel CubeTextureNode.setupUV()'
  );
  const threeNodesSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'node_modules/three/build/three.webgpu.nodes.js'),
    'utf8'
  );
  const setupUvIdx = threeNodesSrc.indexOf('class CubeTextureNode extends TextureNode');
  assert.ok(setupUvIdx > 0, 'CubeTextureNode class not found in three.webgpu.nodes.js');
  const cubeClassSnippet = threeNodesSrc.slice(setupUvIdx, setupUvIdx + 3000);
  assert.ok(
    cubeClassSnippet.includes('uvNode.x.negate()'),
    'Three.js CubeTextureNode.setupUV() changed X-negation convention — update skyDome.ts sampleDir!'
  );
});

test('NASA JPL HORIZONS 2027 ephemerides: 9 moons, minor bodies, deep-space probes & CelesTrak satellites', async () => {
  const { getKeplerMoonOffsetAU, getPlutoPositionAU } = await import('../src/astronomy/ephemeris.ts');
  const {
    EARTH_SATELLITE_TLES,
    JPL_MINOR_BODY_ELEMENTS,
    JPL_PROBE_ELEMENTS,
    JPL_PROBE_STATE_VECTORS,
    eclipticToScene,
    propagateEclipticKeplerAU,
    propagateHyperbolicCruiseAU,
  } = await import('../src/astronomy/jplEphemeris.ts');
  const { computeIssState } = await import('../src/astronomy/issOrbit.ts');
  const { PLANETS } = await import('../src/data/solarSystemData.ts');
  const { ScaleSystem } = await import('../src/core/scaleSystem.ts');
  const { AU_UNITS } = await import('../src/core/coordinates.ts');

  const angDeg = (a: { x: number; y: number; z: number }, b: { x: number; y: number; z: number }) => {
    const la = Math.hypot(a.x, a.y, a.z);
    const lb = Math.hypot(b.x, b.y, b.z);
    const dot = (a.x * b.x + a.y * b.y + a.z * b.z) / (la * lb);
    return (Math.acos(Math.max(-1, Math.min(1, dot))) * 180) / Math.PI;
  };

  const d0 = new Date(Date.UTC(2027, 0, 1, 0, 0, 0));
  const d4 = new Date(Date.UTC(2027, 0, 5, 0, 0, 0));
  const idQuat = new THREE.Quaternion();

  // 1. All 9 Kepler moons vs raw JPL HORIZONS ICRF ecliptic state vectors (2027-01-01 & 2027-01-05)
  const moonTruth: Array<[string, [number, number, number], [number, number, number]]> = [
    ['phobos', [8.42556688e-6, 6.13816005e-5, -9.74093730e-7], [4.14664480e-6, -6.28763564e-5, -5.10773440e-6]],
    ['deimos', [-3.40027723e-5, 1.50991660e-4, 2.48144689e-5], [-1.38133514e-4, 3.81556296e-5, 6.35861052e-5]],
    ['mimas', [-4.80157814e-4, -9.98768453e-4, 6.08620900e-4], [1.10611287e-3, -5.37218379e-4, 1.81216000e-4]],
    ['enceladus', [1.26020202e-3, -9.01746496e-4, 3.50524729e-4], [6.37232623e-4, -1.31739136e-3, 6.28530850e-4]],
    ['titan', [3.82798664e-3, -6.40516393e-3, 2.92177225e-3], [6.62455984e-3, 3.68084212e-3, -2.55674217e-3]],
    ['iapetus', [1.92556627e-2, -1.31112179e-2, -8.53077484e-4], [2.21101078e-2, -6.29868238e-3, -2.99233819e-3]],
    ['miranda', [4.44582315e-4, -2.33908062e-4, -7.09228334e-4], [8.30240179e-4, -2.38930503e-4, 8.58453716e-5]],
    ['titania', [2.83800911e-3, -6.45235003e-4, -1.68816716e-4], [-2.81200533e-3, 5.38634282e-4, -5.54336406e-4]],
    ['triton', [-1.05654846e-3, 1.05999455e-3, 1.83913171e-3], [-1.10744008e-3, -1.93318063e-3, -8.13042555e-4]],
  ];
  const allMoons = PLANETS.flatMap((p) => p.moons);
  for (const [id, v0, v4] of moonTruth) {
    const def = allMoons.find((m) => m.id === id);
    assert.ok(def, `Missing moon definition ${id}`);
    const err0 = angDeg(getKeplerMoonOffsetAU(def, d0, idQuat), eclipticToScene(...v0));
    const err4 = angDeg(getKeplerMoonOffsetAU(def, d4, idQuat), eclipticToScene(...v4));
    assert.ok(err0 < 0.05, `${id} epoch error ${err0.toFixed(4)}° >= 0.05°`);
    assert.ok(err4 < 0.5, `${id} +4d error ${err4.toFixed(4)}° >= 0.5°`);
  }

  // 2. Pluto + 8 minor bodies / comets vs raw JPL HORIZONS 2027-01-01 vectors
  const plutoPos = getPlutoPositionAU(d0);
  const plutoR = Math.hypot(plutoPos.x, plutoPos.y, plutoPos.z);
  assert.ok(plutoR > 30 && plutoR < 40, `Unexpected Pluto 2027 distance: ${plutoR} AU`);

  const minorTruth: Array<[string, [number, number, number], number, number]> = [
    ['ceres', [-0.68270983, 2.5094542, 0.20519881], 2.5, 2.75],
    ['vesta', [1.95126605, 1.57798739, -0.28444231], 2.4, 2.65],
    ['psyche', [-2.80547352, 1.45796089, 0.00772801], 3.0, 3.3],
    ['didymos', [0.91119819, 0.44552816, -0.04419848], 0.95, 1.1],
    ['arrokoth', [19.17007364, -38.51868316, 1.24587798], 42.5, 44.0],
    ['comet67p', [0.44779917, -4.07670875, -0.23997458], 3.9, 4.3],
    ['oumuamua', [51.1061254, 8.11208475, 21.65568944], 54.0, 58.0],
    ['comet2p', [0.65304468, 0.68696622, 0.18134551], 0.9, 1.05],
  ];
  for (const [id, truthEcl, minAU, maxAU] of minorTruth) {
    const { posAU } = propagateEclipticKeplerAU(JPL_MINOR_BODY_ELEMENTS[id], d0);
    const err = angDeg(posAU, eclipticToScene(...truthEcl));
    const rAU = Math.hypot(posAU.x, posAU.y, posAU.z);
    assert.ok(err < 0.05, `${id} JPL error ${err.toFixed(4)}° >= 0.05°`);
    assert.ok(rAU >= minAU && rAU <= maxAU, `${id} distance ${rAU.toFixed(3)} AU outside [${minAU}, ${maxAU}]`);
  }

  // 3. Deep-space probes (Voyager 1/2, New Horizons, Parker, Europa Clipper, Hera, Juno)
  const v1 = propagateHyperbolicCruiseAU(JPL_PROBE_STATE_VECTORS['voyager-1'], d0).posAU;
  const v2 = propagateHyperbolicCruiseAU(JPL_PROBE_STATE_VECTORS['voyager-2'], d0).posAU;
  const nh = propagateHyperbolicCruiseAU(JPL_PROBE_STATE_VECTORS['new-horizons'], d0).posAU;
  const v1AU = Math.hypot(v1.x, v1.y, v1.z);
  const v2AU = Math.hypot(v2.x, v2.y, v2.z);
  const nhAU = Math.hypot(nh.x, nh.y, nh.z);
  assert.ok(v1AU > 171 && v1AU < 175 && v1.y > 0, `Voyager 1 unexpected: ${v1AU} AU, y=${v1.y}`);
  assert.ok(v2AU > 143 && v2AU < 147 && v2.y < 0, `Voyager 2 unexpected: ${v2AU} AU, y=${v2.y}`);
  assert.ok(nhAU > 65 && nhAU < 68, `New Horizons unexpected: ${nhAU} AU`);
  for (const id of ['parker', 'europa-clipper', 'hera', 'juno'] as const) {
    const p = propagateEclipticKeplerAU(JPL_PROBE_ELEMENTS[id], d0).posAU;
    assert.ok(Number.isFinite(p.x) && Number.isFinite(p.y) && Number.isFinite(p.z), `${id} non-finite pos`);
  }

  // ScaleSystem.mapHelioPosition preserves exact 3D direction & monotonic radii
  const scale = new ScaleSystem();
  scale.setMode('overview');
  let prevR = 0;
  for (const rTest of [0.05, 0.39, 1.0, 2.5, 5.2, 19.2, 30.07, 44.0, 66.4, 145.0, 172.8]) {
    const mapped = scale.mapHelioPosition({ x: rTest * 0.6, y: rTest * 0.3, z: -rTest * Math.sqrt(0.55) });
    const mr = Math.hypot(mapped.x, mapped.y, mapped.z);
    assert.ok(mr > prevR, `mapHelioPosition not monotonic at ${rTest} AU: ${mr} <= ${prevR}`);
    assert.ok(angDeg(mapped, { x: 0.6, y: 0.3, z: -Math.sqrt(0.55) }) < 1e-6);
    prevR = mr;
  }
  scale.setMode('true-distances');
  const exactMapped = scale.mapHelioPosition(v1);
  assert.ok(Math.abs(Math.hypot(exactMapped.x, exactMapped.y, exactMapped.z) - v1AU * AU_UNITS) < 1e-3);

  // 4. CelesTrak NORAD GP Earth satellites (Hubble, Tiangong, Sentinel-2, Galileo)
  const { getPlanetEphemeris } = await import('../src/astronomy/ephemeris.ts');
  const earthQuat = getPlanetEphemeris(Astronomy.Body.Earth, d0).bodyQuaternion;
  const expectedInc: Array<[keyof typeof EARTH_SATELLITE_TLES, number, number, number]> = [
    ['hubble', 28.5, 450, 600],
    ['tiangong', 41.5, 340, 460],
    ['sentinel-2', 98.6, 750, 820],
    ['galileo', 55.6, 22500, 24000],
  ];
  for (const [id, inc, minAlt, maxAlt] of expectedInc) {
    const st = computeIssState(EARTH_SATELLITE_TLES[id], d0, earthQuat);
    assert.ok(Math.abs(st.unitDirScene.length() - 1) < 1e-5, `${id} unitDir not normalized`);
    assert.ok(Math.abs(st.inclinationDeg - inc) < 0.5, `${id} inc=${st.inclinationDeg} != ${inc}`);
    assert.ok(st.altitudeKm >= minAlt && st.altitudeKm <= maxAlt, `${id} alt=${st.altitudeKm} outside [${minAlt},${maxAlt}]`);
  }
});
