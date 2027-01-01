import type { Vec3D } from '../core/coordinates.ts';
import { AU_KM, AU_UNITS, KM_PER_UNIT, SUN_SCENE_RADIUS, geoLerp } from '../core/coordinates.ts';
import type { MoonDefinition, PlanetDefinition } from '../data/solarSystemData.ts';
import { PLANETS } from '../data/solarSystemData.ts';

export type ScaleMode = 'overview' | 'true-distances' | 'true-1to1' | 'lineup';

/** Gently trims oversized planetary/moon radii in overview mode while preserving exact 1:1 & lineup scales */
export const OVERVIEW_BODY_SCALE = 0.63;

export interface ScaleConfig {
  mode: ScaleMode;
  /** 0 = artistic overview, 1 = real 1:1 radii & orbital distances */
  scaleT: number;
  /** 0 = orbital view, 1 = side-by-side size lineup */
  lineupMix: number;
}

export class ScaleSystem {
  public mode: ScaleMode = 'overview';
  public scaleT = 0.04;
  public targetScaleT = 0.04;
  public lineupMix = 0;
  public targetLineupMix = 0;

  private lineupOffsets = new Map<string, number>();

  constructor() {
    this.computeLineupOffsets();
  }

  private computeLineupOffsets(): void {
    // Sun at X = 0 (radius 5). Place all 8 planets side-by-side at real 1:1 relative scale!
    let cursorX = SUN_SCENE_RADIUS + 2.2;
    this.lineupOffsets.set('sun', 0);

    for (const p of PLANETS) {
      const r = p.radiusKm / KM_PER_UNIT;
      const visualPad = Math.max(0.55, r * 1.1);
      cursorX += visualPad + r;
      this.lineupOffsets.set(p.id, cursorX);

      // Line up moons neatly below each planet in Y (stored by planet; moons sit below)
      let moonY = -(r + 0.55);
      for (const m of p.moons) {
        const mr = Math.max(0.015, m.radiusKm / KM_PER_UNIT);
        moonY -= mr + 0.25;
        this.lineupOffsets.set(m.id, moonY);
      }

      cursorX += visualPad + r;
    }
  }

  public setMode(mode: ScaleMode): void {
    this.mode = mode;
    if (mode === 'overview') {
      this.targetScaleT = 0.04;
      this.targetLineupMix = 0;
    } else if (mode === 'true-distances') {
      this.targetScaleT = 1.0;
      this.targetLineupMix = 0;
    } else if (mode === 'true-1to1') {
      this.targetScaleT = 1.0;
      this.targetLineupMix = 0;
    } else if (mode === 'lineup') {
      this.targetScaleT = 1.0;
      this.targetLineupMix = 1.0;
    }
  }

  public setCustomScaleT(t: number): void {
    const clamped = Math.max(0, Math.min(1, t));
    this.targetScaleT = clamped;
    this.scaleT = clamped;
    this.targetLineupMix = 0;
    this.lineupMix = 0;
    if (clamped >= 0.99) this.mode = 'true-1to1';
    else if (clamped <= 0.08) this.mode = 'overview';
    else this.mode = 'overview';
  }

  public step(dt: number): boolean {
    const k = 1 - Math.exp(-dt * 5.5);
    let changed = false;

    if (Math.abs(this.targetScaleT - this.scaleT) > 0.0002) {
      this.scaleT += (this.targetScaleT - this.scaleT) * k;
      changed = true;
    } else if (this.scaleT !== this.targetScaleT) {
      this.scaleT = this.targetScaleT;
      changed = true;
    }

    if (Math.abs(this.targetLineupMix - this.lineupMix) > 0.0002) {
      this.lineupMix += (this.targetLineupMix - this.lineupMix) * k;
      changed = true;
    } else if (this.lineupMix !== this.targetLineupMix) {
      this.lineupMix = this.targetLineupMix;
      changed = true;
    }

    return changed;
  }

  /**
   * Radius of a planet in scene units.
   * In 'true-distances' mode, radii receive a clean visibility boost (~8x larger than 1:1)
   * while orbits sit at exact 1:1 AU distances, making the spatial scale readable without
   * sub-pixel invisibility.
   */
  public getPlanetRadius(p: PlanetDefinition): number {
    const realR = p.radiusKm / KM_PER_UNIT;
    if (this.mode === 'true-distances') {
      // Visibility boost in true-distances mode (capped so moons/rings stay harmonious)
      return Math.min(realR * 10.5, p.artisticRadius * 0.98);
    }
    const overviewFactor = OVERVIEW_BODY_SCALE + (1 - OVERVIEW_BODY_SCALE) * this.scaleT;
    const baseR = geoLerp(p.artisticRadius, realR, this.scaleT) * overviewFactor;
    if (this.lineupMix > 0) {
      return baseR + (realR - baseR) * this.lineupMix;
    }
    return baseR;
  }

