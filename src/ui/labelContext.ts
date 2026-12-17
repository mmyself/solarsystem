export type InterstellarLabelKind =
  | 'sol'
  | 'sgr-a'
  | 'milky-way'
  | 'lmc'
  | 'smc'
  | 'star'
  | 'nebula'
  | 'exotic-star'
  | 'deep-sky-sculpture'
  | 'neighbor-galaxy'
  | 'macro'
  | 'extreme-cosmos';

export interface InterstellarLabelQuery {
  kind: InterstellarLabelKind;
  id?: string;
  galaxyGroup?: 'local-group' | 'nearby' | 'extended';
  camDistSol: number;
  distObj: number;
  isSel?: boolean;
}

export const L2_PROBE_IDS = new Set(['jwst', 'roman', 'euclid', 'gaia']);
export const EARTH_ORBIT_PROBE_IDS = new Set([
  'iss',
  'hubble',
  'tiangong',
  'crew-dragon',
  'sentinel-2',
  'galileo',
]);
export const JUPITER_PROBE_IDS = new Set(['juno', 'europa-clipper']);
export const SUN_PROBE_IDS = new Set(['parker', 'soho']);
export const DEEP_SPACE_OVERVIEW_PROBE_IDS = new Set([
  'voyager-1',
  'voyager-2',
  'new-horizons',
]);

export function shouldShowInterstellarLabel(q: InterstellarLabelQuery): boolean {
  // Hard CMB horizon ceiling: no stale landmark pins on the CMB sphere
  if (q.camDistSol > 12_000_000_000) return false;

  const sel = Boolean(q.isSel);

  switch (q.kind) {
    case 'sol':
      return q.camDistSol <= 180_000 || (sel && q.distObj <= 220_000);
    case 'sgr-a':
      return (
        (q.camDistSol > 1_200 && q.camDistSol <= 180_000) ||
        (sel && q.distObj <= 80_000)
      );
    case 'milky-way':
      return (
        (q.camDistSol > 200_000 && q.camDistSol <= 520_000_000) ||
        (sel && q.camDistSol <= 600_000_000)
      );
    case 'lmc':
    case 'smc':
      return (
        (q.camDistSol > 35_000 && q.camDistSol <= 550_000) ||
        (sel && q.distObj <= 250_000)
      );
    case 'star':
      return q.camDistSol <= 12_000 || (sel && q.distObj <= 4_000);
    case 'nebula':
      return q.camDistSol <= 16_000 || (sel && q.distObj <= 8_000);
    case 'exotic-star':
      return q.camDistSol <= 12_000 || (sel && q.distObj <= 5_000);
    case 'deep-sky-sculpture':
      if (q.id === 'tarantula-nebula') {
        return q.distObj <= 65_000 || (sel && q.distObj <= 120_000);
      }
      if (q.id === 'butterfly-nebula') {
        return q.camDistSol <= 12_000 || (sel && q.distObj <= 5_000);
      }
      return q.camDistSol <= 35_000 || (sel && q.distObj <= 12_000);
    case 'neighbor-galaxy':
      if (q.galaxyGroup === 'local-group') {
        if (q.id === 'andromeda') {
          return (
            (q.camDistSol > 350_000 && q.camDistSol <= 35_000_000) ||
            (sel && q.distObj <= 25_000_000)
          );
        }
        return (
          (q.camDistSol > 350_000 && q.camDistSol <= 18_000_000) ||
          (sel && q.distObj <= 15_000_000)
        );
      }
      return (
        (q.camDistSol >= 8_000_000 && q.camDistSol <= 155_000_000) ||
        (sel && q.distObj <= 80_000_000)
      );
    case 'macro':
      if (q.id === 'virgo') {
        return (
          (q.camDistSol >= 30_000_000 && q.camDistSol <= 900_000_000) ||
          (sel && q.distObj <= 500_000_000)
        );
      }
      if (q.id === 'laniakea') {
        return (
          (q.camDistSol >= 140_000_000 && q.camDistSol <= 8_000_000_000) ||
          (sel && q.distObj <= 1_200_000_000)
        );
      }
      if (q.id === 'coma') {
        return (
          (q.camDistSol >= 160_000_000 && q.camDistSol <= 8_000_000_000) ||
          (sel && q.distObj <= 1_200_000_000)
        );
      }
      if (q.id === 'shapley') {
        return (
          (q.camDistSol >= 180_000_000 && q.camDistSol <= 10_000_000_000) ||
          (sel && q.distObj <= 1_800_000_000)
        );
      }
      return false;
    case 'extreme-cosmos':
      if (q.id === 'm87') {
        return (
          (q.camDistSol >= 20_000_000 && q.camDistSol <= 180_000_000) ||
          (sel && q.distObj <= 80_000_000)
        );
      }
      if (q.id === 'cartwheel' || q.id === 'hoags-object') {
        return (
          (q.camDistSol >= 160_000_000 && q.camDistSol <= 1_800_000_000) ||
          (sel && q.distObj <= 400_000_000)
        );
      }
      if (
        q.id === 'gw150914' ||
        q.id === 'quasar-3c273' ||
        q.id === 'bullet-cluster' ||
        q.id === 'einstein-ring'
      ) {
        return (
          (q.camDistSol >= 700_000_000 && q.camDistSol <= 10_000_000_000) ||
          (sel && q.distObj <= 1_500_000_000)
        );
      }
      return false;
  }
}

