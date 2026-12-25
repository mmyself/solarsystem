"""Build 6 authentic Chihuahuan Desert / Hudspeth County (Eagle Mountains, TX)
native plant species for DUSTUPS Ranch in Blender, sharing compact PBR textures:
  1. Dust_Creosote  (Larrea tridentata — Creosote bush)
  2. Dust_Yucca     (Yucca elata / faxoniana — Soaptree / Dagger Yucca)
  3. Dust_Agave     (Agave lechuguilla — Lechuguilla rosette)
  4. Dust_Opuntia   (Opuntia engelmannii — Prickly pear cactus with tunas)
  5. Dust_Ocotillo  (Fouquieria splendens — Arching coral-tipped Ocotillo)
  6. Dust_Mesquite  (Prosopis glandulosa — Young Honey Mesquite swale sapling)

Exports centered meshes to:
  /Users/jan/solarsystem/public/models/dustups_flora.glb

Usage:
  /Applications/Blender.app/Contents/MacOS/Blender --background --python scripts/blender/build_dustups_flora.py
"""

import math
import os
import random
import struct
import zlib

import bmesh
import bpy
import numpy as np
from mathutils import Euler, Matrix, Vector

OUT_GLB = "/Users/jan/solarsystem/public/models/dustups_flora.glb"
PREVIEW_PNG = "/Users/jan/.gemini/antigravity/brain/545ace0c-92da-46e0-8351-06972056279a/scratch/dustups_flora_preview.png"
TEX_DIR = "/Users/jan/.gemini/antigravity/brain/545ace0c-92da-46e0-8351-06972056279a/scratch/dustups_flora_tex"


def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def write_png_rgba(path: str, rgba: np.ndarray) -> None:
    arr = np.flipud(np.clip(rgba * 255.0 + 0.5, 0, 255).astype(np.uint8))
    h, w, c = arr.shape
    raw = b"".join(b"\x00" + arr[y].tobytes() for y in range(h))

    def chunk(tag: bytes, data: bytes) -> bytes:
        crc = zlib.crc32(tag + data) & 0xFFFFFFFF
        return struct.pack(">I", len(data)) + tag + data + struct.pack(">I", crc)

    ihdr = struct.pack(">IIBBBBB", w, h, 8, 6, 0, 0, 0)
    png = b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", ihdr) + chunk(b"IDAT", zlib.compress(raw, 6)) + chunk(b"IEND", b"")
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "wb") as f:
        f.write(png)


def make_image_from_array(name: str, rgba: np.ndarray, colorspace="sRGB"):
    path = os.path.join(TEX_DIR, f"{name}.png")
    write_png_rgba(path, rgba)
    img = bpy.data.images.load(path, check_existing=False)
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
    out[..., 0], out[..., 1], out[..., 2] = nx * inv * 0.5 + 0.5, ny * inv * 0.5 + 0.5, nz * inv * 0.5 + 0.5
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


def bleed_rgb(rgb, alpha, fallback):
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


