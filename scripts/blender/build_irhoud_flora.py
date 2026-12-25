"""Build authentic native Moroccan limestone hill flora for Jebel Irhoud in Blender:
  1. Flora_Chamaerops  (Chamaerops humilis — Zwergpalme / Doum)
  2. Flora_Ziziphus    (Ziziphus lotus — Marokkanischer Judendorn / Sedra)
  3. Flora_Stipa       (Stipa tenacissima — Halfagras / Espartogras)

All 3 share compact PBR textures in one Draco-compressed GLB:
  /Users/jan/solarsystem/public/models/irhoud_flora.glb

Usage:
  /Applications/Blender.app/Contents/MacOS/Blender --background --python scripts/blender/build_irhoud_flora.py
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

OUT_GLB = "/Users/jan/solarsystem/public/models/irhoud_flora.glb"
PREVIEW_PNG = "/Users/jan/.gemini/antigravity/brain/545ace0c-92da-46e0-8351-06972056279a/scratch/irhoud_flora_preview.png"
TEX_DIR = "/Users/jan/.gemini/antigravity/brain/545ace0c-92da-46e0-8351-06972056279a/scratch/flora_tex"


def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def write_png_rgba(path: str, rgba: np.ndarray) -> None:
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


def height_to_normal_rgba(height: np.ndarray, strength: float = 2.0) -> np.ndarray:
    h = height.astype(np.float32)
    dx = (np.roll(h, -1, axis=1) - np.roll(h, 1, axis=1)) * (strength * 0.5)
    dy = (np.roll(h, -1, axis=0) - np.roll(h, 1, axis=0)) * (strength * 0.5)
    nx, ny, nz = -dx, -dy, np.ones_like(h)
    inv = 1.0 / np.sqrt(nx * nx + ny * ny + nz * nz + 1e-8)
    out = np.ones((h.shape[0], h.shape[1], 4), dtype=np.float32)
    out[..., 0] = nx * inv * 0.5 + 0.5
    out[..., 1] = ny * inv * 0.5 + 0.5
    out[..., 2] = nz * inv * 0.5 + 0.5
    return out


def draw_seg(canvas, mask, x0, y0, x1, y1, rad, col):
    h, w = mask.shape
    pad = int(math.ceil(rad + 2))
    ix0, ix1 = max(0, int(min(x0, x1)) - pad), min(w - 1, int(max(x0, x1)) + pad)
    iy0, iy1 = max(0, int(min(y0, y1)) - pad), min(h - 1, int(max(y0, y1)) + pad)
    if ix1 < ix0 or iy1 < iy0:
        return
    yy, xx = np.mgrid[iy0 : iy1 + 1, ix0 : ix1 + 1]
    vx, vy = x1 - x0, y1 - y0
    t = np.clip(((xx - x0) * vx + (yy - y0) * vy) / (vx * vx + vy * vy + 1e-8), 0.0, 1.0)
    dist = np.sqrt((xx - (x0 + t * vx)) ** 2 + (yy - (y0 + t * vy)) ** 2)
    a = np.clip((rad + 0.6 - dist) / 1.2, 0.0, 1.0)
    cur = mask[iy0 : iy1 + 1, ix0 : ix1 + 1]
    upd = a > cur
    if np.any(upd):
        canvas[iy0 : iy1 + 1, ix0 : ix1 + 1][upd] = col
        mask[iy0 : iy1 + 1, ix0 : ix1 + 1][upd] = a[upd]


def draw_leaf(canvas, mask, cx, cy, rx, ry, ang, col):
    h, w = mask.shape
    rmax = int(math.ceil(max(rx, ry) + 2))
    ix0, ix1 = max(0, int(cx) - rmax), min(w - 1, int(cx) + rmax)
    iy0, iy1 = max(0, int(cy) - rmax), min(h - 1, int(cy) + rmax)
    if ix1 < ix0 or iy1 < iy0:
        return
    yy, xx = np.mgrid[iy0 : iy1 + 1, ix0 : ix1 + 1]
    ca, sa = math.cos(ang), math.sin(ang)
    lx = ((xx - cx) * ca + (yy - cy) * sa) / max(1e-3, rx)
    ly = (-(xx - cx) * sa + (yy - cy) * ca) / max(1e-3, ry)
    a = np.clip((1.05 - np.sqrt(lx * lx + ly * ly)) / 0.22, 0.0, 1.0)
    cur = mask[iy0 : iy1 + 1, ix0 : ix1 + 1]
    upd = a > cur
    if np.any(upd):
        canvas[iy0 : iy1 + 1, ix0 : ix1 + 1][upd] = col
        mask[iy0 : iy1 + 1, ix0 : ix1 + 1][upd] = a[upd]


def bleed_rgb(rgb: np.ndarray, alpha: np.ndarray, fallback):
    out = rgb.copy()
    filled = alpha > 0.1
    avg = rgb[filled].mean(axis=0) if np.any(filled) else np.array(fallback, dtype=np.float32)
    out[~filled] = avg
    dil = filled.copy()
    for _ in range(8):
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


def generate_stem_material():
    size = 256
    yy = np.linspace(0, 2 * math.pi, size, endpoint=False)[:, None]
    xx = np.linspace(0, 2 * math.pi, size, endpoint=False)[None, :]
    fib = (
        0.45 * (0.5 + 0.5 * np.sin(xx * 18 + 0.6 * np.sin(yy * 5)))
        + 0.35 * (0.5 + 0.5 * np.cos(xx * 31 - yy * 9))
        + 0.20 * (0.5 + 0.5 * np.sin(yy * 14 + xx * 7))
    ).astype(np.float32)
    # Warm sun-bleached pale-grey fibrous woody bark (Ziziphus & Chamaerops trunk)
    c0 = np.array([0.28, 0.23, 0.17], dtype=np.float32)
    c1 = np.array([0.55, 0.48, 0.39], dtype=np.float32)
    rgba = np.ones((size, size, 4), dtype=np.float32)
    rgba[..., :3] = np.clip(c0 * (1 - fib[..., None]) + c1 * fib[..., None], 0.0, 1.0)
    img_c = make_image_from_array("FloraStemColor", rgba, "sRGB")
    img_n = make_image_from_array("FloraStemNormal", height_to_normal_rgba(fib, 3.2), "Non-Color")

    mat = bpy.data.materials.new("FloraStemMat")
    mat.use_nodes = True
    nodes, links = mat.node_tree.nodes, mat.node_tree.links
    nodes.clear()
    out = nodes.new("ShaderNodeOutputMaterial")
    bsdf = nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.inputs["Roughness"].default_value = 0.90
    tc = nodes.new("ShaderNodeTexImage"); tc.image = img_c
    tn = nodes.new("ShaderNodeTexImage"); tn.image = img_n
    nm = nodes.new("ShaderNodeNormalMap"); nm.inputs["Strength"].default_value = 0.9
    links.new(tc.outputs["Color"], bsdf.inputs["Base Color"])
    links.new(tn.outputs["Color"], nm.inputs["Color"])
    links.new(nm.outputs["Normal"], bsdf.inputs["Normal"])
    links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
    return mat


def generate_ziziphus_material():
    """Sunlit dusty-olive Ziziphus lotus thorny leaf-sprig cutout texture."""
    size = 512
    rng = random.Random(4109)
    rgb = np.zeros((size, size, 3), dtype=np.float32)
    alpha = np.zeros((size, size), dtype=np.float32)
    twig = np.array([0.46, 0.40, 0.31], dtype=np.float32)
    palette = [
        np.array([0.36, 0.44, 0.21], dtype=np.float32),
        np.array([0.44, 0.50, 0.24], dtype=np.float32),
        np.array([0.50, 0.56, 0.28], dtype=np.float32),
        np.array([0.32, 0.39, 0.18], dtype=np.float32),
    ]
    shoots = [
        (0.50, 0.06, 0.50, 0.90, 3.2),
        (0.50, 0.24, 0.18, 0.68, 2.4),
        (0.50, 0.26, 0.82, 0.70, 2.4),
        (0.50, 0.48, 0.22, 0.88, 2.0),
        (0.50, 0.50, 0.78, 0.88, 2.0),
        (0.32, 0.46, 0.10, 0.48, 1.6),
        (0.68, 0.48, 0.90, 0.50, 1.6),
    ]
    for x0n, y0n, x1n, y1n, rad in shoots:
        x0, y0, x1, y1 = x0n * size, y0n * size, x1n * size, y1n * size
        draw_seg(rgb, alpha, x0, y0, x1, y1, rad, twig)
        ang = math.atan2(y1 - y0, x1 - x0)
        n_nodes = 7
        for i in range(n_nodes):
            t = 0.14 + 0.84 * (i / (n_nodes - 1))
            bx = x0 + (x1 - x0) * t
            by = y0 + (y1 - y0) * t
            for side in (-1, 1):
                la = ang + side * rng.uniform(0.65, 1.25)
                rx = rng.uniform(22, 33)
                ry = rng.uniform(13, 19)
                lcx = bx + math.cos(la) * (rx * 0.95)
                lcy = by + math.sin(la) * (rx * 0.95)
                col = palette[rng.randrange(len(palette))] * rng.uniform(0.90, 1.12)
                draw_leaf(rgb, alpha, lcx, lcy, rx, ry, la, np.clip(col, 0, 1))
    rgb_out = bleed_rgb(rgb, alpha, [0.42, 0.48, 0.23])
    rgba = np.zeros((size, size, 4), dtype=np.float32)
    rgba[..., :3] = np.clip(rgb_out, 0, 1)
    rgba[..., 3] = np.clip(alpha, 0, 1)
    img_c = make_image_from_array("ZiziphusLeafRGBA", rgba, "sRGB")

    mat = bpy.data.materials.new("ZiziphusFoliageMat")
    mat.use_nodes = True
    mat.use_backface_culling = False
    nodes, links = mat.node_tree.nodes, mat.node_tree.links
    nodes.clear()
    out = nodes.new("ShaderNodeOutputMaterial")
    bsdf = nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.inputs["Roughness"].default_value = 0.84
    tc = nodes.new("ShaderNodeTexImage"); tc.image = img_c
    links.new(tc.outputs["Color"], bsdf.inputs["Base Color"])
    links.new(tc.outputs["Alpha"], bsdf.inputs["Alpha"])
    if hasattr(mat, "blend_method"):
        mat.blend_method = "CLIP"
    if hasattr(mat, "alpha_threshold"):
        mat.alpha_threshold = 0.38
    links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
    return mat


def make_solid_mat(name: str, rgb, roughness=0.82):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    if bsdf:
        bsdf.inputs["Base Color"].default_value = (*rgb, 1.0)
        bsdf.inputs["Roughness"].default_value = roughness
    return mat


def add_tube(bm, uv_layer, pts, r0, r1, sides=6):
    rings = []
    for ri, p in enumerate(pts):
        t = ri / max(1, len(pts) - 1)
        if ri < len(pts) - 1:
            tang = (pts[ri + 1] - p).normalized()
        else:
            tang = (p - pts[ri - 1]).normalized()
        ref = Vector((1, 0, 0)) if abs(tang.x) < 0.85 else Vector((0, 1, 0))
        n = tang.cross(ref).normalized()
        b = tang.cross(n).normalized()
        r = r0 + (r1 - r0) * t
        ring = []
        for si in range(sides):
            ang = si / sides * 2 * math.pi
            v = bm.verts.new(p + (n * math.cos(ang) + b * math.sin(ang)) * r)
            ring.append((v, si / sides, t * 2.0))
        rings.append(ring)
    for ri in range(len(rings) - 1):
        for si in range(sides):
            sn = (si + 1) % sides
            v00, u00, w00 = rings[ri][si]
            v01, u01, _ = rings[ri][sn]
            v11, u11, w11 = rings[ri + 1][sn]
            v10, u10, _ = rings[ri + 1][si]
            if sn == 0:
                u01, u11 = 1.0, 1.0
            f = bm.faces.new((v00, v01, v11, v10))
            f.smooth = True
            for loop, uv in zip(f.loops, ((u00, w00), (u01, w00), (u11, w11), (u10, w11))):
                loop[uv_layer].uv = uv


def build_chamaerops(stem_mat, palm_mat):
    """Chamaerops humilis — Moroccan dwarf fan palm (Doum): fibrous base + pleated palm fans."""
    rng = random.Random(301)
    bm_stem = bmesh.new()
    uv_s = bm_stem.loops.layers.uv.new("UVMap")
    # Short double-clump fibrous root base seated to z = -0.08
    for off_x, off_y, h, r in [(0.0, 0.0, 0.24, 0.12), (0.14, -0.08, 0.16, 0.08)]:
        add_tube(
            bm_stem,
            uv_s,
            [Vector((off_x, off_y, -0.08)), Vector((off_x + 0.02, off_y, h * 0.5)), Vector((off_x, off_y + 0.01, h))],
            r,
            r * 0.78,
            sides=8,
        )

    bm_fan = bmesh.new()
    uv_f = bm_fan.loops.layers.uv.new("UVMap")

    n_fronds = 16
    for i in range(n_fronds):
        az = (i / n_fronds) * 2.0 * math.pi + rng.uniform(-0.18, 0.18)
        elev = rng.uniform(0.32, 1.08) if i < 10 else rng.uniform(0.95, 1.38)
        stalk_len = rng.uniform(0.30, 0.54)
        base = Vector((math.cos(az) * 0.05, math.sin(az) * 0.05, rng.uniform(0.08, 0.20)))
        dir_vec = Vector((math.cos(az) * math.cos(elev), math.sin(az) * math.cos(elev), math.sin(elev)))
        mid = base + dir_vec * (stalk_len * 0.55) + Vector((0, 0, 0.04))
        tip = base + dir_vec * stalk_len + Vector((0, 0, -0.03))
        add_tube(bm_stem, uv_s, [base, mid, tip], 0.016, 0.008, sides=4)

        # Build authentic radiating V-pleated palm fan blade (11 pointed segments)
        fwd = (tip - mid).normalized()
        right = fwd.cross(Vector((0, 0, 1)))
        if right.length < 1e-3:
            right = Vector((1, 0, 0))
        else:
            right.normalize()
        up = right.cross(fwd).normalized()

        n_segs = 11
        fan_span = rng.uniform(1.65, 2.25)
        for s in range(n_segs):
            frac = (s / (n_segs - 1)) - 0.5
            seg_ang = frac * fan_span
            seg_len = rng.uniform(0.28, 0.44) * (1.0 - 0.34 * abs(frac) * 1.4)
            seg_dir = (fwd * math.cos(seg_ang) + right * math.sin(seg_ang) + up * rng.uniform(-0.12, 0.16)).normalized()
            side_dir = seg_dir.cross(up).normalized()
            pleat = up * (0.022 if s % 2 == 0 else -0.014)
            w = rng.uniform(0.024, 0.034)
            p_base = tip + side_dir * (-w * 0.35)
            p_mid_l = tip + seg_dir * (seg_len * 0.52) - side_dir * w + pleat
            p_mid_r = tip + seg_dir * (seg_len * 0.52) + side_dir * w + pleat
            p_tip = tip + seg_dir * seg_len + Vector((0, 0, -0.045))
            v0 = bm_fan.verts.new(p_base)
            v1 = bm_fan.verts.new(p_mid_l)
            v2 = bm_fan.verts.new(p_tip)
            v3 = bm_fan.verts.new(p_mid_r)
            f = bm_fan.faces.new((v0, v1, v2, v3))
            f.smooth = False
            for loop, uv in zip(f.loops, ((0.5, 0), (0, 0.5), (0.5, 1), (1, 0.5))):
                loop[uv_f].uv = uv

    m_s = bpy.data.meshes.new("Flora_Chamaerops_StemMesh")
    bm_stem.to_mesh(m_s); bm_stem.free()
    o_s = bpy.data.objects.new("Flora_Chamaerops_Stem", m_s)
    o_s.data.materials.append(stem_mat)
    bpy.context.scene.collection.objects.link(o_s)

    m_f = bpy.data.meshes.new("Flora_Chamaerops_LeavesMesh")
    bm_fan.to_mesh(m_f); bm_fan.free()
    o_f = bpy.data.objects.new("Flora_Chamaerops_Leaves", m_f)
    o_f.data.materials.append(palm_mat)
    bpy.context.scene.collection.objects.link(o_f)
    return o_s, o_f


def build_ziziphus(stem_mat, leaf_mat):
    """Ziziphus lotus — Moroccan thorny jujube shrub: gnarled zig-zag grey stems + airy olive sprig cards."""
    rng = random.Random(509)
    bm_stem = bmesh.new()
    uv_s = bm_stem.loops.layers.uv.new("UVMap")
    bm_leaf = bmesh.new()
    uv_l = bm_leaf.loops.layers.uv.new("UVMap")
    card_norms = []

    def add_card(pos, yaw, pitch, roll, w, h):
        rot = Euler((pitch, roll, yaw), "XYZ").to_matrix()
        grid = []
        for iy in range(2):
            vt = iy
            yl = (vt - 0.5) * h
            row = []
            for ix in range(3):
                ut = ix / 2.0
                xl = (ut - 0.5) * w
                zl = -0.05 * ((xl / (w * 0.5)) ** 2)
                wp = pos + rot @ Vector((xl, yl, zl))
                row.append((bm_leaf.verts.new(wp), ut, vt))
                nd = (wp - Vector((0, 0, -0.35))).normalized()
                card_norms.append((nd * 0.45 + Vector((0, 0, 0.55))).normalized())
            grid.append(row)
        for ix in range(2):
            f = bm_leaf.faces.new((grid[0][ix][0], grid[0][ix + 1][0], grid[1][ix + 1][0], grid[1][ix][0]))
            f.smooth = True
            for loop, uv in zip(f.loops, ((grid[0][ix][1], 0), (grid[0][ix + 1][1], 0), (grid[1][ix + 1][1], 1), (grid[1][ix][1], 1))):
                loop[uv_l].uv = uv

    for i in range(9):
        az = (i / 9) * 2.0 * math.pi + rng.uniform(-0.26, 0.26)
        r_len = rng.uniform(0.45, 0.72)
        h_top = rng.uniform(0.40, 0.68)
        p0 = Vector((math.cos(az) * 0.04, math.sin(az) * 0.04, -0.06))
        p1 = Vector((math.cos(az + 0.16) * r_len * 0.38, math.sin(az + 0.16) * r_len * 0.38, h_top * 0.46))
        p2 = Vector((math.cos(az - 0.14) * r_len * 0.76, math.sin(az - 0.14) * r_len * 0.76, h_top * 0.86))
        p3 = Vector((math.cos(az + 0.08) * r_len, math.sin(az + 0.08) * r_len, h_top * 0.96))
        add_tube(bm_stem, uv_s, [p0, p1, p2, p3], 0.026, 0.008, sides=5)

        for pt in (p1, p2, p3):
            for _ in range(3):
                off = Vector((rng.uniform(-0.14, 0.14), rng.uniform(-0.14, 0.14), rng.uniform(-0.04, 0.12)))
                add_card(
                    pt + off,
                    rng.uniform(0, 6.28),
                    rng.uniform(-0.55, 0.55),
                    rng.uniform(-0.45, 0.45),
                    rng.uniform(0.28, 0.44),
                    rng.uniform(0.26, 0.40),
                )

    m_s = bpy.data.meshes.new("Flora_Ziziphus_StemMesh")
    bm_stem.to_mesh(m_s); bm_stem.free()
    o_s = bpy.data.objects.new("Flora_Ziziphus_Stem", m_s)
    o_s.data.materials.append(stem_mat)
    bpy.context.scene.collection.objects.link(o_s)

    bm_leaf.verts.index_update()
    m_l = bpy.data.meshes.new("Flora_Ziziphus_LeavesMesh")
    bm_leaf.to_mesh(m_l); bm_leaf.free()
    if hasattr(m_l, "normals_split_custom_set_from_vertices"):
        m_l.normals_split_custom_set_from_vertices(card_norms)
    o_l = bpy.data.objects.new("Flora_Ziziphus_Leaves", m_l)
    o_l.data.materials.append(leaf_mat)
    bpy.context.scene.collection.objects.link(o_l)
    return o_s, o_l


def build_stipa(stipa_mat):
    """Stipa tenacissima — Moroccan Esparto / Halfagras arching fountain tussock."""
    rng = random.Random(719)
    bm = bmesh.new()
    uv = bm.loops.layers.uv.new("UVMap")

    n_blades = 76
    for i in range(n_blades):
        az = (i / n_blades) * 2.0 * math.pi + rng.uniform(-0.18, 0.18)
        r0 = rng.uniform(0.01, 0.14)
        length = rng.uniform(0.42, 0.78)
        arch = rng.uniform(0.24, 0.56)
        w = rng.uniform(0.016, 0.026)
        dx, dy = math.cos(az), math.sin(az)
        sx, sy = -dy * w, dx * w

        segs = 3
        prev_l = prev_r = None
        for si in range(segs + 1):
            t = si / segs
            rad = r0 + arch * (t ** 1.35)
            z = -0.05 + length * (t - 0.36 * (t ** 2.2))
            taper = 1.0 - 0.88 * (t ** 1.2)
            vl = bm.verts.new((dx * rad - sx * taper, dy * rad - sy * taper, z))
            vr = bm.verts.new((dx * rad + sx * taper, dy * rad + sy * taper, z))
            if prev_l is not None:
                f = bm.faces.new((prev_l, prev_r, vr, vl))
                f.smooth = True
                for loop, uv_c in zip(f.loops, ((0, t - 1/segs), (1, t - 1/segs), (1, t), (0, t))):
                    loop[uv].uv = uv_c
            prev_l, prev_r = vl, vr

    mesh = bpy.data.meshes.new("Flora_Stipa_BladesMesh")
    bm.to_mesh(mesh); bm.free()
    obj = bpy.data.objects.new("Flora_Stipa_Blades", mesh)
    obj.data.materials.append(stipa_mat)
    bpy.context.scene.collection.objects.link(obj)
    return obj


def build_all():
    stem_mat = generate_stem_material()
    palm_mat = make_solid_mat("ChamaeropsPalmMat", (0.31, 0.42, 0.24), roughness=0.72)
    palm_mat.use_backface_culling = False
    ziz_mat = generate_ziziphus_material()
    stipa_mat = make_solid_mat("StipaGrassMat", (0.58, 0.50, 0.24), roughness=0.86)
    stipa_mat.use_backface_culling = False

    c_s, c_f = build_chamaerops(stem_mat, palm_mat)
    z_s, z_l = build_ziziphus(stem_mat, ziz_mat)
    st_b = build_stipa(stipa_mat)
    all_objs = [c_s, c_f, z_s, z_l, st_b]

    bpy.context.view_layer.update()
    total_tris = 0
    for obj in all_objs:
        deps = bpy.context.evaluated_depsgraph_get()
        em = obj.evaluated_get(deps).to_mesh()
        em.calc_loop_triangles()
        total_tris += len(em.loop_triangles)
        print(f"Mesh {obj.name}: {len(em.loop_triangles)} tris")
        obj.evaluated_get(deps).to_mesh_clear()
    print(f"TOTAL FLORA TRIS: {total_tris}")

    os.makedirs(os.path.dirname(OUT_GLB), exist_ok=True)
    bpy.ops.object.select_all(action="DESELECT")
    for obj in all_objs:
        obj.select_set(True)
    bpy.context.view_layer.objects.active = c_s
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

    # Side-by-side preview render (offset ONLY after export!)
    for obj in (c_s, c_f): obj.location.x = -1.55
    for obj in (z_s, z_l): obj.location.x = 0.0
    st_b.location.x = 1.55

    scene = bpy.context.scene
    engines = [item.identifier for item in bpy.types.RenderSettings.bl_rna.properties["engine"].enum_items]
    scene.render.engine = "BLENDER_EEVEE_NEXT" if "BLENDER_EEVEE_NEXT" in engines else ("BLENDER_EEVEE" if "BLENDER_EEVEE" in engines else "CYCLES")
    scene.render.resolution_x = 1100
    scene.render.resolution_y = 480
    scene.render.image_settings.file_format = "PNG"
    scene.render.filepath = PREVIEW_PNG

    world = bpy.data.worlds.new("FloraWorld")
    scene.world = world
    world.use_nodes = True
    bg = world.node_tree.nodes.get("Background")
    if bg:
        bg.inputs["Color"].default_value = (0.64, 0.74, 0.88, 1.0)
        bg.inputs["Strength"].default_value = 1.05

    bpy.ops.mesh.primitive_plane_add(size=18.0, location=(0, 0, 0))
    ground = bpy.context.active_object
    ground.data.materials.append(make_solid_mat("PreviewLimestone", (0.72, 0.65, 0.52), roughness=0.95))

    sun = bpy.data.lights.new("Sun", type="SUN")
    sun.energy = 4.2
    sun.color = (1.0, 0.94, 0.82)
    so = bpy.data.objects.new("Sun", sun)
    so.rotation_euler = (math.radians(48), math.radians(-16), math.radians(28))
    scene.collection.objects.link(so)

    cam = bpy.data.cameras.new("Cam")
    cam.lens = 35
    co = bpy.data.objects.new("Cam", cam)
    co.location = (0.0, -4.3, 1.25)
    co.rotation_euler = (Vector((0.0, 0.0, 0.34)) - co.location).to_track_quat("-Z", "Y").to_euler()
    scene.collection.objects.link(co)
    scene.camera = co

    os.makedirs(os.path.dirname(PREVIEW_PNG), exist_ok=True)
    bpy.ops.render.render(write_still=True)
    print(f"RENDERED PREVIEW: {PREVIEW_PNG}")


if __name__ == "__main__":
    clear_scene()
    build_all()