  public getMoonRadius(m: MoonDefinition, parent: PlanetDefinition): number {
    const realR = m.radiusKm / KM_PER_UNIT;
    if (this.mode === 'true-distances') {
      const parentScale = this.getPlanetRadius(parent) / (parent.radiusKm / KM_PER_UNIT);
      return realR * parentScale;
    }
    const overviewFactor = OVERVIEW_BODY_SCALE + (1 - OVERVIEW_BODY_SCALE) * this.scaleT;
    const baseR = geoLerp(m.artisticRadius, realR, this.scaleT) * overviewFactor;
    if (this.lineupMix > 0) {
      return baseR + (realR - baseR) * this.lineupMix;
    }
    return baseR;
  }

  /** Maps a heliocentric AU vector onto scene units for a given planet. */
  public mapPlanetPosition(p: PlanetDefinition, posAU: Vec3D, out: Vec3D = { x: 0, y: 0, z: 0 }): Vec3D {
    const rAU = Math.hypot(posAU.x, posAU.y, posAU.z) || p.au;
    const artisticR = p.artisticDistance * (rAU / p.au);
    const realR = rAU * AU_UNITS;
    const targetR = this.mode === 'true-distances' ? realR : geoLerp(artisticR, realR, this.scaleT);
    const s = targetR / rAU;

    out.x = posAU.x * s;
    out.y = posAU.y * s;
    out.z = posAU.z * s;

    if (this.lineupMix > 0) {
      const lx = this.lineupOffsets.get(p.id) ?? 0;
      out.x += (lx - out.x) * this.lineupMix;
      out.y += (0 - out.y) * this.lineupMix;
      out.z += (0 - out.z) * this.lineupMix;
    }
    return out;
  }

  /** Maps a moon's parent-relative AU vector into scene units. */
  public mapMoonOffset(
    m: MoonDefinition,
    parent: PlanetDefinition,
    offsetAU: Vec3D,
    out: Vec3D = { x: 0, y: 0, z: 0 }
  ): Vec3D {
    const rAU = Math.hypot(offsetAU.x, offsetAU.y, offsetAU.z);
    const realR = rAU * AU_UNITS;
    const realSemiAU = m.realSemiMajorKm / AU_KM;
    const artisticR = rAU > 0 ? m.artisticDistance * (rAU / realSemiAU) : m.artisticDistance;

    let mappedR: number;
    if (this.mode === 'true-distances') {
      // Keep moons well outside the boosted planet radius
      const parentBoost = this.getPlanetRadius(parent) / (parent.radiusKm / KM_PER_UNIT);
      mappedR = Math.max(realR, this.getPlanetRadius(parent) * 1.45 + realR * Math.min(parentBoost, 1));
    } else {
      mappedR = geoLerp(artisticR, realR, this.scaleT);
    }

    const s = rAU > 0 ? mappedR / rAU : 0;
    out.x = offsetAU.x * s;
    out.y = offsetAU.y * s;
    out.z = offsetAU.z * s;

    if (this.lineupMix > 0) {
      const ly = this.lineupOffsets.get(m.id) ?? -2;
      out.x += (0 - out.x) * this.lineupMix;
      out.y += (ly - out.y) * this.lineupMix;
      out.z += (0 - out.z) * this.lineupMix;
    }
    return out;
  }

  public mapBeltRadius(rAU: number): number {
    const mars = PLANETS[3];
    const jup = PLANETS[4];
    const k = Math.log(rAU / mars.au) / Math.log(jup.au / mars.au);
    const artistic = mars.artisticDistance * Math.pow(jup.artisticDistance / mars.artisticDistance, k);
    const real = rAU * AU_UNITS;
    return this.mode === 'true-distances' ? real : geoLerp(artistic, real, this.scaleT);
  }

