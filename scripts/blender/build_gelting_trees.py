"""Build sculpted North German coastal alders (Schwarzerle, Alnus glutinosa) and
weeping silver willows (Silber-/Trauerweide, Salix alba) for Campingplatz Ostseesonne
in Gelting, exported as one uncompressed GLB for Meshopt + KTX2 optimization.

Produces 4 distinct tree silhouettes (8 named mesh objects, single UV layer "UVMap"):
  - Gelting_Alder_A_Trunk   + Gelting_Alder_A_Foliage   (~6.4 m mature pyramidal-broad alder)
  - Gelting_Alder_B_Trunk   + Gelting_Alder_B_Foliage   (~5.9 m windswept twin-stem coastal alder)
  - Gelting_Willow_A_Trunk  + Gelting_Willow_A_Foliage  (~6.1 m arching weeping silver willow)
  - Gelting_Willow_B_Trunk  + Gelting_Willow_B_Foliage  (~5.6 m broad low-forked coastal willow)

Coordinate convention (glTF converts Blender (x, y, z) -> Three.js (x, z, -y)):
  - Every mesh has origin at (0, 0, 0), trunk base anchored down to Z = -0.18 m
    so trees sit flush on the gently sloped campground with zero floating.

Usage:
  /opt/homebrew/bin/blender --background --python scripts/blender/build_gelting_trees.py
"""

import math
import os
import random
import struct
import zlib

import bmesh
import bpy
import numpy as np
from mathutils import Euler, Vector

OUT_GLB = "/Users/jan/solarsystem/public/models/gelting_trees.glb"
SCRATCH_DIR = "/Users/jan/.gemini/antigravity/brain/545ace0c-92da-46e0-8351-06972056279a/scratch"
TEX_DIR = os.path.join(SCRATCH_DIR, "gelting_trees_tex")
PREVIEW_PNG = os.path.join(SCRATCH_DIR, "gelting_trees_preview.png")


def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def write_png_rgba(path: str, rgba: np.ndarray) -> None:
    """Minimal dependency-free PNG writer (flips bottom-up array to top-down PNG)."""
    arr = np.flipud(np.clip(rgba * 255.0 + 0.5, 0, 255).astype(np.uint8))
    h, w, c = arr.shape
    assert c == 4
    raw = b"".join(b"\x00" + arr[y].tobytes() for y in range(h))

    def chunk(tag: bytes, data: bytes) -> bytes:
        crc = zlib.crc32(tag + data) & 0xFFFFFFFF
        return struct.pack(">I", len(data)) + tag + data + struct.pack(">I", crc)

    ihdr = struct.pack(">IIBBBBB", w, h, 8, 6, 0, 0, 0)
    png = b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", ihdr) + chunk(b"IDAT", zlib.compress(raw, 6)) + chunk(b"IEND", b"")
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "wb") as f:
        f.write(png)


def make_image_from_array(name: str, rgba: np.ndarray, colorspace: str = "sRGB") -> bpy.types.Image:
    png_path = os.path.join(TEX_DIR, f"{name}.png")
    write_png_rgba(png_path, rgba)
    img = bpy.data.images.load(png_path, check_existing=False)
    img.name = name
    img.colorspace_settings.name = colorspace
    img.pack()
    return img


def height_to_normal_rgba(height: np.ndarray, strength: float = 3.0) -> np.ndarray:
    """Sobel tangent-space normal map from tiled height field in [0, 1]."""
    h = height.astype(np.float32)
    dx = (
        np.roll(h, -1, axis=1) * 2.0
        + np.roll(np.roll(h, -1, axis=1), -1, axis=0)
        + np.roll(np.roll(h, -1, axis=1), 1, axis=0)
        - np.roll(h, 1, axis=1) * 2.0
        - np.roll(np.roll(h, 1, axis=1), -1, axis=0)
        - np.roll(np.roll(h, 1, axis=1), 1, axis=0)
    ) * (strength / 8.0)
    dy = (
        np.roll(h, -1, axis=0) * 2.0
        + np.roll(np.roll(h, -1, axis=0), -1, axis=1)
        + np.roll(np.roll(h, -1, axis=0), 1, axis=1)
        - np.roll(h, 1, axis=0) * 2.0
        - np.roll(np.roll(h, 1, axis=0), -1, axis=1)
        - np.roll(np.roll(h, 1, axis=0), 1, axis=1)
    ) * (strength / 8.0)
    nx = -dx
    ny = -dy
    nz = np.ones_like(h)
    inv_len = 1.0 / np.sqrt(nx * nx + ny * ny + nz * nz + 1e-8)
    out = np.ones((h.shape[0], h.shape[1], 4), dtype=np.float32)
    out[..., 0] = nx * inv_len * 0.5 + 0.5
    out[..., 1] = ny * inv_len * 0.5 + 0.5
    out[..., 2] = nz * inv_len * 0.5 + 0.5
    return out


def periodic_fbm(w: int, h: int, seed: int, freqs: list[tuple[int, int, float]]) -> np.ndarray:
    rng = np.random.default_rng(seed)
    acc = np.zeros((h, w), dtype=np.float32)
    yy = np.linspace(0.0, 2.0 * math.pi, h, endpoint=False)[:, None]
    xx = np.linspace(0.0, 2.0 * math.pi, w, endpoint=False)[None, :]
    for fx, fy, amp in freqs:
        ph1 = rng.uniform(0.0, 2.0 * math.pi)
        ph2 = rng.uniform(0.0, 2.0 * math.pi)
        ph3 = rng.uniform(0.0, 2.0 * math.pi)
        acc += amp * (
            np.sin(fx * xx + ph1 + 0.65 * np.sin(fy * yy + ph2)) * 0.55
            + np.cos(fx * xx - fy * yy + ph3) * 0.45
        )
    return (acc - acc.min()) / max(1e-6, acc.max() - acc.min())


def bleed_rgb_into_transparent(rgb: np.ndarray, alpha: np.ndarray, fallback_rgb: np.ndarray, iters: int = 12) -> np.ndarray:
    """Prevent dark/white halos on mipmaps & KTX2 compression by bleeding leaf color outward."""
    out = rgb.copy()
    filled = alpha > 0.12
    out[~filled] = fallback_rgb
    dil = filled.copy()
    for _ in range(iters):
        acc = np.zeros_like(out)
        cnt = np.zeros(alpha.shape, dtype=np.float32)
        for sy, sx in ((-1, 0), (1, 0), (0, -1), (0, 1)):
            sm = np.roll(np.roll(dil, sy, axis=0), sx, axis=1)
            sc = np.roll(np.roll(out, sy, axis=0), sx, axis=1)
            acc += sc * sm[..., None]
            cnt += sm.astype(np.float32)
        grow = (~dil) & (cnt > 0)
        if not np.any(grow):
            break
        out[grow] = acc[grow] / cnt[grow][..., None]
        dil[grow] = True
    return out


def generate_alder_bark_textures(size: int = 512):
    """Dark grey-brown vertically furrowed Alnus glutinosa bark with subtle pale coastal lichen."""
    furrows = periodic_fbm(
        size, size, 4101,
        [(8, 1, 0.34), (15, 2, 0.28), (27, 4, 0.20), (49, 6, 0.12), (73, 10, 0.06)],
    )
    plates = periodic_fbm(size, size, 4207, [(6, 12, 0.34), (13, 25, 0.20), (23, 41, 0.12)])
    height = np.clip(0.66 * np.power(furrows, 1.38) + 0.34 * plates, 0.0, 1.0)
    height = np.power(np.clip((height - 0.16) / 0.84, 0.0, 1.0), 0.86)

    c_dark = np.array([0.11, 0.095, 0.08], dtype=np.float32)
    c_mid = np.array([0.23, 0.195, 0.165], dtype=np.float32)
    c_ridge = np.array([0.36, 0.31, 0.26], dtype=np.float32)
    t_low = np.clip(height * 1.6, 0.0, 1.0)[..., None]
    t_high = np.clip((height - 0.52) / 0.48, 0.0, 1.0)[..., None]
    rgb = c_dark * (1.0 - t_low) + c_mid * t_low
    rgb = rgb * (1.0 - t_high * 0.72) + c_ridge * (t_high * 0.72)

    # Subtle coastal grey-green lichen & moss flecks on bark ridges
    lichen_n = periodic_fbm(size, size, 4309, [(4, 5, 0.5), (9, 11, 0.35), (18, 21, 0.15)])
    lichen = np.clip((lichen_n - 0.68) * 3.8, 0.0, 1.0) * np.clip(height * 1.15, 0.0, 1.0)
    lichen_col = np.array([0.46, 0.50, 0.37], dtype=np.float32)
    rgb = rgb * (1.0 - lichen[..., None] * 0.52) + lichen_col * (lichen[..., None] * 0.52)

    rgba = np.ones((size, size, 4), dtype=np.float32)
    rgba[..., :3] = np.clip(rgb, 0.0, 1.0)
    norm_rgba = height_to_normal_rgba(height, strength=4.6)

    return (
        make_image_from_array("AlderBarkColor", rgba, "sRGB"),
        make_image_from_array("AlderBarkNormal", norm_rgba, "Non-Color"),
    )


