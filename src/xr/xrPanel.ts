import * as THREE from 'three';
import type { SpaceDomain } from '../controls/cameraController.ts';
import {
  EXTENDED_JOURNEY_STAGES,
  JOURNEY_STAGES,
  type JourneyPreset,
} from '../controls/cosmicJourney.ts';
import type { ScaleMode } from '../core/scaleSystem.ts';

export type XrNavMode = 'hologram' | 'freeflight' | 'ground-gelting' | 'ground-mars' | 'ground-dustups' | 'ground-irhoud';

export interface XrInfoSummary {
  id: string;
  title: string;
  subtitle: string;
  rows: Array<[string, string]>;
}

export interface XrPanelState {
  domain: SpaceDomain;
  navMode: XrNavMode;
  scaleMode: ScaleMode;
  orbits: boolean;
  constellations: boolean;
  nebulae: boolean;
  grid: boolean;
  paused: boolean;
  lightPulse: boolean;
  journeyRunning: boolean;
  journeyPaused: boolean;
  journeyDirection: 'forward' | 'reverse';
  journeyPreset: JourneyPreset;
  journeyStageCount: number;
  journeyStageIndex: number;
  journeyLabel: string;
  dikeAurora: boolean;
  dikeWeather: string;
  dikeSkyMode: 'day' | 'sunset' | 'night' | 'live';
  dikeSpot: 'dike' | 'entrance';
  marsSunset: boolean;
  prehistoric: boolean;
  timeFactorLabel: string;
  canopyEnabled: boolean;
  info: XrInfoSummary | null;
}

interface HitButton {
  id: string;
  label: string;
  x: number;
  y: number;
  w: number;
  h: number;
  active: boolean;
}

export class XRPanel {
  public readonly mesh: THREE.Mesh;
  private readonly hoverDot: THREE.Mesh;
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private readonly texture: THREE.CanvasTexture;
  private buttons: HitButton[] = [];
  private lastStateHash = '';
  private hoverBtnId: string | null = null;
  private lastState: XrPanelState | null = null;
  private stagesOpen = false;
  private exploreOpen = false;

  constructor(private readonly onAction: (actionId: string) => void) {
    this.canvas = document.createElement('canvas');
    this.canvas.width = 1024;
    this.canvas.height = 680;
    this.ctx = this.canvas.getContext('2d')!;
    this.texture = new THREE.CanvasTexture(this.canvas);
    this.texture.colorSpace = THREE.SRGBColorSpace;

    const geo = new THREE.PlaneGeometry(0.68, 0.452);
    const mat = new THREE.MeshBasicMaterial({
      map: this.texture,
      transparent: true,
      side: THREE.DoubleSide,
    });
    this.mesh = new THREE.Mesh(geo, mat);
    this.mesh.name = 'XRControlPanel';

    this.hoverDot = new THREE.Mesh(
      new THREE.CircleGeometry(0.007, 16),
      new THREE.MeshBasicMaterial({
        color: 0x82dcff,
        transparent: true,
        opacity: 0.95,
        depthTest: false,
      })
    );
    this.hoverDot.visible = false;
    this.hoverDot.renderOrder = 2;
    this.mesh.add(this.hoverDot);
  }

  public handleHitUv(uv: THREE.Vector2): boolean {
    const px = uv.x * this.canvas.width;
    const py = (1 - uv.y) * this.canvas.height;
    for (const btn of this.buttons) {
      if (px >= btn.x && px <= btn.x + btn.w && py >= btn.y && py <= btn.y + btn.h) {
        if (btn.id === 'panel:stages') {
          this.stagesOpen = !this.stagesOpen;
          if (this.stagesOpen) this.exploreOpen = false;
          if (this.lastState) this.draw(this.lastState);
          return true;
        }
        if (btn.id === 'panel:explore') {
          this.exploreOpen = !this.exploreOpen;
          if (this.exploreOpen) this.stagesOpen = false;
          if (this.lastState) this.draw(this.lastState);
          return true;
        }
        if (this.stagesOpen && (btn.id.startsWith('stage:') || btn.id === 'journey:reverse')) {
          this.stagesOpen = false;
        }
        if (this.exploreOpen && btn.id.startsWith('explore:')) {
          this.exploreOpen = false;
        }
        this.onAction(btn.id);
        return true;
      }
    }
    return false;
  }

