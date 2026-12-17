import * as THREE from 'three';
import { latLonToSphereLocal } from './earthTileMath.ts';

export type LunarProgram = 'apollo' | 'robotic' | 'artemis';

export interface LunarLandingSite {
  id: string;
  name: string;
  shortLabel: string;
  year: string;
  program: LunarProgram;
  region: string;
  latDeg: number;
  lonDeg: number;
  accentColor: string;
  accentHex: number;
  landerName: string;
  priority: number;
  description: string;
  facts: Record<string, string>;
}

export const LUNAR_LANDING_SITES: readonly LunarLandingSite[] = [
  {
    id: 'apollo-11',
    name: 'Apollo 11 · Tranquility Base',
    shortLabel: 'Apollo 11',
    year: '1969',
    program: 'apollo',
    region: 'Mare Tranquillitatis',
    latDeg: 0.674,
    lonDeg: 23.473,
    accentColor: '#ffd26a',
    accentHex: 0xffd26a,
    landerName: 'LM „Eagle“ (Armstrong, Aldrin)',
    priority: 10,
    description:
      'Erste bemannte Mondlandung am 20. Juli 1969 in der Basalt-Ebene des Meeres der Ruhe; 21,55 kg Mondgestein zur Erde gebracht.',
    facts: {
      Landung: '20. Juli 1969',
      Region: 'Mare Tranquillitatis',
      Koordinaten: '0,67° N, 23,47° O',
      Landemodul: 'LM-5 Eagle',
    },
  },
  {
    id: 'apollo-12',
    name: 'Apollo 12 · Oceanus Procellarum',
    shortLabel: 'Apollo 12',
    year: '1969',
    program: 'apollo',
    region: 'Oceanus Procellarum',
    latDeg: -3.012,
    lonDeg: -23.422,
    accentColor: '#ffd26a',
    accentHex: 0xffd26a,
    landerName: 'LM „Intrepid“ (Conrad, Bean)',
    priority: 5,
    description:
      'Präzisionslandung nur 163 m neben der 1967 gelandeten Raumsonde Surveyor 3 im westlichen Ozean der Stürme.',
    facts: {
      Landung: '19. November 1969',
      Region: 'Oceanus Procellarum',
      Koordinaten: '3,01° S, 23,42° W',
      Landemodul: 'LM-6 Intrepid',
    },
  },
  {
    id: 'apollo-14',
    name: 'Apollo 14 · Fra Mauro',
    shortLabel: 'Apollo 14',
    year: '1971',
    program: 'apollo',
    region: 'Fra-Mauro-Hochland',
    latDeg: -3.645,
    lonDeg: -17.471,
    accentColor: '#ffd26a',
    accentHex: 0xffd26a,
    landerName: 'LM „Antares“ (Shepard, Mitchell)',
    priority: 4,
    description:
      'Landung auf den uralten Auswurfmassen des Imbrium-Beckens; Alan Shepard schlug hier zwei legendäre Golfbälle.',
    facts: {
      Landung: '5. Februar 1971',
      Region: 'Fra Mauro',
      Koordinaten: '3,65° S, 17,47° W',
      Landemodul: 'LM-8 Antares',
    },
  },
  {
    id: 'apollo-15',
    name: 'Apollo 15 · Hadley-Rille',
    shortLabel: 'Apollo 15',
    year: '1971',
    program: 'apollo',
    region: 'Palus Putredinis / Apenninen',
    latDeg: 26.132,
    lonDeg: 3.634,
    accentColor: '#ffd26a',
    accentHex: 0xffd26a,
    landerName: 'LM „Falcon“ + LRV-Rover',
    priority: 9,
    description:
      'Erste J-Mission mit Lunar Roving Vehicle am Fuße der 4.000 m hohen Mondapenninen und der geschwungenen Hadley-Rille.',
    facts: {
      Landung: '30. Juli 1971',
      Region: 'Hadley-Apenninen',
      Koordinaten: '26,13° N, 3,63° O',
      Landemodul: 'LM-10 Falcon + LRV-1',
    },
  },
  {
    id: 'apollo-16',
    name: 'Apollo 16 · Descartes-Hochland',
    shortLabel: 'Apollo 16',
    year: '1972',
    program: 'apollo',
    region: 'Descartes-Hochland',
    latDeg: -8.973,
    lonDeg: 15.5,
    accentColor: '#ffd26a',
    accentHex: 0xffd26a,
    landerName: 'LM „Orion“ + LRV-2',
    priority: 4,
    description:
      'Einzige Apollo-Landung tief im hellen, stark verkraterten Mondhochland; Beweis für Einschlagsbrekzien statt Vulkanismus.',
    facts: {
      Landung: '21. April 1972',
      Region: 'Descartes-Hochland',
      Koordinaten: '8,97° S, 15,50° O',
      Landemodul: 'LM-11 Orion',
    },
  },
  {
    id: 'apollo-17',
    name: 'Apollo 17 · Taurus-Littrow',
    shortLabel: 'Apollo 17',
    year: '1972',
    program: 'apollo',
    region: 'Taurus-Littrow-Tal',
    latDeg: 20.191,
    lonDeg: 30.772,
    accentColor: '#ffd26a',
    accentHex: 0xffd26a,
    landerName: 'LM „Challenger“ + LRV-3',
    priority: 8,
    description:
      'Bisher letzte bemannte Mondlandung (mit Geologe Harrison Schmitt); 35,9 km Fahrstrecke und 110,5 kg Probenmaterial.',
    facts: {
      Landung: '11. Dezember 1972',
      Region: 'Taurus-Littrow',
      Koordinaten: '20,19° N, 30,77° O',
      Landemodul: 'LM-12 Challenger',
    },
  },
  {
    id: 'lunokhod-1',
    name: 'Luna 17 / Lunochod 1',
    shortLabel: 'Lunochod 1',
    year: '1970',
    program: 'robotic',
    region: 'Mare Imbrium (Westrand)',
    latDeg: 38.24,
    lonDeg: -35.0,
    accentColor: '#6ce5ff',
    accentHex: 0x6ce5ff,
    landerName: 'Erster Mondrover (10,5 km)',
    priority: 6,
    description:
      'Erster ferngesteuerter Rover auf einem fremden Himmelskörper – fuhr 1970/71 zehn Monate lang 10,54 km durch das Regenmeer.',
    facts: {
      Landung: '17. November 1970',
      Region: 'Mare Imbrium',
      Koordinaten: '38,24° N, 35,00° W',
      Gerät: 'Lunochod 1 (8 Räder)',
    },
  },
  {
    id: 'change-4',
    name: "Chang'e 4 · Mondrückseite",
    shortLabel: "Chang'e 4",
    year: '2019',
    program: 'robotic',
    region: 'Von-Kármán-Krater (SPA-Becken)',
    latDeg: -45.457,
    lonDeg: 177.589,
    accentColor: '#6ce5ff',
    accentHex: 0x6ce5ff,
    landerName: 'Lander + Rover Yutu-2',
    priority: 8,
    description:
      'Weltweit erste weiche Landung auf der erdabgewandten Mondrückseite mitten im gigantischen Südpol-Aitken-Becken.',
    facts: {
      Landung: '3. Januar 2019',
      Region: 'Von-Kármán-Krater',
      Koordinaten: '45,46° S, 177,59° O',
      Rover: 'Yutu-2 (Jade-Hase 2)',
    },
  },
  {
    id: 'chandrayaan-3',
    name: 'Chandrayaan-3 · Shiv Shakti',
    shortLabel: 'Chandrayaan-3',
    year: '2023',
    program: 'robotic',
    region: 'Südpolregion',
    latDeg: -69.373,
    lonDeg: 32.319,
    accentColor: '#6ce5ff',
    accentHex: 0x6ce5ff,
    landerName: 'Vikram-Lander + Pragyan-Rover',
    priority: 7,
    description:
      'Erste erfolgreiche weiche Landung in der hohen Südpolregion des Mondes am 23. August 2023 mit Schwefel-Nachweis vor Ort.',
    facts: {
      Landung: '23. August 2023',
      Region: 'Shiv Shakti Point (Südpol)',
      Koordinaten: '69,37° S, 32,32° O',
      Gerät: 'Vikram & Pragyan',
    },
  },
  {
    id: 'artemis-3',
    name: 'Artemis III · Shackleton-Region',
    shortLabel: 'Artemis III',
    year: 'Zielregion',
    program: 'artemis',
    region: 'Shackleton-Kraterrand (Südpol)',
    latDeg: -89.5,
    lonDeg: 0.0,
    accentColor: '#a896ff',
    accentHex: 0xa896ff,
    landerName: 'NASA-Südpol-Kandidatenzone',
    priority: 9,
    description:
      'Ausgewählte Zielregion nahe dem dauerbeschatteten Kraterboden von Shackleton mit Wassereis-Vorkommen und Gipfeln ewigen Lichts.',
    facts: {
      Programm: 'NASA Artemis III',
      Region: 'Mond-Südpol (Shackleton)',
      Koordinaten: '89,50° S, 0,00°',
      Fokus: 'Wassereis & Dauerlicht-Kämme',
    },
  },
];