def generate_willow_bark_textures(size: int = 512):
    """Weathered ash-grey-brown deeply interlacing ridged Salix alba bark."""
    ridge_a = periodic_fbm(size, size, 5103, [(6, 2, 0.38), (12, 4, 0.28), (24, 7, 0.18), (44, 11, 0.10)])
    ridge_b = periodic_fbm(size, size, 5209, [(6, -2, 0.38), (13, -5, 0.26), (25, -8, 0.16), (47, -12, 0.10)])
    # Crisscross diamond bark ridges typical of mature white willow
    height = np.clip(0.50 * np.power(ridge_a, 1.32) + 0.50 * np.power(ridge_b, 1.32), 0.0, 1.0)
    height = np.power(np.clip((height - 0.18) / 0.82, 0.0, 1.0), 0.80)

    c_dark = np.array([0.16, 0.145, 0.125], dtype=np.float32)
    c_mid = np.array([0.34, 0.315, 0.275], dtype=np.float32)
    c_ridge = np.array([0.52, 0.49, 0.43], dtype=np.float32)
    t_low = np.clip(height * 1.65, 0.0, 1.0)[..., None]
    t_high = np.clip((height - 0.50) / 0.50, 0.0, 1.0)[..., None]
    rgb = c_dark * (1.0 - t_low) + c_mid * t_low
    rgb = rgb * (1.0 - t_high * 0.78) + c_ridge * (t_high * 0.78)

    # Warm moss tint toward lower bark crevices
    moss_n = periodic_fbm(size, size, 5333, [(5, 4, 0.55), (12, 9, 0.45)])
    moss = np.clip((moss_n - 0.65) * 3.0, 0.0, 1.0) * (1.0 - height * 0.65)
    moss_col = np.array([0.28, 0.36, 0.19], dtype=np.float32)
    rgb = rgb * (1.0 - moss[..., None] * 0.40) + moss_col * (moss[..., None] * 0.40)

    rgba = np.ones((size, size, 4), dtype=np.float32)
    rgba[..., :3] = np.clip(rgb, 0.0, 1.0)
    norm_rgba = height_to_normal_rgba(height, strength=5.0)

    return (
        make_image_from_array("WillowBarkColor", rgba, "sRGB"),
        make_image_from_array("WillowBarkNormal", norm_rgba, "Non-Color"),
    )


def draw_segment(rgb: np.ndarray, alpha: np.ndarray, x0: float, y0: float, x1: float, y1: float, radius: float, color: np.ndarray):
    h, w = alpha.shape
    pad = int(math.ceil(radius + 2))
    ix0, ix1 = max(0, int(min(x0, x1)) - pad), min(w - 1, int(max(x0, x1)) + pad)
    iy0, iy1 = max(0, int(min(y0, y1)) - pad), min(h - 1, int(max(y0, y1)) + pad)
    if ix1 < ix0 or iy1 < iy0:
        return
    yy, xx = np.mgrid[iy0 : iy1 + 1, ix0 : ix1 + 1]
    vx, vy = x1 - x0, y1 - y0
    denom = vx * vx + vy * vy + 1e-8
    t = np.clip(((xx - x0) * vx + (yy - y0) * vy) / denom, 0.0, 1.0)
    dist = np.sqrt((xx - (x0 + t * vx)) ** 2 + (yy - (y0 + t * vy)) ** 2)
    cov = np.clip((radius + 0.6 - dist) / 1.2, 0.0, 1.0)
    cur_a = alpha[iy0 : iy1 + 1, ix0 : ix1 + 1]
    out_a = cov + cur_a * (1.0 - cov)
    blend = cov / np.maximum(out_a, 1e-5)
    sub_rgb = rgb[iy0 : iy1 + 1, ix0 : ix1 + 1]
    rgb[iy0 : iy1 + 1, ix0 : ix1 + 1] = sub_rgb * (1.0 - blend[..., None]) + color * blend[..., None]
    alpha[iy0 : iy1 + 1, ix0 : ix1 + 1] = np.maximum(cur_a, cov)


def draw_alder_leaf(
    rgb: np.ndarray, alpha: np.ndarray, height_buf: np.ndarray,
    cx: float, cy: float, length: float, width: float, angle: float,
    base_col: np.ndarray, tip_col: np.ndarray,
):
    """Broad obovate, slightly notched-tip, double-serrated Alnus glutinosa leaf with midrib & veins."""
    h, w = alpha.shape
    pad = int(math.ceil(max(length, width) * 1.15 + 3))
    ix0, ix1 = max(0, int(cx) - pad), min(w - 1, int(cx) + pad)
    iy0, iy1 = max(0, int(cy) - pad), min(h - 1, int(cy) + pad)
    if ix1 < ix0 or iy1 < iy0:
        return
    yy, xx = np.mgrid[iy0 : iy1 + 1, ix0 : ix1 + 1]
    ca, sa = math.cos(angle), math.sin(angle)
    dx = xx - cx
    dy = yy - cy
    # u in [-1, 1] along stem -> apex; v across leaf width
    u = (dx * ca + dy * sa) / (length * 0.5)
    v = (-dx * sa + dy * ca) / (width * 0.5)
    t_len = np.clip((u + 1.0) * 0.5, 0.0, 1.0)  # 0 at petiole base, 1 at rounded/notched apex

    # Obovate profile: narrower near petiole, widest around t=0.62, rounded & slightly notched at tip
    env = np.sin(np.power(t_len, 0.78) * math.pi) * (0.86 + 0.24 * t_len)
    serr = 1.0 + 0.085 * np.sin(t_len * math.pi * 13.0) * np.clip(t_len * 2.2, 0.0, 1.0)
    tip_notch = np.where((t_len > 0.90) & (np.abs(v) < 0.24), 1.0 - (t_len - 0.90) * 1.8, 1.0)
    profile = env * serr * np.clip(tip_notch, 0.0, 1.0)

    inside = np.clip((profile - np.abs(v)) * 7.5, 0.0, 1.0) * ((u >= -1.02) & (u <= 1.02))
    cov = inside
    if not np.any(cov > 0.02):
        return

    # Midrib + herringbone lateral veins characteristic of glossy alder leaves
    midrib = np.exp(-((v / 0.055) ** 2)) * (1.0 - t_len * 0.35)
    vein_phase = np.abs(np.sin((t_len - np.abs(v) * 0.42) * math.pi * 6.5))
    veins = np.clip(1.0 - vein_phase * 5.2, 0.0, 1.0) * np.clip(1.0 - np.abs(v) * 0.75, 0.0, 1.0)
    venation = np.maximum(midrib * 0.95, veins * 0.55)

    # Subtle glossy sheen gradient across leaf blade
    shade = np.clip(0.84 + 0.22 * t_len - 0.14 * np.abs(v) + 0.14 * venation, 0.65, 1.24)
    col = (base_col * (1.0 - t_len[..., None]) + tip_col * t_len[..., None]) * shade[..., None]
    vein_col = np.array([0.46, 0.62, 0.25], dtype=np.float32)
    col = col * (1.0 - midrib[..., None] * 0.34) + vein_col * (midrib[..., None] * 0.34)
    col = np.clip(col, 0.0, 1.0)

    sub_rgb = rgb[iy0 : iy1 + 1, ix0 : ix1 + 1]
    sub_a = alpha[iy0 : iy1 + 1, ix0 : ix1 + 1]
    sub_h = height_buf[iy0 : iy1 + 1, ix0 : ix1 + 1]
    # Hard front-most leaf overwrites behind leaf cleanly while keeping AA edge
    w_ov = np.clip(cov * 1.15, 0.0, 1.0)
    rgb[iy0 : iy1 + 1, ix0 : ix1 + 1] = sub_rgb * (1.0 - w_ov[..., None]) + col * w_ov[..., None]
    alpha[iy0 : iy1 + 1, ix0 : ix1 + 1] = np.maximum(sub_a, cov)
    height_buf[iy0 : iy1 + 1, ix0 : ix1 + 1] = np.maximum(
        sub_h,
        cov * (0.45 + 0.35 * (1.0 - np.abs(v)) + 0.20 * venation),
    )


