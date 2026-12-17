import * as THREE from 'three';
import { makeRandom } from './proceduralTextures.ts';

export interface SpacecraftPbrTextures {
  solarGoldMap: THREE.CanvasTexture;
  solarBlueMap: THREE.CanvasTexture;
  solarBump: THREE.CanvasTexture;
  goldFoilMap: THREE.CanvasTexture;
  silverFoilMap: THREE.CanvasTexture;
  foilBump: THREE.CanvasTexture;
  hullPanelMap: THREE.CanvasTexture;
  hullBump: THREE.CanvasTexture;
  radiatorMap: THREE.CanvasTexture;
  carbonBump: THREE.CanvasTexture;
  hexMirrorBump: THREE.CanvasTexture;
}

let cachedTextures: SpacecraftPbrTextures | null = null;

function finalizeTexture(
  canvas: HTMLCanvasElement,
  srgb: boolean,
  repeatX = 1,
  repeatY = 1
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = 4;
  tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function makeCanvas(size = 256): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  return [c, c.getContext('2d')!];
}

function buildSolarPair(
  goldVariant: boolean,
  bumpCtx?: CanvasRenderingContext2D
): HTMLCanvasElement {
  const S = 256;
  const [c, ctx] = makeCanvas(S);
  ctx.fillStyle = goldVariant ? '#1b1108' : '#081229';
  ctx.fillRect(0, 0, S, S);
  if (bumpCtx) {
    bumpCtx.fillStyle = '#383838';
    bumpCtx.fillRect(0, 0, S, S);
  }

  const cols = 8;
  const rows = 4;
  const cw = S / cols;
  const ch = S / rows;

  for (let r = 0; r < rows; r++) {
    for (let col = 0; col < cols; col++) {
      const x = col * cw + 2;
      const y = r * ch + 2;
      const w = cw - 4;
      const h = ch - 4;
      const alt = ((r + col) & 1) === 0;
      if (goldVariant) {
        const g = ctx.createLinearGradient(x, y, x + w, y + h);
        g.addColorStop(0, alt ? '#8e5a22' : '#7c4c1b');
        g.addColorStop(0.5, alt ? '#b97a33' : '#a86c29');
        g.addColorStop(1, alt ? '#6f4216' : '#5e3610');
        ctx.fillStyle = g;
      } else {
        const g = ctx.createLinearGradient(x, y, x + w, y + h);
        g.addColorStop(0, alt ? '#132d63' : '#183776');
        g.addColorStop(1, alt ? '#0e224b' : '#122b5e');
        ctx.fillStyle = g;
      }
      ctx.fillRect(x, y, w, h);

      // Cell border + fine busbars
      ctx.strokeStyle = goldVariant ? 'rgba(246, 208, 130, 0.48)' : 'rgba(180, 215, 255, 0.40)';
      ctx.lineWidth = 1;
      ctx.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);

      ctx.fillStyle = goldVariant ? 'rgba(255, 224, 152, 0.52)' : 'rgba(208, 228, 255, 0.48)';
      ctx.fillRect(x + w * 0.5 - 0.6, y + 1, 1.2, h - 2);
      ctx.fillStyle = goldVariant ? 'rgba(245, 200, 120, 0.20)' : 'rgba(165, 205, 255, 0.16)';
      for (let f = 8; f < h - 4; f += 9) {
        ctx.fillRect(x + 2, y + f, w - 4, 0.8);
      }

      if (bumpCtx) {
        bumpCtx.fillStyle = '#cfcfcf';
        bumpCtx.fillRect(x, y, w, h);
        bumpCtx.fillStyle = '#ffffff';
        bumpCtx.fillRect(x + w * 0.5 - 0.6, y + 1, 1.2, h - 2);
      }
    }
  }
  return c;
}

function buildFoilTextures(): {
  gold: HTMLCanvasElement;
  silver: HTMLCanvasElement;
  bump: HTMLCanvasElement;
} {
  const S = 256;
  const rnd = makeRandom(77319);
  const [gold, gc] = makeCanvas(S);
  const [silver, sc] = makeCanvas(S);
  const [bump, bc] = makeCanvas(S);

  gc.fillStyle = '#c88d24';
  gc.fillRect(0, 0, S, S);
  sc.fillStyle = '#bfc8d8';
  sc.fillRect(0, 0, S, S);
  bc.fillStyle = '#808080';
  bc.fillRect(0, 0, S, S);

  for (let i = 0; i < 420; i++) {
    const x = rnd() * S;
    const y = rnd() * S;
    const w = 6 + rnd() * 28;
    const h = 4 + rnd() * 18;
    const ang = rnd() * Math.PI;
    const lum = 0.68 + rnd() * 0.64;

    const drawWrapped = (ctx: CanvasRenderingContext2D, fill: string) => {
      for (const ox of [-S, 0, S]) {
        for (const oy of [-S, 0, S]) {
          if (x + ox < -w || x + ox > S + w || y + oy < -h || y + oy > S + h) continue;
          ctx.save();
          ctx.translate(x + ox, y + oy);
          ctx.rotate(ang);
          ctx.fillStyle = fill;
          ctx.fillRect(-w * 0.5, -h * 0.5, w, h);
          ctx.restore();
        }
      }
    };

    const gCol = `rgba(${Math.min(255, Math.round(218 * lum))},${Math.min(255, Math.round(156 * lum))},${Math.min(255, Math.round(42 * lum))},0.46)`;
    const sCol = `rgba(${Math.min(255, Math.round(202 * lum))},${Math.min(255, Math.round(212 * lum))},${Math.min(255, Math.round(226 * lum))},0.46)`;
    const bv = Math.round(35 + rnd() * 195);
    const bCol = `rgba(${bv},${bv},${bv},0.42)`;

    drawWrapped(gc, gCol);
    drawWrapped(sc, sCol);
    drawWrapped(bc, bCol);
  }

  return { gold, silver, bump };
}

