import * as THREE from 'three';
import { AU_KM, LIGHT_SPEED_KMS, SUN_RADIUS_KM, Vec3D } from '../core/coordinates.ts';

/**
 * Visualizes a photon pulse traveling at 1c (299,792.458 km/s) from the Sun
 * to Earth, making astronomical light-travel time (~8m 19s) intuitive.
 */
export class LightPulse {
  public readonly group = new THREE.Group();
  public active = false;
  public elapsedSec = 0;
  public totalSec = (AU_KM - SUN_RADIUS_KM) / LIGHT_SPEED_KMS;
  public progress = 0;

  private readonly pulseSprite: THREE.Sprite;
  private readonly beamLine: THREE.Line;
  private readonly beamAttr: THREE.BufferAttribute;

  constructor() {
    this.group.name = 'LightPulse';
    this.group.visible = false;

    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 128;
    const ctx = canvas.getContext('2d')!;
    const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.25, 'rgba(130,235,255,0.95)');
    g.addColorStop(0.6, 'rgba(80,180,255,0.3)');
    g.addColorStop(1, 'rgba(80,180,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 128);

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    this.pulseSprite = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: tex,
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
      })
    );
    this.group.add(this.pulseSprite);

    const geo = new THREE.BufferGeometry();
    this.beamAttr = new THREE.BufferAttribute(new Float32Array(6), 3);
    geo.setAttribute('position', this.beamAttr);
    this.beamLine = new THREE.Line(
      geo,
      new THREE.LineBasicMaterial({
        color: 0x7de2ff,
        transparent: true,
        opacity: 0.65,
        depthWrite: false,
      })
    );
    this.beamLine.frustumCulled = false;
    this.group.add(this.beamLine);
  }

  public start(earthDistAU: number): void {
    this.active = true;
    this.elapsedSec = 0;
    this.totalSec = Math.max(1, (earthDistAU * AU_KM - SUN_RADIUS_KM) / LIGHT_SPEED_KMS);
    this.progress = 0;
    this.group.visible = true;
  }

  public stop(): void {
    this.active = false;
    this.group.visible = false;
  }

  public update(
    dt: number,
    timeFactor: number,
    sunScenePos: Vec3D,
    earthScenePos: Vec3D,
    sunRadius: number
  ): void {
    if (!this.active) return;

    // Advance by at least 1× real time (or current fast-forward rate)
    this.elapsedSec += dt * Math.max(1, timeFactor);
    if (this.elapsedSec >= this.totalSec) {
      this.elapsedSec = this.elapsedSec % this.totalSec;
    }
    this.progress = Math.min(1, this.elapsedSec / this.totalSec);

    const dx = earthScenePos.x - sunScenePos.x;
    const dy = earthScenePos.y - sunScenePos.y;
    const dz = earthScenePos.z - sunScenePos.z;
    const dist = Math.hypot(dx, dy, dz) || 1;
    const ux = dx / dist;
    const uy = dy / dist;
    const uz = dz / dist;

    const startX = sunScenePos.x + ux * sunRadius;
    const startY = sunScenePos.y + uy * sunRadius;
    const startZ = sunScenePos.z + uz * sunRadius;

    const span = Math.max(0, dist - sunRadius);
    const curX = startX + ux * span * this.progress;
    const curY = startY + uy * span * this.progress;
    const curZ = startZ + uz * span * this.progress;

    this.pulseSprite.position.set(curX, curY, curZ);
    const spriteSize = Math.max(1.2, dist * 0.06);
    this.pulseSprite.scale.setScalar(spriteSize);

    const arr = this.beamAttr.array as Float32Array;
    arr[0] = startX;
    arr[1] = startY;
    arr[2] = startZ;
    arr[3] = curX;
    arr[4] = curY;
    arr[5] = curZ;
    this.beamAttr.needsUpdate = true;
  }

  public getStatusText(): string {
    const curMin = Math.floor(this.elapsedSec / 60);
    const curSec = Math.floor(this.elapsedSec % 60);
    const totMin = Math.floor(this.totalSec / 60);
    const totSec = Math.floor(this.totalSec % 60);
    return `${curMin.toString().padStart(2, '0')}:${curSec.toString().padStart(2, '0')} / ${totMin
      .toString()
      .padStart(2, '0')}:${totSec.toString().padStart(2, '0')} (1c)`;
  }
}