def make_bark_material():
    size = 256
    yy = np.linspace(0, 2 * math.pi, size, endpoint=False)[:, None]
    xx = np.linspace(0, 2 * math.pi, size, endpoint=False)[None, :]
    fib = (
        0.48 * (0.5 + 0.5 * np.sin(xx * 16 + 0.7 * np.sin(yy * 5)))
        + 0.34 * (0.5 + 0.5 * np.cos(xx * 29 - yy * 8))
        + 0.18 * (0.5 + 0.5 * np.sin(yy * 12 + xx * 6))
    ).astype(np.float32)
    c0 = np.array([0.24, 0.20, 0.16], dtype=np.float32)
    c1 = np.array([0.49, 0.43, 0.35], dtype=np.float32)
    rgba = np.ones((size, size, 4), dtype=np.float32)
    rgba[..., :3] = np.clip(c0 * (1 - fib[..., None]) + c1 * fib[..., None], 0, 1)
    ic = make_image_from_array("DesertBarkColor", rgba, "sRGB")
    inorm = make_image_from_array("DesertBarkNormal", height_to_normal_rgba(fib, 3.0), "Non-Color")

    mat = bpy.data.materials.new("DesertBarkMat")
    mat.use_nodes = True
    nodes, links = mat.node_tree.nodes, mat.node_tree.links
    nodes.clear()
    out = nodes.new("ShaderNodeOutputMaterial")
    bsdf = nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.inputs["Roughness"].default_value = 0.90
    tc = nodes.new("ShaderNodeTexImage"); tc.image = ic
    tn = nodes.new("ShaderNodeTexImage"); tn.image = inorm
    nm = nodes.new("ShaderNodeNormalMap"); nm.inputs["Strength"].default_value = 0.85
    links.new(tc.outputs["Color"], bsdf.inputs["Base Color"])
    links.new(tn.outputs["Color"], nm.inputs["Color"])
    links.new(nm.outputs["Normal"], bsdf.inputs["Normal"])
    links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
    return mat


def make_creosote_leaf_material():
    """Shared sunlit olive-bronze resinous leaf-sprig cutout texture (Creosote & Mesquite)."""
    size = 512
    rng = random.Random(6221)
    rgb = np.zeros((size, size, 3), dtype=np.float32)
    alpha = np.zeros((size, size), dtype=np.float32)
    twig = np.array([0.38, 0.32, 0.23], dtype=np.float32)
    palette = [
        np.array([0.36, 0.42, 0.16], dtype=np.float32),
        np.array([0.43, 0.47, 0.19], dtype=np.float32),
        np.array([0.48, 0.50, 0.22], dtype=np.float32),
        np.array([0.32, 0.37, 0.15], dtype=np.float32),
    ]
    shoots = [
        (0.50, 0.05, 0.50, 0.92, 3.0),
        (0.50, 0.20, 0.18, 0.66, 2.3),
        (0.50, 0.22, 0.82, 0.68, 2.3),
        (0.50, 0.42, 0.22, 0.86, 2.0),
        (0.50, 0.44, 0.78, 0.86, 2.0),
        (0.32, 0.44, 0.10, 0.44, 1.5),
        (0.68, 0.46, 0.90, 0.46, 1.5),
    ]
    for x0n, y0n, x1n, y1n, rad in shoots:
        x0, y0, x1, y1 = x0n * size, y0n * size, x1n * size, y1n * size
        draw_seg(rgb, alpha, x0, y0, x1, y1, rad, twig)
        ang = math.atan2(y1 - y0, x1 - x0)
        for i in range(9):
            t = 0.14 + 0.82 * (i / 8.0)
            bx, by = x0 + (x1 - x0) * t, y0 + (y1 - y0) * t
            for side in (-1, 1):
                sa = ang + side * rng.uniform(0.58, 1.15)
                slen = rng.uniform(34, 60)
                sx1, sy1 = bx + math.cos(sa) * slen, by + math.sin(sa) * slen
                draw_seg(rgb, alpha, bx, by, sx1, sy1, 1.0, twig * 1.1)
                for p in range(rng.randint(5, 7)):
                    ft = 0.18 + 0.78 * (p / 6.0)
                    px, py = bx + (sx1 - bx) * ft, by + (sy1 - by) * ft
                    for ls in (-1, 1):
                        la = sa + ls * rng.uniform(1.0, 1.35)
                        rx, ry = rng.uniform(9, 13.5), rng.uniform(4.2, 6.2)
                        col = palette[rng.randrange(len(palette))] * rng.uniform(0.90, 1.14)
                        draw_leaf(rgb, alpha, px + math.cos(la) * rx * 0.85, py + math.sin(la) * rx * 0.85, rx, ry, la, np.clip(col, 0, 1))
    rgb_out = bleed_rgb(rgb, alpha, [0.40, 0.44, 0.18])
    rgba = np.zeros((size, size, 4), dtype=np.float32)
    rgba[..., :3] = np.clip(rgb_out, 0, 1)
    rgba[..., 3] = np.clip(alpha, 0, 1)
    ic = make_image_from_array("CreosoteLeafRGBA", rgba, "sRGB")

    mat = bpy.data.materials.new("CreosoteLeafMat")
    mat.use_nodes = True
    mat.use_backface_culling = False
    nodes, links = mat.node_tree.nodes, mat.node_tree.links
    nodes.clear()
    out = nodes.new("ShaderNodeOutputMaterial")
    bsdf = nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.inputs["Roughness"].default_value = 0.82
    tc = nodes.new("ShaderNodeTexImage"); tc.image = ic
    links.new(tc.outputs["Color"], bsdf.inputs["Base Color"])
    links.new(tc.outputs["Alpha"], bsdf.inputs["Alpha"])
    if hasattr(mat, "blend_method"):
        mat.blend_method = "CLIP"
    if hasattr(mat, "alpha_threshold"):
        mat.alpha_threshold = 0.38
    links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
    return mat


