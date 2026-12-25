"""Build 3 distinct North African Umbrella Thorn Acacia (Vachellia tortilis) variants
sharing a single brightened PBR bark + bipinnate foliage texture set in Blender,
and export them as one Draco-compressed GLB.

Usage:
  /Applications/Blender.app/Contents/MacOS/Blender --background --python scripts/blender/build_acacia.py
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

OUT_GLB = "/Users/jan/solarsystem/public/models/acacia_umbrella.glb"
PREVIEW_PNG = "/Users/jan/.gemini/antigravity/brain/545ace0c-92da-46e0-8351-06972056279a/scratch/acacia_variants_preview.png"
TEX_DIR = "/Users/jan/.gemini/antigravity/brain/545ace0c-92da-46e0-8351-06972056279a/scratch/acacia_tex"


def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def write_png_rgba(path: str, rgba: np.ndarray) -> None:
    """Minimal dependency-free PNG writer (flipping bottom-to-top array to standard top-to-bottom PNG)."""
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


def height_to_normal_rgba(height: np.ndarray, strength: float = 2.6) -> np.ndarray:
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
            np.sin(fx * xx + ph1 + 0.55 * np.sin(fy * yy + ph2)) * 0.55
            + np.cos(fx * xx - fy * yy + ph3) * 0.45
        )
    acc = (acc - acc.min()) / max(1e-6, acc.max() - acc.min())
    return acc


def generate_bark_textures(size: int = 512):
    """Deeply fissured dry dusty warm grey-brown Vachellia tortilis bark PBR textures."""
    furrows = periodic_fbm(
        size,
        size,
        1041,
        [
            (7, 1, 0.36),
            (13, 2, 0.28),
            (23, 3, 0.22),
            (41, 5, 0.14),
            (67, 9, 0.08),
        ],
    )
    plates = periodic_fbm(
        size,
        size,
        2083,
        [
            (5, 11, 0.30),
            (11, 21, 0.22),
            (19, 37, 0.14),
        ],
    )
    height = np.clip(0.68 * np.power(furrows, 1.35) + 0.32 * plates, 0.0, 1.0)
    fissure = np.clip((height - 0.18) / 0.82, 0.0, 1.0)
    height = np.power(fissure, 0.82)

    # Warmed sun-bleached dusty grey-brown bark palette for bright Maghreb daylight
    c_dark = np.array([0.19, 0.15, 0.11], dtype=np.float32)
    c_mid = np.array([0.38, 0.30, 0.22], dtype=np.float32)
    c_ridge = np.array([0.55, 0.46, 0.35], dtype=np.float32)

    t_low = np.clip(height * 1.65, 0.0, 1.0)[..., None]
    t_high = np.clip((height - 0.50) / 0.50, 0.0, 1.0)[..., None]
    rgb = c_dark * (1.0 - t_low) + c_mid * t_low
    rgb = rgb * (1.0 - t_high * 0.72) + c_ridge * (t_high * 0.72)

    dust = periodic_fbm(size, size, 3319, [(3, 3, 0.6), (8, 5, 0.4)])[..., None]
    rgb = np.clip(rgb * (0.92 + 0.18 * dust), 0.0, 1.0)

    rgba = np.ones((size, size, 4), dtype=np.float32)
    rgba[..., :3] = rgb

    rough = np.clip(0.95 - 0.16 * height + 0.07 * (1.0 - plates), 0.74, 0.98)
    rough_rgba = np.ones((size, size, 4), dtype=np.float32)
    rough_rgba[..., 0] = rough
    rough_rgba[..., 1] = rough
    rough_rgba[..., 2] = rough

    normal_rgba = height_to_normal_rgba(height, strength=4.8)

    base_img = make_image_from_array("AcaciaBarkColor", rgba, "sRGB")
    rough_img = make_image_from_array("AcaciaBarkRough", rough_rgba, "Non-Color")
    norm_img = make_image_from_array("AcaciaBarkNormal", normal_rgba, "Non-Color")
    return base_img, rough_img, norm_img


def draw_segment(canvas: np.ndarray, mask: np.ndarray, x0: float, y0: float, x1: float, y1: float, radius: float, color: np.ndarray):
    h, w = mask.shape
    pad = int(math.ceil(radius + 2))
    ix0 = max(0, int(min(x0, x1)) - pad)
    ix1 = min(w - 1, int(max(x0, x1)) + pad)
    iy0 = max(0, int(min(y0, y1)) - pad)
    iy1 = min(h - 1, int(max(y0, y1)) + pad)
    if ix1 < ix0 or iy1 < iy0:
        return
    yy, xx = np.mgrid[iy0 : iy1 + 1, ix0 : ix1 + 1]
    vx = x1 - x0
    vy = y1 - y0
    denom = vx * vx + vy * vy + 1e-8
    t = np.clip(((xx - x0) * vx + (yy - y0) * vy) / denom, 0.0, 1.0)
    dx = xx - (x0 + t * vx)
    dy = yy - (y0 + t * vy)
    dist = np.sqrt(dx * dx + dy * dy)
    alpha = np.clip((radius + 0.65 - dist) / 1.3, 0.0, 1.0)
    cur = mask[iy0 : iy1 + 1, ix0 : ix1 + 1]
    upd = alpha > cur
    if np.any(upd):
        canvas[iy0 : iy1 + 1, ix0 : ix1 + 1][upd] = color
        mask[iy0 : iy1 + 1, ix0 : ix1 + 1][upd] = alpha[upd]


def draw_ellipse_leaf(canvas: np.ndarray, mask: np.ndarray, cx: float, cy: float, rx: float, ry: float, angle: float, color: np.ndarray):
    h, w = mask.shape
    rmax = int(math.ceil(max(rx, ry) + 2))
    ix0 = max(0, int(cx) - rmax)
    ix1 = min(w - 1, int(cx) + rmax)
    iy0 = max(0, int(cy) - rmax)
    iy1 = min(h - 1, int(cy) + rmax)
    if ix1 < ix0 or iy1 < iy0:
        return
    yy, xx = np.mgrid[iy0 : iy1 + 1, ix0 : ix1 + 1]
    ca = math.cos(angle)
    sa = math.sin(angle)
    dx = xx - cx
    dy = yy - cy
    lx = (dx * ca + dy * sa) / max(1e-3, rx)
    ly = (-dx * sa + dy * ca) / max(1e-3, ry)
    dist = np.sqrt(lx * lx + ly * ly)
    alpha = np.clip((1.05 - dist) / 0.22, 0.0, 1.0)
    cur = mask[iy0 : iy1 + 1, ix0 : ix1 + 1]
    upd = alpha > cur
    if np.any(upd):
        canvas[iy0 : iy1 + 1, ix0 : ix1 + 1][upd] = color
        mask[iy0 : iy1 + 1, ix0 : ix1 + 1][upd] = alpha[upd]


def generate_foliage_textures(size: int = 512):
    """Brightened sunlit sage-olive bipinnate Vachellia tortilis twig cluster on transparent RGBA."""
    rng = random.Random(7731)
    rgb = np.zeros((size, size, 3), dtype=np.float32)
    alpha = np.zeros((size, size), dtype=np.float32)
    twig_col = np.array([0.36, 0.29, 0.20], dtype=np.float32)

    main_shoots = [
        (0.50, 0.05, 0.50, 0.90, 3.8),
        (0.50, 0.16, 0.16, 0.64, 3.0),
        (0.50, 0.18, 0.84, 0.66, 3.0),
        (0.50, 0.36, 0.20, 0.84, 2.4),
        (0.50, 0.38, 0.80, 0.85, 2.4),
        (0.32, 0.42, 0.09, 0.44, 1.9),
        (0.68, 0.43, 0.91, 0.46, 1.9),
        (0.49, 0.56, 0.26, 0.93, 1.9),
        (0.51, 0.58, 0.74, 0.93, 1.9),
    ]

    # ~35% brighter warm sunlit Maghreb sage-olive palette for Three.js ACESFilmic lighting
    leaf_palette = [
        np.array([0.32, 0.42, 0.16], dtype=np.float32),
        np.array([0.38, 0.48, 0.19], dtype=np.float32),
        np.array([0.45, 0.54, 0.22], dtype=np.float32),
        np.array([0.52, 0.59, 0.26], dtype=np.float32),
        np.array([0.56, 0.62, 0.28], dtype=np.float32),
    ]

    for x0n, y0n, x1n, y1n, rad in main_shoots:
        x0, y0, x1, y1 = x0n * size, y0n * size, x1n * size, y1n * size
        draw_segment(rgb, alpha, x0, y0, x1, y1, rad, twig_col)
        shoot_angle = math.atan2(y1 - y0, x1 - x0)
        shoot_len = math.hypot(x1 - x0, y1 - y0)
        n_sprigs = max(4, int(shoot_len / 28))
        for i in range(n_sprigs):
            t = 0.16 + 0.80 * (i / max(1, n_sprigs - 1))
            bx = x0 + (x1 - x0) * t
            by = y0 + (y1 - y0) * t
            for side in (-1, 1):
                if i == n_sprigs - 1 and side == -1 and rng.random() < 0.25:
                    continue
                ang = shoot_angle + side * rng.uniform(0.52, 1.08)
                sprig_len = rng.uniform(44, 78) * (1.08 - 0.32 * t)
                sx1 = bx + math.cos(ang) * sprig_len
                sy1 = by + math.sin(ang) * sprig_len
                draw_segment(rgb, alpha, bx, by, sx1, sy1, 1.2, twig_col * 1.15)
                n_pairs = rng.randint(7, 11)
                for p in range(n_pairs):
                    ft = 0.15 + 0.82 * (p / max(1, n_pairs - 1))
                    px = bx + (sx1 - bx) * ft
                    py = by + (sy1 - by) * ft
                    taper = 1.0 - 0.36 * abs(ft - 0.48)
                    for ls in (-1, 1):
                        la = ang + ls * rng.uniform(1.05, 1.38)
                        lrx = rng.uniform(7.2, 10.8) * taper
                        lry = rng.uniform(2.5, 3.8) * taper
                        lcx = px + math.cos(la) * (lrx * 0.88)
                        lcy = py + math.sin(la) * (lrx * 0.88)
                        col = leaf_palette[rng.randrange(len(leaf_palette))] * rng.uniform(0.90, 1.14)
                        draw_ellipse_leaf(rgb, alpha, lcx, lcy, lrx, lry, la, np.clip(col, 0.0, 1.0))

    for _ in range(52):
        r = math.sqrt(rng.random()) * 0.40 * size
        theta = rng.uniform(0.0, 2.0 * math.pi)
        cx = size * 0.50 + math.cos(theta) * r * 1.12
        cy = size * 0.56 + math.sin(theta) * r * 0.88
        ang = rng.uniform(0.0, 2.0 * math.pi)
        flen = rng.uniform(24, 46)
        ex = cx + math.cos(ang) * flen
        ey = cy + math.sin(ang) * flen
        draw_segment(rgb, alpha, cx, cy, ex, ey, 0.9, twig_col * 1.1)
        for p in range(rng.randint(5, 8)):
            ft = (p + 0.5) / 7.0
            px = cx + (ex - cx) * ft
            py = cy + (ey - cy) * ft
            for ls in (-1, 1):
                la = ang + ls * rng.uniform(1.0, 1.35)
                lrx = rng.uniform(5.8, 8.8)
                lry = rng.uniform(2.2, 3.4)
                lcx = px + math.cos(la) * (lrx * 0.85)
                lcy = py + math.sin(la) * (lrx * 0.85)
                col = leaf_palette[rng.randrange(len(leaf_palette))] * rng.uniform(0.92, 1.14)
                draw_ellipse_leaf(rgb, alpha, lcx, lcy, lrx, lry, la, np.clip(col, 0.0, 1.0))

    # Bleed sunlit leaf color into transparent pixels to prevent dark halos when mipmapped
    rgb_bleed = rgb.copy()
    filled = alpha > 0.1
    avg_leaf = np.array([0.44, 0.52, 0.22], dtype=np.float32)
    if np.any(filled):
        avg_leaf = rgb[filled].mean(axis=0)
    rgb_bleed[~filled] = avg_leaf

    dil_mask = filled.copy()
    for _ in range(10):
        acc = np.zeros_like(rgb_bleed)
        cnt = np.zeros((size, size), dtype=np.float32)
        for sy, sx in ((-1, 0), (1, 0), (0, -1), (0, 1)):
            sm = np.roll(np.roll(dil_mask, sy, axis=0), sx, axis=1)
            sc = np.roll(np.roll(rgb_bleed, sy, axis=0), sx, axis=1)
            acc += sc * sm[..., None]
            cnt += sm.astype(np.float32)
        grow = (~dil_mask) & (cnt > 0)
        if not np.any(grow):
            break
        rgb_bleed[grow] = acc[grow] / cnt[grow][..., None]
        dil_mask[grow] = True

    rgba = np.zeros((size, size, 4), dtype=np.float32)
    rgba[..., :3] = np.clip(rgb_bleed, 0.0, 1.0)
    rgba[..., 3] = np.clip(alpha, 0.0, 1.0)

    norm_rgba = height_to_normal_rgba(np.clip(alpha * 0.65 + 0.18, 0.0, 1.0), strength=1.2)

    color_img = make_image_from_array("AcaciaFoliageRGBA", rgba, "sRGB")
    norm_img = make_image_from_array("AcaciaFoliageNormal", norm_rgba, "Non-Color")
    return color_img, norm_img


def create_bark_material(base_img, rough_img, norm_img):
    mat = bpy.data.materials.new("AcaciaBarkMat")
    mat.use_nodes = True
    nodes = mat.node_tree.nodes
    links = mat.node_tree.links
    nodes.clear()

    out = nodes.new("ShaderNodeOutputMaterial")
    bsdf = nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.inputs["Metallic"].default_value = 0.0

    tex_c = nodes.new("ShaderNodeTexImage")
    tex_c.image = base_img
    links.new(tex_c.outputs["Color"], bsdf.inputs["Base Color"])

    tex_r = nodes.new("ShaderNodeTexImage")
    tex_r.image = rough_img
    links.new(tex_r.outputs["Color"], bsdf.inputs["Roughness"])

    tex_n = nodes.new("ShaderNodeTexImage")
    tex_n.image = norm_img
    nmap = nodes.new("ShaderNodeNormalMap")
    nmap.inputs["Strength"].default_value = 1.05
    links.new(tex_n.outputs["Color"], nmap.inputs["Color"])
    links.new(nmap.outputs["Normal"], bsdf.inputs["Normal"])

    links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
    return mat


def create_foliage_material(color_img, norm_img):
    mat = bpy.data.materials.new("AcaciaFoliageMat")
    mat.use_nodes = True
    mat.use_backface_culling = False
    nodes = mat.node_tree.nodes
    links = mat.node_tree.links
    nodes.clear()

    out = nodes.new("ShaderNodeOutputMaterial")
    bsdf = nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.inputs["Roughness"].default_value = 0.84
    bsdf.inputs["Metallic"].default_value = 0.0

    tex_c = nodes.new("ShaderNodeTexImage")
    tex_c.image = color_img
    links.new(tex_c.outputs["Color"], bsdf.inputs["Base Color"])
    links.new(tex_c.outputs["Alpha"], bsdf.inputs["Alpha"])

    if hasattr(mat, "blend_method"):
        mat.blend_method = "CLIP"
    if hasattr(mat, "alpha_threshold"):
        mat.alpha_threshold = 0.40
    if hasattr(mat, "shadow_method"):
        mat.shadow_method = "CLIP"

    tex_n = nodes.new("ShaderNodeTexImage")
    tex_n.image = norm_img
    nmap = nodes.new("ShaderNodeNormalMap")
    nmap.inputs["Strength"].default_value = 0.40
    links.new(tex_n.outputs["Color"], nmap.inputs["Color"])
    links.new(nmap.outputs["Normal"], bsdf.inputs["Normal"])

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
    p0 = pts[max(0, i - 1)]
    p1 = pts[i]
    p2 = pts[min(n - 1, i + 1)]
    p3 = pts[min(n - 1, i + 2)]
    u2 = u * u
    u3 = u2 * u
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
    rings: int,
    sides: int,
    uv_v_scale: float = 1.6,
    twist_amp: float = 0.0,
    flare: bool = False,
):
    ring_verts = []
    cum_len = 0.0
    prev_p = pts[0]
    prev_tangent = (eval_catmull(pts, 0.04) - pts[0]).normalized()
    ref = Vector((1.0, 0.0, 0.0)) if abs(prev_tangent.x) < 0.85 else Vector((0.0, 1.0, 0.0))
    frame_n = prev_tangent.cross(ref).normalized()

    for ri in range(rings + 1):
        t = ri / rings
        p = eval_catmull(pts, t)
        if ri > 0:
            cum_len += (p - prev_p).length
        prev_p = p

        t_next = min(1.0, t + 0.025)
        t_prev = max(0.0, t - 0.025)
        tangent = eval_catmull(pts, t_next) - eval_catmull(pts, t_prev)
        if tangent.length < 1e-6:
            tangent = prev_tangent
        else:
            tangent.normalize()
        rot_q = prev_tangent.rotation_difference(tangent)
        frame_n = (rot_q @ frame_n).normalized()
        frame_b = tangent.cross(frame_n).normalized()
        prev_tangent = tangent

        r = r_start + (r_end - r_start) * math.pow(t, 0.82)
        if flare and t < 0.25:
            f = 1.0 - t / 0.25
            r *= 1.0 + 0.56 * (f * f)

        verts = []
        v_uv = cum_len * uv_v_scale
        for si in range(sides):
            ang = (si / sides) * 2.0 * math.pi + twist_amp * t
            flute = 1.0
            if flare and t < 0.30:
                f = 1.0 - t / 0.30
                flute += 0.14 * f * math.cos(5.0 * ang)
            offset = (frame_n * math.cos(ang) + frame_b * math.sin(ang)) * (r * flute)
            v = bm.verts.new(p + offset)
            verts.append((v, si / sides, v_uv))
        ring_verts.append(verts)

    for ri in range(rings):
        r0 = ring_verts[ri]
        r1 = ring_verts[ri + 1]
        for si in range(sides):
            sn = (si + 1) % sides
            v00, u00, vv0 = r0[si]
            v01, u01, _ = r0[sn]
            v11, u11, vv1 = r1[sn]
            v10, u10, _ = r1[si]
            if sn == 0:
                u01 = 1.0
                u11 = 1.0
            face = bm.faces.new((v00, v01, v11, v10))
            face.smooth = True
            uvs = [(u00, vv0), (u01, vv0), (u11, vv1), (u10, vv1)]
            for loop, uv in zip(face.loops, uvs):
                loop[uv_layer].uv = uv


def build_acacia_variant(prefix: str, seed: int, cfg: dict, bark_mat, fol_mat):
    """Build one sculpted Acacia variant centered at origin (0, 0, 0) with root collar at z = 0."""
    rng = random.Random(seed)
    bm_trunk = bmesh.new()
    uv_trunk = bm_trunk.loops.layers.uv.new("UVMap")

    pad_centers: list[tuple[Vector, float, float]] = []

    def add_bough_cluster(
        fork_origin: Vector,
        ang: float,
        spread: float,
        mid_z_range: tuple[float, float],
        top_z_range: tuple[float, float],
        pad_z_range: tuple[float, float],
        r_primary: float,
        n_secondary: int,
        secondary_len_range: tuple[float, float],
        card_scale: float = 1.0,
    ):
        height = rng.uniform(*top_z_range)
        p0 = fork_origin + Vector((math.cos(ang) * 0.06, math.sin(ang) * 0.06, -0.08))
        p1 = Vector((
            fork_origin.x + math.cos(ang) * spread * 0.36 + rng.uniform(-0.16, 0.16),
            fork_origin.y + math.sin(ang) * spread * 0.36 + rng.uniform(-0.16, 0.16),
            rng.uniform(*mid_z_range),
        ))
        p2 = Vector((
            fork_origin.x + math.cos(ang) * spread * 0.78 + rng.uniform(-0.22, 0.22),
            fork_origin.y + math.sin(ang) * spread * 0.78 + rng.uniform(-0.22, 0.22),
            (mid_z_range[1] + height) * 0.50 + rng.uniform(-0.15, 0.20),
        ))
        p3 = Vector((fork_origin.x + math.cos(ang) * spread, fork_origin.y + math.sin(ang) * spread, height))
        add_branch_tube(bm_trunk, uv_trunk, [p0, p1, p2, p3], r_primary, r_primary * 0.42, rings=6, sides=6, uv_v_scale=1.15, twist_amp=0.3)

        for j in range(n_secondary):
            t_fork = rng.uniform(0.54, 0.92)
            s_origin = eval_catmull([p0, p1, p2, p3], t_fork)
            spread_span = 0.0 if n_secondary == 1 else (j - (n_secondary - 1) * 0.5)
            s_ang = ang + spread_span * rng.uniform(0.56, 0.90) + rng.uniform(-0.14, 0.14)
            s_len = rng.uniform(*secondary_len_range)
            s_end_z = rng.uniform(pad_z_range[0] - 0.18, pad_z_range[1] - 0.08)
            s_mid = s_origin + Vector((math.cos(s_ang) * s_len * 0.52, math.sin(s_ang) * s_len * 0.52, (s_end_z - s_origin.z) * 0.62))
            s_end = Vector((s_origin.x + math.cos(s_ang) * s_len, s_origin.y + math.sin(s_ang) * s_len, s_end_z))
            add_branch_tube(bm_trunk, uv_trunk, [s_origin, s_mid, s_end], r_primary * 0.48, 0.028, rings=4, sides=5, uv_v_scale=1.35)

            for k in range(2):
                tt_origin = eval_catmull([s_origin, s_mid, s_end], rng.uniform(0.56, 1.0))
                t_ang = s_ang + (k - 0.5) * rng.uniform(0.60, 1.05) + rng.uniform(-0.20, 0.20)
                t_len = rng.uniform(0.55, 1.02) * card_scale
                t_end = Vector((
                    tt_origin.x + math.cos(t_ang) * t_len,
                    tt_origin.y + math.sin(t_ang) * t_len,
                    rng.uniform(*pad_z_range),
                ))
                add_branch_tube(bm_trunk, uv_trunk, [tt_origin, t_end], 0.028, 0.013, rings=2, sides=4, uv_v_scale=1.6)
                pad_centers.append((t_end.copy(), rng.uniform(0.95, 1.38) * card_scale, rng.uniform(0.28, 0.44)))

    # Root flare anchored below z = 0 (-0.22 m) for clean sloped DEM seating
    if cfg["style"] == "classic":
        trunk_pts = [
            Vector((0.0, 0.0, -0.22)),
            Vector((0.06, -0.04, 0.48)),
            Vector((-0.08, 0.08, 1.08)),
            Vector((0.04, 0.03, 1.65)),
        ]
        add_branch_tube(bm_trunk, uv_trunk, trunk_pts, 0.36, 0.21, rings=8, sides=9, uv_v_scale=0.95, twist_amp=0.60, flare=True)
        for i in range(4):
            ra = i * (math.pi * 0.5) + rng.uniform(-0.26, 0.26)
            r_pts = [
                Vector((math.cos(ra) * 0.14, math.sin(ra) * 0.14, 0.40)),
                Vector((math.cos(ra) * 0.52, math.sin(ra) * 0.52, 0.06)),
                Vector((math.cos(ra) * 0.96, math.sin(ra) * 0.96, -0.20)),
            ]
            add_branch_tube(bm_trunk, uv_trunk, r_pts, 0.16, 0.06, rings=3, sides=5, uv_v_scale=1.2)

        fork_base = trunk_pts[-1]
        for i in range(5):
            ang = (i / 5) * 2.0 * math.pi + rng.uniform(-0.20, 0.20)
            add_bough_cluster(
                fork_base,
                ang,
                spread=rng.uniform(2.10, 2.75),
                mid_z_range=(2.35, 2.85),
                top_z_range=(4.10, 4.78),
                pad_z_range=(4.95, 5.45),
                r_primary=0.15,
                n_secondary=3,
                secondary_len_range=(1.20, 1.85),
                card_scale=1.0,
            )
        add_branch_tube(
            bm_trunk,
            uv_trunk,
            [fork_base + Vector((0, 0, -0.05)), Vector((0.20, -0.15, 3.25)), Vector((-0.10, 0.12, 4.45)), Vector((0.0, 0.0, 5.26))],
            0.125,
            0.038,
            rings=5,
            sides=5,
            uv_v_scale=1.2,
        )
        pad_centers.append((Vector((0.0, 0.0, 5.38)), 1.95, 0.46))

    elif cfg["style"] == "windswept":
        # Low gnarled split trunk leaning asymmetrically into two staggered umbrella tiers
        base_pts = [
            Vector((0.0, 0.0, -0.22)),
            Vector((0.08, -0.05, 0.30)),
            Vector((0.18, 0.04, 0.78)),
        ]
        add_branch_tube(bm_trunk, uv_trunk, base_pts, 0.39, 0.28, rings=5, sides=9, uv_v_scale=0.95, twist_amp=0.45, flare=True)
        for i in range(4):
            ra = i * (math.pi * 0.5) + rng.uniform(-0.30, 0.30)
            r_pts = [
                Vector((math.cos(ra) * 0.16, math.sin(ra) * 0.16, 0.34)),
                Vector((math.cos(ra) * 0.58, math.sin(ra) * 0.58, 0.04)),
                Vector((math.cos(ra) * 1.04, math.sin(ra) * 1.04, -0.20)),
            ]
            add_branch_tube(bm_trunk, uv_trunk, r_pts, 0.16, 0.06, rings=3, sides=5, uv_v_scale=1.2)

        split = base_pts[-1]
        # Primary leaning stem (taller leeward pad)
        stem_a = [
            split + Vector((-0.05, 0.02, -0.08)),
            Vector((0.55, 0.22, 1.55)),
            Vector((1.05, 0.35, 2.38)),
            Vector((1.35, 0.28, 3.05)),
        ]
        add_branch_tube(bm_trunk, uv_trunk, stem_a, 0.22, 0.14, rings=6, sides=7, uv_v_scale=1.0, twist_amp=0.55)
        for i in range(3):
            ang = (-0.55 + i * 0.95) + rng.uniform(-0.18, 0.18)
            add_bough_cluster(
                stem_a[-1],
                ang,
                spread=rng.uniform(1.85, 2.45),
                mid_z_range=(3.45, 3.85),
                top_z_range=(4.45, 4.90),
                pad_z_range=(4.95, 5.26),
                r_primary=0.125,
                n_secondary=3,
                secondary_len_range=(1.05, 1.65),
                card_scale=0.96,
            )
        pad_centers.append((Vector((1.55, 0.32, 5.18)), 1.65, 0.42))

        # Secondary gnarled counter-stem (lower wider tier)
        stem_b = [
            split + Vector((-0.06, -0.04, -0.08)),
            Vector((-0.58, -0.25, 1.25)),
            Vector((-1.28, -0.45, 2.02)),
            Vector((-1.58, -0.30, 2.52)),
        ]
        add_branch_tube(bm_trunk, uv_trunk, stem_b, 0.19, 0.12, rings=6, sides=7, uv_v_scale=1.0, twist_amp=-0.45)
        for i in range(2):
            ang = (math.pi - 0.55 + i * 1.15) + rng.uniform(-0.18, 0.18)
            add_bough_cluster(
                stem_b[-1],
                ang,
                spread=rng.uniform(1.65, 2.15),
                mid_z_range=(2.85, 3.25),
                top_z_range=(3.55, 3.92),
                pad_z_range=(3.95, 4.28),
                r_primary=0.115,
                n_secondary=3,
                secondary_len_range=(0.95, 1.45),
                card_scale=0.92,
            )
        pad_centers.append((Vector((-1.78, -0.35, 4.20)), 1.45, 0.38))

    else:
        # Younger, taller-stemmed, airier slender savanna acacia
        trunk_pts = [
            Vector((0.0, 0.0, -0.22)),
            Vector((-0.05, 0.05, 0.72)),
            Vector((0.07, -0.04, 1.48)),
            Vector((-0.03, 0.02, 2.22)),
        ]
        add_branch_tube(bm_trunk, uv_trunk, trunk_pts, 0.27, 0.155, rings=8, sides=8, uv_v_scale=0.95, twist_amp=0.50, flare=True)
        for i in range(3):
            ra = i * (2.0 * math.pi / 3.0) + rng.uniform(-0.28, 0.28)
            r_pts = [
                Vector((math.cos(ra) * 0.12, math.sin(ra) * 0.12, 0.36)),
                Vector((math.cos(ra) * 0.42, math.sin(ra) * 0.42, 0.05)),
                Vector((math.cos(ra) * 0.78, math.sin(ra) * 0.78, -0.19)),
            ]
            add_branch_tube(bm_trunk, uv_trunk, r_pts, 0.12, 0.048, rings=3, sides=5, uv_v_scale=1.2)

        fork_base = trunk_pts[-1]
        for i in range(4):
            ang = (i / 4) * 2.0 * math.pi + rng.uniform(-0.22, 0.22)
            add_bough_cluster(
                fork_base,
                ang,
                spread=rng.uniform(1.55, 2.08),
                mid_z_range=(3.10, 3.65),
                top_z_range=(4.75, 5.25),
                pad_z_range=(5.32, 5.82),
                r_primary=0.118,
                n_secondary=3,
                secondary_len_range=(0.88, 1.38),
                card_scale=0.86,
            )
        add_branch_tube(
            bm_trunk,
            uv_trunk,
            [fork_base + Vector((0, 0, -0.04)), Vector((-0.14, 0.12, 3.85)), Vector((0.08, -0.09, 4.95)), Vector((0.0, 0.0, 5.64))],
            0.095,
            0.030,
            rings=5,
            sides=5,
            uv_v_scale=1.2,
        )
        pad_centers.append((Vector((0.0, 0.0, 5.72)), 1.48, 0.44))

    trunk_mesh = bpy.data.meshes.new(f"{prefix}_TrunkMesh")
    bm_trunk.to_mesh(trunk_mesh)
    bm_trunk.free()
    trunk_obj = bpy.data.objects.new(f"{prefix}_Trunk", trunk_mesh)
    trunk_obj.data.materials.append(bark_mat)
    bpy.context.scene.collection.objects.link(trunk_obj)

    # --- Airy flat-topped layered umbrella foliage cards ---
    bm_fol = bmesh.new()
    uv_fol = bm_fol.loops.layers.uv.new("UVMap")
    card_normals: list[Vector] = []

    def add_curved_card(center: Vector, yaw: float, pitch: float, roll: float, width: float, height: float, arch: float, pad_center: Vector):
        rot = Euler((pitch, roll, yaw), "XYZ").to_matrix()
        # 2x1 gently arched quad strip (6 verts, 4 tris) keeps total GLB tight while curving naturally
        grid_v = []
        for iy in range(2):
            v_t = iy
            y_local = (v_t - 0.5) * height
            row = []
            for ix in range(3):
                u_t = ix / 2.0
                x_local = (u_t - 0.5) * width
                z_local = -arch * ((x_local / (width * 0.5)) ** 2 * 0.72 + 0.18)
                pos = center + rot @ Vector((x_local, y_local, z_local))
                vert = bm_fol.verts.new(pos)
                row.append((vert, u_t, v_t))
                n_dir = pos - Vector((pad_center.x, pad_center.y, pad_center.z - 0.90))
                if n_dir.length < 1e-4:
                    n_dir = Vector((0.0, 0.0, 1.0))
                else:
                    n_dir.normalize()
                # Gentle upward bias so sunlit top & underside fill look natural in Three.js ACESFilmic
                n_dir = (n_dir * 0.45 + Vector((0.0, 0.0, 0.55))).normalized()
                card_normals.append(n_dir)
            grid_v.append(row)

        for ix in range(2):
            v00, u00, w00 = grid_v[0][ix]
            v10, u10, w10 = grid_v[0][ix + 1]
            v11, u11, w11 = grid_v[1][ix + 1]
            v01, u01, w01 = grid_v[1][ix]
            f = bm_fol.faces.new((v00, v10, v11, v01))
            f.smooth = True
            for loop, uv in zip(f.loops, ((u00, w00), (u10, w10), (u11, w11), (u01, w01))):
                loop[uv_fol].uv = uv

    pad_count = len(pad_centers)
    apex_extra = 20 if cfg["style"] == "classic" else 14
    per_pad = cfg.get("cards_per_pad", 12)
    for idx, (pc, pr, ph) in enumerate(pad_centers):
        cards_here = apex_extra if (cfg["style"] == "classic" and idx == pad_count - 1) else per_pad
        for ci in range(cards_here):
            r = math.sqrt(rng.random()) * pr
            th = rng.uniform(0.0, 2.0 * math.pi)
            dome_z = ph * (1.0 - 0.55 * (r / max(0.01, pr)) ** 2) * rng.uniform(-0.22, 0.90)
            pos = Vector((pc.x + math.cos(th) * r, pc.y + math.sin(th) * r, pc.z + dome_z))
            if ci % 3 == 0:
                pitch = rng.uniform(-0.24, 0.24)
                roll = rng.uniform(-0.24, 0.24)
                w = rng.uniform(1.18, 1.72) * cfg["card_size"]
                h = rng.uniform(1.12, 1.62) * cfg["card_size"]
            else:
                pitch = rng.uniform(0.28, 0.68) * (1 if ci % 2 == 0 else -1)
                roll = rng.uniform(-0.40, 0.40)
                w = rng.uniform(0.98, 1.48) * cfg["card_size"]
                h = rng.uniform(0.94, 1.38) * cfg["card_size"]
            yaw = rng.uniform(0.0, 2.0 * math.pi)
            add_curved_card(pos, yaw, pitch, roll, w, h, rng.uniform(0.08, 0.20), pc)

    bm_fol.verts.index_update()
    fol_mesh = bpy.data.meshes.new(f"{prefix}_FoliageMesh")
    bm_fol.to_mesh(fol_mesh)
    bm_fol.free()

    if hasattr(fol_mesh, "normals_split_custom_set_from_vertices"):
        fol_mesh.normals_split_custom_set_from_vertices(card_normals)
    fol_obj = bpy.data.objects.new(f"{prefix}_Foliage", fol_mesh)
    fol_obj.data.materials.append(fol_mat)
    bpy.context.scene.collection.objects.link(fol_obj)

    return trunk_obj, fol_obj


def report_mesh_stats(objs):
    grand_total = 0
    for obj in objs:
        deps = bpy.context.evaluated_depsgraph_get()
        eval_obj = obj.evaluated_get(deps)
        mesh = eval_obj.to_mesh()
        mesh.calc_loop_triangles()
        tris = len(mesh.loop_triangles)
        grand_total += tris
        bb = [obj.matrix_world @ Vector(corner) for corner in obj.bound_box]
        span_x = max(v.x for v in bb) - min(v.x for v in bb)
        span_y = max(v.y for v in bb) - min(v.y for v in bb)
        min_z = min(v.z for v in bb)
        max_z = max(v.z for v in bb)
        print(f"Mesh {obj.name}: {tris} tris, {len(mesh.vertices)} verts | span=({span_x:.2f}x{span_y:.2f}m) z=[{min_z:.2f}, {max_z:.2f}]")
        eval_obj.to_mesh_clear()
    print(f"GRAND TOTAL TRIS: {grand_total}")


def build_all_variants():
    bark_c, bark_r, bark_n = generate_bark_textures(512)
    fol_c, fol_n = generate_foliage_textures(512)
    bark_mat = create_bark_material(bark_c, bark_r, bark_n)
    fol_mat = create_foliage_material(fol_c, fol_n)

    specs = [
        ("AcaciaV0", 202612, {"style": "classic", "cards_per_pad": 13, "card_size": 1.00}),
        ("AcaciaV1", 202644, {"style": "windswept", "cards_per_pad": 13, "card_size": 0.96}),
        ("AcaciaV2", 202689, {"style": "slender", "cards_per_pad": 12, "card_size": 0.90}),
    ]

    all_objs = []
    groups = []
    for prefix, seed, cfg in specs:
        t_obj, f_obj = build_acacia_variant(prefix, seed, cfg, bark_mat, fol_mat)
        all_objs.extend([t_obj, f_obj])
        groups.append((t_obj, f_obj))

    bpy.context.view_layer.update()
    report_mesh_stats(all_objs)

    # Export all 3 variants centered at origin (0, 0, 0) sharing 1 material & texture set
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
        export_draco_mesh_compression_enable=True,
        export_draco_mesh_compression_level=6,
    )
    print(f"EXPORTED GLB: {OUT_GLB} ({os.path.getsize(OUT_GLB)} bytes)")

    # --- Side-by-side lineup preview render (ONLY after exporting centered GLB!) ---
    offsets = [-10.5, 0.0, 10.5]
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

    scene.render.resolution_x = 1200
    scene.render.resolution_y = 520
    scene.render.image_settings.file_format = "PNG"
    scene.render.filepath = PREVIEW_PNG

    world = bpy.data.worlds.new("PreviewWorld")
    scene.world = world
    world.use_nodes = True
    bg = world.node_tree.nodes.get("Background")
    if bg:
        bg.inputs["Color"].default_value = (0.64, 0.75, 0.90, 1.0)
        bg.inputs["Strength"].default_value = 1.05

    bpy.ops.mesh.primitive_plane_add(size=80.0, location=(0, 0, 0))
    ground = bpy.context.active_object
    gmat = bpy.data.materials.new("PreviewGround")
    gmat.use_nodes = True
    gbsdf = gmat.node_tree.nodes.get("Principled BSDF")
    if gbsdf:
        gbsdf.inputs["Base Color"].default_value = (0.62, 0.52, 0.34, 1.0)
        gbsdf.inputs["Roughness"].default_value = 0.95
    ground.data.materials.append(gmat)

    sun_data = bpy.data.lights.new("Sun", type="SUN")
    sun_data.energy = 4.2
    sun_data.color = (1.0, 0.94, 0.82)
    sun_obj = bpy.data.objects.new("Sun", sun_data)
    sun_obj.rotation_euler = (math.radians(48), math.radians(-14), math.radians(28))
    scene.collection.objects.link(sun_obj)

    cam_data = bpy.data.cameras.new("Cam")
    cam_data.lens = 30
    cam_obj = bpy.data.objects.new("Cam", cam_data)
    cam_obj.location = (0.0, -24.5, 4.2)
    direction = Vector((0.0, 0.0, 2.85)) - cam_obj.location
    cam_obj.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()
    scene.collection.objects.link(cam_obj)
    scene.camera = cam_obj

    os.makedirs(os.path.dirname(PREVIEW_PNG), exist_ok=True)
    bpy.ops.render.render(write_still=True)
    print(f"RENDERED PREVIEW: {PREVIEW_PNG}")


if __name__ == "__main__":
    clear_scene()
    build_all_variants()
