import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { createAwningPanel, createWindowGlass } from './coastalArchitecture.ts';
import { applySeaBreeze, createCoastalCrown, createWillowSprays } from './coastalVegetation.ts';
import type { CoastalUniforms } from '../shaders/geltingSky.ts';
import { loadRawGlbTemplate, mergeStaticMeshesByMaterial } from './modelLoader.ts';
import { makeRandom } from './proceduralTextures.ts';

export interface CampgroundRoadSegment {
  id: string;
  label: string;
  surface: 'asphalt' | 'gravel' | 'spur';
  u0: number;
  z0: number;
  u1: number;
  z1: number;
  widthM: number;
}

export interface CampgroundZoneSpec {
  id: string;
  label: string;
  kind: 'wiese' | 'dauerstellplatz' | 'sportfeld';
  minU: number;
  maxU: number;
  minZ: number;
  maxZ: number;
}

export interface DauerstellplatzPitch {
  id: string;
  zoneId: string;
  u: number;
  z: number;
  yawRad: number;
  vorzeltTone: 'cream' | 'slate-blue' | 'warm-grey';
  isUserPitch?: boolean;
}

export interface CampgroundGrabenSegment {
  id: string;
  label: string;
  u0: number;
  z0: number;
  u1: number;
  z1: number;
  widthM: number;
}

export interface CampgroundGrabenBridge {
  id: string;
  label: string;
  u: number;
  z: number;
  widthM: number;
  lengthM: number;
  yawRad: number;
}

/** Local water surface before the campground's inland grade is applied. */
export const CAMPGROUND_GRABEN_WATER_Y = -3.425;

/**
 * Complete 3-sided perimeter drainage ditch ("Graben") wrapping Campingplatz Ostseesonne
 * from the NW Schöpfwerk dike toe, behind all SW/SE Dauerstellplätze back to the SE dike toe,
 * plus the NW canal separating Sportfeld (F) from Wertstoffhof (O) & Parkplatz (P).
 */
export const CAMPGROUND_GRABEN_SEGMENTS: readonly CampgroundGrabenSegment[] = [
  { id: 'graben-nw-schoepfwerk', label: 'Nordwest-Graben (Schöpfwerk → SW-Ecke)', u0: -64.0, z0: 14.0, u1: -64.0, z1: 152.5, widthM: 3.0 },
  { id: 'graben-sw-haupt', label: 'Südwest-Graben (hinter 147–131 & Platz 162)', u0: -64.0, z0: 152.5, u1: 52.0, z1: 152.5, widthM: 3.2 },
  { id: 'graben-se-knick-nord', label: 'Graben-Knick an der Wilden Wiese (131a)', u0: 52.0, z0: 152.5, u1: 54.0, z1: 134.0, widthM: 2.8 },
  { id: 'graben-se-sued', label: 'Südost-Graben Südseite (38–29)', u0: 54.0, z0: 134.0, u1: 119.0, z1: 134.0, widthM: 3.0 },
  { id: 'graben-se-flanke', label: 'Südost-Graben Flanke zum Deich (28–16)', u0: 119.0, z0: 134.0, u1: 122.0, z1: 15.0, widthM: 2.8 },
  { id: 'graben-sportfeld-kanal', label: 'Sportfeld-Trenn-Graben (Sportfeld F / Parkplatz P)', u0: -64.0, z0: 48.5, u1: -88.0, z1: 50.5, widthM: 2.0 },
];

export const CAMPGROUND_GRABEN_BRIDGES: readonly CampgroundGrabenBridge[] = [
  { id: 'bridge-wertstoffhof', label: 'Zufahrt Wertstoffhof (O) & Parkplatz (P)', u: -64.0, z: 57.0, widthM: 4.2, lengthM: 5.2, yawRad: 0.48 },
  { id: 'bridge-wilde-wiese', label: 'Übergang Wilde Wiese (bei Platz 131)', u: 49.5, z: 152.5, widthM: 3.6, lengthM: 5.4, yawRad: Math.PI * 0.5 },
];

/**
 * Jan's permanent pitch ("Platz 162") at Campingplatz Ostseesonne (2026 Lageplan),
 * located at the NW-SW corner of the 161-172 Dauerstellplatz block at Querweg 2 x Äußerer Randweg.
 */
export const OSTSEESONNE_PLATZ_162_LOCAL = {
  u: 2.0,
  z: 126.0,
  standU: -4.8,
  standZ: 133.5,
  standAzDeg: 88,
  standElDeg: -4,
} as const;

const campgroundBaseY = -3.55;
const grade = (-1 - campgroundBaseY) / (OSTSEESONNE_PLATZ_162_LOCAL.standZ - 14);

export function campgroundElevationM(z: number): number {
  return campgroundBaseY + (OSTSEESONNE_PLATZ_162_LOCAL.standZ - z) * grade;
}

// Shear only Y: all road ends, wheel contacts and planted roots follow the same
// plane as the walk surface, without tilting the tree trunks or shifting the plan.
export function gradeCampground(group: THREE.Group): void {
  group.matrixAutoUpdate = false;
  group.matrix.makeShear(0, 0, 0, 0, 0, -grade);
  group.matrix.setPosition(0, campgroundElevationM(0) - campgroundBaseY, 0);
  group.matrixWorldNeedsUpdate = true;
}

export const CAMPGROUND_ENTRY = { u: -43.5, width: 6.2, rampStartZ: 22.8, endZ: 39 } as const;

export const SANITAER_2_LOCAL = {
  u: 55.0,
  z: 58.0,
  widthM: 12.6,
  depthM: 7.0,
} as const;

/**
 * Campground path and lane network modeled after Camping_Ostseesonne_Lageplan_2026_web.pdf
 * and Esri World Imagery. Coordinates are in GeltingDikeScene.coastGroup meters.
 */
export const CAMPGROUND_ROADS: readonly CampgroundRoadSegment[] = [
  { id: 'hauptweg-asphalt', label: 'Zufahrt & Hauptweg (Schranke → Sanitär II)', surface: 'asphalt', u0: CAMPGROUND_ENTRY.u, z0: CAMPGROUND_ENTRY.endZ, u1: 49.0, z1: 42.0, widthM: 4.6 },
  { id: 'querweg-1-nw', label: 'Querweg West (Plätze 105–147)', surface: 'gravel', u0: -39.0, z0: 39.0, u1: -39.0, z1: 136.0, widthM: 3.4 },
  { id: 'querweg-2-mitte', label: 'Querweg Mitte (an Platz 162 vorbei)', surface: 'gravel', u0: -4.0, z0: 40.5, u1: -4.0, z1: 136.0, widthM: 3.4 },
  { id: 'querweg-3-sanitaer', label: 'Querweg Ost (Sanitär II → 121–170)', surface: 'gravel', u0: 48.5, z0: 42.0, u1: 48.5, z1: 136.0, widthM: 3.4 },
  { id: 'innerer-laengsweg', label: 'Mittlerer Längsweg (111–161)', surface: 'gravel', u0: -39.0, z0: 96.0, u1: 48.5, z1: 96.0, widthM: 3.4 },
  { id: 'aeusserer-randweg', label: 'Äußerer Randweg am Graben (131–172)', surface: 'gravel', u0: -41.0, z0: 136.0, u1: 50.0, z1: 136.0, widthM: 3.5 },
  { id: 'se-ring-nord', label: 'Ostsee-Seitenweg Südost (16–26)', surface: 'gravel', u0: 49.0, z0: 42.0, u1: 116.0, z1: 36.0, widthM: 3.2 },
  { id: 'se-ring-ost', label: 'Südost-Schleife Außen (21–31)', surface: 'gravel', u0: 116.0, z0: 36.0, u1: 116.0, z1: 74.0, widthM: 3.2 },
  { id: 'se-ring-sued', label: 'Südost-Querweg (Bootslager R → Sanitär II)', surface: 'gravel', u0: 116.0, z0: 74.0, u1: 48.5, z1: 76.0, widthM: 3.2 },
  { id: 'nw-wertstoff-weg', label: 'Zufahrt Wertstoffhof (O) & Parkplatz (P)', surface: 'gravel', u0: -39.0, z0: 44.0, u1: -66.0, z1: 58.0, widthM: 3.0 },

  // Gras- und Schotter-Stichwege in die Wiesen & Buchten
  { id: 'deich-stich-1', label: 'Deichwiese Stichweg West', surface: 'spur', u0: -10.0, z0: 39.8, u1: -10.0, z1: 24.0, widthM: 2.6 },
  { id: 'deich-stich-2', label: 'Deichwiese Stichweg Mitte', surface: 'spur', u0: 20.0, z0: 40.8, u1: 20.0, z1: 24.0, widthM: 2.6 },
  { id: 'deich-stich-3', label: 'Deichwiese Stichweg Ost', surface: 'spur', u0: 42.0, z0: 41.6, u1: 42.0, z1: 24.0, widthM: 2.6 },
  { id: 'wiese-stich-nord', label: 'Mittelwiese Stichweg Nord (67–84)', surface: 'spur', u0: -4.0, z0: 56.0, u1: 41.0, z1: 56.0, widthM: 2.6 },
  { id: 'wiese-stich-sued', label: 'Mittelwiese Stichweg Süd (52–74)', surface: 'spur', u0: -4.0, z0: 72.0, u1: 41.0, z1: 72.0, widthM: 2.6 },
  { id: 'block162-stich-165a', label: 'Stichweg 165a / 166a', surface: 'spur', u0: 15.0, z0: 136.0, u1: 15.0, z1: 118.0, widthM: 2.6 },
  { id: 'se-stich-sued-1', label: 'Südost Stichweg West (36–43)', surface: 'spur', u0: 66.0, z0: 75.5, u1: 66.0, z1: 102.0, widthM: 2.6 },
  { id: 'se-stich-sued-2', label: 'Südost Stichweg Ost (44–51)', surface: 'spur', u0: 94.0, z0: 74.8, u1: 94.0, z1: 102.0, widthM: 2.6 },
];