def make_opuntia_material():
    """Dusty sage-green prickly pear pad texture with subtle purple rim blush & pale areole dots."""
    size = 256
    rng = random.Random(7103)
    yy, xx = np.mgrid[0:size, 0:size]
    u = xx / size - 0.5
    v = yy / size
    base = np.array([0.36, 0.46, 0.25], dtype=np.float32)[None, None, :]
    blush = np.array([0.46, 0.34, 0.30], dtype=np.float32)[None, None, :]
    rim = np.clip((v - 0.65) / 0.35, 0, 1)[..., None] * 0.45
    rgb = base * (1 - rim) + blush * rim
    for row in range(6):
        ry = 0.14 + row * 0.14
        cols = 5 if row % 2 == 0 else 4
        for col in range(cols):
            rx = 0.18 + (col + (0.5 if row % 2 else 0)) * 0.16
            d2 = (xx / size - rx) ** 2 + (yy / size - ry) ** 2
            dot = np.exp(-d2 / 0.00018)[..., None]
            rgb = rgb * (1 - dot) + np.array([0.78, 0.72, 0.56])[None, None, :] * dot
    rgba = np.ones((size, size, 4), dtype=np.float32)
    rgba[..., :3] = np.clip(rgb, 0, 1)
    ic = make_image_from_array("OpuntiaPadColor", rgba, "sRGB")

    mat = bpy.data.materials.new("OpuntiaPadMat")
    mat.use_nodes = True
    nodes, links = mat.node_tree.nodes, mat.node_tree.links
    nodes.clear()
    out = nodes.new("ShaderNodeOutputMaterial")
    bsdf = nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.inputs["Roughness"].default_value = 0.72
    tc = nodes.new("ShaderNodeTexImage"); tc.image = ic
    links.new(tc.outputs["Color"], bsdf.inputs["Base Color"])
    links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
    return mat


def make_solid_mat(name, rgb, roughness=0.78, double_sided=True):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    if double_sided:
        mat.use_backface_culling = False
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    if bsdf:
        bsdf.inputs["Base Color"].default_value = (*rgb, 1.0)
        bsdf.inputs["Roughness"].default_value = roughness
    return mat


def add_tube(bm, uv_layer, pts, r0, r1, sides=6):
    rings = []
    for ri, p in enumerate(pts):
        t = ri / max(1, len(pts) - 1)
        tang = (pts[ri + 1] - p).normalized() if ri < len(pts) - 1 else (p - pts[ri - 1]).normalized()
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
            for loop, uv_c in zip(f.loops, ((u00, w00), (u01, w00), (u11, w11), (u10, w11))):
                loop[uv_layer].uv = uv_c