interface MarkerHandle {
  site: LunarLandingSite;
  anchor: THREE.Group;
  ringMat: THREE.MeshBasicMaterial;
  beaconMat: THREE.MeshBasicMaterial;
  coreMat: THREE.MeshBasicMaterial;
  phase: number;
}

export class LunarSitesLayer {
  public readonly group = new THREE.Group();
  public readonly sites = LUNAR_LANDING_SITES;
  public readonly localDirs = new Map<string, THREE.Vector3>();

  private readonly markers: MarkerHandle[] = [];
  private readonly sharedMaterials: THREE.Material[] = [];

  constructor() {
    this.group.name = 'LunarLandingSites';
    this.group.visible = false;

    const ringGeo = new THREE.RingGeometry(0.55, 0.92, 28);
    ringGeo.rotateX(-Math.PI / 2);
    const dotGeo = new THREE.SphereGeometry(0.18, 12, 8);
    const stemGeo = new THREE.CylinderGeometry(0.032, 0.045, 0.9, 8);
    stemGeo.translate(0, 0.45, 0);

    // Miniature Apollo LM geometry shared cleanly across Apollo markers
    const descentGeo = new THREE.CylinderGeometry(0.24, 0.28, 0.22, 8);
    const ascentGeo = new THREE.BoxGeometry(0.26, 0.22, 0.26);
    const legGeo = new THREE.CylinderGeometry(0.025, 0.025, 0.34, 6);
    const dishGeo = new THREE.ConeGeometry(0.12, 0.14, 10, 1, true);

    const goldFoilMat = new THREE.MeshStandardMaterial({
      color: 0xf4bd46,
      metalness: 0.78,
      roughness: 0.28,
      emissive: 0x3b2805,
      emissiveIntensity: 0.45,
      transparent: true,
      opacity: 1,
    });
    const silverMat = new THREE.MeshStandardMaterial({
      color: 0xdce4ee,
      metalness: 0.72,
      roughness: 0.3,
      emissive: 0x1a2433,
      emissiveIntensity: 0.35,
      transparent: true,
      opacity: 1,
    });
    const solarCyanMat = new THREE.MeshStandardMaterial({
      color: 0x4ec4ff,
      metalness: 0.65,
      roughness: 0.25,
      emissive: 0x154b7a,
      emissiveIntensity: 0.55,
      transparent: true,
      opacity: 1,
    });
    this.sharedMaterials.push(goldFoilMat, silverMat, solarCyanMat);

    const upVec = new THREE.Vector3(0, 1, 0);
    this.sites.forEach((site, idx) => {
      const latRad = THREE.MathUtils.degToRad(site.latDeg);
      const lonRad = THREE.MathUtils.degToRad(site.lonDeg);
      const [lx, ly, lz] = latLonToSphereLocal(latRad, lonRad, 1);
      const normalDir = new THREE.Vector3(lx, ly, lz).normalize();
      this.localDirs.set(site.id, normalDir);

      const anchor = new THREE.Group();
      anchor.position.copy(normalDir).multiplyScalar(1.0075);
      anchor.quaternion.setFromUnitVectors(upVec, normalDir);

      const ringMat = new THREE.MeshBasicMaterial({
        color: site.accentHex,
        transparent: true,
        opacity: 0.78,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
        toneMapped: false,
      });
      const ring = new THREE.Mesh(ringGeo, ringMat);
      ring.position.y = 0.02;
      ring.renderOrder = 6;

      const coreMat = new THREE.MeshBasicMaterial({
        color: site.accentHex,
        transparent: true,
        opacity: 0.95,
        toneMapped: false,
      });
      const coreDot = new THREE.Mesh(dotGeo, coreMat);
      coreDot.position.y = 0.1;

      const beaconMat = new THREE.MeshBasicMaterial({
        color: site.accentHex,
        transparent: true,
        opacity: 0.45,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
      });
      const stem = new THREE.Mesh(stemGeo, beaconMat);

      // Build distinct miniature lander silhouette per program
      const lander = new THREE.Group();
      lander.position.y = 0.24;
      if (site.program === 'apollo') {
        const desc = new THREE.Mesh(descentGeo, goldFoilMat);
        desc.position.y = 0.14;
        const asc = new THREE.Mesh(ascentGeo, silverMat);
        asc.position.y = 0.36;
        lander.add(desc, asc);
        for (let k = 0; k < 4; k++) {
          const ang = (k * Math.PI) / 2 + Math.PI / 4;
          const leg = new THREE.Mesh(legGeo, goldFoilMat);
          leg.position.set(Math.cos(ang) * 0.24, 0.04, Math.sin(ang) * 0.24);
          leg.rotation.z = -Math.cos(ang) * 0.55;
          leg.rotation.x = Math.sin(ang) * 0.55;
          lander.add(leg);
        }
      } else {
        const body = new THREE.Mesh(
          new THREE.CylinderGeometry(0.19, 0.24, 0.24, 6),
          site.program === 'artemis' ? silverMat : solarCyanMat
        );
        body.position.y = 0.14;
        const dish = new THREE.Mesh(dishGeo, silverMat);
        dish.position.y = 0.34;
        dish.rotation.x = Math.PI;
        lander.add(body, dish);
      }

      anchor.add(ring, coreDot, stem, lander);
      this.group.add(anchor);
      this.markers.push({
        site,
        anchor,
        ringMat,
        beaconMat,
        coreMat,
        phase: idx * 0.72,
      });
    });
  }

  public update(elapsedSec: number, camDist: number, moonWorldR: number): void {
    const ratio = camDist / Math.max(1e-4, moonWorldR);
    const fade = THREE.MathUtils.smoothstep(12.5 - ratio, 0.0, 3.8);
    if (fade <= 0.005) {
      this.group.visible = false;
      return;
    }
    this.group.visible = true;

    // Gentle distance-responsive scale so Apollo LMs stay crisp without crowding close-ups
    const markerScale = THREE.MathUtils.clamp(ratio * 0.0115, 0.012, 0.055);
    for (const m of this.sharedMaterials) {
      (m as THREE.MeshStandardMaterial).opacity = fade;
    }

    for (const h of this.markers) {
      h.anchor.scale.setScalar(markerScale);
      const pulse = 0.62 + 0.38 * Math.sin(elapsedSec * 2.4 + h.phase);
      h.ringMat.opacity = fade * 0.82 * pulse;
      h.coreMat.opacity = fade * 0.96;
      h.beaconMat.opacity = fade * 0.42;
    }
  }
}