/**
 * Distinct functional areas of Campingplatz Ostseesonne: open summer motorhome meadows (Wiesen)
 * versus hedged permanent-caravan sectors (Dauerstellplätze) and Sportfeld F.
 */
export const CAMPGROUND_ZONES: readonly CampgroundZoneSpec[] = [
  { id: 'deich-wiese-vorn', label: 'Deichwiese vorn (Plätze 1a–15, Sommer-Womos)', kind: 'wiese', minU: -18, maxU: 54, minZ: 14, maxZ: 35 },
  { id: 'wiese-nord-mitte', label: 'Wiese Nord-Mitte (Plätze 75–88a)', kind: 'wiese', minU: -36, maxU: -7, minZ: 43, maxZ: 80 },
  { id: 'grosse-mittelwiese', label: 'Große Mittelwiese (Plätze 52–74)', kind: 'wiese', minU: 0, maxU: 45, minZ: 44, maxZ: 82 },
  { id: 'west-wiese', label: 'West-Wiese (Plätze 153–160 ggü. Platz 162)', kind: 'wiese', minU: -36, maxU: -7, minZ: 99, maxZ: 133 },

  { id: 'graben-reihe-sw', label: 'Dauerstellplätze SW-Graben (131–147)', kind: 'dauerstellplatz', minU: -44, maxU: 48, minZ: 139, maxZ: 152 },
  { id: 'nw-hecken-reihe', label: 'Dauerstellplätze NW-Heckenreihe (94–110)', kind: 'dauerstellplatz', minU: -60, maxU: -42, minZ: 46, maxZ: 132 },
  { id: 'mittlere-hecken-reihe', label: 'Dauerstellplätze Mittlere Heckenreihe (111–120)', kind: 'dauerstellplatz', minU: -36, maxU: 45, minZ: 82, maxZ: 93 },
  { id: 'block-161-172', label: 'Dauerstellplätze Block 161–172 (mit Platz 162)', kind: 'dauerstellplatz', minU: -1, maxU: 45, minZ: 99, maxZ: 133 },
  { id: 'se-dauerplaetze', label: 'Dauerstellplätze Südost (16–51 & 121–130)', kind: 'dauerstellplatz', minU: 52, maxU: 120, minZ: 18, maxZ: 132 },

  { id: 'sportfeld-f', label: 'Sportfeld (F) & Tischtennis (E)', kind: 'sportfeld', minU: -76, maxU: -48, minZ: 18, maxZ: 46 },
];

// Follow the seaward face of the hedge at z = 83, leaving the cross lanes open.
export const CAMPGROUND_TREE_ROW: readonly [u: number, z: number, height: number, species: 'alder' | 'willow'][] = [
  [-44, 82.2, 3.2, 'alder'], [-34, 82.5, 3.6, 'alder'], [-29, 82.4, 3.3, 'willow'],
  [-24, 82.6, 3.5, 'alder'], [-19, 82.3, 3.8, 'alder'], [-14, 82.5, 3.2, 'willow'],
  [-9, 82.4, 3.4, 'alder'], [1, 82.6, 3.2, 'willow'], [6, 82.3, 3.7, 'alder'],
  [11, 82.5, 3.9, 'alder'], [17, 82.3, 3.6, 'alder'], [22, 82.4, 3.4, 'willow'],
  [27, 82.5, 3.5, 'willow'], [32, 82.6, 3.2, 'alder'], [37, 82.4, 3.7, 'alder'],
  [43, 82.5, 3.2, 'willow'], [52, 82.4, 3.6, 'alder'],
  [61, 82.3, 3.4, 'alder'], [72, 82.5, 3.3, 'willow'], [82, 82.4, 3.8, 'alder'],
  [89, 82.3, 3.4, 'alder'], [99, 82.5, 3.2, 'willow'], [110, 82.4, 3.6, 'alder'],
];

/**
 * 52 permanent Dauerstellplatz pitches across all 5 permanent sectors, anchored at Plaza 162.
 * Each coordinate is verified clear of all road segments and open summer motorhome meadows.
 */
export const DAUERSTELLPLATZ_PITCHES: readonly DauerstellplatzPitch[] = [
  // Block 161-172 (Jan's Platz 162 at the NW-SW corner)
  { id: '162', zoneId: 'block-161-172', u: OSTSEESONNE_PLATZ_162_LOCAL.u, z: OSTSEESONNE_PLATZ_162_LOCAL.z, yawRad: Math.PI * 0.5, vorzeltTone: 'slate-blue', isUserPitch: true },
  { id: '163', zoneId: 'block-161-172', u: 2.0, z: 115.0, yawRad: Math.PI * 0.5, vorzeltTone: 'cream' },
  { id: '161', zoneId: 'block-161-172', u: 2.0, z: 104.0, yawRad: Math.PI * 0.5, vorzeltTone: 'warm-grey' },
  { id: '164', zoneId: 'block-161-172', u: 15.0, z: 104.0, yawRad: Math.PI, vorzeltTone: 'slate-blue' },
  { id: '166', zoneId: 'block-161-172', u: 9.0, z: 129.0, yawRad: 0, vorzeltTone: 'cream' },
  { id: '165', zoneId: 'block-161-172', u: 24.0, z: 114.0, yawRad: -Math.PI * 0.5, vorzeltTone: 'warm-grey' },
  { id: '168', zoneId: 'block-161-172', u: 32.0, z: 127.0, yawRad: 0, vorzeltTone: 'slate-blue' },
  { id: '170', zoneId: 'block-161-172', u: 38.0, z: 105.0, yawRad: -Math.PI * 0.5, vorzeltTone: 'cream' },
  { id: '167', zoneId: 'block-161-172', u: 41.0, z: 118.0, yawRad: -Math.PI * 0.5, vorzeltTone: 'warm-grey' },

  // Graben-Reihe SW (131-147 along Äußerer Randweg & drainage ditch)
  { id: '140', zoneId: 'graben-reihe-sw', u: -34.0, z: 144.5, yawRad: Math.PI, vorzeltTone: 'cream' },
  { id: '139', zoneId: 'graben-reihe-sw', u: -22.0, z: 144.5, yawRad: Math.PI, vorzeltTone: 'warm-grey' },
  { id: '138', zoneId: 'graben-reihe-sw', u: -10.0, z: 144.5, yawRad: Math.PI, vorzeltTone: 'slate-blue' },
  { id: '136', zoneId: 'graben-reihe-sw', u: 2.0, z: 144.5, yawRad: Math.PI, vorzeltTone: 'cream' },
  { id: '135', zoneId: 'graben-reihe-sw', u: 14.0, z: 144.5, yawRad: Math.PI, vorzeltTone: 'warm-grey' },
  { id: '134', zoneId: 'graben-reihe-sw', u: 26.0, z: 144.5, yawRad: Math.PI, vorzeltTone: 'slate-blue' },
  { id: '132', zoneId: 'graben-reihe-sw', u: 38.0, z: 144.5, yawRad: Math.PI, vorzeltTone: 'cream' },

  // NW Heckenreihe (94-110 west of Querweg 1)
  { id: '104', zoneId: 'nw-hecken-reihe', u: -50.0, z: 56.0, yawRad: Math.PI * 0.5, vorzeltTone: 'warm-grey' },
  { id: '105', zoneId: 'nw-hecken-reihe', u: -50.0, z: 68.0, yawRad: Math.PI * 0.5, vorzeltTone: 'cream' },
  { id: '108', zoneId: 'nw-hecken-reihe', u: -50.0, z: 80.0, yawRad: Math.PI * 0.5, vorzeltTone: 'slate-blue' },
  { id: '148', zoneId: 'nw-hecken-reihe', u: -50.0, z: 92.0, yawRad: Math.PI * 0.5, vorzeltTone: 'cream' },
  { id: '146', zoneId: 'nw-hecken-reihe', u: -50.0, z: 106.0, yawRad: Math.PI * 0.5, vorzeltTone: 'warm-grey' },
  { id: '144', zoneId: 'nw-hecken-reihe', u: -50.0, z: 118.0, yawRad: Math.PI * 0.5, vorzeltTone: 'slate-blue' },
  { id: '142', zoneId: 'nw-hecken-reihe', u: -50.0, z: 130.0, yawRad: Math.PI * 0.5, vorzeltTone: 'cream' },

  // Mittlere Heckenreihe (111-120 north of Innerer Längsweg)
  { id: '112', zoneId: 'mittlere-hecken-reihe', u: -30.0, z: 87.5, yawRad: 0, vorzeltTone: 'cream' },
  { id: '114', zoneId: 'mittlere-hecken-reihe', u: -18.0, z: 87.5, yawRad: 0, vorzeltTone: 'slate-blue' },
  { id: '115', zoneId: 'mittlere-hecken-reihe', u: -10.5, z: 87.5, yawRad: 0, vorzeltTone: 'warm-grey' },
  { id: '117a', zoneId: 'mittlere-hecken-reihe', u: 6.0, z: 87.5, yawRad: 0, vorzeltTone: 'cream' },
  { id: '117', zoneId: 'mittlere-hecken-reihe', u: 18.0, z: 87.5, yawRad: 0, vorzeltTone: 'warm-grey' },
  { id: '118', zoneId: 'mittlere-hecken-reihe', u: 30.0, z: 87.5, yawRad: 0, vorzeltTone: 'slate-blue' },
  { id: '120', zoneId: 'mittlere-hecken-reihe', u: 40.5, z: 87.5, yawRad: 0, vorzeltTone: 'cream' },

  // SE Dauerstellplätze: Deichnahe Ost-Reihe (16-20a), Südost-Schleife & Innenblöcke (21-51 & 121-130)
  { id: '16', zoneId: 'se-dauerplaetze', u: 66.0, z: 23.0, yawRad: Math.PI, vorzeltTone: 'cream' },
  { id: '18', zoneId: 'se-dauerplaetze', u: 78.0, z: 23.0, yawRad: Math.PI, vorzeltTone: 'slate-blue' },
  { id: '19', zoneId: 'se-dauerplaetze', u: 90.0, z: 23.0, yawRad: Math.PI, vorzeltTone: 'warm-grey' },
  { id: '20', zoneId: 'se-dauerplaetze', u: 102.0, z: 23.0, yawRad: Math.PI, vorzeltTone: 'cream' },

  { id: '21', zoneId: 'se-dauerplaetze', u: 68.0, z: 49.0, yawRad: Math.PI, vorzeltTone: 'warm-grey' },
  { id: '22', zoneId: 'se-dauerplaetze', u: 80.0, z: 48.0, yawRad: Math.PI, vorzeltTone: 'cream' },
  { id: '24', zoneId: 'se-dauerplaetze', u: 92.0, z: 47.0, yawRad: Math.PI, vorzeltTone: 'slate-blue' },
  { id: '25a', zoneId: 'se-dauerplaetze', u: 104.0, z: 46.0, yawRad: Math.PI, vorzeltTone: 'warm-grey' },
  { id: '43', zoneId: 'se-dauerplaetze', u: 74.0, z: 62.0, yawRad: 0, vorzeltTone: 'cream' },
  { id: '45', zoneId: 'se-dauerplaetze', u: 102.0, z: 61.0, yawRad: 0, vorzeltTone: 'slate-blue' },

  { id: '40', zoneId: 'se-dauerplaetze', u: 56.0, z: 86.0, yawRad: Math.PI * 0.5, vorzeltTone: 'warm-grey' },
  { id: '37a', zoneId: 'se-dauerplaetze', u: 78.0, z: 86.0, yawRad: Math.PI * 0.5, vorzeltTone: 'cream' },
  { id: '50', zoneId: 'se-dauerplaetze', u: 106.0, z: 86.0, yawRad: -Math.PI * 0.5, vorzeltTone: 'slate-blue' },

  { id: '122', zoneId: 'se-dauerplaetze', u: 56.0, z: 106.0, yawRad: Math.PI * 0.5, vorzeltTone: 'cream' },
  { id: '36', zoneId: 'se-dauerplaetze', u: 68.0, z: 106.0, yawRad: 0, vorzeltTone: 'slate-blue' },
  { id: '34', zoneId: 'se-dauerplaetze', u: 80.0, z: 106.0, yawRad: 0, vorzeltTone: 'warm-grey' },
  { id: '32', zoneId: 'se-dauerplaetze', u: 94.0, z: 106.0, yawRad: 0, vorzeltTone: 'cream' },
  { id: '29', zoneId: 'se-dauerplaetze', u: 106.0, z: 106.0, yawRad: -Math.PI * 0.5, vorzeltTone: 'warm-grey' },

  { id: '125', zoneId: 'se-dauerplaetze', u: 58.0, z: 122.0, yawRad: 0, vorzeltTone: 'slate-blue' },
  { id: '127', zoneId: 'se-dauerplaetze', u: 72.0, z: 122.0, yawRad: 0, vorzeltTone: 'cream' },
  { id: '129', zoneId: 'se-dauerplaetze', u: 86.0, z: 122.0, yawRad: 0, vorzeltTone: 'warm-grey' },
  { id: '130', zoneId: 'se-dauerplaetze', u: 100.0, z: 122.0, yawRad: 0, vorzeltTone: 'slate-blue' },
];