def draw_alder_cone(rgb: np.ndarray, alpha: np.ndarray, height_buf: np.ndarray, cx: float, cy: float, rx: float, ry: float, angle: float):
    """Distinctive small dark woody alder cone (Erlenzapfen)."""
    h, w = alpha.shape
    pad = int(math.ceil(max(rx, ry) + 3))
    ix0, ix1 = max(0, int(cx) - pad), min(w - 1, int(cx) + pad)
    iy0, iy1 = max(0, int(cy) - pad), min(h - 1, int(cy) + pad)
    if ix1 < ix0 or iy1 < iy0:
        return
    yy, xx = np.mgrid[iy0 : iy1 + 1, ix0 : ix1 + 1]
    ca, sa = math.cos(angle), math.sin(angle)
    dx, dy = xx - cx, yy - cy
    u = (dx * ca + dy * sa) / rx
    v = (-dx * sa + dy * ca) / ry
    d = np.sqrt(u * u + v * v)
    cov = np.clip((1.0 - d) * 4.5, 0.0, 1.0)
    scales = 0.5 + 0.5 * np.sin(u * 11.0) * np.cos(v * 9.0)
    c_dark = np.array([0.19, 0.13, 0.08], dtype=np.float32)
    c_light = np.array([0.39, 0.27, 0.16], dtype=np.float32)
    col = c_dark * (1.0 - scales[..., None]) + c_light * scales[..., None]
    sub_rgb = rgb[iy0 : iy1 + 1, ix0 : ix1 + 1]
    rgb[iy0 : iy1 + 1, ix0 : ix1 + 1] = sub_rgb * (1.0 - cov[..., None]) + col * cov[..., None]
    alpha[iy0 : iy1 + 1, ix0 : ix1 + 1] = np.maximum(alpha[iy0 : iy1 + 1, ix0 : ix1 + 1], cov)
    height_buf[iy0 : iy1 + 1, ix0 : ix1 + 1] = np.maximum(
        height_buf[iy0 : iy1 + 1, ix0 : ix1 + 1], cov * (0.55 + 0.45 * scales)
    )


def generate_alder_foliage_textures(size: int = 512):
    """Lush emerald-green Schwarzerle twig sprig cluster with serrated rounded leaves & Erlenzapfen."""
    rng = random.Random(7104)
    rgb = np.zeros((size, size, 3), dtype=np.float32)
    alpha = np.zeros((size, size), dtype=np.float32)
    height_buf = np.zeros((size, size), dtype=np.float32)

    twig_col = np.array([0.24, 0.19, 0.13], dtype=np.float32)
    palettes = [
        (np.array([0.12, 0.29, 0.08], dtype=np.float32), np.array([0.22, 0.46, 0.13], dtype=np.float32)),
        (np.array([0.16, 0.35, 0.09], dtype=np.float32), np.array([0.30, 0.54, 0.15], dtype=np.float32)),
        (np.array([0.19, 0.38, 0.11], dtype=np.float32), np.array([0.38, 0.61, 0.18], dtype=np.float32)),
        (np.array([0.14, 0.31, 0.09], dtype=np.float32), np.array([0.26, 0.50, 0.14], dtype=np.float32)),
    ]

    # Branching sprig skeleton anchored near bottom-center (v=0 in image array is bottom)
    bx, by = size * 0.50, size * 0.08
    main_pts = [
        (bx, by),
        (size * 0.49, size * 0.30),
        (size * 0.52, size * 0.56),
        (size * 0.50, size * 0.80),
    ]
    for i in range(len(main_pts) - 1):
        draw_segment(rgb, alpha, main_pts[i][0], main_pts[i][1], main_pts[i + 1][0], main_pts[i + 1][1], 4.2 - i * 0.9, twig_col)

    sub_twigs = [
        ((size * 0.49, size * 0.28), (size * 0.18, size * 0.48)),
        ((size * 0.49, size * 0.30), (size * 0.82, size * 0.46)),
        ((size * 0.51, size * 0.50), (size * 0.20, size * 0.72)),
        ((size * 0.52, size * 0.52), (size * 0.81, size * 0.70)),
        ((size * 0.50, size * 0.66), (size * 0.34, size * 0.88)),
        ((size * 0.51, size * 0.66), (size * 0.69, size * 0.88)),
    ]
    for (x0, y0), (x1, y1) in sub_twigs:
        draw_segment(rgb, alpha, x0, y0, x1, y1, 2.3, twig_col * 1.1)

    # First pass: slightly darker interior leaves for rich crown depth
    for _ in range(44):
        ang = rng.uniform(0.0, math.pi * 2.0)
        rad = math.sqrt(rng.random()) * size * 0.34
        cx = size * 0.50 + math.cos(ang) * rad * 1.05
        cy = size * 0.53 + math.sin(ang) * rad * 0.90
        la = math.atan2(cy - size * 0.24, cx - size * 0.50) + rng.uniform(-0.75, 0.75)
        b_col, t_col = palettes[rng.randrange(len(palettes))]
        ll = rng.uniform(52, 78)
        draw_alder_leaf(
            rgb, alpha, height_buf,
            cx, cy,
            ll, ll * rng.uniform(0.74, 0.88), la,
            b_col * 0.74, t_col * 0.80,
        )

    # Second pass: crisp varied overlapping leaves along every twig with airy feathery outer silhouette
    for (x0, y0), (x1, y1) in sub_twigs + [(main_pts[1], main_pts[3])]:
        dx, dy = x1 - x0, y1 - y0
        tang = math.atan2(dy, dx)
        n_leaves = 6
        for k in range(n_leaves):
            ft = (k + 0.28) / n_leaves
            px, py = x0 + dx * ft, y0 + dy * ft
            for side in (-1, 1):
                if k == n_leaves - 1 and side == -1:
                    continue
                la = tang + side * rng.uniform(0.55, 1.12)
                ll = rng.uniform(48, 72) * (0.82 + 0.28 * (1.0 - abs(ft - 0.52)))
                lw = ll * rng.uniform(0.74, 0.88)
                lcx = px + math.cos(la) * ll * 0.42
                lcy = py + math.sin(la) * ll * 0.42
                lcx = max(size * 0.11, min(size * 0.89, lcx))
                lcy = max(size * 0.12, min(size * 0.89, lcy))
                b_col, t_col = palettes[rng.randrange(len(palettes))]
                gain = rng.uniform(0.92, 1.16)
                draw_alder_leaf(
                    rgb, alpha, height_buf,
                    lcx, lcy, ll, lw, la,
                    np.clip(b_col * gain, 0.0, 1.0), np.clip(t_col * gain, 0.0, 1.0),
                )

    # Few authentic woody alder cones (Erlenzapfen) nestled among twigs
    for cx, cy, ca in [
        (size * 0.41, size * 0.44, 0.5),
        (size * 0.58, size * 0.38, -0.4),
        (size * 0.46, size * 0.61, 0.3),
        (size * 0.62, size * 0.59, -0.6),
    ]:
        draw_alder_cone(rgb, alpha, height_buf, cx, cy, 12.0, 8.2, ca)

    # Bleed mid-leaf green into alpha=0 to kill any halo artifacts
    rgb_bleed = bleed_rgb_into_transparent(rgb, alpha, np.array([0.20, 0.36, 0.14], dtype=np.float32), iters=12)
    rgba = np.zeros((size, size, 4), dtype=np.float32)
    rgba[..., :3] = np.clip(rgb_bleed, 0.0, 1.0)
    rgba[..., 3] = np.clip(alpha, 0.0, 1.0)
    norm_rgba = height_to_normal_rgba(height_buf[::2, ::2], strength=1.8)

    return (
        make_image_from_array("AlderFoliageColor", rgba, "sRGB"),
        make_image_from_array("AlderFoliageNormal", norm_rgba, "Non-Color"),
    )