def add_foliage_cards(bm, uv_l, card_norms, spots, rng, card_w, card_h):
    for pos in spots:
        rot = Euler((rng.uniform(-0.52, 0.52), rng.uniform(-0.45, 0.45), rng.uniform(0, 6.28)), "XYZ").to_matrix()
        w = rng.uniform(*card_w)
        h = rng.uniform(*card_h)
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
                row.append((bm.verts.new(wp), ut, vt))
                nd = (wp - Vector((0, 0, -0.3))).normalized()
                card_norms.append((nd * 0.45 + Vector((0, 0, 0.55))).normalized())
            grid.append(row)
        for ix in range(2):
            f = bm.faces.new((grid[0][ix][0], grid[0][ix + 1][0], grid[1][ix + 1][0], grid[1][ix][0]))
            f.smooth = True
            for loop, uv_c in zip(f.loops, ((grid[0][ix][1], 0), (grid[0][ix + 1][1], 0), (grid[1][ix + 1][1], 1), (grid[1][ix][1], 1))):
                loop[uv_l].uv = uv_c


def link_mesh(name, bm, mat, custom_norms=None):
    bm.verts.index_update()
    mesh = bpy.data.meshes.new(f"{name}Mesh")
    bm.to_mesh(mesh); bm.free()
    if custom_norms and hasattr(mesh, "normals_split_custom_set_from_vertices"):
        mesh.normals_split_custom_set_from_vertices(custom_norms)
    obj = bpy.data.objects.new(name, mesh)
    obj.data.materials.append(mat)
    bpy.context.scene.collection.objects.link(obj)
    return obj


def build_creosote(bark_mat, leaf_mat):
    rng = random.Random(101)
    bm_s, bm_l = bmesh.new(), bmesh.new()
    uv_s, uv_l = bm_s.loops.layers.uv.new("UVMap"), bm_l.loops.layers.uv.new("UVMap")
    norms = []
    spots = []
    for i in range(11):
        az = (i / 11) * 2 * math.pi + rng.uniform(-0.22, 0.22)
        reach = rng.uniform(0.55, 0.85)
        h = rng.uniform(0.95, 1.38)
        p0 = Vector((math.cos(az) * 0.04, math.sin(az) * 0.04, -0.06))
        p1 = Vector((math.cos(az) * reach * 0.32, math.sin(az) * reach * 0.32, h * 0.42))
        p2 = Vector((math.cos(az + 0.08) * reach * 0.68, math.sin(az + 0.08) * reach * 0.68, h * 0.78))
        p3 = Vector((math.cos(az) * reach, math.sin(az) * reach, h))
        add_tube(bm_s, uv_s, [p0, p1, p2, p3], 0.018, 0.006, sides=5)
        for pt in (p1, p2, p3):
            for _ in range(2):
                spots.append(pt + Vector((rng.uniform(-0.14, 0.14), rng.uniform(-0.14, 0.14), rng.uniform(-0.04, 0.12))))
    add_foliage_cards(bm_l, uv_l, norms, spots, rng, (0.30, 0.46), (0.28, 0.42))
    return [link_mesh("Dust_Creosote_Stem", bm_s, bark_mat), link_mesh("Dust_Creosote_Leaves", bm_l, leaf_mat, norms)]