export interface OstseesonneCampgroundBuildParams {
  weather: CoastalUniforms;
  shrubCrowns: ReturnType<typeof createCoastalCrown>[];
  grassMap: THREE.Texture;
  pathMat: THREE.Material;
  vorhofMat: THREE.Material;
  deckMap: THREE.Texture;
  windowMat: THREE.Material;
  solidMaterials: THREE.Material[];
}

function createVorzeltStripeTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  const stripes = 14;
  const sw = c.width / stripes;
  for (let i = 0; i < stripes; i++) {
    ctx.fillStyle =
      i % 3 === 0 ? '#eef2f5' : i % 3 === 1 ? '#1e649c' : '#2e90b4';
    ctx.fillRect(i * sw, 0, Math.ceil(sw + 1), c.height);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createPrivetHedge(length: number): THREE.BoxGeometry {
  const geo = new THREE.BoxGeometry(0.75, 1.25, length, 2, 3, 25);
  const positions = geo.getAttribute('position');
  const colors: number[] = [];
  for (let i = 0; i < positions.count; i++) {
    const x = positions.getX(i);
    const y = positions.getY(i);
    const z = positions.getZ(i);
    const crown = THREE.MathUtils.smoothstep(y, 0.12, 0.63);
    const variation = Math.sin(z * 7.5 + x * 6) * Math.cos(z * 2.7 + y * 8);
    positions.setXYZ(i, x * (1 - crown * 0.23 + variation * 0.16), y + crown * variation * 0.1, z);
    const light = 0.92 + 0.47 * y + variation * 0.18;
    colors.push(light * 0.96, light, light * 0.78);
  }
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  return geo;
}

function createPrivetMaterial(): THREE.MeshStandardMaterial {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  const rnd = makeRandom(762);
  const palette = ['#567432', '#324720', '#6f8437', '#415c27'];
  ctx.fillStyle = '#263620';
  ctx.fillRect(0, 0, 512, 128);
  for (let i = 0; i < 12000; i++) {
    ctx.fillStyle = palette[Math.floor(rnd() * palette.length)];
    ctx.beginPath();
    ctx.ellipse(rnd() * 512, rnd() * 128, 1.1, 3.4, rnd() * Math.PI, 0, 2 * Math.PI);
    ctx.fill();
  }
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  return new THREE.MeshStandardMaterial({ map, bumpMap: map, bumpScale: 0.035, vertexColors: true, roughness: 0.94 });
}

function createPitchSignTexture(pitchNumber: string): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 192;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#f5f7f9';
  ctx.fillRect(0, 0, 256, 192);
  ctx.strokeStyle = '#1b5086';
  ctx.lineWidth = 10;
  ctx.strokeRect(7, 7, 242, 178);
  ctx.fillStyle = '#1b5086';
  ctx.fillRect(12, 12, 232, 42);
  ctx.fillStyle = '#f5c438';
  ctx.font = 'bold 24px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('OSTSEESONNE', 128, 42);
  ctx.fillStyle = '#141a22';
  ctx.font = 'bold 92px system-ui, sans-serif';
  ctx.fillText(pitchNumber, 128, 152);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createSanitaerSignTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 384;
  c.height = 96;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#1b5086';
  ctx.fillRect(0, 0, 384, 96);
  ctx.strokeStyle = '#f4f6f8';
  ctx.lineWidth = 4;
  ctx.strokeRect(4, 4, 376, 88);
  ctx.fillStyle = '#f5f8fc';
  ctx.font = 'bold 34px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('Sanitär II · Abwasch', 192, 60);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function addRoadSegmentMesh(
  parent: THREE.Group,
  seg: CampgroundRoadSegment,
  mat: THREE.Material
): void {
  const du = seg.u1 - seg.u0;
  const dz = seg.z1 - seg.z0;
  const len = Math.hypot(du, dz);
  if (len < 0.2) return;
  const geo = new THREE.PlaneGeometry(len + seg.widthM * 0.55, seg.widthM);
  geo.rotateX(-Math.PI / 2);
  const mesh = new THREE.Mesh(geo, mat);
  // Three.js rotation.y rotates +X -> (cos y, 0, -sin y); match (du, dz) with angle = -atan2(dz, du)
  mesh.rotation.y = -Math.atan2(dz, du);
  mesh.position.set(
    (seg.u0 + seg.u1) * 0.5,
    seg.surface === 'asphalt' ? -3.485 : seg.surface === 'gravel' ? -3.49 : -3.502,
    (seg.z0 + seg.z1) * 0.5
  );
  mesh.receiveShadow = true;
  mesh.renderOrder = 3;
  parent.add(mesh);
}

/**
 * Builds the detailed Campingplatz Ostseesonne ground layout: gravel/asphalt Wege,
 * bright mowed summer Wiesen, hedged Dauerstellplatz rows with caravans/Vorzelte,
 * Jan's custom Platz 162 corner plot, Sanitär II, Sportfeld, Wertstoffhof, Bootslager & Graben.
 */