  /**
   * Smoothly and strictly monotonically maps any heliocentric AU radius (from Parker Solar Probe
   * at ~0.045 AU inside Mercury all the way to Voyager 1 at >170 AU) into scene units.
   */
  public mapHelioRadius(rAU: number): number {
    const safeR = Math.max(1e-6, rAU);
    const realR = safeR * AU_UNITS;
    if (this.mode === 'true-distances' || this.scaleT >= 0.999) {
      return realR;
    }

    const first = PLANETS[0]; // Mercury ~0.387 AU -> 10.5
    const last = PLANETS[PLANETS.length - 1]; // Neptune ~30.07 AU -> 86
    let artisticR: number;

    if (safeR <= first.au) {
      const minAU = 0.045;
      const minArtistic = SUN_SCENE_RADIUS * 1.18;
      if (safeR <= minAU) {
        artisticR = minArtistic * Math.max(0.2, safeR / minAU);
      } else {
        const k = Math.log(safeR / minAU) / Math.log(first.au / minAU);
        artisticR = minArtistic + (first.artisticDistance - minArtistic) * k;
      }
    } else if (safeR >= last.au) {
      artisticR = last.artisticDistance + 24.0 * Math.log2(safeR / last.au);
    } else {
      artisticR = last.artisticDistance;
      for (let i = 0; i < PLANETS.length - 1; i++) {
        const p0 = PLANETS[i];
        const p1 = PLANETS[i + 1];
        if (safeR <= p1.au) {
          const k = Math.log(safeR / p0.au) / Math.log(p1.au / p0.au);
          artisticR = p0.artisticDistance * Math.pow(p1.artisticDistance / p0.artisticDistance, k);
          break;
        }
      }
    }

    return geoLerp(artisticR, realR, this.scaleT);
  }

  /**
   * Maps any heliocentric AU position vector onto scene units while preserving
   * its exact 3D unit direction (0.000° error) in every scale mode.
   */
  public mapHelioPosition(posAU: Vec3D, out: Vec3D = { x: 0, y: 0, z: 0 }): Vec3D {
    const rAU = Math.hypot(posAU.x, posAU.y, posAU.z);
    if (rAU < 1e-12) {
      out.x = 0;
      out.y = 0;
      out.z = 0;
      return out;
    }
    const targetR = this.mapHelioRadius(rAU);
    const s = targetR / rAU;
    out.x = posAU.x * s;
    out.y = posAU.y * s;
    out.z = posAU.z * s;
    return out;
  }

  public getBeltArtisticRadius(rAU: number): number {
    const mars = PLANETS[3];
    const jup = PLANETS[4];
    const k = Math.log(rAU / mars.au) / Math.log(jup.au / mars.au);
    return mars.artisticDistance * Math.pow(jup.artisticDistance / mars.artisticDistance, k);
  }

  public getLineupX(id: string): number {
    return this.lineupOffsets.get(id) ?? 0;
  }

  public getLineupSpan(): number {
    const nep = PLANETS[PLANETS.length - 1];
    return (this.lineupOffsets.get(nep.id) ?? 40) + 4;
  }

  public getOuterRadius(): number {
    const neptune = PLANETS[PLANETS.length - 1];
    if (this.lineupMix > 0.5) {
      return (this.lineupOffsets.get(neptune.id) ?? 40) + 12;
    }
    if (this.mode === 'true-distances') {
      return neptune.au * AU_UNITS;
    }
    return geoLerp(neptune.artisticDistance, neptune.au * AU_UNITS, this.scaleT);
  }

  public describe(): { label: string; note: string } {
    if (this.mode === 'lineup') {
      return {
        label: 'Größenvergleich',
        note: 'Alle Körper nebeneinander im exakten 1:1-Größenverhältnis (Sonne = 109× Erde)',
      };
    }
    if (this.mode === 'true-distances') {
      return {
        label: 'Echte Abstände',
        note: 'Bahnen 1:1 in AE; Planeten zur Sichtbarkeit vergrößert',
      };
    }
    if (this.scaleT >= 0.995 || this.mode === 'true-1to1') {
      return {
        label: 'Echt 1:1',
        note: 'Reale Radien & reale Abstände — die Erde ist 215 Sonnenradien entfernt',
      };
    }
    if (this.scaleT <= 0.05) {
      return {
        label: 'Übersicht',
        note: 'Größen und Abstände kompakt komprimiert, echte Positionen',
      };
    }
    const earth = PLANETS[2];
    const orbit = geoLerp(earth.artisticDistance, earth.au * AU_UNITS, this.scaleT);
    const radius = geoLerp(earth.artisticRadius, earth.radiusKm / KM_PER_UNIT, this.scaleT);
    return {
      label: `${Math.round(this.scaleT * 100)} %`,
      note: `Erdbahn ${Math.round(orbit).toLocaleString('de-DE')} Einh. · Erdradius ${radius.toFixed(3).replace('.', ',')}`,
    };
  }
}
