import * as Astronomy from 'astronomy-engine';

export interface AtmosphereConfig {
  color: string;
  sunsetColor?: string;
  intensity: number;
  power: number;
  scale: number;
}

export interface RingConfig {
  innerRatio: number; // in planet radii
  outerRatio: number; // in planet radii
  opacity: number;
  colorMap: string;
  patternMap?: string;
  fallbackStops: Array<[number, string]>;
}

export interface MoonDefinition {
  id: string;
  name: string;
  parentId: string;
  radiusKm: number;
  artisticRadius: number;
  artisticDistance: number; // distance from parent center in artistic mode
  realSemiMajorKm: number;
  orbitalDays: number; // negative = retrograde
  inclinationDeg: number;
  eccentricity: number;
  ascendingNodeDeg: number;
  initialMeanAnomalyDeg: number;
  color: string;
  seed: number;
  map?: string;
  normalMap?: string;
  normalScale?: number;
  displacementMap?: string;
  displacementScale?: number;
  roughness?: number;
  saturation?: number;
  tint?: string;
  atmosphere?: AtmosphereConfig;
  source: 'geomoon' | 'jupitermoons' | 'kepler';
  facts: Record<string, string>;
}

export interface PlanetDefinition {
  id: string;
  name: string;
  body: Astronomy.Body;
  radiusKm: number;
  artisticRadius: number;
  artisticDistance: number;
  au: number;
  orbitalDays: number;
  rotHours: number; // sidereal, for display & fallback
  tiltDeg: number;
  roughness: number;
  saturation?: number;
  tint?: string;
  seed: number;
  bands?: number;
  turbulence?: number;
  poles?: number;
  map: string;
  bumpMap?: string;
  bumpScale?: number;
  normalMap?: string;
  normalScale?: number;
  displacementMap?: string;
  displacementScale?: number;
  specularMap?: string;
  nightMap?: string;
  cloudsMap?: string;
  fallbackStops: Array<[number, string]>;
  atmosphere?: AtmosphereConfig;
  ring?: RingConfig;
  orbitColor: string;
  facts: Record<string, string>;
  moons: MoonDefinition[];
}

export const SUN_DATA = {
  id: 'sun',
  name: 'Sonne',
  radiusKm: 695_700,
  artisticRadius: 5,
  facts: {
    Typ: 'G2V-Hauptreihenstern',
    Durchmesser: '1.391.400 km (109× Erde)',
    Oberflächentemp: '5.772 K (~5.500 °C)',
    Rotation: '25,4 Tage (Äquator)',
    Masse: '99,86 % des Sonnensystems',
    Alter: '4,6 Mrd. Jahre',
  } as Record<string, string>,
};