  public setHoverUv(uv: THREE.Vector2 | null): void {
    let nextBtnId: string | null = null;
    if (uv) {
      this.hoverDot.visible = true;
      this.hoverDot.position.set((uv.x - 0.5) * 0.68, (uv.y - 0.5) * 0.452, 0.002);
      const px = uv.x * this.canvas.width;
      const py = (1 - uv.y) * this.canvas.height;
      for (const btn of this.buttons) {
        if (px >= btn.x && px <= btn.x + btn.w && py >= btn.y && py <= btn.y + btn.h) {
          nextBtnId = btn.id;
          break;
        }
      }
    } else {
      this.hoverDot.visible = false;
    }
    if (nextBtnId !== this.hoverBtnId) {
      this.hoverBtnId = nextBtnId;
      if (this.lastState) this.draw(this.lastState);
    }
  }

  public render(state: XrPanelState): void {
    const row0 = state.info?.rows[0]?.[1] ?? '';
    const hash = `${this.stagesOpen ? 1 : 0}|${this.exploreOpen ? 1 : 0}|${state.domain}|${state.navMode}|${state.scaleMode}|${state.orbits ? 1 : 0}|${state.constellations ? 1 : 0}|${state.nebulae ? 1 : 0}|${state.grid ? 1 : 0}|${state.paused ? 1 : 0}|${state.lightPulse ? 1 : 0}|${state.journeyRunning ? 1 : 0}|${state.journeyPaused ? 1 : 0}|${state.journeyDirection}|${state.journeyPreset}|${state.journeyStageCount}|${state.journeyStageIndex}|${state.journeyLabel}|${state.dikeAurora ? 1 : 0}|${state.dikeSkyMode}|${state.dikeWeather}|${state.dikeSpot}|${state.marsSunset ? 1 : 0}|${state.timeFactorLabel}|${state.canopyEnabled ? 1 : 0}|${state.info?.id ?? ''}|${row0}`;
    if (hash === this.lastStateHash) return;
    this.lastStateHash = hash;
    this.lastState = state;
    this.draw(state);
  }