def draw_willow_leaf(
    rgb: np.ndarray, alpha: np.ndarray, height_buf: np.ndarray,
    cx: float, cy: float, length: float, width: float, angle: float,
    base_col: np.ndarray, tip_col: np.ndarray,
):
    """Slender lanceolate silvery-sage-green Salix alba leaf with pale midrib."""
    h, w = alpha.shape
    pad = int(math.ceil(max(length, width) * 1.15 + 3))
    ix0, ix1 = max(0, int(cx) - pad), min(w - 1, int(cx) + pad)
    iy0, iy1 = max(0, int(cy) - pad), min(h - 1, int(cy) + pad)
    if ix1 < ix0 or iy1 < iy0:
        return
    yy, xx = np.mgrid[iy0 : iy1 + 1, ix0 : ix1 + 1]
    ca, sa = math.cos(angle), math.sin(angle)
    dx, dy = xx - cx, yy - cy
    u = (dx * ca + dy * sa) / (length * 0.5)
    v = (-dx * sa + dy * ca) / (width * 0.5)
    t_len = np.clip((u + 1.0) * 0.5, 0.0, 1.0)

    # Graceful long-tapered lanceolate blade
    env = np.sin(np.power(t_len, 0.85) * math.pi) * (1.0 - 0.15 * np.abs(t_len - 0.42))
    cov = np.clip((env - np.abs(v)) * 6.5, 0.0, 1.0) * ((u >= -1.02) & (u <= 1.02))
    if not np.any(cov > 0.02):
        return

    midrib = np.exp(-((v / 0.16) ** 2))
    sheen = np.clip(0.88 + 0.24 * t_len - 0.10 * np.abs(v) + 0.18 * midrib, 0.72, 1.28)
    col = (base_col * (1.0 - t_len[..., None]) + tip_col * t_len[..., None]) * sheen[..., None]
    col = np.clip(col, 0.0, 1.0)

    sub_rgb = rgb[iy0 : iy1 + 1, ix0 : ix1 + 1]
    sub_a = alpha[iy0 : iy1 + 1, ix0 : ix1 + 1]
    sub_h = height_buf[iy0 : iy1 + 1, ix0 : ix1 + 1]
    w_ov = np.clip(cov * 1.15, 0.0, 1.0)
    rgb[iy0 : iy1 + 1, ix0 : ix1 + 1] = sub_rgb * (1.0 - w_ov[..., None]) + col * w_ov[..., None]
    alpha[iy0 : iy1 + 1, ix0 : ix1 + 1] = np.maximum(sub_a, cov)
    height_buf[iy0 : iy1 + 1, ix0 : ix1 + 1] = np.maximum(
        sub_h, cov * (0.40 + 0.40 * (1.0 - np.abs(v)) + 0.20 * midrib)
    )


def generate_willow_foliage_textures(size: int = 512):
    """Cascading pendulous willow shoots draped in luminous silvery-sage lanceolate leaves.

    UV v=1 (top row of bottom-up array) is the bough attachment point; shoots hang down to v=0.
    """
    rng = random.Random(8217)
    rgb = np.zeros((size, size, 3), dtype=np.float32)
    alpha = np.zeros((size, size), dtype=np.float32)
    height_buf = np.zeros((size, size), dtype=np.float32)

    stem_col = np.array([0.46, 0.49, 0.27], dtype=np.float32)
    # Silvery-sage-green to sunlit yellow-sage palette clearly distinct from deep emerald alders
    palettes = [
        (np.array([0.36, 0.48, 0.28], dtype=np.float32), np.array([0.60, 0.72, 0.50], dtype=np.float32)),
        (np.array([0.42, 0.53, 0.34], dtype=np.float32), np.array([0.68, 0.79, 0.58], dtype=np.float32)),
        (np.array([0.46, 0.57, 0.38], dtype=np.float32), np.array([0.74, 0.84, 0.64], dtype=np.float32)),
        (np.array([0.38, 0.51, 0.31], dtype=np.float32), np.array([0.64, 0.75, 0.53], dtype=np.float32)),
    ]

    # 8 gracefully swaying hanging shoots spanning the card width
    shoot_xs = [0.16, 0.26, 0.36, 0.46, 0.55, 0.65, 0.75, 0.84]
    for si, sx_frac in enumerate(shoot_xs):
        edge_fade = 1.0 - abs(sx_frac - 0.50) * 0.72
        top_y = size * (0.98 - (1.0 - edge_fade) * 0.04)
        bot_y = size * rng.uniform(0.06, 0.24 + (1.0 - edge_fade) * 0.22)
        n_segs = 9
        sway_amp = rng.uniform(6.0, 14.0) * (1 if si % 2 == 0 else -1)
        pts = []
        for k in range(n_segs):
            ft = k / (n_segs - 1)
            px = size * sx_frac + math.sin(ft * math.pi * 1.15) * sway_amp
            py = top_y + (bot_y - top_y) * ft
            pts.append((px, py))

        for k in range(n_segs - 1):
            r_stem = 2.4 * (1.0 - 0.55 * (k / (n_segs - 1)))
            draw_segment(rgb, alpha, pts[k][0], pts[k][1], pts[k + 1][0], pts[k + 1][1], r_stem, stem_col)

        # Alternate pairs of narrow lanceolate leaves sweeping gracefully downward
        n_leaves = 17
        for k in range(n_leaves):
            ft = (k + 0.3) / (n_leaves + 0.2)
            seg_f = ft * (n_segs - 1)
            i0 = min(n_segs - 2, int(seg_f))
            frac = seg_f - i0
            px = pts[i0][0] * (1.0 - frac) + pts[i0 + 1][0] * frac
            py = pts[i0][1] * (1.0 - frac) + pts[i0 + 1][1] * frac
            taper = 0.76 + 0.34 * math.sin(ft * math.pi)
            for side in (-1, 1):
                # Downward angle around -pi/2 (-90 deg in image coords where +y is up)
                la = -math.pi * 0.5 + side * rng.uniform(0.32, 0.62)
                ll = rng.uniform(44, 68) * taper
                lw = rng.uniform(9.5, 13.5) * taper
                lcx = px + math.cos(la) * ll * 0.44
                lcy = py + math.sin(la) * ll * 0.44
                if lcx < 14 or lcx > size - 14 or lcy < 10 or lcy > size - 6:
                    continue
                b_col, t_col = palettes[rng.randrange(len(palettes))]
                # Sunlit brighter silver-sage tips toward lower cascading fronds
                gain = rng.uniform(0.90, 1.12) * (0.90 + 0.14 * ft)
                draw_willow_leaf(
                    rgb, alpha, height_buf,
                    lcx, lcy, ll, lw, la,
                    np.clip(b_col * gain, 0.0, 1.0), np.clip(t_col * gain, 0.0, 1.0),
                )

    rgb_bleed = bleed_rgb_into_transparent(rgb, alpha, np.array([0.44, 0.53, 0.35], dtype=np.float32), iters=12)
    rgba = np.zeros((size, size, 4), dtype=np.float32)
    rgba[..., :3] = np.clip(rgb_bleed, 0.0, 1.0)
    rgba[..., 3] = np.clip(alpha, 0.0, 1.0)
    norm_rgba = height_to_normal_rgba(height_buf[::2, ::2], strength=1.4)

    return (
        make_image_from_array("WillowFoliageColor", rgba, "sRGB"),
        make_image_from_array("WillowFoliageNormal", norm_rgba, "Non-Color"),
    )


def create_bark_material(name: str, base_img, norm_img, roughness: float):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nodes = mat.node_tree.nodes
    links = mat.node_tree.links
    nodes.clear()
    out = nodes.new("ShaderNodeOutputMaterial")
    bsdf = nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Metallic"].default_value = 0.0
    tc = nodes.new("ShaderNodeTexImage")
    tc.image = base_img
    links.new(tc.outputs["Color"], bsdf.inputs["Base Color"])
    tn = nodes.new("ShaderNodeTexImage")
    tn.image = norm_img
    nm = nodes.new("ShaderNodeNormalMap")
    nm.inputs["Strength"].default_value = 1.0
    links.new(tn.outputs["Color"], nm.inputs["Color"])
    links.new(nm.outputs["Normal"], bsdf.inputs["Normal"])
    links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
    return mat