def build_yucca(bark_mat, leaf_mat, bloom_mat):
    rng = random.Random(202)
    bm_s, bm_l, bm_b = bmesh.new(), bmesh.new(), bmesh.new()
    uv_s = bm_s.loops.layers.uv.new("UVMap")
    uv_l = bm_l.loops.layers.uv.new("UVMap")
    uv_b = bm_b.loops.layers.uv.new("UVMap")
    # Fibrous upright trunk + tall flower stalk
    add_tube(bm_s, uv_s, [Vector((0, 0, -0.08)), Vector((0.03, -0.02, 0.48)), Vector((0.0, 0.01, 0.96))], 0.13, 0.105, sides=8)
    add_tube(bm_s, uv_s, [Vector((0, 0, 0.90)), Vector((0.02, 0.0, 1.55)), Vector((-0.02, 0.02, 2.28))], 0.028, 0.012, sides=5)

    # Dense starburst rosette of stiff tapering sword leaves
    crown = Vector((0, 0, 0.88))
    n_leaves = 46
    for i in range(n_leaves):
        az = i * 2.39996 + rng.uniform(-0.08, 0.08)  # golden-angle phyllotaxis
        elev = -0.35 + (i / n_leaves) * 1.55
        length = rng.uniform(0.46, 0.64)
        dx, dy = math.cos(az), math.sin(az)
        dir_v = Vector((dx * math.cos(elev), dy * math.cos(elev), math.sin(elev))).normalized()
        side = Vector((-dy, dx, 0)).normalized()
        w = 0.024
        base = crown + Vector((dx * 0.06, dy * 0.06, (i / n_leaves) * 0.16 - 0.06))
        mid = base + dir_v * (length * 0.55)
        tip = base + dir_v * length
        v0 = bm_l.verts.new(base - side * w)
        v1 = bm_l.verts.new(base + side * w)
        v2 = bm_l.verts.new(mid + side * (w * 0.62) + Vector((0, 0, -0.012)))
        v3 = bm_l.verts.new(mid - side * (w * 0.62) + Vector((0, 0, -0.012)))
        vt = bm_l.verts.new(tip)
        f1 = bm_l.faces.new((v0, v1, v2, v3))
        f2 = bm_l.faces.new((v3, v2, vt))
        for f in (f1, f2):
            f.smooth = False
            for lp in f.loops:
                lp[uv_l].uv = (0.5, 0.5)

    # Clustered creamy-white bell blossoms crowning stalk
    for i in range(18):
        z = 1.68 + (i / 18) * 0.60
        az = i * 2.4
        r = 0.12 * (1.0 - 0.55 * abs((z - 1.98) / 0.36))
        b_pos = Vector((math.cos(az) * r, math.sin(az) * r, z))
        bmesh.ops.create_icosphere(bm_b, subdivisions=1, radius=rng.uniform(0.045, 0.068), matrix=Matrix.Translation(b_pos))
    for f in bm_b.faces:
        f.smooth = True
        for lp in f.loops:
            lp[uv_b].uv = (0.5, 0.5)
    return [
        link_mesh("Dust_Yucca_Stem", bm_s, bark_mat),
        link_mesh("Dust_Yucca_Leaves", bm_l, leaf_mat),
        link_mesh("Dust_Yucca_Bloom", bm_b, bloom_mat),
    ]


def build_agave(agave_mat):
    """Agave lechuguilla — tight spiral rosette of curving blue-green dagger blades."""
    rng = random.Random(303)
    bm = bmesh.new()
    uv = bm.loops.layers.uv.new("UVMap")
    n = 28
    for i in range(n):
        az = i * 2.39996
        elev = 0.28 + (i / n) * 1.12
        length = rng.uniform(0.38, 0.56) * (1.06 - 0.28 * (i / n))
        dx, dy = math.cos(az), math.sin(az)
        side = Vector((-dy, dx, 0))
        w = 0.042
        base = Vector((dx * 0.03, dy * 0.03, -0.05))
        mid = base + Vector((dx * math.cos(elev) * length * 0.52, dy * math.cos(elev) * length * 0.52, math.sin(elev) * length * 0.54))
        tip = base + Vector((dx * math.cos(elev - 0.22) * length, dy * math.cos(elev - 0.22) * length, math.sin(elev - 0.14) * length))
        v0 = bm.verts.new(base - side * w)
        v1 = bm.verts.new(base + side * w)
        v2 = bm.verts.new(mid + side * (w * 0.72) + Vector((0, 0, 0.01)))
        v3 = bm.verts.new(mid - side * (w * 0.72) + Vector((0, 0, 0.01)))
        vt = bm.verts.new(tip)
        for vs in ((v0, v1, v2, v3), (v3, v2, vt)):
            f = bm.faces.new(vs)
            f.smooth = True
            for lp in f.loops:
                lp[uv].uv = (0.5, 0.5)
    return [link_mesh("Dust_Agave_Leaves", bm, agave_mat)]