function buildHullAndRadiator(): {
  hull: HTMLCanvasElement;
  bump: HTMLCanvasElement;
  radiator: HTMLCanvasElement;
} {
  const S = 256;
  const rnd = makeRandom(91403);
  const [hull, hc] = makeCanvas(S);
  const [bump, bc] = makeCanvas(S);
  const [radiator, rc] = makeCanvas(S);

  hc.fillStyle = '#dde4ef';
  hc.fillRect(0, 0, S, S);
  bc.fillStyle = '#909090';
  bc.fillRect(0, 0, S, S);

  // Panel grid with subtle aerospace shade offsets and corner rivets
  const step = 64;
  for (let gy = 0; gy < S; gy += step) {
    for (let gx = 0; gx < S; gx += step) {
      const shade = Math.round((rnd() - 0.5) * 14);
      const r = 220 + shade;
      const g = 228 + shade;
      const b = 238 + shade;
      hc.fillStyle = `rgb(${r},${g},${b})`;
      hc.fillRect(gx + 1, gy + 1, step - 2, step - 2);

      hc.strokeStyle = 'rgba(110, 126, 150, 0.55)';
      hc.lineWidth = 1.2;
      hc.strokeRect(gx + 0.6, gy + 0.6, step - 1.2, step - 1.2);

      bc.strokeStyle = '#383838';
      bc.lineWidth = 1.6;
      bc.strokeRect(gx + 0.8, gy + 0.8, step - 1.6, step - 1.6);

      // Subtle rivets
      hc.fillStyle = 'rgba(120, 136, 160, 0.55)';
      bc.fillStyle = '#cfcfcf';
      for (const rx of [gx + 6, gx + step - 6]) {
        for (const ry of [gy + 6, gy + step - 6]) {
          hc.fillRect(rx - 1, ry - 1, 2, 2);
          bc.fillRect(rx - 1, ry - 1, 2, 2);
        }
      }
    }
  }

  // White ribbed thermal radiator panels
  rc.fillStyle = '#f2f6fc';
  rc.fillRect(0, 0, S, S);
  for (let x = 0; x < S; x += 16) {
    rc.fillStyle = 'rgba(145, 165, 195, 0.35)';
    rc.fillRect(x, 0, 2, S);
    rc.fillStyle = 'rgba(255, 255, 255, 0.5)';
    rc.fillRect(x + 2, 0, 12, S);
  }
  for (let y = 0; y < S; y += 64) {
    rc.fillStyle = 'rgba(115, 132, 160, 0.52)';
    rc.fillRect(0, y, S, 2);
  }

  return { hull, bump, radiator };
}

function buildCarbonBump(): HTMLCanvasElement {
  const S = 256;
  const [c, ctx] = makeCanvas(S);
  ctx.fillStyle = '#686868';
  ctx.fillRect(0, 0, S, S);
  for (let y = 0; y < S; y += 8) {
    for (let x = 0; x < S; x += 8) {
      const even = ((x + y) / 8) % 2 === 0;
      ctx.fillStyle = even ? '#8e8e8e' : '#4c4c4c';
      ctx.fillRect(x + 0.5, y + 0.5, 7, 7);
    }
  }
  return c;
}

function buildHexMirrorBump(): HTMLCanvasElement {
  const S = 256;
  const [c, ctx] = makeCanvas(S);
  ctx.fillStyle = '#d8d8d8';
  ctx.fillRect(0, 0, S, S);
  ctx.strokeStyle = '#323232';
  ctx.lineWidth = 2;

  const rad = 28;
  const dx = rad * 1.5;
  const dy = rad * Math.sqrt(3);
  for (let row = -1; row * dy <= S + dy; row++) {
    for (let col = -1; col * dx <= S + dx; col++) {
      const cx = col * dx;
      const cy = row * dy + (col % 2 !== 0 ? dy * 0.5 : 0);
      ctx.beginPath();
      for (let i = 0; i < 6; i++) {
        const a = (i * Math.PI) / 3;
        const px = cx + Math.cos(a) * rad;
        const py = cy + Math.sin(a) * rad;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.stroke();
    }
  }
  return c;
}

/**
 * Generates and caches seamless tileable 256x256 PBR textures shared by untextured
 * spacecraft GLBs (ISS, JWST, Roman, Juno, SOHO, Parker) and procedural probes.
 */
export function getSpacecraftPbrTextures(): SpacecraftPbrTextures {
  if (cachedTextures) return cachedTextures;

  const [sBumpCanvas, sBumpCtx] = makeCanvas(256);
  const sGoldCanvas = buildSolarPair(true, sBumpCtx);
  const sBlueCanvas = buildSolarPair(false);
  const foils = buildFoilTextures();
  const hull = buildHullAndRadiator();
  const carbon = buildCarbonBump();
  const hex = buildHexMirrorBump();

  cachedTextures = {
    solarGoldMap: finalizeTexture(sGoldCanvas, true),
    solarBlueMap: finalizeTexture(sBlueCanvas, true),
    solarBump: finalizeTexture(sBumpCanvas, false),
    goldFoilMap: finalizeTexture(foils.gold, true),
    silverFoilMap: finalizeTexture(foils.silver, true),
    foilBump: finalizeTexture(foils.bump, false),
    hullPanelMap: finalizeTexture(hull.hull, true),
    hullBump: finalizeTexture(hull.bump, false),
    radiatorMap: finalizeTexture(hull.radiator, true),
    carbonBump: finalizeTexture(carbon, false, 2, 2),
    hexMirrorBump: finalizeTexture(hex, false, 1, 1),
  };
  return cachedTextures;
}