def create_foliage_material(name: str, color_img, norm_img, roughness: float, alpha_cutoff: float):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    mat.use_backface_culling = False
    nodes = mat.node_tree.nodes
    links = mat.node_tree.links
    nodes.clear()
    out = nodes.new("ShaderNodeOutputMaterial")
    bsdf = nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Metallic"].default_value = 0.0
    tc = nodes.new("ShaderNodeTexImage")
    tc.image = color_img
    links.new(tc.outputs["Color"], bsdf.inputs["Base Color"])
    links.new(tc.outputs["Alpha"], bsdf.inputs["Alpha"])
    if hasattr(mat, "blend_method"):
        mat.blend_method = "CLIP"
    if hasattr(mat, "alpha_threshold"):
        mat.alpha_threshold = alpha_cutoff
    if hasattr(mat, "shadow_method"):
        mat.shadow_method = "CLIP"
    tn = nodes.new("ShaderNodeTexImage")
    tn.image = norm_img
    nm = nodes.new("ShaderNodeNormalMap")
    nm.inputs["Strength"].default_value = 0.45
    links.new(tn.outputs["Color"], nm.inputs["Color"])
    links.new(nm.outputs["Normal"], bsdf.inputs["Normal"])
    links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
    return mat


def eval_catmull(pts: list[Vector], t: float) -> Vector:
    n = len(pts)
    if n == 1:
        return pts[0].copy()
    if n == 2:
        return pts[0].lerp(pts[1], t)
    s = t * (n - 1)
    i = min(n - 2, max(0, int(math.floor(s))))
    u = s - i
    p0, p1 = pts[max(0, i - 1)], pts[i]
    p2, p3 = pts[min(n - 1, i + 1)], pts[min(n - 1, i + 2)]
    u2, u3 = u * u, u * u * u
    return 0.5 * (
        (2.0 * p1)
        + (-p0 + p2) * u
        + (2.0 * p0 - 5.0 * p1 + 4.0 * p2 - p3) * u2
        + (-p0 + 3.0 * p1 - 3.0 * p2 + p3) * u3
    )


def add_branch_tube(
    bm: bmesh.types.BMesh,
    uv_layer,
    pts: list[Vector],
    r_start: float,
    r_end: float,
    rings: int = 7,
    sides: int = 7,
    uv_v_scale: float = 0.75,
    flare: bool = False,
):
    samples = [eval_catmull(pts, i / max(1, rings - 1)) for i in range(rings)]
    v_acc = 0.0
    prev_ring = None
    prev_side = Vector((1.0, 0.0, 0.0))

    for ri, p in enumerate(samples):
        ft = ri / max(1, rings - 1)
        if ri > 0:
            v_acc += (p - samples[ri - 1]).length * uv_v_scale
        if ri == 0:
            tang = (samples[1] - samples[0]).normalized()
        elif ri == rings - 1:
            tang = (samples[-1] - samples[-2]).normalized()
        else:
            tang = (samples[ri + 1] - samples[ri - 1]).normalized()
        if tang.length < 1e-6:
            tang = Vector((0.0, 0.0, 1.0))

        # Parallel transport frame prevents twisting artifacts
        side = prev_side - tang * prev_side.dot(tang)
        if side.length < 1e-4:
            ref = Vector((1.0, 0.0, 0.0)) if abs(tang.x) < 0.85 else Vector((0.0, 1.0, 0.0))
            side = ref.cross(tang)
        side.normalize()
        prev_side = side
        up = tang.cross(side).normalized()

        rad = r_start * (1.0 - ft) + r_end * ft
        if flare and ft < 0.28:
            f_amt = (1.0 - ft / 0.28) ** 2
            rad *= 1.0 + 0.50 * f_amt

        ring = []
        for si in range(sides):
            ang = (si / sides) * math.tau
            flute = 1.0
            if flare and ft < 0.26:
                flute += 0.16 * (1.0 - ft / 0.26) * math.cos(ang * 4.0)
            offset = (side * math.cos(ang) + up * math.sin(ang)) * (rad * flute)
            ring.append(bm.verts.new(p + offset))

        if prev_ring is not None:
            for si in range(sides):
                sn = (si + 1) % sides
                u0 = si / sides
                u1 = (si + 1) / sides
                f = bm.faces.new((prev_ring[si], prev_ring[sn], ring[sn], ring[si]))
                f.smooth = True
                for loop, uv in zip(f.loops, ((u0, v_prev), (u1, v_prev), (u1, v_acc), (u0, v_acc))):
                    loop[uv_layer].uv = uv
        prev_ring = ring
        v_prev = v_acc


def add_curved_sprig_card(
    bm: bmesh.types.BMesh,
    uv_layer,
    card_normals: list[Vector],
    center: Vector,
    yaw: float,
    pitch: float,
    roll: float,
    width: float,
    height: float,
    arch: float,
    crown_center: Vector,
):
    """3x2 curved foliage sprig card with soft dome-biased normals for volumetric sunlight."""
    rot = Euler((pitch, roll, yaw), "XYZ").to_matrix()
    grid = []
    for iy in range(2):
        v_t = iy
        y_local = (v_t - 0.35) * height
        row = []
        for ix in range(3):
            u_t = ix * 0.5
            x_local = (u_t - 0.5) * width
            z_local = -arch * (((u_t - 0.5) * 2.0) ** 2 * 0.72 + (v_t - 0.5) ** 2 * 0.55)
            pos = center + rot @ Vector((x_local, y_local, z_local))
            v = bm.verts.new(pos)
            row.append((v, u_t, v_t))
            n_dir = pos - Vector((crown_center.x, crown_center.y, crown_center.z - 1.15))
            if n_dir.length < 1e-4:
                n_dir = Vector((0.0, 0.0, 1.0))
            else:
                n_dir.normalize()
            n_dir = (n_dir * 0.65 + Vector((0.0, 0.0, 0.35))).normalized()
            card_normals.append(n_dir)
        grid.append(row)

    for ix in range(2):
        v00, u00, w00 = grid[0][ix]
        v10, u10, w10 = grid[0][ix + 1]
        v11, u11, w11 = grid[1][ix + 1]
        v01, u01, w01 = grid[1][ix]
        f = bm.faces.new((v00, v10, v11, v01))
        f.smooth = True
        for loop, uv in zip(f.loops, ((u00, w00), (u10, w10), (u11, w11), (u01, w01))):
            loop[uv_layer].uv = uv


def add_weeping_curtain(
    bm: bmesh.types.BMesh,
    uv_layer,
    card_normals: list[Vector],
    anchor: Vector,
    out_dir: Vector,
    length: float,
    width: float,
    sag_out: float,
    yaw_twist: float,
    crown_center: Vector,
    segs_v: int = 4,
):
    """Graceful curved cascading weeping willow frond ribbon hanging from bough anchor (UV v=1 -> 0)."""
    out_xy = Vector((out_dir.x, out_dir.y, 0.0))
    if out_xy.length < 1e-4:
        out_xy = Vector((1.0, 0.0, 0.0))
    else:
        out_xy.normalize()
    tang_xy = Vector((-out_xy.y, out_xy.x, 0.0))
    ct, st = math.cos(yaw_twist), math.sin(yaw_twist)
    side_dir = (tang_xy * ct + out_xy * st).normalized()
    # Gentle V-fold curl across curtain width so it reads volumetrically from every angle
    curl_dir = out_xy * ct - tang_xy * st

    grid = []
    for iy in range(segs_v + 1):
        fv = iy / segs_v  # 0 at top anchor, 1 at hanging tip
        uv_v = 1.0 - fv
        # Parabolic arch outward off the bough tip, then straight silky drop
        drop_z = -length * (fv ** 1.08)
        flare_out = sag_out * (1.0 - math.exp(-fv * 3.1))
        taper_w = 0.88 + 0.24 * math.sin(fv * math.pi * 0.88)
        row = []
        for ix in range(3):
            u_t = ix * 0.5
            lat = (u_t - 0.5) * width * taper_w
            v_curl = -0.10 * width * abs(u_t - 0.5) * 2.0
            pos = anchor + out_xy * flare_out + Vector((0.0, 0.0, drop_z)) + side_dir * lat + curl_dir * v_curl
            vert = bm.verts.new(pos)
            row.append((vert, u_t, uv_v))
            n_dir = (out_xy * 0.72 + Vector((0.0, 0.0, 0.36)) + (pos - crown_center).normalized() * 0.25).normalized()
            card_normals.append(n_dir)
        grid.append(row)

    for iy in range(segs_v):
        for ix in range(2):
            v00, u00, w00 = grid[iy][ix]
            v10, u10, w10 = grid[iy][ix + 1]
            v11, u11, w11 = grid[iy + 1][ix + 1]
            v01, u01, w01 = grid[iy + 1][ix]
            f = bm.faces.new((v00, v10, v11, v01))
            f.smooth = True
            for loop, uv in zip(f.loops, ((u00, w00), (u10, w10), (u11, w11), (u01, w01))):
                loop[uv_layer].uv = uv