def add_cladode_pad(bm, uv, base_pos: Vector, rot_e: Euler, width: float, height: float, thick: float):
    """Organic scalloped flat prickly-pear cladode pad (tapered base, rounded broad top, NOT a sphere!)."""
    rot = rot_e.to_matrix()
    rings = 5
    sides = 10
    ring_v = []
    for ri in range(rings + 1):
        vt = ri / rings
        z = vt * height
        # Classic tear-drop / paddle contour
        prof = math.sin(vt * math.pi * 0.94 + 0.12) * (0.55 + 0.55 * vt)
        rx = width * 0.5 * prof
        ry = thick * 0.5 * math.sin(vt * math.pi * 0.92 + 0.15)
        row = []
        for si in range(sides):
            ang = si / sides * 2 * math.pi
            local = Vector((math.cos(ang) * rx, math.sin(ang) * ry, z))
            # Subtle organic spoon bend
            local.y += 0.018 * (vt ** 2)
            row.append((bm.verts.new(base_pos + rot @ local), 0.5 + math.cos(ang) * 0.45 * prof, vt))
        ring_v.append(row)
    for ri in range(rings):
        for si in range(sides):
            sn = (si + 1) % sides
            f = bm.faces.new((ring_v[ri][si][0], ring_v[ri][sn][0], ring_v[ri + 1][sn][0], ring_v[ri + 1][si][0]))
            f.smooth = True
            for lp, uv_c in zip(f.loops, (ring_v[ri][si][1:], ring_v[ri][sn][1:], ring_v[ri + 1][sn][1:], ring_v[ri + 1][si][1:])):
                lp[uv].uv = uv_c


def build_opuntia(pad_mat, fruit_mat):
    rng = random.Random(404)
    bm_p, bm_f = bmesh.new(), bmesh.new()
    uv_p, uv_f = bm_p.loops.layers.uv.new("UVMap"), bm_f.loops.layers.uv.new("UVMap")

    bases = [
        (Vector((0.0, 0.0, -0.05)), Euler((0.06, -0.14, 0.2)), 0.30, 0.36),
        (Vector((0.18, 0.08, -0.04)), Euler((0.12, 0.32, 1.1)), 0.28, 0.34),
        (Vector((-0.16, -0.08, -0.04)), Euler((-0.10, -0.34, -0.8)), 0.27, 0.33),
    ]
    for bp, re, pw, ph in bases:
        add_cladode_pad(bm_p, uv_p, bp, re, pw, ph, 0.052)
        rot = re.to_matrix()
        # 2 secondary pads fanning off upper rim of each base pad
        for side in (-1, 1):
            local_top = Vector((side * pw * 0.26, 0.0, ph * 0.86))
            sp = bp + rot @ local_top
            sre = Euler((re.x + rng.uniform(-0.18, 0.18), re.y + side * rng.uniform(0.32, 0.56), re.z + side * rng.uniform(0.25, 0.65)))
            add_cladode_pad(bm_p, uv_p, sp, sre, pw * 0.84, ph * 0.84, 0.044)
            srot = sre.to_matrix()
            # Small red-orange prickly-pear tunas crowning upper pads
            if rng.random() < 0.72:
                fp = sp + srot @ Vector((0, 0, ph * 0.86))
                bmesh.ops.create_icosphere(bm_f, subdivisions=1, radius=0.036, matrix=Matrix.Translation(fp) @ Matrix.Diagonal((1.0, 1.0, 1.25, 1.0)))
    for f in bm_f.faces:
        f.smooth = True
        for lp in f.loops:
            lp[uv_f].uv = (0.5, 0.5)
    return [link_mesh("Dust_Opuntia_Pads", bm_p, pad_mat), link_mesh("Dust_Opuntia_Fruit", bm_f, fruit_mat)]