  private draw(state: XrPanelState): void {
    const { ctx, canvas } = this;
    const W = canvas.width;
    const H = canvas.height;
    ctx.clearRect(0, 0, W, H);

    ctx.fillStyle = 'rgba(8, 13, 28, 0.94)';
    this.roundRect(ctx, 4, 4, W - 8, H - 8, 24);
    ctx.fill();
    ctx.strokeStyle = 'rgba(130, 185, 255, 0.40)';
    ctx.lineWidth = 3;
    ctx.stroke();

    ctx.fillStyle = '#dce8ff';
    ctx.font = 'bold 26px system-ui, sans-serif';
    ctx.fillText('Kosmos · Meta Quest 3', 28, 42);

    ctx.fillStyle = 'rgba(180, 210, 255, 0.72)';
    ctx.font = '600 18px system-ui, sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText(state.journeyLabel || 'Bereit', W - 150, 42);
    ctx.textAlign = 'left';

    this.buttons = [];
    const addRow = (
      y: number,
      items: Array<{ id: string; label: string; active: boolean; widthWeight?: number }>,
      height = 46,
      xStart = 28,
      xEnd = W - 28
    ) => {
      const gap = 10;
      const totalW = xEnd - xStart - gap * (items.length - 1);
      const sumWeights = items.reduce((acc, it) => acc + (it.widthWeight ?? 1), 0);
      let cursorX = xStart;

      for (const it of items) {
        const w = (totalW * (it.widthWeight ?? 1)) / sumWeights;
        const x = cursorX;
        cursorX += w + gap;
        this.buttons.push({ ...it, x, y, w, h: height });

        const hovered = this.hoverBtnId === it.id;

        ctx.fillStyle = it.active
          ? 'rgba(90, 165, 255, 0.48)'
          : hovered
            ? 'rgba(140, 195, 255, 0.24)'
            : 'rgba(255, 255, 255, 0.08)';
        this.roundRect(ctx, x, y, w, height, 11);
        ctx.fill();
        ctx.strokeStyle = hovered
          ? '#a8d4ff'
          : it.active
            ? '#7fb2ff'
            : 'rgba(150, 190, 255, 0.25)';
        ctx.lineWidth = hovered ? 3 : 2;
        ctx.stroke();

        ctx.fillStyle = '#eef4ff';
        ctx.font =
          items.length >= 6
            ? '600 15px system-ui, sans-serif'
            : items.length === 5
              ? '600 17px system-ui, sans-serif'
              : '600 19px system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(it.label, x + w / 2, y + height / 2);
      }
      ctx.textAlign = 'left';
      ctx.textBaseline = 'alphabetic';
    };

    // Hide panel button top right
    addRow(14, [{ id: 'panel:hide', label: '✕ Ausblenden', active: false }], 36, W - 142, W - 28);

    addRow(64, [
      { id: 'domain:solar-system', label: 'Sonnensystem', active: state.domain === 'solar-system' && !state.navMode.startsWith('ground-') },
      { id: 'domain:interstellar', label: 'Sternenflug', active: state.domain === 'interstellar' },
      { id: 'mode:ground-gelting', label: '🌊 Deich 1:1', active: state.navMode === 'ground-gelting' },
      { id: 'mode:ground-dustups', label: 'DUSTUPS', active: state.navMode === 'ground-dustups' },
      { id: 'mode:ground-irhoud', label: 'Jebel Irhoud', active: state.navMode === 'ground-irhoud' },
      { id: 'mode:ground-mars', label: '🤖 Mars 1:1', active: state.navMode === 'ground-mars' },
    ]);

    // Row 2: Cosmic Journey controls + Stages Drawer + Reverse + Nav Mode
    addRow(120, [
      {
        id: 'journey:toggle',
        label: state.journeyRunning
          ? '⏸ Pause'
          : state.journeyPaused
            ? '▶ Weiter'
            : '▶ Reise',
        active: state.journeyRunning || state.journeyPaused,
        widthWeight: 1.05,
      },
      { id: 'journey:prev', label: '◀', active: false, widthWeight: 0.48 },
      { id: 'journey:next', label: '▶', active: false, widthWeight: 0.48 },
      { id: 'panel:stages', label: `📋 ${state.journeyStageCount} Stufen`, active: this.stagesOpen, widthWeight: 1.12 },
      {
        id: 'journey:reverse',
        label: '↩ Rückflug',
        active: state.journeyDirection === 'reverse' && (state.journeyRunning || state.journeyPaused),
        widthWeight: 0.96,
      },
      { id: 'mode:hologram', label: 'Hologramm', active: state.navMode === 'hologram', widthWeight: 1.0 },
      { id: 'mode:freeflight', label: 'Freiflug', active: state.navMode === 'freeflight', widthWeight: 0.92 },
    ]);

    if (this.stagesOpen) {
      const stages = state.journeyPreset === 'extended' ? EXTENDED_JOURNEY_STAGES : JOURNEY_STAGES;
      const stageItems = stages.map((st, i) => ({
        id: `stage:${i}`,
        label: st.shortLabel,
        active: i === state.journeyStageIndex && (state.journeyRunning || state.journeyPaused),
      }));
      if (state.journeyPreset === 'extended') {
        for (let r = 0; r < 6; r++) {
          addRow(176 + r * 66, stageItems.slice(r * 4, r * 4 + 4), 56);
        }
        addRow(574, [
          {
            id: 'preset:toggle',
            label: '🔄 Zu Kompakt (19) wechseln',
            active: false,
            widthWeight: 1.2,
          },
          {
            id: 'journey:reverse',
            label: '↩ Rückflug CMB → Deich',
            active: state.journeyDirection === 'reverse' && (state.journeyRunning || state.journeyPaused),
            widthWeight: 1.2,
          },
          { id: 'panel:stages', label: '✕ Schließen', active: false, widthWeight: 0.7 },
        ], 50);
      } else {
        stageItems.push({
          id: 'journey:reverse',
          label: '↩ Rückflug CMB → Deich',
          active: state.journeyDirection === 'reverse' && (state.journeyRunning || state.journeyPaused),
        });
        for (let r = 0; r < 5; r++) {
          addRow(176 + r * 78, stageItems.slice(r * 4, r * 4 + 4), 66);
        }
        addRow(574, [
          {
            id: 'preset:toggle',
            label: '✨ Zu Entdecker-Reise (24 Stufen) wechseln',
            active: false,
            widthWeight: 1.8,
          },
          { id: 'panel:stages', label: '✕ Schließen', active: false, widthWeight: 0.7 },
        ], 50);
      }
      ctx.fillStyle = 'rgba(200, 222, 255, 0.78)';
      ctx.font = '17px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('Laser oder Pinch auf eine Stufe richtet Direktflug · „🔄“ wechselt 19 ↔ 24 Stufen', W / 2, 654);
      ctx.textAlign = 'left';
      this.texture.needsUpdate = true;
      return;
    }

    if (this.exploreOpen) {
      const sections: Array<{
        title: string;
        items: Array<{ id: string; label: string }>;
      }> = [
        {
          title: 'Sonnensystem-Rand & Kometen',
          items: [
            { id: 'explore:exotic:pluto', label: 'Pluto & Charon' },
            { id: 'explore:exotic:arrokoth', label: 'Arrokoth' },
            { id: 'explore:exotic:comet67p', label: '67P & Rosetta' },
            { id: 'explore:exotic:oumuamua', label: '1I/ʻOumuamua' },
          ],
        },
        {
          title: 'Sternen-Zoo & Fremde Welten',
          items: [
            { id: 'explore:exstar:trappist1', label: 'TRAPPIST-1' },
            { id: 'explore:exstar:betelgeuse', label: 'Beteigeuze' },
            { id: 'explore:exstar:hltau', label: 'HL Tauri' },
            { id: 'explore:exstar:crab-pulsar', label: 'Krebs-Pulsar' },
            { id: 'explore:exstar:cygnus-x1', label: 'Cygnus X-1' },
          ],
        },
        {
          title: '3D-Sternhaufen & Nebel-Skulpturen',
          items: [
            { id: 'explore:dsculpt:omega-centauri', label: 'Omega Centauri' },
            { id: 'explore:dsculpt:m13', label: 'M13 Herkules' },
            { id: 'explore:dsculpt:butterfly-nebula', label: 'Schmetterling' },
            { id: 'explore:dsculpt:tarantula-nebula', label: 'Tarantelnebel' },
          ],
        },
        {
          title: 'Extrem-Kosmos & Relativität',
          items: [
            { id: 'explore:extcos:m87', label: 'M87* & Jet' },
            { id: 'explore:extcos:cartwheel', label: 'Wagenrad' },
            { id: 'explore:extcos:gw150914', label: 'GW150914' },
            { id: 'explore:extcos:bullet-cluster', label: 'Bullet Cluster' },
            { id: 'explore:extcos:einstein-ring', label: 'Einstein-Ring' },
          ],
        },
      ];

      sections.forEach((sec, idx) => {
        const labelY = 190 + idx * 94;
        ctx.fillStyle = 'rgba(180, 215, 255, 0.85)';
        ctx.font = '600 17px system-ui, sans-serif';
        ctx.fillText(sec.title, 30, labelY);
        addRow(
          labelY + 10,
          sec.items.map((it) => ({
            id: it.id,
            label: it.label,
            active: state.info?.id === it.id.replace('explore:', ''),
          })),
          56
        );
      });

      addRow(564, [{ id: 'panel:explore', label: '✕ Entdecken-Menü schließen', active: false }], 48);
      ctx.fillStyle = 'rgba(200, 222, 255, 0.78)';
      ctx.font = '17px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('Laser oder Pinch auf ein Highlight startet direkten VR-Flug dorthin', W / 2, 646);
      ctx.textAlign = 'left';
      this.texture.needsUpdate = true;
      return;
    }

    if (state.navMode === 'ground-gelting') {
      addRow(176, [
        { id: 'ground:dike-day', label: '☀️ Tag', active: state.dikeSkyMode === 'day' },
        { id: 'ground:dike-sunset', label: '🌅 Abendrot', active: state.dikeSkyMode === 'sunset' },
        { id: 'ground:dike-night', label: '🌙 Abendhimmel', active: state.dikeSkyMode === 'night' },
        { id: 'ground:dike-live', label: '🕒 Live', active: state.dikeSkyMode === 'live' },
      ]);
      addRow(232, [
        {
          id: 'ground:dike-spot',
          label: state.dikeSpot === 'entrance' ? '🌊 Zum Deich' : '🏠 Zufahrt',
          active: state.dikeSpot === 'entrance',
        },
        { id: 'ground:aurora', label: '🌌 Polarlicht', active: state.dikeAurora },
        { id: 'ground:dike-weather', label: `${state.dikeWeather === 'Sonnig' ? '☀️' : '☁️'} ${state.dikeWeather}`, active: false },
        { id: 'toggle:constellations', label: '✨ Sternbilder', active: state.constellations },
        { id: 'ground:exit', label: '🚀 Zurück in Orbit', active: false },
      ]);
    } else if (state.navMode === 'ground-irhoud' || state.navMode === 'ground-dustups') {
      addRow(176, [
        ...(state.navMode === 'ground-irhoud' ? [
          { id: 'ground:excavation', label: state.prehistoric ? 'Zur Feuerstelle' : 'Zur Fundstelle', active: false },
          { id: 'ground:plain', label: 'Zur Ebene', active: false },
          { id: 'ground:time', label: state.prehistoric ? 'Zur Grabung' : 'Steinzeit', active: state.prehistoric },
        ] : []),
        { id: 'ground:exit', label: 'Zurück in Orbit', active: false },
      ]);
    } else if (state.navMode === 'ground-mars') {
      addRow(176, [
        { id: 'ground:mars-day', label: '☀️ Mars-Tag', active: !state.marsSunset },
        { id: 'ground:mars-sunset', label: '🌅 Blauer Abend', active: state.marsSunset },
        { id: 'toggle:constellations', label: '✨ Sternbilder', active: state.constellations },
        { id: 'ground:exit', label: '🚀 Zurück in Orbit', active: false },
      ]);
    } else if (state.domain === 'solar-system') {
      addRow(176, [
        { id: 'scale:overview', label: 'Übersicht', active: state.scaleMode === 'overview' },
        { id: 'scale:true-distances', label: 'Abstände', active: state.scaleMode === 'true-distances' },
        { id: 'scale:true-1to1', label: 'Echt 1:1', active: state.scaleMode === 'true-1to1' },
        { id: 'toggle:orbits', label: 'Bahnen', active: state.orbits },
        { id: 'toggle:pause', label: state.paused ? 'Weiter' : 'Pause', active: state.paused },
        { id: 'time:cycle', label: `⏱ ${state.timeFactorLabel}`, active: state.timeFactorLabel !== '1× Echt' },
      ]);
      addRow(232, [
        { id: 'quick:l2', label: '🛰️ L2', active: state.info?.id === 'l2' },
        { id: 'quick:roman', label: '🔭 Roman', active: state.info?.id === 'sc:roman' },
        { id: 'explore:exotic:pluto', label: '☄️ Pluto', active: state.info?.id === 'pluto' },
        { id: 'quick:didymos', label: '☄️ Didymos', active: state.info?.id === 'didymos' },
        { id: 'canopy:toggle', label: '🛸 Kanzel', active: state.canopyEnabled },
        ...(state.canopyEnabled ? [{ id: 'canopy:recenter', label: '⌖ Sitz', active: false }] : []),
        { id: 'panel:explore', label: '✨ Entdecken', active: this.exploreOpen },
      ]);
    } else {
      addRow(176, [
        { id: 'jump:carina', label: '✨ Carina 4K', active: false },
        { id: 'quick:sgr-a', label: '🕳️ Sgr A*', active: false },
        { id: 'quick:milky-way', label: '🌌 Milchstraße', active: false },
        { id: 'quick:deep-field', label: '🔭 Galaxienmeer', active: false },
      ]);
      addRow(232, [
        { id: 'quick:cosmic-web', label: '🫧 Kosmos-Schaum', active: false },
        { id: 'quick:cmb', label: '🔴 CMB', active: false },
        { id: 'canopy:toggle', label: '🛸 Kanzel', active: state.canopyEnabled },
        ...(state.canopyEnabled ? [{ id: 'canopy:recenter', label: '⌖ Sitz', active: false }] : []),
        { id: 'panel:explore', label: '✨ Entdecken', active: this.exploreOpen },
        { id: 'toggle:grid', label: 'Ringe', active: state.grid },
        { id: 'action:sol', label: 'Zurück zu Sol', active: false },
      ]);
    }

    const boxTop = state.navMode === 'ground-mars' ? 238 : 292;
    ctx.fillStyle = 'rgba(127, 178, 255, 0.08)';
    this.roundRect(ctx, 28, boxTop, W - 56, H - boxTop - 24, 16);
    ctx.fill();

    if (state.info) {
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 23px system-ui, sans-serif';
      ctx.fillText(`${state.info.title} — ${state.info.subtitle}`, 48, boxTop + 40);

      let y = boxTop + 80;
      for (const [k, v] of state.info.rows.slice(0, 6)) {
        ctx.fillStyle = 'rgba(200, 220, 255, 0.74)';
        ctx.font = '20px system-ui, sans-serif';
        ctx.fillText(k, 48, y);

        ctx.fillStyle = '#ffffff';
        ctx.font = '600 20px system-ui, sans-serif';
        ctx.textAlign = 'right';
        ctx.fillText(v, W - 48, y);
        ctx.textAlign = 'left';
        y += 34;
      }
    } else {
      ctx.fillStyle = 'rgba(220, 232, 255, 0.82)';
      ctx.font = '20px system-ui, sans-serif';
      ctx.fillText('Tipp: Laser oder Hand-Pinch auf Planet, Sonde, Asteroid oder Nebel richten & drücken.', 48, boxTop + 48);
      ctx.fillText('Deich 1:1 / Mars 1:1: Echtgröße auf dem Boden · Linker Stick = Gehen · Rechter Stick = Drehen.', 48, boxTop + 88);
      ctx.fillText('Hologramm: Griff-Taste (1×/2×) zum Greifen & Skalieren · B/Y = Panel umschalten.', 48, boxTop + 128);
      ctx.fillText('Freiflug: Logarithmischer Warp bis 12 Mrd. Lj/s quer durch Milchstraße & Kosmos-Schaum.', 48, boxTop + 168);
    }

    this.texture.needsUpdate = true;
  }

  private roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }
}