def finalize_mesh(name: str, bm: bmesh.types.BMesh, mat, custom_normals: list[Vector] | None = None):
    bm.verts.index_update()
    mesh = bpy.data.meshes.new(f"{name}_Mesh")
    bm.to_mesh(mesh)
    bm.free()
    if custom_normals and hasattr(mesh, "normals_split_custom_set_from_vertices"):
        mesh.normals_split_custom_set_from_vertices(custom_normals)
    # Guarantee exactly one UV layer named "UVMap"
    if len(mesh.uv_layers) > 0:
        mesh.uv_layers[0].name = "UVMap"
    obj = bpy.data.objects.new(name, mesh)
    obj.data.materials.append(mat)
    bpy.context.scene.collection.objects.link(obj)
    return obj


def build_alder_variant(prefix: str, seed: int, twin: bool, bark_mat, fol_mat):
    """Build one sculpted Schwarzerle (Alnus glutinosa): dark buttressed trunk + multi-tier emerald leaf clusters."""
    rng = random.Random(seed)
    bm_t = bmesh.new()
    uv_t = bm_t.loops.layers.uv.new("UVMap")
    bm_f = bmesh.new()
    uv_f = bm_f.loops.layers.uv.new("UVMap")
    fol_normals: list[Vector] = []
    lobes: list[tuple[Vector, float, float]] = []

    def add_alder_bough(origin: Vector, angle: float, reach: float, rise: float, r_base: float, n_twigs: int = 3):
        dir_xy = Vector((math.cos(angle), math.sin(angle), 0.0))
        p1 = origin + dir_xy * (reach * 0.42) + Vector((0.0, 0.0, rise * 0.56))
        p2 = origin + dir_xy * (reach * 0.85) + Vector((rng.uniform(-0.18, 0.18), rng.uniform(-0.18, 0.18), rise * 0.90))
        p3 = origin + dir_xy * reach + Vector((rng.uniform(-0.12, 0.12), rng.uniform(-0.12, 0.12), rise))
        add_branch_tube(bm_t, uv_t, [origin, p1, p2, p3], r_base, max(0.025, r_base * 0.25), rings=6, sides=6)
        lobes.append((p3, rng.uniform(0.95, 1.25), rng.uniform(0.75, 1.05)))
        for k in range(n_twigs):
            ta = angle + (k - (n_twigs - 1) * 0.5) * rng.uniform(0.65, 0.95)
            t_start = p1.lerp(p2, rng.uniform(0.25, 0.90))
            t_end = t_start + Vector((math.cos(ta), math.sin(ta), rng.uniform(0.45, 0.88))) * rng.uniform(0.65, 1.15)
            add_branch_tube(bm_t, uv_t, [t_start, t_start.lerp(t_end, 0.5) + Vector((0, 0, 0.12)), t_end], r_base * 0.46, 0.018, rings=4, sides=5)
            lobes.append((t_end, rng.uniform(0.72, 1.02), rng.uniform(0.60, 0.86)))

    if not twin:
        # Stately mature single-stem Schwarzerle (~6.5 m tall, lush rounded-pyramidal coastal crown)
        trunk_pts = [
            Vector((0.0, 0.0, -0.18)),
            Vector((0.04, -0.02, 0.55)),
            Vector((-0.06, 0.04, 1.85)),
            Vector((0.05, 0.03, 3.25)),
            Vector((-0.03, -0.02, 4.60)),
            Vector((0.02, 0.02, 5.85)),
        ]
        add_branch_tube(bm_t, uv_t, trunk_pts, 0.25, 0.045, rings=10, sides=8, flare=True)
        for ri in range(4):
            ra = ri * (math.tau / 4.0) + rng.uniform(-0.28, 0.28)
            add_branch_tube(
                bm_t, uv_t,
                [
                    Vector((math.cos(ra) * 0.10, math.sin(ra) * 0.10, 0.36)),
                    Vector((math.cos(ra) * 0.34, math.sin(ra) * 0.34, 0.02)),
                    Vector((math.cos(ra) * 0.58, math.sin(ra) * 0.58, -0.18)),
                ],
                0.105, 0.035, rings=3, sides=5,
            )
        # 7 ascending multi-tier boughs forming a classic rounded-ovoid North German alder crown
        tiers = [
            (2.05, 0.18, 1.72, 1.18, 0.105),
            (2.22, 2.28, 1.68, 1.25, 0.10),
            (2.45, 4.35, 1.75, 1.22, 0.098),
            (3.15, 1.15, 1.52, 1.32, 0.090),
            (3.38, 3.25, 1.48, 1.28, 0.086),
            (3.72, 5.35, 1.38, 1.25, 0.080),
            (4.35, 2.05, 1.05, 1.18, 0.068),
        ]
        for z_orig, ang, reach, rise, r_b in tiers:
            orig = eval_catmull(trunk_pts, (z_orig + 0.18) / 6.03)
            add_alder_bough(orig, ang + rng.uniform(-0.18, 0.18), reach, rise, r_b, n_twigs=3)
        lobes.append((Vector((0.0, 0.0, 5.82)), 1.08, 0.90))
        lobes.append((Vector((0.25, -0.18, 5.05)), 1.12, 0.85))
        lobes.append((Vector((-0.28, 0.22, 4.88)), 1.06, 0.82))
        crown_center = Vector((0.0, 0.0, 4.05))
    else:
        # Windswept twin-stem coastal Schwarzerle (~6.1 m tall, lush mid-to-upper rounded tiers)
        root_pts = [Vector((0.0, 0.0, -0.18)), Vector((0.03, 0.01, 0.35)), Vector((0.05, 0.03, 0.88))]
        add_branch_tube(bm_t, uv_t, root_pts, 0.31, 0.22, rings=5, sides=8, flare=True)
        for ri in range(4):
            ra = ri * (math.tau / 4.0) + rng.uniform(-0.30, 0.30)
            add_branch_tube(
                bm_t, uv_t,
                [
                    Vector((math.cos(ra) * 0.12, math.sin(ra) * 0.12, 0.32)),
                    Vector((math.cos(ra) * 0.38, math.sin(ra) * 0.38, 0.02)),
                    Vector((math.cos(ra) * 0.68, math.sin(ra) * 0.68, -0.18)),
                ],
                0.12, 0.04, rings=3, sides=5,
            )
        stem_a = [
            Vector((0.04, 0.02, 0.72)),
            Vector((0.32, 0.10, 1.98)),
            Vector((0.58, 0.16, 3.25)),
            Vector((0.68, 0.12, 4.55)),
            Vector((0.62, 0.06, 5.45)),
        ]
        stem_b = [
            Vector((-0.02, -0.02, 0.70)),
            Vector((-0.38, -0.14, 1.85)),
            Vector((-0.66, -0.20, 3.02)),
            Vector((-0.74, -0.14, 4.22)),
            Vector((-0.64, -0.08, 5.05)),
        ]
        add_branch_tube(bm_t, uv_t, stem_a, 0.175, 0.042, rings=8, sides=7)
        add_branch_tube(bm_t, uv_t, stem_b, 0.165, 0.040, rings=8, sides=7)
        # Lower & mid-level lateral boughs so the twin-stem silhouette isn't bare underneath
        for t_s, ang, reach, rise, r_b in [
            (0.40, -0.35, 1.38, 0.92, 0.088),
            (0.62, 0.92, 1.42, 1.15, 0.086),
            (0.68, 2.55, 1.24, 1.05, 0.078),
            (0.78, -1.15, 1.08, 1.02, 0.072),
        ]:
            add_alder_bough(eval_catmull(stem_a, t_s), ang + rng.uniform(-0.14, 0.14), reach, rise, r_b, n_twigs=2)
        for t_s, ang, reach, rise, r_b in [
            (0.42, math.pi + 0.40, 1.36, 0.95, 0.085),
            (0.60, math.pi - 0.88, 1.42, 1.14, 0.084),
            (0.66, -1.35, 1.22, 1.02, 0.076),
            (0.78, 0.65, 1.06, 1.08, 0.070),
        ]:
            add_alder_bough(eval_catmull(stem_b, t_s), ang + rng.uniform(-0.14, 0.14), reach, rise, r_b, n_twigs=2)
        lobes.append((stem_a[-1] + Vector((0.0, 0.0, 0.18)), 1.08, 0.88))
        lobes.append((stem_b[-1] + Vector((0.0, 0.0, 0.14)), 1.02, 0.84))
        lobes.append((Vector((0.0, 0.0, 4.45)), 1.12, 0.88))
        crown_center = Vector((0.0, 0.0, 3.75))

    # Populate each branch lobe with 5–6 crossed 3D leaf-sprig cards so the silhouette is lush from every angle
    for l_pos, l_rad, l_h in lobes:
        n_cards = 6 if l_rad > 0.98 else 5
        for ci in range(n_cards):
            th = (ci / n_cards) * math.tau + rng.uniform(-0.35, 0.35)
            r_off = rng.uniform(0.10, l_rad * 0.46)
            z_off = rng.uniform(-l_h * 0.30, l_h * 0.42)
            c_pos = l_pos + Vector((math.cos(th) * r_off, math.sin(th) * r_off, z_off))
            yaw = th + math.pi * 0.5 + rng.uniform(-0.45, 0.45)
            # Mix upright & tilted sprig planes so crown reads full from ground AND dike above
            pitch = rng.uniform(0.28, 1.15) if ci % 2 == 0 else rng.uniform(-0.45, 0.42)
            roll = rng.uniform(-0.38, 0.38)
            w = rng.uniform(1.08, 1.48) * (0.85 + 0.25 * l_rad)
            h = rng.uniform(1.08, 1.44) * (0.85 + 0.25 * l_rad)
            add_curved_sprig_card(bm_f, uv_f, fol_normals, c_pos, yaw, pitch, roll, w, h, rng.uniform(0.12, 0.24), crown_center)

    t_obj = finalize_mesh(f"{prefix}_Trunk", bm_t, bark_mat)
    f_obj = finalize_mesh(f"{prefix}_Foliage", bm_f, fol_mat, fol_normals)
    return t_obj, f_obj