def build_ocotillo(cane_mat, tip_mat):
    rng = random.Random(505)
    bm_c, bm_t = bmesh.new(), bmesh.new()
    uv_c, uv_t = bm_c.loops.layers.uv.new("UVMap"), bm_t.loops.layers.uv.new("UVMap")
    for i in range(12):
        az = (i / 12) * 2 * math.pi + rng.uniform(-0.18, 0.18)
        h = rng.uniform(1.85, 2.75)
        spread = rng.uniform(0.55, 1.05)
        dx, dy = math.cos(az), math.sin(az)
        wob = rng.uniform(-0.09, 0.09)
        pts = [
            Vector((dx * 0.06, dy * 0.06, -0.06)),
            Vector((dx * spread * 0.25 + wob, dy * spread * 0.25, h * 0.34)),
            Vector((dx * spread * 0.58 - wob * 0.6, dy * spread * 0.58, h * 0.68)),
            Vector((dx * spread, dy * spread, h)),
        ]
        add_tube(bm_c, uv_c, pts, 0.022, 0.008, sides=5)
        tip_dir = (pts[-1] - pts[-2]).normalized()
        add_tube(bm_t, uv_t, [pts[-1] - tip_dir * 0.04, pts[-1] + tip_dir * 0.16, pts[-1] + tip_dir * 0.28], 0.026, 0.006, sides=5)
    return [link_mesh("Dust_Ocotillo_Canes", bm_c, cane_mat), link_mesh("Dust_Ocotillo_Tips", bm_t, tip_mat)]


def build_mesquite(bark_mat, leaf_mat):
    rng = random.Random(606)
    bm_s, bm_l = bmesh.new(), bmesh.new()
    uv_s, uv_l = bm_s.loops.layers.uv.new("UVMap"), bm_l.loops.layers.uv.new("UVMap")
    norms = []
    spots = []
    for i in range(4):
        az = (i / 4) * 2 * math.pi + rng.uniform(-0.3, 0.3)
        p0 = Vector((0, 0, -0.06))
        p1 = Vector((math.cos(az) * 0.22, math.sin(az) * 0.22, rng.uniform(0.45, 0.62)))
        p2 = Vector((math.cos(az) * 0.56, math.sin(az) * 0.56, rng.uniform(0.95, 1.25)))
        add_tube(bm_s, uv_s, [p0, p1, p2], 0.048, 0.016, sides=6)
        for j in range(2):
            sa = az + (j - 0.5) * 0.95
            p3 = p2 + Vector((math.cos(sa) * 0.34, math.sin(sa) * 0.34, rng.uniform(0.22, 0.42)))
            add_tube(bm_s, uv_s, [p2, p3], 0.018, 0.007, sides=5)
            for _ in range(3):
                spots.append(p3 + Vector((rng.uniform(-0.18, 0.18), rng.uniform(-0.18, 0.18), rng.uniform(-0.06, 0.12))))
        spots.append(p2 + Vector((0, 0, 0.10)))
    add_foliage_cards(bm_l, uv_l, norms, spots, rng, (0.38, 0.58), (0.34, 0.52))
    return [link_mesh("Dust_Mesquite_Stem", bm_s, bark_mat), link_mesh("Dust_Mesquite_Leaves", bm_l, leaf_mat, norms)]