export function buildOstseesonneCampground(
  params: OstseesonneCampgroundBuildParams
): THREE.Group {
  const root = new THREE.Group();
  const baseY = campgroundBaseY;

  // 1. Materials (matching existing coastal & photo palette)
  const wieseMat = new THREE.MeshStandardMaterial({
    color: 0xf2ffde,
    map: params.grassMap,
    roughness: 0.94,
    metalness: 0.0,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const sportLawnMat = new THREE.MeshStandardMaterial({
    color: 0xd4eece,
    map: params.grassMap,
    roughness: 0.93,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const gravelLaneMat = new THREE.MeshStandardMaterial({
    color: 0xcbbda0,
    roughness: 0.96,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  const grassSpurMat = new THREE.MeshStandardMaterial({
    color: 0x8e9268,
    roughness: 0.97,
    polygonOffset: true,
    polygonOffsetFactor: -1.5,
    polygonOffsetUnits: -1.5,
  });
  const ditchWaterMat = new THREE.MeshStandardMaterial({
    color: 0x3b7688,
    roughness: 0.16,
    metalness: 0.32,
    polygonOffset: true,
    polygonOffsetFactor: -3,
    polygonOffsetUnits: -3,
  });
  const ditchBankMat = new THREE.MeshStandardMaterial({
    color: 0x564f3b,
    roughness: 0.96,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  const ditchReedMat = new THREE.MeshStandardMaterial({ color: 0x456b32, roughness: 0.92 });
  const caravanWhiteMat = new THREE.MeshStandardMaterial({ color: 0xf4f5f6, roughness: 0.52, metalness: 0.06 });
  const pitchDarkWinMat = createWindowGlass();
  const rubberMat = new THREE.MeshStandardMaterial({ color: 0x242627, roughness: 0.84 });
  const vorzeltBaseMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.85 });
  const timberDeckMat = new THREE.MeshStandardMaterial({
    map: params.deckMap,
    bumpMap: params.deckMap,
    bumpScale: 0.02,
    color: 0xf4d9b4,
    roughness: 0.90,
  });
  const hedgeMat = createPrivetMaterial();
  const roofDarkMat = new THREE.MeshStandardMaterial({ color: 0x2a313a, roughness: 0.78, metalness: 0.12 });
  const metalSilverMat = new THREE.MeshStandardMaterial({ color: 0xb4bcc4, roughness: 0.42, metalness: 0.65 });
  const treeCanopyMat = applySeaBreeze(
    new THREE.MeshStandardMaterial({
      color: 0x547139,
      roughness: 0.92,
      side: THREE.DoubleSide,
      vertexColors: true,
    }),
    params.weather
  );
  const treeTrunkMat = new THREE.MeshStandardMaterial({ color: 0x4b3828, roughness: 0.95 });
  const pipeWhiteMat = new THREE.MeshStandardMaterial({ color: 0xf0f4f7, roughness: 0.46 });
  const pingPongBlueMat = new THREE.MeshStandardMaterial({ color: 0x2b5f92, roughness: 0.55 });
  const firePostRedMat = new THREE.MeshStandardMaterial({ color: 0xc92622, roughness: 0.46 });
  const utilityBlueMat = new THREE.MeshStandardMaterial({ color: 0x235284, roughness: 0.54 });
  const hobbyStripeMat = new THREE.MeshStandardMaterial({ color: 0x22518c, roughness: 0.42, metalness: 0.35 });
  const vorzelt162Mat = new THREE.MeshStandardMaterial({ map: createVorzeltStripeTexture(), roughness: 0.82 });
  const pitch162SignMat = new THREE.MeshStandardMaterial({ map: createPitchSignTexture('162'), roughness: 0.45 });
  const sanitaerSignMat = new THREE.MeshStandardMaterial({ map: createSanitaerSignTexture(), roughness: 0.5 });

  params.solidMaterials.push(
    wieseMat,
    sportLawnMat,
    gravelLaneMat,
    grassSpurMat,
    ditchWaterMat,
    ditchBankMat,
    ditchReedMat,
    caravanWhiteMat,
    pitchDarkWinMat,
    rubberMat,
    vorzeltBaseMat,
    timberDeckMat,
    hedgeMat,
    roofDarkMat,
    metalSilverMat,
    treeCanopyMat,
    treeTrunkMat,
    pipeWhiteMat,
    pingPongBlueMat,
    firePostRedMat,
    utilityBlueMat,
    hobbyStripeMat,
    vorzelt162Mat,
    pitch162SignMat,
    sanitaerSignMat
  );

  // 2. Open sunlit summer Wiesen & Sportfeld pads (visually distinct from hedged Dauerstellplatz rows)
  for (const zone of CAMPGROUND_ZONES) {
    if (zone.kind === 'dauerstellplatz') continue;
    const w = zone.maxU - zone.minU;
    const d = zone.maxZ - zone.minZ;
    const geo = new THREE.PlaneGeometry(w, d);
    geo.rotateX(-Math.PI / 2);
    const uv = geo.getAttribute('uv');
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * w / 4, uv.getY(i) * d / 4);
    const pad = new THREE.Mesh(geo, zone.kind === 'sportfeld' ? sportLawnMat : wieseMat);
    pad.position.set((zone.minU + zone.maxU) * 0.5, -3.525, (zone.minZ + zone.maxZ) * 0.5);
    pad.receiveShadow = true;
    pad.renderOrder = 2;
    root.add(pad);
  }

  // White Sportfeld touchline + two soccer goals + Tischtennis E
  const pitchLine = new THREE.Mesh(new THREE.RingGeometry(4.2, 4.42, 24), pipeWhiteMat);
  pitchLine.rotation.x = -Math.PI / 2;
  pitchLine.position.set(-62, -3.515, 32);
  root.add(pitchLine);

  const buildGoal = (gu: number, gz: number, rotY: number) => {
    const g = new THREE.Group();
    const postGeo = new THREE.CylinderGeometry(0.055, 0.055, 2.0, 6);
    for (const s of [-1.5, 1.5]) {
      const post = new THREE.Mesh(postGeo, pipeWhiteMat);
      post.position.set(0, 1.0, s);
      g.add(post);
    }
    const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 3.05, 6), pipeWhiteMat);
    bar.rotation.x = Math.PI * 0.5;
    bar.position.set(0, 2.0, 0);
    g.add(bar);
    g.position.set(gu, baseY, gz);
    g.rotation.y = rotY;
    root.add(g);
  };
  buildGoal(-73.5, 32.0, 0);
  buildGoal(-50.5, 32.0, Math.PI);

  const ttGroup = new THREE.Group();
  const ttTop = new THREE.Mesh(new THREE.BoxGeometry(2.74, 0.06, 1.52), pingPongBlueMat);
  ttTop.position.y = 0.76;
  const ttNet = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.16, 1.56), pipeWhiteMat);
  ttNet.position.y = 0.86;
  const ttBase = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.73, 0.72), roofDarkMat);
  ttBase.position.y = 0.365;
  ttGroup.add(ttTop, ttNet, ttBase);
  ttGroup.position.set(-54.0, baseY, 42.5);
  root.add(ttGroup);

  // 3. Road & path network (Asphalt Hauptweg, bright sandy gravel Wege, grass/gravel spurs)
  for (const seg of CAMPGROUND_ROADS) {
    const mat =
      seg.surface === 'asphalt'
        ? params.vorhofMat
        : seg.surface === 'gravel'
          ? gravelLaneMat
          : grassSpurMat;
    addRoadSegmentMesh(root, seg, mat);
  }
  // Gravel Parkplatz (P) pad near Wertstoffhof (O)
  const parkPad = new THREE.Mesh(new THREE.PlaneGeometry(18, 13), gravelLaneMat);
  parkPad.rotation.x = -Math.PI / 2;
  parkPad.position.set(-74, -3.492, 62);
  parkPad.receiveShadow = true;
  root.add(parkPad);

  // 4. Complete 3-sided perimeter Graben (drainage moat), moist earthen banks, reeds, culverts & Wilde Wiese
  const reedCoords: Array<[number, number, number]> = [];
  for (const g of CAMPGROUND_GRABEN_SEGMENTS) {
    const du = g.u1 - g.u0;
    const dz = g.z1 - g.z0;
    const len = Math.hypot(du, dz);
    if (len < 0.2) continue;
    const midU = (g.u0 + g.u1) * 0.5;
    const midZ = (g.z0 + g.z1) * 0.5;
    const angle = -Math.atan2(dz, du);
    // Unit normal perpendicular to segment
    const nU = -dz / len;
    const nZ = du / len;

    // Dark-earth bank bed under water ribbon
    const bedMesh = new THREE.Mesh(new THREE.PlaneGeometry(len + g.widthM * 0.6, g.widthM + 2.2), ditchBankMat);
    bedMesh.rotation.order = 'YXZ';
    bedMesh.rotation.y = angle;
    bedMesh.rotation.x = -Math.PI / 2;
    bedMesh.position.set(midU, CAMPGROUND_GRABEN_WATER_Y - 0.02, midZ);
    bedMesh.receiveShadow = true;
    bedMesh.renderOrder = 2;
    root.add(bedMesh);

    // Raised earthen shoulder berms along both ditch edges so the channel reads clearly above pasture grass
    const bermGeo = new THREE.BoxGeometry(len + 1.2, 0.14, 0.9);
    for (const side of [-1, 1] as const) {
      const off = (g.widthM * 0.5 + 0.55) * side;
      const berm = new THREE.Mesh(bermGeo, ditchBankMat);
      berm.rotation.y = angle;
      berm.position.set(midU + nU * off, CAMPGROUND_GRABEN_WATER_Y - 0.01, midZ + nZ * off);
      berm.receiveShadow = true;
      berm.renderOrder = 2;
      root.add(berm);
    }

    // Reflective water channel
    const waterMesh = new THREE.Mesh(new THREE.PlaneGeometry(len + g.widthM * 0.5, g.widthM), ditchWaterMat);
    waterMesh.rotation.order = 'YXZ';
    waterMesh.rotation.y = angle;
    waterMesh.rotation.x = -Math.PI / 2;
    waterMesh.position.set(midU, CAMPGROUND_GRABEN_WATER_Y, midZ);
    waterMesh.renderOrder = 3;
    root.add(waterMesh);

    // Bankside reed / rush tuft sample positions along both edges
    const step = 4.6;
    const nReeds = Math.floor(len / step);
    for (let k = 1; k < nReeds; k++) {
      const f = k / nReeds;
      const bu = g.u0 + du * f;
      const bz = g.z0 + dz * f;
      // Skip reeds directly on the two crossing decks
      if (Math.hypot(bu - -64.0, bz - 57.0) < 3.6 || Math.hypot(bu - 49.5, bz - 152.5) < 3.4) continue;
      const side = k % 2 === 0 ? 1 : -1;
      const bankOff = (g.widthM * 0.5 + 0.35) * side;
      reedCoords.push([bu + nU * bankOff, bz + nZ * bankOff, 0.8 + (k % 3) * 0.22]);
    }
  }

  // Seamless corner joints at every Graben bend
  for (const [cu, cz, r] of [
    [-64.0, 152.5, 1.7],
    [52.0, 152.5, 1.65],
    [54.0, 134.0, 1.55],
    [119.0, 134.0, 1.6],
  ] as const) {
    const cornerBank = new THREE.Mesh(new THREE.CircleGeometry(r + 1.0, 14), ditchBankMat);
    cornerBank.rotation.x = -Math.PI / 2;
    cornerBank.position.set(cu, CAMPGROUND_GRABEN_WATER_Y - 0.02, cz);
    cornerBank.renderOrder = 2;
    const cornerWater = new THREE.Mesh(new THREE.CircleGeometry(r, 14), ditchWaterMat);
    cornerWater.rotation.x = -Math.PI / 2;
    cornerWater.position.set(cu, CAMPGROUND_GRABEN_WATER_Y, cz);
    cornerWater.renderOrder = 3;
    root.add(cornerBank, cornerWater);
  }

  // Instanced shoreline reeds lining the entire Graben
  if (reedCoords.length > 0) {
    const reedGeo = new THREE.ConeGeometry(0.14, 0.78, 4);
    const reedInst = new THREE.InstancedMesh(reedGeo, ditchReedMat, reedCoords.length);
    const rDummy = new THREE.Object3D();
    reedCoords.forEach(([ru, rz, sc], idx) => {
      rDummy.position.set(ru, CAMPGROUND_GRABEN_WATER_Y + 0.35 * sc, rz);
      rDummy.rotation.set(((idx % 3) - 1) * 0.08, idx * 1.1, (((idx + 1) % 3) - 1) * 0.08);
      rDummy.scale.set(sc, sc, sc);
      rDummy.updateMatrix();
      reedInst.setMatrixAt(idx, rDummy.matrix);
    });
    reedInst.instanceMatrix.needsUpdate = true;
    reedInst.renderOrder = 3;
    root.add(reedInst);
  }

  // Two culvert bridges crossing the Graben + sunny "Wilde Wiese" meadow outside SW corner
  for (const br of CAMPGROUND_GRABEN_BRIDGES) {
    const bGrp = new THREE.Group();
    const deck = new THREE.Mesh(new THREE.BoxGeometry(br.widthM, 0.16, br.lengthM), gravelLaneMat);
    deck.position.y = 0.08;
    deck.receiveShadow = true;
    bGrp.add(deck);
    const bPostGeo = new THREE.CylinderGeometry(0.06, 0.065, 0.72, 6);
    for (const px of [-br.widthM * 0.45, br.widthM * 0.45]) {
      for (const pz of [-br.lengthM * 0.45, br.lengthM * 0.45]) {
        const bp = new THREE.Mesh(bPostGeo, timberDeckMat);
        bp.position.set(px, 0.42, pz);
        bGrp.add(bp);
      }
    }
    bGrp.position.set(br.u, CAMPGROUND_GRABEN_WATER_Y + 0.04, br.z);
    bGrp.rotation.y = br.yawRad;
    bGrp.renderOrder = 3;
    root.add(bGrp);
  }

  // "Wilde Wiese" unmowed meadow patch outside SW Wilde-Wiese bridge (per 2026 Lageplan)
  const wildeWiese = new THREE.Mesh(new THREE.PlaneGeometry(22, 14), wieseMat);
  wildeWiese.rotation.x = -Math.PI / 2;
  wildeWiese.position.set(49.0, -3.515, 163.5);
  wildeWiese.receiveShadow = true;
  wildeWiese.renderOrder = 2;
  root.add(wildeWiese);

  // 5. Sanitärgebäude II + Abwaschhaus (H, I, M, N, S) & Wertstoffhof (O) & Bootslager (R)
  const san2 = new THREE.Group();
  const sWalls = new THREE.Mesh(
    new THREE.BoxGeometry(SANITAER_2_LOCAL.widthM, 3.0, SANITAER_2_LOCAL.depthM),
    caravanWhiteMat
  );
  sWalls.position.y = 1.5;
  sWalls.castShadow = true;
  sWalls.receiveShadow = true;
  const sClad = new THREE.Mesh(
    new THREE.BoxGeometry(SANITAER_2_LOCAL.widthM + 0.14, 1.35, SANITAER_2_LOCAL.depthM + 0.14),
    timberDeckMat
  );
  sClad.position.y = 0.68;
  const halfDepth = SANITAER_2_LOCAL.depthM / 2;
  const gable = new THREE.Shape();
  gable.moveTo(-halfDepth, 0);
  gable.lineTo(0, 1.55);
  gable.lineTo(halfDepth, 0);
  const attic = new THREE.Mesh(
    new THREE.ExtrudeGeometry(gable, { depth: SANITAER_2_LOCAL.widthM, bevelEnabled: false }), timberDeckMat
  );
  attic.rotation.y = Math.PI / 2;
  attic.position.set(-SANITAER_2_LOCAL.widthM / 2, 3, 0);
  san2.add(attic);
  for (const side of [-1, 1]) {
    const roof = new THREE.Mesh(
      new THREE.BoxGeometry(SANITAER_2_LOCAL.widthM + 0.9, 0.14, Math.hypot(halfDepth, 1.55) + 0.8), roofDarkMat
    );
    roof.rotation.x = side * Math.atan2(1.55, halfDepth);
    roof.position.set(0, 3.85, side * halfDepth / 2);
    san2.add(roof);
    for (let i = -2; i <= 2; i++) {
      const frame = new THREE.Mesh(new THREE.BoxGeometry(1.65, 0.76, 0.12), roofDarkMat);
      frame.position.set(i * 2.4, 2.14, side * halfDepth);
      const pane = new THREE.Mesh(new THREE.BoxGeometry(1.53, 0.64, 0.14), pitchDarkWinMat);
      pane.position.copy(frame.position);
      const glow = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 0.6), params.windowMat);
      glow.position.set(frame.position.x, 2.14, side * (halfDepth + 0.08));
      glow.rotation.y = side < 0 ? Math.PI : 0;
      san2.add(frame, pane, glow);
    }
  }
  const sSign = new THREE.Mesh(new THREE.PlaneGeometry(3.1, 0.7), sanitaerSignMat);
  sSign.position.set(-SANITAER_2_LOCAL.widthM * 0.5 - 0.09, 2.64, 0);
  sSign.rotation.y = -Math.PI * 0.5;
  for (const wz of [-1.35, 1.35]) {
    const door = new THREE.Mesh(new THREE.BoxGeometry(0.14, 2.17, 1.14), roofDarkMat);
    door.position.set(-SANITAER_2_LOCAL.widthM / 2 - 0.08, 1.085, wz);
    const pane = new THREE.Mesh(new THREE.BoxGeometry(0.03, 1.1, 0.92), pitchDarkWinMat);
    pane.position.set(door.position.x - 0.08, 1.5, wz);
    san2.add(door, pane);
  }
  const dumpApron = new THREE.Mesh(new THREE.BoxGeometry(3.0, 0.08, 4.4), gravelLaneMat);
  dumpApron.position.set(-SANITAER_2_LOCAL.widthM * 0.5 - 1.5, 0.04, -1.0);
  san2.add(sWalls, sClad, sSign, dumpApron);
  san2.position.set(SANITAER_2_LOCAL.u, baseY, SANITAER_2_LOCAL.z);
  const facilities = mergeStaticMeshesByMaterial(san2);
  for (const part of facilities.children) {
    if (part instanceof THREE.Mesh && part.material !== params.windowMat) part.castShadow = part.receiveShadow = true;
  }
  root.add(facilities);

  // Wertstoffhof (O)
  const wert = new THREE.Group();
  const wFence = new THREE.Mesh(new THREE.BoxGeometry(5.6, 1.6, 3.8), timberDeckMat);
  wFence.position.y = 0.8;
  const wRoof = new THREE.Mesh(new THREE.BoxGeometry(6.0, 0.12, 4.2), roofDarkMat);
  wRoof.position.y = 1.66;
  wert.add(wFence, wRoof);
  wert.position.set(-62.5, baseY, 56.5);
  root.add(wert);

  // Bootslager (R): two small white trailered dinghies in SE bay
  for (const [bu, bz] of [[84, 66], [90, 66]] as const) {
    const boat = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.55, 4.4), caravanWhiteMat);
    boat.position.set(bu, baseY + 0.55, bz);
    boat.castShadow = true;
    root.add(boat);
  }

  // 6. Instanced Dauerstellplatz pitches (all except user's bespoke Platz 162)
  const instPitches = DAUERSTELLPLATZ_PITCHES.filter((p) => !p.isUserPitch);
  const count = instPitches.length;

  const hullInst = new THREE.InstancedMesh(new RoundedBoxGeometry(2.35, 2.25, 6.0, 1, 0.18), caravanWhiteMat, count);
  const carRoofInst = new THREE.InstancedMesh(new THREE.BoxGeometry(2.45, 0.14, 6.2), caravanWhiteMat, count);
  const drawbarInst = new THREE.InstancedMesh(new THREE.BoxGeometry(0.45, 0.14, 1.15), metalSilverMat, count);
  const vorzeltInst = new THREE.InstancedMesh(new THREE.BoxGeometry(2.35, 2.05, 4.7), vorzeltBaseMat, count);
  const vorRoofInst = new THREE.InstancedMesh(new THREE.BoxGeometry(2.58, 0.16, 4.9), vorzeltBaseMat, count);
  const deckInst = new THREE.InstancedMesh(new THREE.BoxGeometry(4.4, 0.12, 6.8), timberDeckMat, count);
  const hedgeInst = new THREE.InstancedMesh(createPrivetHedge(8.6), hedgeMat, count * 2);
  const hedgeRandom = makeRandom(891);
  let hedgeCount = 0;

  const dummy = new THREE.Object3D();
  const cTmp = new THREE.Color();
  const localPos = new THREE.Vector3();
  const rotYQuat = new THREE.Quaternion();
  const yAxis = new THREE.Vector3(0, 1, 0);

  const setInst = (
    mesh: THREE.InstancedMesh,
    idx: number,
    px: number,
    py: number,
    pz: number,
    lx: number,
    ly: number,
    lz: number,
    yawRad: number
  ) => {
    rotYQuat.setFromAxisAngle(yAxis, yawRad);
    localPos.set(lx, ly, lz).applyQuaternion(rotYQuat);
    dummy.position.set(px + localPos.x, py + localPos.y, pz + localPos.z);
    dummy.rotation.set(0, yawRad, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    mesh.setMatrixAt(idx, dummy.matrix);
  };

  for (let i = 0; i < count; i++) {
    const p = instPitches[i];
    // Caravan hull parked left (-X_local), fixed Vorzelt annexed to right (+X_local), wooden deck underneath
    setInst(hullInst, i, p.u, baseY, p.z, -1.15, 1.48, 0.0, p.yawRad);
    setInst(carRoofInst, i, p.u, baseY, p.z, -1.15, 2.66, 0.0, p.yawRad);
    setInst(drawbarInst, i, p.u, baseY, p.z, -1.15, 0.42, -3.45, p.yawRad);
    setInst(vorzeltInst, i, p.u, baseY, p.z, 1.18, 1.12, 0.15, p.yawRad);
    setInst(vorRoofInst, i, p.u, baseY, p.z, 1.18, 2.20, 0.15, p.yawRad);
    setInst(deckInst, i, p.u, baseY, p.z, 0.55, 0.06, 0.2, p.yawRad);
    const privet = (side: boolean, offset: number) => {
      const height = 0.79 + hedgeRandom() * 0.45;
      localPos.set(side ? -3.85 : -0.4, height * 0.625, side ? 0.2 : offset).applyAxisAngle(yAxis, p.yawRad);
      dummy.position.set(p.u + localPos.x, baseY + localPos.y, p.z + localPos.z);
      dummy.rotation.y = p.yawRad + (side ? 0 : Math.PI / 2);
      dummy.scale.set(1, height, (side ? 0.85 : 0.71) + hedgeRandom() * 0.15);
      dummy.updateMatrix();
      hedgeInst.setMatrixAt(hedgeCount, dummy.matrix);
      hedgeInst.setColorAt(hedgeCount++, cTmp.setRGB(0.74 + hedgeRandom() * 0.46, 0.8 + hedgeRandom() * 0.33, 0.84));
    };
    privet(true, 0);
    // Close the garden end, not the access lane. The SW row faces the opposite way.
    if (p.zoneId === 'graben-reihe-sw' || (p.zoneId === 'nw-hecken-reihe' && p.id !== '104')) privet(false, -4.8);
    if (p.zoneId === 'mittlere-hecken-reihe') privet(false, -4.5);

    cTmp.setHex(
      p.vorzeltTone === 'slate-blue'
        ? 0x708498
        : p.vorzeltTone === 'cream'
          ? 0xdfd8c6
          : 0xc2c8ce
    );
    vorzeltInst.setColorAt(i, cTmp);
    vorRoofInst.setColorAt(i, cTmp.multiplyScalar(0.45 + 0.28 * Math.sin(i * 7.3)));
    carRoofInst.setColorAt(i, cTmp.setHex(i % 5 === 0 ? 0x505965 : i % 3 === 0 ? 0xabb0b1 : 0xe2dfd4));
  }
  hedgeInst.count = hedgeCount;
  for (const m of [hullInst, carRoofInst, drawbarInst, vorzeltInst, vorRoofInst, deckInst, hedgeInst]) {
    m.instanceMatrix.needsUpdate = true;
    m.castShadow = true;
    m.receiveShadow = true;
    m.renderOrder = 2;
    root.add(m);
  }
  if (vorzeltInst.instanceColor) vorzeltInst.instanceColor.needsUpdate = true;

  // Build seals, glazing, wheels and awning piping once, then instance each material across the row.
  const panelGeo = createAwningPanel();
  const pitchDetails = (hero: boolean) => {
    const group = new THREE.Group();
    const cx = hero ? -1.18 : -1.15;
    const carSide = hero ? -2.39 : -2.325;
    const tentSide = hero ? 2.47 : 2.355;
    const chassis = new THREE.Mesh(new THREE.BoxGeometry(2.15, 0.18, 5.84), rubberMat);
    chassis.position.set(cx, 0.32, 0);
    group.add(chassis);
    const panel = (x: number, y: number, z: number, yaw: number, w: number, h: number, frame: THREE.Material) => {
      const seal = new THREE.Mesh(panelGeo, frame);
      seal.rotation.y = yaw;
      seal.position.set(x, y, z);
      seal.scale.set(w + 0.09, h + 0.09, 1);
      const glass = new THREE.Mesh(panelGeo, pitchDarkWinMat);
      glass.rotation.y = yaw;
      glass.position.copy(seal.position);
      glass.translateZ(0.012);
      glass.scale.set(w, h, 1);
      group.add(seal, glass);
      if (hero) {
        const glow = new THREE.Mesh(panelGeo, params.windowMat);
        glow.rotation.y = yaw;
        glow.position.copy(glass.position);
        glow.translateZ(0.008);
        glow.scale.set(w, h, 1);
        group.add(glow);
      }
    };
    for (const side of [-1, 1]) {
      for (const end of [-1, 1]) {
        const jack = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.26, 0.08), metalSilverMat);
        const onDeck = hero || side === 1;
        jack.position.set(cx + side * 0.92, onDeck ? 0.26 : 0.13, end * 2.62);
        group.add(jack);
      }
      panel(carSide - 0.01, 1.78, side * 1.54, -Math.PI / 2, 1.38, 0.64, rubberMat);
      panel(cx, 1.78, side * (hero ? 3.11 : 3.01), side < 0 ? Math.PI : 0, 1.74, 0.69, rubberMat);
      panel(tentSide + 0.01, 1.35, 0.15 + side * 0.79, Math.PI / 2, 1.35, 0.97, pipeWhiteMat);
      panel(1.22, 1.35, 0.15 + side * (hero ? 2.46 : 2.36), side < 0 ? Math.PI : 0, 1.53, 0.96, pipeWhiteMat);
      const tyre = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.34, 0.21, 16), rubberMat);
      tyre.rotation.z = Math.PI / 2;
      tyre.position.set(cx + side * 1.07, hero ? 0.48 : side === 1 ? 0.46 : 0.34, 0.24);
      const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.19, 0.23, 12), metalSilverMat);
      hub.rotation.z = Math.PI / 2;
      hub.position.copy(tyre.position);
      group.add(tyre, hub);
    }
    const skylight = new THREE.Mesh(new RoundedBoxGeometry(0.85, 0.16, 1.15, 1, 0.06), pitchDarkWinMat);
    skylight.position.set(cx, hero ? 2.81 : 2.77, 0.65);
    const door = new THREE.Mesh(new THREE.BoxGeometry(0.055, 1.92, 0.76), pipeWhiteMat);
    door.position.set(tentSide, 1.11, -1.78);
    const grip = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.19, 0.032), rubberMat);
    grip.position.set(tentSide + 0.045, 0.98, -1.48);
    const skirt = new THREE.Mesh(new THREE.BoxGeometry(2.35, 0.17, hero ? 4.94 : 4.74), roofDarkMat);
    skirt.position.set(tentSide - 1.16, 0.22, 0.15);
    group.add(skylight, door, grip, skirt);
    panel(tentSide + 0.04, 1.44, -1.78, Math.PI / 2, 0.55, 0.9, roofDarkMat);
    return mergeStaticMeshesByMaterial(group);
  };
  for (const part of pitchDetails(false).children) {
    if (!(part instanceof THREE.Mesh)) continue;
    const inst = new THREE.InstancedMesh(part.geometry, part.material, count);
    instPitches.forEach((p, i) => setInst(inst, i, p.u, baseY, p.z, 0, 0, 0, p.yawRad));
    inst.receiveShadow = true;
    root.add(inst);
  }

  // 7. Bespoke Hero Model for Jan's Pitch: Platz 162 (Corner of Querweg 2 x Äußerer Randweg)
  const p162 = new THREE.Group();
  p162.position.set(OSTSEESONNE_PLATZ_162_LOCAL.u, baseY, OSTSEESONNE_PLATZ_162_LOCAL.z);
  // Orient -PI/2 so the caravan backs north toward #163, while striped Vorzelt & wooden terrace open south/west onto the corner
  p162.rotation.y = -Math.PI * 0.5;

  // Large weathered Holzdeck terrace
  const p162Deck = new THREE.Mesh(new THREE.BoxGeometry(5.6, 0.14, 7.6), timberDeckMat);
  p162Deck.position.set(0.35, 0.07, 0.25);
  p162Deck.receiveShadow = true;
  p162.add(p162Deck);

  // Hobby-style white caravan with classic blue flank stripe, skylight & night glow
  const p162Hull = new THREE.Mesh(new RoundedBoxGeometry(2.42, 2.28, 6.2, 2, 0.20), caravanWhiteMat);
  p162Hull.position.set(-1.18, 1.50, 0.0);
  p162Hull.castShadow = true;
  const p162Stripe = new THREE.Mesh(new THREE.BoxGeometry(2.45, 0.22, 6.0), hobbyStripeMat);
  p162Stripe.position.set(-1.18, 1.18, 0.0);
  const p162Roof = new THREE.Mesh(new THREE.BoxGeometry(2.54, 0.14, 6.4), roofDarkMat);
  p162Roof.position.set(-1.18, 2.70, 0.0);
  const p162Drawbar = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.14, 1.25), metalSilverMat);
  p162Drawbar.position.set(-1.18, 0.44, -3.55);
  p162.add(p162Hull, p162Stripe, p162Roof, p162Drawbar, pitchDetails(true));

  // Iconic blue-and-white striped Ostseesonne fixed Vorzelt + protective roof (Schutzdach)
  const p162Vorzelt = new THREE.Mesh(new THREE.BoxGeometry(2.50, 2.08, 4.9), vorzelt162Mat);
  p162Vorzelt.position.set(1.22, 1.15, 0.15);
  p162Vorzelt.castShadow = true;
  const p162VorRoof = new THREE.Mesh(new THREE.BoxGeometry(2.85, 0.16, 5.2), roofDarkMat);
  p162VorRoof.position.set(1.22, 2.24, 0.15);
  p162VorRoof.rotation.z = -0.04;
  p162.add(p162Vorzelt, p162VorRoof);

  // Wooden corner terrace posts + round patio table & two chairs
  for (const [tx, tz] of [[2.85, 3.85], [2.85, -3.35], [-1.95, 3.85]] as const) {
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.78, 6), timberDeckMat);
    post.position.set(tx, 0.44, tz);
    p162.add(post);
  }
  const patioTable = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.45, 0.05, 12), metalSilverMat);
  patioTable.position.set(1.78, 0.88, 3.25);
  const patioLeg = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.68, 6), roofDarkMat);
  patioLeg.position.set(1.78, 0.52, 3.25);
  const tableFoot = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.29, 0.05, 12), roofDarkMat);
  tableFoot.position.set(1.78, 0.165, 3.25);
  p162.add(patioTable, patioLeg, tableFoot);
  for (const side of [-1, 1]) {
    const chair = new THREE.Group();
    chair.position.set(1.78 + side * 0.79, 0.14, 3.25);
    const seat = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.045, 0.49), hobbyStripeMat);
    seat.position.y = 0.44;
    const back = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.44, 0.49), hobbyStripeMat);
    back.position.set(side * 0.24, 0.66, 0);
    back.rotation.z = -side * 0.14;
    chair.add(seat, back);
    for (const dz of [-0.21, 0.21]) {
      for (const tilt of [-0.68, 0.68]) {
        const leg = new THREE.Mesh(new THREE.BoxGeometry(0.026, 0.55, 0.026), metalSilverMat);
        leg.position.set(0, 0.22, dz);
        leg.rotation.z = tilt;
        chair.add(leg);
      }
    }
    p162.add(chair);
  }

  // Privet hedge along north border separating pitch 162 from pitch 163 (leaves corner intersection open)
  const p162Hedge = new THREE.Mesh(createPrivetHedge(8.2), hedgeMat);
  p162Hedge.position.set(-4.0, 0.625, 0.2);
  p162Hedge.castShadow = true;
  p162.add(p162Hedge);
  root.add(p162);

  // Also ensure instanced Dauerstellplatz 162 record yaw matches visual corner (-PI/2)
  // Crisp double-sided Pitch 162 Corner Sign at Querweg 2 x Äußerer Randweg intersection (post ends cleanly under board)
  const signGrp = new THREE.Group();
  const sPost = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.06, 1.24, 8), timberDeckMat);
  sPost.position.y = 0.62;
  const sBoardFront = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.54, 0.05), pitch162SignMat);
  sBoardFront.position.y = 1.48;
  signGrp.add(sPost, sBoardFront);
  signGrp.position.set(-1.8, baseY, 132.4);
  // Rotate directly toward stand spot (-4.8, 133.5)
  signGrp.rotation.y = Math.atan2(-4.8 - -1.8, 133.5 - 132.4);
  root.add(signGrp);

  // 8. Windbreak trees outside the Graben banks and smaller trees among the pitches.
  const treeCoords: Array<[u: number, z: number, height: number]> = [];
  for (let u = -62; u <= 46; u += 10.5) {
    treeCoords.push([u, 156.5, 3.3 + (Math.abs(u * 13) % 7) * 0.08]); // Outer bank of SW Graben
  }
  for (let u = 58; u <= 118; u += 11.0) {
    treeCoords.push([u, 138.0, 3.25 + (Math.abs(u * 7) % 5) * 0.12]); // Outer bank of SE back Graben
  }
  for (let z = 62; z <= 148; z += 11.5) {
    treeCoords.push([-68.0, z, 3.3 + (z % 5) * 0.12]); // Outer bank of NW Graben
  }
  for (let z = 22; z <= 130; z += 14.0) {
    treeCoords.push([125.5, z, 3.25 + (z % 5) * 0.12]); // Outer bank of SE flank Graben
  }
  treeCoords.push(
    [-32, 92, 3.1], [-14, 92, 3.2], [10, 92, 3.1], [32, 92, 3.3],
    [-35, 44, 3.1], [-19, 34, 3.1], [34, 34, 3.2], [54, 38, 3.3],
    [-33, 59, 3.6], [-21, 61, 3.5], [3, 61, 3.4], [19, 63, 3.2], [42, 62, 3.6],
    [-33, 116, 3.6], [-21, 117, 3.7], [-9, 112, 3.3],
    [62, 93, 3.4], [88, 96, 3.6], [112, 112, 3.8],
  );
  const crown = createCoastalCrown(2.15, 66);
  // Measure the outer leaf tips, not just the nominal radius of the crown.
  crown.geometry.computeBoundingBox();
  const crownTop = crown.geometry.boundingBox!.max.y;
  const sprays = createWillowSprays();
  params.shrubCrowns.push(crown, sprays);
  const willowInst = new THREE.InstancedMesh(sprays.geometry, treeCanopyMat,
    CAMPGROUND_TREE_ROW.filter(([, , , species]) => species === 'willow').length * 4);
  let sprayIndex = 0;
  const trunkInst = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.055, 0.105, 1, 7), treeTrunkMat,
    treeCoords.length + CAMPGROUND_TREE_ROW.length * 5);
  const crownInst = new THREE.InstancedMesh(crown.geometry, treeCanopyMat,
    treeCoords.length + CAMPGROUND_TREE_ROW.length * 5);
  treeCoords.forEach(([tu, tz, h], idx) => {
    dummy.position.set(tu, baseY + 0.25 * h, tz);
    dummy.rotation.set(0, idx * 0.7, 0);
    dummy.scale.set(h / 3.6, 0.5 * h + 0.16, h / 3.6);
    dummy.updateMatrix();
    trunkInst.setMatrixAt(idx, dummy.matrix);

    dummy.position.set(tu, baseY + 0.65 * h, tz);
    dummy.scale.set(h * 0.135, 0.35 * h / crownTop, h * 0.12);
    dummy.updateMatrix();
    crownInst.setMatrixAt(idx, dummy.matrix);
    crownInst.setColorAt(idx, new THREE.Color().setRGB(1 + 0.26 * Math.sin(tu), 0.93 + 0.18 * Math.cos(tz), 0.96));
  });
  const trees = makeRandom(782);
  let treeIndex = treeCoords.length;
  for (const [u, z, h, species] of CAMPGROUND_TREE_ROW) {
    const willow = species === 'willow';
    const fork = h * (willow ? 0.28 : 0.38);
    const azimuth = trees() * Math.PI * 2;
    const hue = willow ? 0.22 : 0.28;
    for (let b = 0; b < 5; b++) {
      const angle = azimuth + b * 1.55 + trees() * 0.3;
      const spread = b === 0 ? 0 : h * (willow ? 0.29 : 0.155) * (0.86 + 0.26 * trees());
      const dx = Math.sin(angle) * spread;
      const dz = Math.cos(angle) * spread;
      const y = b === 0 ? h * 0.71 : h * ((willow ? 0.56 : 0.48) + trees() * 0.13);
      const from = b === 0 ? -0.1 : fork - 0.08;
      const branch = new THREE.Vector3(dx, y - from, dz);
      const thickness = b === 0 ? h / 3.6 : 0.27 + trees() * 0.16;
      dummy.position.set(u + dx / 2, baseY + (from + y) / 2, z + dz / 2);
      dummy.scale.set(thickness, branch.length(), thickness);
      dummy.quaternion.setFromUnitVectors(yAxis, branch.normalize());
      dummy.updateMatrix();
      trunkInst.setMatrixAt(treeIndex, dummy.matrix);

      const radius = h * (willow ? 0.115 : 0.092);
      dummy.position.set(u + dx, baseY + y, z + dz);
      dummy.rotation.set(0, angle, 0);
      const crownHeight = b === 0 ? h - y : h * (willow ? 0.22 : 0.26);
      dummy.scale.set(radius, crownHeight / crownTop, radius * (0.85 + trees() * 0.25));
      dummy.updateMatrix();
      crownInst.setMatrixAt(treeIndex, dummy.matrix);
      crownInst.setColorAt(treeIndex++, cTmp.setHSL(hue + trees() * 0.025, willow ? 0.24 : 0.37,
        (willow ? 0.77 : 0.58) + 0.11 * trees()).multiplyScalar(willow ? 1.68 : 1.24));
      if (willow && b > 0) {
        dummy.rotation.set(Math.PI, angle, 0, 'YXZ');
        dummy.scale.setScalar(h / 9);
        dummy.updateMatrix();
        willowInst.setMatrixAt(sprayIndex, dummy.matrix);
        willowInst.setColorAt(sprayIndex++, cTmp.setRGB(1.64, 1.49, 1.62));
      }
    }
  }
  const fallbackTrees: THREE.InstancedMesh[] = [trunkInst, crownInst, willowInst];
  for (const m of fallbackTrees) {
    m.instanceMatrix.needsUpdate = true;
    m.castShadow = true;
    m.receiveShadow = true;
    m.renderOrder = 2;
    root.add(m);
  }

  // Upgrade all 78 campground alders & willows to sculpted Blender GLB trees (4 variants × trunk/foliage).
  type TreeVariantKey = 'alderA' | 'alderB' | 'willowA' | 'willowB';
  interface TreeInstanceRecord {
    matrix: THREE.Matrix4;
    foliageColor: THREE.Color;
    trunkColor: THREE.Color;
  }
  const treeBuckets: Record<TreeVariantKey, TreeInstanceRecord[]> = {
    alderA: [],
    alderB: [],
    willowA: [],
    willowB: [],
  };
  const glbRng = makeRandom(9412);
  const pushTreeInstance = (key: TreeVariantKey, tu: number, tz: number, sy: number, sxzMul: number) => {
    dummy.position.set(tu, baseY, tz);
    dummy.rotation.set(
      (glbRng() - 0.5) * 0.055,
      glbRng() * Math.PI * 2,
      (glbRng() - 0.5) * 0.055
    );
    const sx = sy * sxzMul;
    dummy.scale.set(sx, sy, sx * (0.94 + glbRng() * 0.12));
    dummy.updateMatrix();
    const isWillow = key === 'willowA' || key === 'willowB';
    const foliageColor = new THREE.Color().setRGB(
      isWillow ? 0.94 + glbRng() * 0.14 : 0.90 + glbRng() * 0.18,
      isWillow ? 0.96 + glbRng() * 0.12 : 0.93 + glbRng() * 0.16,
      isWillow ? 0.92 + glbRng() * 0.14 : 0.88 + glbRng() * 0.15
    );
    const trunkColor = new THREE.Color().setScalar(0.90 + glbRng() * 0.20);
    treeBuckets[key].push({ matrix: dummy.matrix.clone(), foliageColor, trunkColor });
  };

  let alderRowIdx = 0;
  let willowRowIdx = 0;
  for (const [u, z, h, species] of CAMPGROUND_TREE_ROW) {
    if (species === 'willow') {
      const key: TreeVariantKey = willowRowIdx++ % 2 === 0 ? 'willowA' : 'willowB';
      const sy = (h / 3.35) * (0.92 + glbRng() * 0.16);
      pushTreeInstance(key, u, z, sy, 0.96 + glbRng() * 0.14);
    } else {
      const key: TreeVariantKey = alderRowIdx++ % 2 === 0 ? 'alderA' : 'alderB';
      const sy = (h / 3.55) * (0.86 + glbRng() * 0.14);
      pushTreeInstance(key, u, z, sy, 0.94 + glbRng() * 0.14);
    }
  }
  treeCoords.forEach(([tu, tz, h], idx) => {
    const isOuterBank = tu <= -65 || tu >= 122 || tz >= 136;
    const isWillow = isOuterBank ? glbRng() < 0.36 : glbRng() < 0.24;
    const key: TreeVariantKey = isWillow
      ? idx % 2 === 0 ? 'willowA' : 'willowB'
      : idx % 2 === 0 ? 'alderA' : 'alderB';
    const sy = isOuterBank
      ? (h / 3.45) * (0.88 + glbRng() * 0.18)
      : (h / 3.65) * (0.76 + glbRng() * 0.15);
    pushTreeInstance(key, tu, tz, sy, 0.92 + glbRng() * 0.16);
  });

  const variantSpecs: Array<{
    key: TreeVariantKey;
    trunkName: string;
    foliageName: string;
    isWillow: boolean;
  }> = [
    { key: 'alderA', trunkName: 'Gelting_Alder_A_Trunk', foliageName: 'Gelting_Alder_A_Foliage', isWillow: false },
    { key: 'alderB', trunkName: 'Gelting_Alder_B_Trunk', foliageName: 'Gelting_Alder_B_Foliage', isWillow: false },
    { key: 'willowA', trunkName: 'Gelting_Willow_A_Trunk', foliageName: 'Gelting_Willow_A_Foliage', isWillow: true },
    { key: 'willowB', trunkName: 'Gelting_Willow_B_Trunk', foliageName: 'Gelting_Willow_B_Foliage', isWillow: true },
  ];

  const findFirstMesh = (obj: THREE.Object3D | undefined): THREE.Mesh | null => {
    if (!obj) return null;
    if ((obj as THREE.Mesh).isMesh) return obj as THREE.Mesh;
    let found: THREE.Mesh | null = null;
    obj.traverse((ch) => {
      if (!found && (ch as THREE.Mesh).isMesh) found = ch as THREE.Mesh;
    });
    return found;
  };

  void loadRawGlbTemplate('/models/gelting_trees.glb', true)
    .then((raw) => {
      const created: THREE.InstancedMesh[] = [];
      for (const spec of variantSpecs) {
        const records = treeBuckets[spec.key];
        if (!records.length) continue;
        const trunkSrc = findFirstMesh(raw.getObjectByName(spec.trunkName));
        const foliageSrc = findFirstMesh(raw.getObjectByName(spec.foliageName));
        if (!trunkSrc || !foliageSrc) continue;

        const baseTrunkMat = (Array.isArray(trunkSrc.material) ? trunkSrc.material[0] : trunkSrc.material) as THREE.MeshStandardMaterial;
        const baseFolMat = (Array.isArray(foliageSrc.material) ? foliageSrc.material[0] : foliageSrc.material) as THREE.MeshStandardMaterial;

        const trunkClone = baseTrunkMat.clone();
        trunkClone.roughness = spec.isWillow ? 0.92 : 0.90;
        const trunkNodeMat = applySeaBreeze(trunkClone, params.weather, false, spec.isWillow ? 0.12 : 0.10);

        const folClone = baseFolMat.clone();
        folClone.alphaTest = spec.isWillow ? 0.40 : 0.42;
        folClone.side = THREE.DoubleSide;
        folClone.transparent = false;
        folClone.depthWrite = true;
        folClone.roughness = spec.isWillow ? 0.64 : 0.58;
        const folNodeMat = applySeaBreeze(folClone, params.weather, false, spec.isWillow ? 0.24 : 0.14);

        params.solidMaterials.push(trunkNodeMat, folNodeMat);

        const tInst = new THREE.InstancedMesh(trunkSrc.geometry, trunkNodeMat, records.length);
        const fInst = new THREE.InstancedMesh(foliageSrc.geometry, folNodeMat, records.length);
        records.forEach((rec, i) => {
          tInst.setMatrixAt(i, rec.matrix);
          tInst.setColorAt(i, rec.trunkColor);
          fInst.setMatrixAt(i, rec.matrix);
          fInst.setColorAt(i, rec.foliageColor);
        });
        for (const inst of [tInst, fInst]) {
          inst.instanceMatrix.needsUpdate = true;
          if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
          inst.castShadow = true;
          inst.receiveShadow = true;
          inst.renderOrder = 2;
          root.add(inst);
          created.push(inst);
        }
      }
      if (created.length > 0) {
        for (const m of fallbackTrees) m.visible = false;
      }
    })
    .catch((err) => {
      console.warn('[gelting] failed to load /models/gelting_trees.glb, keeping fallback trees', err);
    });

  // Picnic tables on the open grass, including the meadow opposite Platz 162.
  const picnic = new THREE.Group();
  const plank = (x: number, y: number, z: number, w: number, h: number, depth: number, tilt = 0) => {
    const board = new THREE.Mesh(new THREE.BoxGeometry(w, h, depth), timberDeckMat);
    board.position.set(x, y, z);
    board.rotation.x = tilt;
    picnic.add(board);
  };
  for (let i = -2; i <= 2; i++) plank(0, 0.75, i * 0.16, 1.85, 0.055, 0.15);
  for (const side of [-1, 1]) {
    plank(0, 0.45, side * 0.71, 1.85, 0.06, 0.32);
    plank(side * 0.65, 0.37, 0, 0.08, 0.1, 1.7);
    for (const end of [-1, 1]) plank(side * 0.65, 0.35, end * 0.35, 0.085, 0.87, 0.12, -end * 0.53);
  }
  const seating = [[-25, 73, 0.26], [15, 61, -0.5], [40, 68, 0.16], [-15, 121, -0.17], [26, 31, 0.62]];
  for (const part of mergeStaticMeshesByMaterial(picnic).children) {
    if (!(part instanceof THREE.Mesh)) continue;
    const tables = new THREE.InstancedMesh(part.geometry, part.material, seating.length);
    seating.forEach(([u, z, yaw], i) => setInst(tables, i, u, baseY + 0.055, z, 0, 0, 0, yaw));
    tables.castShadow = tables.receiveShadow = true;
    root.add(tables);
  }

  // 9. Small Lageplan landmarks: red Feuerlöscher (FL) posts & blue utility pedestals
  const flGeo = new THREE.CylinderGeometry(0.11, 0.11, 1.05, 8);
  for (const [fu, fz] of [
    [-3.5, 134.8], // near 135/136/162 intersection
    [-37.5, 108.0], // Querweg 1
    [-3.0, 95.0], // Innerer Längsweg / Querweg 2
    [47.5, 44.0], // Sanitär II junction
  ] as const) {
    const fl = new THREE.Mesh(flGeo, firePostRedMat);
    fl.position.set(fu, baseY + 0.525, fz);
    root.add(fl);
  }

  const pedGeo = new THREE.BoxGeometry(0.24, 0.95, 0.24);
  for (const [pu, pz] of [
    [-1.2, 121.0],
    [14.5, 118.0],
    [-2.5, 62.0],
    [22.0, 60.0],
  ] as const) {
    const ped = new THREE.Mesh(pedGeo, utilityBlueMat);
    ped.position.set(pu, baseY + 0.475, pz);
    root.add(ped);
  }

  return root;
}