def build_willow_variant(prefix: str, seed: int, broad: bool, bark_mat, fol_mat):
    """Build one sculpted weeping Silber-/Trauerweide (Salix alba): furrowed trunk, wide arching boughs & cascading curtains."""
    rng = random.Random(seed)
    bm_t = bmesh.new()
    uv_t = bm_t.loops.layers.uv.new("UVMap")
    bm_f = bmesh.new()
    uv_f = bm_f.loops.layers.uv.new("UVMap")
    fol_normals: list[Vector] = []
    domes: list[tuple[Vector, float]] = []

    def add_willow_bough(origin: Vector, angle: float, reach: float, apex_z: float, tip_z: float, r_base: float, curtain_count: int):
        dir_xy = Vector((math.cos(angle), math.sin(angle), 0.0))
        p1 = origin + dir_xy * (reach * 0.36) + Vector((0.0, 0.0, (apex_z - origin.z) * 0.76))
        p2 = origin + dir_xy * (reach * 0.68) + Vector((rng.uniform(-0.16, 0.16), rng.uniform(-0.16, 0.16), apex_z - origin.z))
        # Tuck bough tip gently inside the cascading frond umbrella so no dark stick pokes out the shoulder
        p3 = origin + dir_xy * (reach * 0.94) + Vector((rng.uniform(-0.12, 0.12), rng.uniform(-0.12, 0.12), tip_z - origin.z))
        pts = [origin, p1, p2, p3]
        add_branch_tube(bm_t, uv_t, pts, r_base, 0.030, rings=7, sides=6)
        domes.append((p1.lerp(p2, 0.45) + Vector((0, 0, 0.32)), rng.uniform(1.05, 1.32)))
        domes.append((p2 + Vector((0, 0, 0.20)), rng.uniform(0.95, 1.25)))

        # Hang cascading weeping willow curtains gracefully off the crest & outer arch of each bough
        for ci in range(curtain_count):
            ft = 0.28 + 0.70 * (ci / max(1, curtain_count - 1))
            base_pt = eval_catmull(pts, ft)
            side_ang = angle + rng.uniform(-0.78, 0.78)
            out_dir = Vector((math.cos(side_ang), math.sin(side_ang), 0.0))
            lat_jitter = Vector((-dir_xy.y, dir_xy.x, 0.0)) * rng.uniform(-0.46, 0.46)
            anchor = base_pt + lat_jitter + Vector((0.0, 0.0, rng.uniform(0.08, 0.28)))
            floor_clearance = rng.uniform(1.18, 1.80) if broad else rng.uniform(1.38, 2.02)
            hang_len = max(1.80, min(3.60, anchor.z - floor_clearance))
            width = rng.uniform(1.06, 1.46)
            sag_out = rng.uniform(0.42, 0.74)
            yaw_twist = rng.uniform(-0.55, 0.55)
            add_weeping_curtain(bm_f, uv_f, fol_normals, anchor, out_dir, hang_len, width, sag_out, yaw_twist, crown_center)

    if not broad:
        # Classic leaning weeping silver willow (~6.2 m tall, graceful rounded cascading dome)
        trunk_pts = [
            Vector((0.0, 0.0, -0.18)),
            Vector((0.10, -0.04, 0.52)),
            Vector((0.22, 0.06, 1.25)),
            Vector((0.16, 0.08, 1.92)),
        ]
        add_branch_tube(bm_t, uv_t, trunk_pts, 0.34, 0.22, rings=6, sides=8, flare=True)
        for ri in range(5):
            ra = ri * (math.tau / 5.0) + rng.uniform(-0.25, 0.25)
            add_branch_tube(
                bm_t, uv_t,
                [
                    Vector((math.cos(ra) * 0.14, math.sin(ra) * 0.14, 0.38)),
                    Vector((math.cos(ra) * 0.44, math.sin(ra) * 0.44, 0.04)),
                    Vector((math.cos(ra) * 0.78, math.sin(ra) * 0.78, -0.18)),
                ],
                0.13, 0.045, rings=3, sides=5,
            )
        crown_center = Vector((0.12, 0.04, 3.75))
        fork = trunk_pts[-1]
        for bi in range(6):
            ang = (bi / 6.0) * math.tau + rng.uniform(-0.18, 0.18)
            add_willow_bough(
                fork + Vector((0, 0, -0.10)),
                ang,
                reach=rng.uniform(2.05, 2.48),
                apex_z=rng.uniform(4.75, 5.42),
                tip_z=rng.uniform(3.92, 4.38),
                r_base=rng.uniform(0.112, 0.132),
                curtain_count=6,
            )
        # Central arching crown bough capping the willow silhouette
        add_willow_bough(fork, rng.uniform(0.0, math.tau), 1.02, 5.58, 4.95, 0.105, curtain_count=6)
        domes.append((Vector((0.12, 0.05, 5.38)), 1.35))
    else:
        # Broad gnarled low-forked coastal willow (~5.7 m tall, smooth thick multi-stem flare)
        root_pts = [Vector((0.0, 0.0, -0.18)), Vector((-0.05, 0.04, 0.42)), Vector((-0.08, 0.07, 1.18))]
        add_branch_tube(bm_t, uv_t, root_pts, 0.38, 0.27, rings=6, sides=8, flare=True)
        for ri in range(5):
            ra = ri * (math.tau / 5.0) + rng.uniform(-0.28, 0.28)
            add_branch_tube(
                bm_t, uv_t,
                [
                    Vector((math.cos(ra) * 0.15, math.sin(ra) * 0.15, 0.36)),
                    Vector((math.cos(ra) * 0.48, math.sin(ra) * 0.48, 0.03)),
                    Vector((math.cos(ra) * 0.84, math.sin(ra) * 0.84, -0.18)),
                ],
                0.14, 0.048, rings=3, sides=5,
            )
        crown_center = Vector((0.0, 0.0, 3.40))
        fork = root_pts[-1]
        for si in range(3):
            sa = si * (math.tau / 3.0) + rng.uniform(-0.22, 0.22)
            stem_end = fork + Vector((math.cos(sa) * 0.78, math.sin(sa) * 0.78, 1.18))
            add_branch_tube(
                bm_t, uv_t,
                [fork + Vector((0, 0, -0.18)), fork.lerp(stem_end, 0.5) + Vector((0, 0, 0.22)), stem_end],
                0.175, 0.105, rings=5, sides=7,
            )
            for bi in (-1, 1):
                ba = sa + bi * rng.uniform(0.42, 0.66)
                add_willow_bough(
                    stem_end + Vector((0, 0, -0.06)),
                    ba,
                    reach=rng.uniform(1.80, 2.28),
                    apex_z=rng.uniform(4.48, 5.05),
                    tip_z=rng.uniform(3.48, 3.98),
                    r_base=0.098,
                    curtain_count=6,
                )
        domes.append((Vector((0.0, 0.0, 4.92)), 1.42))

    # Drape upper arching dome with downward-cascading umbrella curtains (never spiky upward fans!)
    for d_pos, d_rad in domes:
        n_drape = 3
        for ci in range(n_drape):
            th = (ci / n_drape) * math.tau + rng.uniform(-0.35, 0.35)
            out_dir = Vector((math.cos(th), math.sin(th), 0.0))
            anchor = d_pos + out_dir * rng.uniform(0.05, 0.28) + Vector((0.0, 0.0, rng.uniform(0.10, 0.32)))
            add_weeping_curtain(
                bm_f, uv_f, fol_normals,
                anchor=anchor,
                out_dir=out_dir,
                length=rng.uniform(1.35, 1.95),
                width=rng.uniform(1.18, 1.56),
                sag_out=rng.uniform(0.72, 1.08),
                yaw_twist=rng.uniform(-0.35, 0.35),
                crown_center=crown_center,
                segs_v=4,
            )

    t_obj = finalize_mesh(f"{prefix}_Trunk", bm_t, bark_mat)
    f_obj = finalize_mesh(f"{prefix}_Foliage", bm_f, fol_mat, fol_normals)
    return t_obj, f_obj