export const PLANETS: PlanetDefinition[] = [
  {
    id: 'mercury',
    name: 'Merkur',
    body: Astronomy.Body.Mercury,
    radiusKm: 2439.7,
    artisticRadius: 0.55,
    artisticDistance: 10.5,
    au: 0.387099,
    orbitalDays: 87.969,
    rotHours: 1407.6,
    tiltDeg: 0.03,
    roughness: 0.94,
    saturation: 0.55,
    tint: '#e6e8ec',
    seed: 11,
    map: '/textures/mercury_2k.jpg',
    normalMap: '/textures/mercury_normal_2k.jpg',
    normalScale: 0.75,
    fallbackStops: [[0, '#3a3430'], [0.45, '#7a6f66'], [0.75, '#a2968a'], [1, '#c9beb2']],
    orbitColor: '#989088',
    facts: {
      Durchmesser: '4.879 km',
      'Mittl. Sonnenabstand': '57,9 Mio. km (0,39 AE)',
      Umlaufzeit: '88,0 Tage',
      Achsneigung: '0,03°',
      Monde: '0',
    },
    moons: [],
  },
  {
    id: 'venus',
    name: 'Venus',
    body: Astronomy.Body.Venus,
    radiusKm: 6051.8,
    artisticRadius: 0.95,
    artisticDistance: 15.0,
    au: 0.723336,
    orbitalDays: 224.701,
    rotHours: -5832.5,
    tiltDeg: 177.36,
    roughness: 0.72,
    seed: 23,
    map: '/textures/venus_atmosphere_2k.jpg',
    fallbackStops: [[0, '#7a4a12'], [0.4, '#c98c33'], [0.7, '#e8c07a'], [1, '#fdf0cf']],
    atmosphere: {
      color: '#ffe0a3',
      sunsetColor: '#ff9642',
      intensity: 0.78,
      power: 2.8,
      scale: 1.045,
    },
    orbitColor: '#d9b578',
    facts: {
      Durchmesser: '12.104 km',
      'Mittl. Sonnenabstand': '108,2 Mio. km (0,72 AE)',
      Umlaufzeit: '224,7 Tage',
      Achsneigung: '177,4° (rückläufig)',
      Monde: '0',
    },
    moons: [],
  },
  {
    id: 'earth',
    name: 'Erde',
    body: Astronomy.Body.Earth,
    radiusKm: 6371.0,
    artisticRadius: 1.05,
    artisticDistance: 21.0,
    au: 1.000003,
    orbitalDays: 365.256,
    rotHours: 23.9345,
    tiltDeg: 23.44,
    roughness: 0.65,
    seed: 42,
    poles: 0.28,
    map: '/textures/earth_day_4096.jpg',
    nightMap: '/textures/earth_night_4096.jpg',
    normalMap: '/textures/earth_normal_2048.jpg',
    specularMap: '/textures/earth_specular_2048.jpg',
    cloudsMap: '/textures/earth_clouds_2048.jpg',
    fallbackStops: [
      [0, '#062a55'],
      [0.42, '#0d5a95'],
      [0.5, '#c8b483'],
      [0.56, '#2f7a2a'],
      [0.75, '#1d5a20'],
      [0.9, '#6d6a4a'],
      [1, '#e8e8e8'],
    ],
    atmosphere: {
      color: '#6bb8ff',
      sunsetColor: '#ff7640',
      intensity: 1.05,
      power: 3.1,
      scale: 1.026,
    },
    orbitColor: '#5ea8ff',
    facts: {
      Durchmesser: '12.742 km',
      'Mittl. Sonnenabstand': '149,6 Mio. km (1,00 AE)',
      Umlaufzeit: '365,25 Tage',
      Achsneigung: '23,44°',
      Monde: '1',
    },
    moons: [
      {
        id: 'moon',
        name: 'Mond',
        parentId: 'earth',
        radiusKm: 1737.4,
        artisticRadius: 0.28,
        artisticDistance: 3.9,
        realSemiMajorKm: 384_400,
        orbitalDays: 27.3217,
        inclinationDeg: 5.145,
        eccentricity: 0.0549,
        ascendingNodeDeg: 125,
        initialMeanAnomalyDeg: 134,
        color: '#b9b4ae',
        seed: 77,
        map: '/textures/moon_4k.jpg',
        normalMap: '/textures/moon_normal_4k.jpg',
        normalScale: 1.45,
        displacementMap: '/textures/moon_lola_dem_4k.jpg',
        displacementScale: 0.014,
        roughness: 0.96,
        saturation: 0.52,
        tint: '#e4e7ec',
        source: 'geomoon',
        facts: {
          Durchmesser: '3.475 km',
          'Abstand zur Erde': '384.400 km (60,3 Erdradien)',
          Umlaufzeit: '27,3 Tage',
          Besonderheit: 'Gebundene Rotation',
        },
      },
    ],
  },
  {
    id: 'mars',
    name: 'Mars',
    body: Astronomy.Body.Mars,
    radiusKm: 3389.5,
    artisticRadius: 0.72,
    artisticDistance: 27.5,
    au: 1.52371,
    orbitalDays: 686.98,
    rotHours: 24.6229,
    tiltDeg: 25.19,
    roughness: 0.92,
    seed: 55,
    poles: 0.2,
    map: '/textures/mars_4k.jpg',
    normalMap: '/textures/mars_normal_4k.jpg',
    normalScale: 1.25,
    displacementMap: '/textures/mars_mola_dem_4k.jpg',
    displacementScale: 0.024,
    fallbackStops: [[0, '#4a1c0c'], [0.4, '#8f3d1c'], [0.7, '#c46b34'], [1, '#e0a276']],
    atmosphere: {
      color: '#e59a74',
      sunsetColor: '#7eb2dd',
      intensity: 0.35,
      power: 3.8,
      scale: 1.028,
    },
    orbitColor: '#d97852',
    facts: {
      Durchmesser: '6.779 km',
      'Mittl. Sonnenabstand': '227,9 Mio. km (1,52 AE)',
      Umlaufzeit: '687,0 Tage',
      Achsneigung: '25,19°',
      Monde: '2',
    },
    moons: [
      {
        id: 'phobos',
        name: 'Phobos',
        parentId: 'mars',
        radiusKm: 11.27,
        artisticRadius: 0.11,
        artisticDistance: 1.35,
        realSemiMajorKm: 9_376,
        orbitalDays: 0.31891,
        inclinationDeg: 1.09,
        eccentricity: 0.0151,
        ascendingNodeDeg: 45,
        initialMeanAnomalyDeg: 20,
        color: '#8b8177',
        seed: 81,
        map: '/textures/moons/phobos.jpg',
        saturation: 0.35,
        source: 'kepler',
        facts: {
          Durchmesser: '22,5 km (unregelmäßig)',
          'Abstand zum Mars': '9.376 km',
          Umlaufzeit: '7 Std. 39 Min.',
        },
      },
      {
        id: 'deimos',
        name: 'Deimos',
        parentId: 'mars',
        radiusKm: 6.2,
        artisticRadius: 0.085,
        artisticDistance: 1.9,
        realSemiMajorKm: 23_463,
        orbitalDays: 1.26244,
        inclinationDeg: 0.93,
        eccentricity: 0.00033,
        ascendingNodeDeg: 180,
        initialMeanAnomalyDeg: 210,
        color: '#7d7368',
        seed: 82,
        map: '/textures/moons/deimos.jpg',
        saturation: 0.35,
        source: 'kepler',
        facts: {
          Durchmesser: '12,4 km (unregelmäßig)',
          'Abstand zum Mars': '23.463 km',
          Umlaufzeit: '30,3 Std.',
        },
      },
    ],
  },
  {
    id: 'jupiter',
    name: 'Jupiter',
    body: Astronomy.Body.Jupiter,
    radiusKm: 69_911,
    artisticRadius: 3.3,
    artisticDistance: 43.0,
    au: 5.202887,
    orbitalDays: 4332.59,
    rotHours: 9.925,
    tiltDeg: 3.13,
    roughness: 0.92,
    saturation: 1.16,
    seed: 3,
    bands: 11,
    turbulence: 1.6,
    map: '/textures/jupiter_4k.jpg',
    fallbackStops: [[0, '#6d4423'], [0.28, '#b98a55'], [0.5, '#e6d3b0'], [0.72, '#c79a68'], [1, '#f2e6d2']],
    atmosphere: {
      color: '#e5caa0',
      intensity: 0.25,
      power: 4.0,
      scale: 1.022,
    },
    orbitColor: '#d9ad7c',
    facts: {
      Durchmesser: '139.820 km',
      'Mittl. Sonnenabstand': '778,5 Mio. km (5,20 AE)',
      Umlaufzeit: '11,86 Jahre',
      Achsneigung: '3,13°',
      Monde: '95 (4 Galileische)',
    },
    moons: [
      {
        id: 'io',
        name: 'Io',
        parentId: 'jupiter',
        radiusKm: 1821.6,
        artisticRadius: 0.21,
        artisticDistance: 4.5,
        realSemiMajorKm: 421_700,
        orbitalDays: 1.769138,
        inclinationDeg: 0.05,
        eccentricity: 0.0041,
        ascendingNodeDeg: 0,
        initialMeanAnomalyDeg: 0,
        color: '#ded08a',
        seed: 91,
        map: '/textures/moons/io.jpg',
        source: 'jupitermoons',
        facts: {
          Durchmesser: '3.643 km',
          'Abstand zu Jupiter': '421.700 km',
          Umlaufzeit: '1,77 Tage',
          Besonderheit: 'Vulkanisch aktivster Körper',
        },
      },
      {
        id: 'europa',
        name: 'Europa',
        parentId: 'jupiter',
        radiusKm: 1560.8,
        artisticRadius: 0.18,
        artisticDistance: 5.5,
        realSemiMajorKm: 671_034,
        orbitalDays: 3.551181,
        inclinationDeg: 0.47,
        eccentricity: 0.009,
        ascendingNodeDeg: 0,
        initialMeanAnomalyDeg: 90,
        color: '#cfc3ac',
        seed: 92,
        map: '/textures/moons/europa.jpg',
        roughness: 0.65,
        source: 'jupitermoons',
        facts: {
          Durchmesser: '3.122 km',
          'Abstand zu Jupiter': '671.034 km',
          Umlaufzeit: '3,55 Tage',
          Besonderheit: 'Subglazialer Ozean',
        },
      },
      {
        id: 'ganymede',
        name: 'Ganymed',
        parentId: 'jupiter',
        radiusKm: 2634.1,
        artisticRadius: 0.27,
        artisticDistance: 6.6,
        realSemiMajorKm: 1_070_412,
        orbitalDays: 7.154553,
        inclinationDeg: 0.2,
        eccentricity: 0.0013,
        ascendingNodeDeg: 0,
        initialMeanAnomalyDeg: 180,
        color: '#9b8f80',
        seed: 93,
        map: '/textures/moons/ganymede.jpg',
        source: 'jupitermoons',
        facts: {
          Durchmesser: '5.268 km (größter Mond)',
          'Abstand zu Jupiter': '1,07 Mio. km',
          Umlaufzeit: '7,15 Tage',
        },
      },
      {
        id: 'callisto',
        name: 'Kallisto',
        parentId: 'jupiter',
        radiusKm: 2410.3,
        artisticRadius: 0.25,
        artisticDistance: 7.8,
        realSemiMajorKm: 1_882_709,
        orbitalDays: 16.689018,
        inclinationDeg: 0.19,
        eccentricity: 0.0074,
        ascendingNodeDeg: 0,
        initialMeanAnomalyDeg: 270,
        color: '#6f645b',
        seed: 94,
        map: '/textures/moons/callisto.jpg',
        source: 'jupitermoons',
        facts: {
          Durchmesser: '4.821 km',
          'Abstand zu Jupiter': '1,88 Mio. km',
          Umlaufzeit: '16,69 Tage',
        },
      },
    ],
  },
  {
    id: 'saturn',
    name: 'Saturn',
    body: Astronomy.Body.Saturn,
    radiusKm: 58_232,
    artisticRadius: 2.75,
    artisticDistance: 58.0,
    au: 9.536676,
    orbitalDays: 10759.22,
    rotHours: 10.656,
    tiltDeg: 26.73,
    roughness: 0.86,
    seed: 17,
    bands: 9,
    turbulence: 1.2,
    map: '/textures/saturn_4k.jpg',
    fallbackStops: [[0, '#8a6a35'], [0.3, '#c8a86a'], [0.55, '#efdfb8'], [0.8, '#d8bf8c'], [1, '#f7eed8']],
    atmosphere: {
      color: '#ead6a8',
      intensity: 0.22,
      power: 4.0,
      scale: 1.022,
    },
    ring: {
      innerRatio: 1.24,
      outerRatio: 2.32,
      opacity: 0.94,
      colorMap: '/textures/saturnringcolor.jpg',
      patternMap: '/textures/saturnringpattern.gif',
      fallbackStops: [[0, '#4a3a26'], [0.35, '#c2ab84'], [0.6, '#efe2c6'], [1, '#8a7758']],
    },
    orbitColor: '#e2cc97',
    facts: {
      Durchmesser: '116.460 km (ohne Ringe)',
      'Mittl. Sonnenabstand': '1,43 Mrd. km (9,54 AE)',
      Umlaufzeit: '29,46 Jahre',
      Achsneigung: '26,73°',
      Monde: '146 (u. a. Titan, Enceladus)',
    },
    moons: [
      {
        id: 'enceladus',
        name: 'Enceladus',
        parentId: 'saturn',
        radiusKm: 252.1,
        artisticRadius: 0.13,
        artisticDistance: 6.9,
        realSemiMajorKm: 238_042,
        orbitalDays: 1.370218,
        inclinationDeg: 0.02,
        eccentricity: 0.0047,
        ascendingNodeDeg: 40,
        initialMeanAnomalyDeg: 60,
        color: '#eff4fa',
        seed: 97,
        map: '/textures/moons/enceladus.jpg',
        roughness: 0.55,
        source: 'kepler',
        facts: {
          Durchmesser: '504 km',
          'Abstand zu Saturn': '238.042 km',
          Umlaufzeit: '1,37 Tage',
          Besonderheit: 'Eis-Geysire & Ozean',
        },
      },
      {
        id: 'titan',
        name: 'Titan',
        parentId: 'saturn',
        radiusKm: 2574.7,
        artisticRadius: 0.29,
        artisticDistance: 8.2,
        realSemiMajorKm: 1_221_870,
        orbitalDays: 15.94542,
        inclinationDeg: 0.35,
        eccentricity: 0.0288,
        ascendingNodeDeg: 28,
        initialMeanAnomalyDeg: 215,
        color: '#d49b3b',
        seed: 95,
        map: '/textures/moons/titan.jpg',
        roughness: 0.72,
        atmosphere: {
          color: '#f0b65a',
          sunsetColor: '#e07b28',
          intensity: 0.85,
          power: 2.6,
          scale: 1.055,
        },
        source: 'kepler',
        facts: {
          Durchmesser: '5.149 km',
          'Abstand zu Saturn': '1,22 Mio. km',
          Umlaufzeit: '15,95 Tage',
          Besonderheit: 'Dichte Stickstoff-Atmosphäre',
        },
      },
      {
        id: 'mimas',
        name: 'Mimas',
        parentId: 'saturn',
        radiusKm: 198.2,
        artisticRadius: 0.12,
        artisticDistance: 4.65,
        realSemiMajorKm: 185_539,
        orbitalDays: 0.942422,
        inclinationDeg: 1.57,
        eccentricity: 0.0196,
        ascendingNodeDeg: 173,
        initialMeanAnomalyDeg: 45,
        color: '#cfd2d8',
        seed: 103,
        source: 'kepler',
        facts: {
          Durchmesser: '396 km',
          'Abstand zu Saturn': '185.539 km',
          Umlaufzeit: '22 Std. 37 Min.',
          Besonderheit: '130-km-Herschel-Krater („Todesstern“)',
        },
      },
      {
        id: 'iapetus',
        name: 'Iapetus',
        parentId: 'saturn',
        radiusKm: 734.5,
        artisticRadius: 0.18,
        artisticDistance: 10.6,
        realSemiMajorKm: 3_560_820,
        orbitalDays: 79.3215,
        inclinationDeg: 15.47,
        eccentricity: 0.0286,
        ascendingNodeDeg: 139,
        initialMeanAnomalyDeg: 140,
        color: '#c4b8a8',
        seed: 104,
        source: 'kepler',
        facts: {
          Durchmesser: '1.469 km',
          'Abstand zu Saturn': '3,56 Mio. km',
          Umlaufzeit: '79,3 Tage',
          Besonderheit: 'Schwarz-weiß geteilte Hemisphären & 20-km-Äquatorgrat',
        },
      },
    ],
  },
  {
    id: 'uranus',
    name: 'Uranus',
    body: Astronomy.Body.Uranus,
    radiusKm: 25_362,
    artisticRadius: 1.9,
    artisticDistance: 72.0,
    au: 19.189165,
    orbitalDays: 30685.4,
    rotHours: -17.24,
    tiltDeg: 97.77,
    roughness: 0.82,
    seed: 61,
    bands: 5,
    turbulence: 0.7,
    map: '/textures/uranus_2k.jpg',
    fallbackStops: [[0, '#2b7a86'], [0.4, '#63c2cc'], [0.7, '#9fe0e6'], [1, '#d3f2f5']],
    atmosphere: {
      color: '#7edce8',
      intensity: 0.35,
      power: 3.5,
      scale: 1.028,
    },
    ring: {
      innerRatio: 1.48,
      outerRatio: 2.02,
      opacity: 0.45,
      colorMap: '/textures/uranusringcolour.jpg',
      fallbackStops: [[0, '#2c4a52'], [0.5, '#8fc9d2'], [1, '#3d6670']],
    },
    orbitColor: '#76cfd8',
    facts: {
      Durchmesser: '50.724 km',
      'Mittl. Sonnenabstand': '2,87 Mrd. km (19,2 AE)',
      Umlaufzeit: '84,0 Jahre',
      Achsneigung: '97,77° (rollt auf der Bahn)',
      Monde: '28',
    },
    moons: [
      {
        id: 'miranda',
        name: 'Miranda',
        parentId: 'uranus',
        radiusKm: 235.8,
        artisticRadius: 0.12,
        artisticDistance: 3.15,
        realSemiMajorKm: 129_390,
        orbitalDays: 1.413479,
        inclinationDeg: 4.23,
        eccentricity: 0.0013,
        ascendingNodeDeg: 326,
        initialMeanAnomalyDeg: 280,
        color: '#b8bfc7',
        seed: 105,
        source: 'kepler',
        facts: {
          Durchmesser: '472 km',
          'Abstand zu Uranus': '129.390 km',
          Umlaufzeit: '1,41 Tage',
          Besonderheit: 'Verona Rupes (bis 20 km hohe Steilklippe)',
        },
      },
      {
        id: 'titania',
        name: 'Titania',
        parentId: 'uranus',
        radiusKm: 788.4,
        artisticRadius: 0.17,
        artisticDistance: 4.5,
        realSemiMajorKm: 435_910,
        orbitalDays: 8.706234,
        inclinationDeg: 0.34,
        eccentricity: 0.0011,
        ascendingNodeDeg: 99,
        initialMeanAnomalyDeg: 110,
        color: '#b6aeb0',
        seed: 98,
        map: '/textures/moons/titania.jpg',
        source: 'kepler',
        facts: {
          Durchmesser: '1.577 km',
          'Abstand zu Uranus': '435.910 km',
          Umlaufzeit: '8,71 Tage',
        },
      },
    ],
  },
  {
    id: 'neptune',
    name: 'Neptun',
    body: Astronomy.Body.Neptune,
    radiusKm: 24_622,
    artisticRadius: 1.85,
    artisticDistance: 85.0,
    au: 30.069923,
    orbitalDays: 60189.0,
    rotHours: 16.11,
    tiltDeg: 28.32,
    roughness: 0.82,
    seed: 73,
    bands: 6,
    turbulence: 1.1,
    map: '/textures/neptune_2k.jpg',
    fallbackStops: [[0, '#12306e'], [0.4, '#2a55b8'], [0.72, '#6f9be8'], [1, '#c3d9ff']],
    atmosphere: {
      color: '#5b90ff',
      intensity: 0.42,
      power: 3.4,
      scale: 1.03,
    },
    orbitColor: '#5c8cff',
    facts: {
      Durchmesser: '49.244 km',
      'Mittl. Sonnenabstand': '4,50 Mrd. km (30,1 AE)',
      Umlaufzeit: '164,8 Jahre',
      Achsneigung: '28,32°',
      Monde: '16 (u. a. Triton)',
    },
    moons: [
      {
        id: 'triton',
        name: 'Triton',
        parentId: 'neptune',
        radiusKm: 1353.4,
        artisticRadius: 0.21,
        artisticDistance: 3.7,
        realSemiMajorKm: 354_759,
        orbitalDays: -5.876854, // retrograde
        inclinationDeg: 156.885,
        eccentricity: 0.000016,
        ascendingNodeDeg: 177,
        initialMeanAnomalyDeg: 45,
        color: '#c9cfd6',
        seed: 96,
        map: '/textures/moons/triton.jpg',
        roughness: 0.75,
        source: 'kepler',
        facts: {
          Durchmesser: '2.707 km',
          'Abstand zu Neptun': '354.759 km',
          Umlaufzeit: '5,88 Tage (rückläufig)',
        },
      },
    ],
  },
];

export const ALL_MOONS: MoonDefinition[] = PLANETS.flatMap((p) => p.moons);