export function shouldShowSolarSpacecraftLabel(
  scId: string,
  focusedId: string | null
): boolean {
  if (focusedId === `sc:${scId}`) return true;
  if (!focusedId) return DEEP_SPACE_OVERVIEW_PROBE_IDS.has(scId);
  if (
    focusedId === 'l2' ||
    (focusedId.startsWith('sc:') && L2_PROBE_IDS.has(focusedId.slice(3)))
  ) {
    return L2_PROBE_IDS.has(scId);
  }
  if (focusedId === 'earth') return EARTH_ORBIT_PROBE_IDS.has(scId);
  if (
    focusedId === 'jupiter' ||
    focusedId === 'io' ||
    focusedId === 'europa' ||
    focusedId === 'ganymede' ||
    focusedId === 'callisto'
  ) {
    return JUPITER_PROBE_IDS.has(scId);
  }
  if (focusedId === 'didymos') return scId === 'hera';
  if (focusedId === 'sun') return SUN_PROBE_IDS.has(scId);
  return false;
}

export function shouldShowSolarSpecialLabel(
  specialId: 'l2' | 'didymos' | 'comet',
  focusedId: string | null
): boolean {
  if (!focusedId) return true;
  if (specialId === 'l2') {
    return (
      focusedId === 'l2' ||
      (focusedId.startsWith('sc:') && L2_PROBE_IDS.has(focusedId.slice(3)))
    );
  }
  if (specialId === 'didymos') {
    return focusedId === 'didymos' || focusedId === 'sc:hera';
  }
  return focusedId === 'comet';
}

export function shouldShowSolarBodyLabel(opts: {
  bodyId: string;
  kind: 'sun' | 'planet' | 'moon';
  parentId?: string;
  focusedId: string | null;
  activePlanetId: string | null;
  closeFocus: boolean;
}): boolean {
  if (opts.kind === 'moon') {
    return opts.parentId === opts.activePlanetId;
  }
  if (!opts.focusedId || !opts.closeFocus) {
    return true;
  }
  if (opts.activePlanetId) {
    return opts.bodyId === opts.activePlanetId;
  }
  if (opts.focusedId === 'l2') {
    return opts.bodyId === 'earth';
  }
  if (opts.focusedId.startsWith('sc:')) {
    const scId = opts.focusedId.slice(3);
    if (EARTH_ORBIT_PROBE_IDS.has(scId) || L2_PROBE_IDS.has(scId)) {
      return opts.bodyId === 'earth';
    }
    if (JUPITER_PROBE_IDS.has(scId)) {
      return opts.bodyId === 'jupiter';
    }
    if (SUN_PROBE_IDS.has(scId)) {
      return opts.bodyId === 'sun';
    }
  }
  return false;
}