def report_stats(objs):
    total = 0
    for obj in objs:
        deps = bpy.context.evaluated_depsgraph_get()
        ev = obj.evaluated_get(deps)
        mesh = ev.to_mesh()
        mesh.calc_loop_triangles()
        tris = len(mesh.loop_triangles)
        total += tris
        bb = [obj.matrix_world @ Vector(c) for c in obj.bound_box]
        sx = max(v.x for v in bb) - min(v.x for v in bb)
        sy = max(v.y for v in bb) - min(v.y for v in bb)
        z0 = min(v.z for v in bb)
        z1 = max(v.z for v in bb)
        uv_names = [u.name for u in mesh.uv_layers]
        print(f"Mesh {obj.name}: {tris} tris, {len(mesh.vertices)} verts | span=({sx:.2f}x{sy:.2f}m) z=[{z0:.2f}, {z1:.2f}] uv={uv_names}")
        ev.to_mesh_clear()
    print(f"GRAND TOTAL TRIS: {total}")


def render_preview(groups):
    offsets = [-9.6, -3.2, 3.2, 9.6]
    for (t_obj, f_obj), x_off in zip(groups, offsets):
        t_obj.location.x = x_off
        f_obj.location.x = x_off

    scene = bpy.context.scene
    engines = [item.identifier for item in bpy.types.RenderSettings.bl_rna.properties["engine"].enum_items]
    if "BLENDER_EEVEE_NEXT" in engines:
        scene.render.engine = "BLENDER_EEVEE_NEXT"
    elif "BLENDER_EEVEE" in engines:
        scene.render.engine = "BLENDER_EEVEE"
    else:
        scene.render.engine = "CYCLES"
        scene.cycles.samples = 16

    scene.render.resolution_x = 1440
    scene.render.resolution_y = 620
    scene.render.image_settings.file_format = "PNG"
    scene.render.filepath = PREVIEW_PNG

    world = bpy.data.worlds.new("CoastalWorld")
    scene.world = world
    world.use_nodes = True
    bg = world.node_tree.nodes.get("Background")
    if bg:
        bg.inputs["Color"].default_value = (0.58, 0.74, 0.94, 1.0)
        bg.inputs["Strength"].default_value = 1.15

    bpy.ops.mesh.primitive_plane_add(size=80.0, location=(0, 0, 0))
    ground = bpy.context.active_object
    gmat = bpy.data.materials.new("CoastalGrass")
    gmat.use_nodes = True
    gbsdf = gmat.node_tree.nodes.get("Principled BSDF")
    if gbsdf:
        gbsdf.inputs["Base Color"].default_value = (0.28, 0.42, 0.16, 1.0)
        gbsdf.inputs["Roughness"].default_value = 0.95
    ground.data.materials.append(gmat)

    sun_data = bpy.data.lights.new("BalticSun", type="SUN")
    sun_data.energy = 4.6
    sun_data.color = (1.0, 0.96, 0.88)
    sun_obj = bpy.data.objects.new("BalticSun", sun_data)
    sun_obj.rotation_euler = (math.radians(46), math.radians(-18), math.radians(32))
    scene.collection.objects.link(sun_obj)

    cam_data = bpy.data.cameras.new("Cam")
    cam_data.lens = 32
    cam_obj = bpy.data.objects.new("Cam", cam_data)
    cam_obj.location = (0.0, -24.5, 4.0)
    direction = Vector((0.0, 0.0, 3.0)) - cam_obj.location
    cam_obj.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()
    scene.collection.objects.link(cam_obj)
    scene.camera = cam_obj

    os.makedirs(os.path.dirname(PREVIEW_PNG), exist_ok=True)
    bpy.ops.render.render(write_still=True)
    print(f"RENDERED PREVIEW: {PREVIEW_PNG}")


def main():
    clear_scene()
    alder_bc, alder_bn = generate_alder_bark_textures(256)
    willow_bc, willow_bn = generate_willow_bark_textures(256)
    alder_fc, alder_fn = generate_alder_foliage_textures(512)
    willow_fc, willow_fn = generate_willow_foliage_textures(512)

    alder_bark_mat = create_bark_material("GeltingAlderBark", alder_bc, alder_bn, 0.90)
    willow_bark_mat = create_bark_material("GeltingWillowBark", willow_bc, willow_bn, 0.92)
    alder_fol_mat = create_foliage_material("GeltingAlderFoliage", alder_fc, alder_fn, 0.58, 0.42)
    willow_fol_mat = create_foliage_material("GeltingWillowFoliage", willow_fc, willow_fn, 0.64, 0.40)

    groups = [
        build_alder_variant("Gelting_Alder_A", 202611, False, alder_bark_mat, alder_fol_mat),
        build_alder_variant("Gelting_Alder_B", 202622, True, alder_bark_mat, alder_fol_mat),
        build_willow_variant("Gelting_Willow_A", 202633, False, willow_bark_mat, willow_fol_mat),
        build_willow_variant("Gelting_Willow_B", 202644, True, willow_bark_mat, willow_fol_mat),
    ]
    all_objs = [o for pair in groups for o in pair]
    bpy.context.view_layer.update()
    report_stats(all_objs)

    # Export uncompressed GLB centered at (0, 0, 0) so scripts/optimize-assets.mjs applies Meshopt + KTX2
    os.makedirs(os.path.dirname(OUT_GLB), exist_ok=True)
    bpy.ops.object.select_all(action="DESELECT")
    for obj in all_objs:
        obj.select_set(True)
    bpy.context.view_layer.objects.active = all_objs[0]
    bpy.ops.export_scene.gltf(
        filepath=OUT_GLB,
        export_format="GLB",
        use_selection=True,
        export_apply=True,
        export_normals=True,
        export_texcoords=True,
        export_materials="EXPORT",
        export_draco_mesh_compression_enable=False,
    )
    print(f"EXPORTED GLB: {OUT_GLB} ({os.path.getsize(OUT_GLB)} bytes)")

    render_preview(groups)


if __name__ == "__main__":
    main()