def build_all():
    bark_mat = make_bark_material()
    creo_leaf_mat = make_creosote_leaf_material()
    opuntia_mat = make_opuntia_material()
    fruit_mat = make_solid_mat("OpuntiaFruitMat", (0.76, 0.24, 0.16), roughness=0.58, double_sided=False)
    agave_mat = make_solid_mat("AgaveLeafMat", (0.34, 0.47, 0.36), roughness=0.76)
    yucca_leaf_mat = make_solid_mat("YuccaLeafMat", (0.42, 0.48, 0.28), roughness=0.78)
    yucca_bloom_mat = make_solid_mat("YuccaBloomMat", (0.92, 0.89, 0.78), roughness=0.70, double_sided=False)
    ocotillo_cane_mat = make_solid_mat("OcotilloCaneMat", (0.38, 0.40, 0.26), roughness=0.88, double_sided=False)
    ocotillo_tip_mat = make_solid_mat("OcotilloTipMat", (0.86, 0.26, 0.15), roughness=0.66, double_sided=False)

    groups = [
        build_creosote(bark_mat, creo_leaf_mat),
        build_yucca(bark_mat, yucca_leaf_mat, yucca_bloom_mat),
        build_agave(agave_mat),
        build_opuntia(opuntia_mat, fruit_mat),
        build_ocotillo(ocotillo_cane_mat, ocotillo_tip_mat),
        build_mesquite(bark_mat, creo_leaf_mat),
    ]
    all_objs = [o for g in groups for o in g]

    bpy.context.view_layer.update()
    total_tris = 0
    for o in all_objs:
        deps = bpy.context.evaluated_depsgraph_get()
        em = o.evaluated_get(deps).to_mesh()
        em.calc_loop_triangles()
        total_tris += len(em.loop_triangles)
        print(f"Mesh {o.name}: {len(em.loop_triangles)} tris")
        o.evaluated_get(deps).to_mesh_clear()
    print(f"TOTAL DUSTUPS FLORA TRIS: {total_tris}")

    os.makedirs(os.path.dirname(OUT_GLB), exist_ok=True)
    bpy.ops.object.select_all(action="DESELECT")
    for o in all_objs:
        o.select_set(True)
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

    # Side-by-side lineup preview (offset ONLY after export!)
    xs = [-4.6, -2.7, -1.0, 0.7, 2.5, 4.5]
    for g, x_off in zip(groups, xs):
        for o in g:
            o.location.x = x_off

    scene = bpy.context.scene
    engines = [item.identifier for item in bpy.types.RenderSettings.bl_rna.properties["engine"].enum_items]
    scene.render.engine = "BLENDER_EEVEE_NEXT" if "BLENDER_EEVEE_NEXT" in engines else ("BLENDER_EEVEE" if "BLENDER_EEVEE" in engines else "CYCLES")
    scene.render.resolution_x = 1320
    scene.render.resolution_y = 480
    scene.render.image_settings.file_format = "PNG"
    scene.render.filepath = PREVIEW_PNG

    world = bpy.data.worlds.new("DustFloraWorld")
    scene.world = world
    world.use_nodes = True
    bg = world.node_tree.nodes.get("Background")
    if bg:
        bg.inputs["Color"].default_value = (0.64, 0.76, 0.90, 1.0)
        bg.inputs["Strength"].default_value = 1.05

    bpy.ops.mesh.primitive_plane_add(size=24.0, location=(0, 0, 0))
    ground = bpy.context.active_object
    ground.data.materials.append(make_solid_mat("PreviewDesert", (0.66, 0.50, 0.34), roughness=0.96, double_sided=False))

    sun = bpy.data.lights.new("Sun", type="SUN")
    sun.energy = 4.4
    sun.color = (1.0, 0.93, 0.80)
    so = bpy.data.objects.new("Sun", sun)
    so.rotation_euler = (math.radians(46), math.radians(-16), math.radians(28))
    scene.collection.objects.link(so)

    cam = bpy.data.cameras.new("Cam")
    cam.lens = 32
    co = bpy.data.objects.new("Cam", cam)
    co.location = (0.0, -9.8, 2.25)
    co.rotation_euler = (Vector((0.0, 0.0, 0.95)) - co.location).to_track_quat("-Z", "Y").to_euler()
    scene.collection.objects.link(co)
    scene.camera = co

    os.makedirs(os.path.dirname(PREVIEW_PNG), exist_ok=True)
    bpy.ops.render.render(write_still=True)
    print(f"RENDERED PREVIEW: {PREVIEW_PNG}")


if __name__ == "__main__":
    clear_scene()
    build_all()
