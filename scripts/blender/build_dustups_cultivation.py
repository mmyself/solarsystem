"""Build 3 authentic desert restoration / cultivation assets for DUSTUPS Ranch in Blender:
  1. Melon_Patch          (~1.6m x 1.3m sprawling lobed dark-green watermelon vines,
                           runner stems, small golden blossoms & 3 striped watermelons)
  2. Swale_GreenGrass     (~0.75m dia, 0.35-0.55m tall lush green-to-olive restoration bunchgrass)
  3. Young_Sapling_Mulch  (~0.85m dia straw/woodchip mulch ring, damp dark watering basin,
                           branching ~0.75m tall young restoration sapling)

Exports centered meshes (origin at ground Z=0, Y-up in glTF) to:
  /Users/jan/solarsystem/public/models/dustups_cultivation.glb

Usage:
  /opt/homebrew/bin/blender --background --python scripts/blender/build_dustups_cultivation.py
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

OUT_GLB = "/Users/jan/solarsystem/public/models/dustups_cultivation.glb"
SCRATCH_DIR = "/Users/jan/.gemini/antigravity/brain/545ace0c-92da-46e0-8351-06972056279a/scratch"
PREVIEW_PNG = os.path.join(SCRATCH_DIR, "dustups_cultivation_preview.png")
TEX_DIR = os.path.join(SCRATCH_DIR, "dustups_cultivation_tex")


def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def write_png_rgba(path: str, rgba: np.ndarray) -> None:
    arr = np.flipud(np.clip(rgba * 255.0 + 0.5, 0, 255).astype(np.uint8))
    h, w, _ = arr.shape
    raw = b"".join(b"\x00" + arr[y].tobytes() for y in range(h))

    def chunk(tag: bytes, data: bytes) -> bytes:
        crc = zlib.crc32(tag + data) & 0xFFFFFFFF
        return struct.pack(">I", len(data)) + tag + data + struct.pack(">I", crc)

    ihdr = struct.pack(">IIBBBBB", w, h, 8, 6, 0, 0, 0)
    png = b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", ihdr) + chunk(b"IDAT", zlib.compress(raw, 6)) + chunk(b"IEND", b"")
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "wb") as f:
        f.write(png)


def make_image(name: str, rgba: np.ndarray, colorspace="sRGB"):
    path = os.path.join(TEX_DIR, f"{name}.png")
    write_png_rgba(path, rgba)
    img = bpy.data.images.load(path, check_existing=False)
    img.name = name
    img.colorspace_settings.name = colorspace
    img.pack()
    return img


def make_tex_mat(name: str, img, roughness=0.55, double_sided=False):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    mat.use_backface_culling = not double_sided
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Specular IOR Level"].default_value = 0.35
    tex = nt.nodes.new("ShaderNodeTexImage")
    tex.image = img
    nt.links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
    return mat


def make_solid_mat(name: str, color, roughness=0.68, double_sided=True):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    mat.use_backface_culling = not double_sided
    nt = mat.node_tree
    bsdf = nt.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = (color[0], color[1], color[2], 1.0)
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Specular IOR Level"].default_value = 0.25
    return mat


def make_watermelon_texture():
    """256x128 dark-green & pale-chartreuse wavy striped watermelon rind texture."""
    w, h = 256, 128
    u = np.linspace(0.0, 1.0, w, endpoint=False)[None, :]
    v = np.linspace(0.0, 1.0, h)[:, None]
    # Wavy longitudinal stripes around circumference (10 stripes)
    wave = (
        np.sin(v * math.pi * 6.0 + u * math.pi * 4.0) * 0.14
        + np.sin(v * math.pi * 14.0 - u * math.pi * 10.0) * 0.06
        + np.cos(u * math.pi * 24.0 + v * math.pi * 10.0) * 0.04
    )
    stripe = 0.5 + 0.5 * np.sin((u * 10.0 + wave) * math.pi * 2.0)
    stripe = np.clip((stripe - 0.32) / 0.36, 0.0, 1.0)
    # Subtle mottled noise
    rng = np.random.default_rng(77)
    noise = rng.normal(0.0, 0.035, (h, w))
    # Pale ground spot slightly toward one end (v ~ 0.1)
    dark = np.array([0.055, 0.175, 0.048])
    light = np.array([0.34, 0.49, 0.18])
    col = dark[None, None, :] * (1.0 - stripe[..., None]) + light[None, None, :] * stripe[..., None]
    # Darken ends slightly near stem/blossom scars
    pole_shade = 0.72 + 0.28 * np.sin(v * math.pi) ** 0.45
    col = np.clip(col * pole_shade[..., None] + noise[..., None], 0.0, 1.0)
    rgba = np.ones((h, w, 4), dtype=np.float32)
    rgba[..., :3] = col
    return make_image("Watermelon_Rind", rgba, "sRGB")


def make_mulch_texture():
    """256x256 radial straw/woodchip mulch ring with damp dark earth center basin."""
    s = 256
    yy, xx = np.mgrid[0:s, 0:s].astype(np.float32)
    nx = (xx / (s - 1)) * 2.0 - 1.0
    ny = (yy / (s - 1)) * 2.0 - 1.0
    r = np.sqrt(nx * nx + ny * ny)
    ang = np.arctan2(ny, nx)

    rng = np.random.default_rng(308)
    grain = rng.normal(0.0, 0.055, (s, s))
    chips = (
        0.5
        + 0.25 * np.sin(nx * 28.0 + ny * 17.0)
        + 0.25 * np.cos(nx * 41.0 - ny * 33.0 + ang * 3.0)
    )
    # Damp dark soil basin inside r < 0.34
    damp = np.array([0.16, 0.11, 0.075])
    # Pale golden-tan woodchip/straw mulch between r = 0.30..0.90
    straw_a = np.array([0.58, 0.45, 0.26])
    straw_b = np.array([0.42, 0.31, 0.17])
    mulch_col = straw_a[None, None, :] * chips[..., None] + straw_b[None, None, :] * (1.0 - chips[..., None])
    # Blend toward dry desert outer rim
    rim_col = np.array([0.52, 0.40, 0.28])

    t_mulch = np.clip((r - 0.24) / 0.16, 0.0, 1.0)
    t_rim = np.clip((r - 0.78) / 0.22, 0.0, 1.0)
    col = damp[None, None, :] * (1.0 - t_mulch[..., None]) + mulch_col * t_mulch[..., None]
    col = col * (1.0 - t_rim[..., None]) + rim_col[None, None, :] * t_rim[..., None]
    col = np.clip(col + grain[..., None], 0.0, 1.0)

    rgba = np.ones((s, s, 4), dtype=np.float32)
    rgba[..., :3] = col
    return make_image("Mulch_Basin", rgba, "sRGB")


def make_grass_texture():
    """128x256 vertical gradient lush green-to-olive-to-golden tip grass blade texture."""
    w, h = 64, 128
    u = np.linspace(0.0, 1.0, w)[None, :]
    v = np.linspace(0.0, 1.0, h)[:, None]  # 0=base, 1=tip
    base_col = np.array([0.09, 0.18, 0.055])
    mid_col = np.array([0.16, 0.36, 0.095])
    tip_col = np.array([0.44, 0.48, 0.16])
    t1 = np.clip(v / 0.55, 0.0, 1.0)
    t2 = np.clip((v - 0.55) / 0.45, 0.0, 1.0)
    col = base_col * (1.0 - t1[..., None]) + mid_col * t1[..., None]
    col = col * (1.0 - t2[..., None]) + tip_col * t2[..., None]
    # Subtle lengthwise vein shading
    vein = 0.90 + 0.10 * np.cos((u - 0.5) * math.pi * 6.0)
    col = np.clip(col * vein[..., None], 0.0, 1.0)
    rgba = np.ones((h, w, 4), dtype=np.float32)
    rgba[..., :3] = col
    return make_image("Swale_Grass_Blade", rgba, "sRGB")


def finalize_obj(name: str, bm: bmesh.types.BMesh, mat, smooth=True):
    mesh = bpy.data.meshes.new(name)
    bm.normal_update()
    bm.to_mesh(mesh)
    bm.free()
    if smooth:
        for p in mesh.polygons:
            p.use_smooth = True
    obj = bpy.data.objects.new(name, mesh)
    obj.data.materials.append(mat)
    bpy.context.scene.collection.objects.link(obj)
    return obj


def add_lobed_melon_leaf(bm, uv_layer, center: Vector, yaw: float, scale: float, tilt: float):
    """Low-poly 3-lobed cupped watermelon leaf hugging the desert soil (~8 tris)."""
    rot = Euler((tilt, 0.0, yaw), "XYZ").to_matrix()
    # Base petiole + 7 perimeter points forming a classic 3-lobed cucurbit leaf
    pts_2d = [
        (0.0, -0.02, 0.015),
        (-0.32, 0.14, 0.028),
        (-0.46, 0.42, 0.012),
        (-0.22, 0.52, 0.024),
        (0.0, 0.88, -0.010),
        (0.22, 0.52, 0.024),
        (0.46, 0.42, 0.012),
        (0.32, 0.14, 0.028),
    ]
    hub = bm.verts.new(center + rot @ Vector((0.0, 0.34 * scale, -0.006 * scale)))
    ring = [bm.verts.new(center + rot @ (Vector(p) * scale)) for p in pts_2d]
    for i in range(len(ring)):
        v1 = ring[i]
        v2 = ring[(i + 1) % len(ring)]
        f = bm.faces.new((hub, v1, v2))
        f.loops[0][uv_layer].uv = (0.5, 0.45)
        f.loops[1][uv_layer].uv = (0.5 + pts_2d[i][0], 0.1 + pts_2d[i][1])
        f.loops[2][uv_layer].uv = (0.5 + pts_2d[(i + 1) % len(ring)][0], 0.1 + pts_2d[(i + 1) % len(ring)][1])


def add_runner_stem(bm, pts, r=0.012):
    """Simple triangular-prism vine stem tracing a runner curve."""
    rings = []
    for i, p in enumerate(pts):
        if i == 0:
            t = (pts[1] - p).normalized()
        elif i == len(pts) - 1:
            t = (p - pts[i - 1]).normalized()
        else:
            t = (pts[i + 1] - pts[i - 1]).normalized()
        up = Vector((0, 0, 1))
        side = t.cross(up)
        if side.length < 1e-4:
            side = Vector((1, 0, 0))
        side.normalize()
        up2 = side.cross(t).normalized()
        ring = []
        for k in range(3):
            a = k * (2.0 * math.pi / 3.0)
            rad = r * (1.0 - 0.35 * (i / max(1, len(pts) - 1)))
            ring.append(bm.verts.new(p + (side * math.cos(a) + up2 * math.sin(a)) * rad))
        rings.append(ring)
    for i in range(len(rings) - 1):
        for k in range(3):
            k2 = (k + 1) % 3
            bm.faces.new((rings[i][k], rings[i][k2], rings[i + 1][k2], rings[i + 1][k]))


def add_watermelon_ellipsoid(bm, uv_layer, center: Vector, rx: float, ry: float, rz: float, yaw: float, roll: float):
    """Compact UV-mapped watermelon ellipsoid (10 seg x 6 rings = ~100 tris)."""
    segs, rings = 10, 6
    rot = Euler((roll, 0.0, yaw), "XYZ").to_matrix()
    grid = []
    for ir in range(rings + 1):
        v = ir / rings
        phi = v * math.pi
        sp, cp = math.sin(phi), math.cos(phi)
        row = []
        for iseg in range(segs + 1):
            u = iseg / segs
            th = u * 2.0 * math.pi
            local = Vector((sp * math.cos(th) * rx, cp * ry, sp * math.sin(th) * rz))
            row.append((bm.verts.new(center + rot @ local), u, v))
        grid.append(row)
    for ir in range(rings):
        for iseg in range(segs):
            a, ua, va = grid[ir][iseg]
            b, ub, vb = grid[ir][iseg + 1]
            c, uc, vc = grid[ir + 1][iseg + 1]
            d, ud, vd = grid[ir + 1][iseg]
            try:
                f = bm.faces.new((a, b, c, d))
                f.loops[0][uv_layer].uv = (ua, va)
                f.loops[1][uv_layer].uv = (ub, vb)
                f.loops[2][uv_layer].uv = (uc, vc)
                f.loops[3][uv_layer].uv = (ud, vd)
            except ValueError:
                pass


def build_melon_patch(melon_img):
    """Build Melon_Patch (~1.6m x 1.3m) split by material: foliage, fruit, blossom."""
    rng = random.Random(101)
    leaf_mat = make_solid_mat("MelonLeafMat", (0.08, 0.25, 0.055), roughness=0.62, double_sided=True)
    stem_mat = make_solid_mat("MelonStemMat", (0.14, 0.27, 0.075), roughness=0.78, double_sided=False)
    blossom_mat = make_solid_mat("MelonBlossomMat", (0.94, 0.72, 0.09), roughness=0.48, double_sided=True)
    rind_mat = make_tex_mat("WatermelonRindMat", melon_img, roughness=0.38, double_sided=False)

    bm_leaf = bmesh.new()
    uv_leaf = bm_leaf.loops.layers.uv.new("UVMap")
    bm_stem = bmesh.new()
    bm_blossom = bmesh.new()
    bm_fruit = bmesh.new()
    uv_fruit = bm_fruit.loops.layers.uv.new("UVMap")

    # 5 radiating vine runners across ~1.6m x 1.3m footprint
    runner_angles = [0.05, 1.15, 2.35, 3.65, 4.95]
    for idx, base_ang in enumerate(runner_angles):
        length = 0.62 + rng.uniform(0.08, 0.24)
        pts = []
        steps = 5
        for s in range(steps):
            t = s / (steps - 1)
            ang = base_ang + math.sin(t * math.pi * 1.4 + idx) * 0.28
            rr = t * length
            ex = math.cos(ang) * rr * 1.08
            ey = math.sin(ang) * rr * 0.88
            ez = 0.025 + math.sin(t * math.pi) * 0.025
            pts.append(Vector((ex, ey, ez)))
        add_runner_stem(bm_stem, pts, r=0.013)

        # Leaves along each runner (24 total across patch)
        for li in range(4):
            t = 0.22 + li * 0.22
            pi = min(steps - 2, int(t * (steps - 1)))
            frac = t * (steps - 1) - pi
            pos = pts[pi].lerp(pts[pi + 1], frac)
            side = -1.0 if (li + idx) % 2 == 0 else 1.0
            off_ang = base_ang + side * (0.95 + rng.uniform(-0.25, 0.25))
            lpos = pos + Vector((math.cos(off_ang) * 0.045, math.sin(off_ang) * 0.045, rng.uniform(0.015, 0.055)))
            add_lobed_melon_leaf(
                bm_leaf,
                uv_leaf,
                lpos,
                yaw=off_ang - math.pi * 0.5,
                scale=rng.uniform(0.26, 0.38),
                tilt=rng.uniform(-0.08, 0.20),
            )

        # 1 small golden-yellow blossom per runner on selected tips
        if idx in (0, 2, 4):
            bpos = pts[-1] + Vector((rng.uniform(-0.04, 0.04), rng.uniform(-0.04, 0.04), 0.055))
            for pk in range(5):
                pa = pk * (2.0 * math.pi / 5.0)
                p1 = bm_blossom.verts.new(bpos)
                p2 = bm_blossom.verts.new(bpos + Vector((math.cos(pa - 0.32) * 0.048, math.sin(pa - 0.32) * 0.048, 0.022)))
                p3 = bm_blossom.verts.new(bpos + Vector((math.cos(pa + 0.32) * 0.048, math.sin(pa + 0.32) * 0.048, 0.022)))
                bm_blossom.faces.new((p1, p2, p3))

    # Extra central crown leaves for lush cover
    for ci in range(4):
        ca = ci * (math.pi * 0.5) + rng.uniform(-0.25, 0.25)
        lpos = Vector((math.cos(ca) * 0.08, math.sin(ca) * 0.07, rng.uniform(0.06, 0.12)))
        add_lobed_melon_leaf(bm_leaf, uv_leaf, lpos, yaw=ca - math.pi * 0.5, scale=0.34, tilt=0.16)

    # 3 realistic dark-green striped watermelons resting firmly on soil among leaves
    melons = [
        (Vector((-0.24, -0.14, 0.118)), 0.145, 0.215, 0.135, 0.45, 0.05),
        (Vector((0.28, 0.06, 0.108)), 0.135, 0.185, 0.125, -0.68, -0.04),
        (Vector((0.02, 0.30, 0.092)), 0.115, 0.135, 0.105, 1.12, 0.06),
    ]
    for mpos, rx, ry, rz, myaw, mroll in melons:
        add_watermelon_ellipsoid(bm_fruit, uv_fruit, mpos, rx, ry, rz, myaw, mroll)

    objs = [
        finalize_obj("Melon_Patch_Leaves", bm_leaf, leaf_mat, smooth=True),
        finalize_obj("Melon_Patch_Stems", bm_stem, stem_mat, smooth=True),
        finalize_obj("Melon_Patch_Blossoms", bm_blossom, blossom_mat, smooth=False),
        finalize_obj("Melon_Patch_Fruit", bm_fruit, rind_mat, smooth=True),
    ]
    return objs


def build_swale_grass(grass_img):
    """Build Swale_GreenGrass (~0.75m dia, 0.35-0.55m tall arching bunchgrass tuft)."""
    rng = random.Random(202)
    mat = make_tex_mat("SwaleGrassMat", grass_img, roughness=0.66, double_sided=True)
    bm = bmesh.new()
    uv_layer = bm.loops.layers.uv.new("UVMap")

    blade_count = 24
    for i in range(blade_count):
        ang = (i / blade_count) * math.pi * 2.0 + rng.uniform(-0.18, 0.18)
        base_r = rng.uniform(0.03, 0.18)
        bx, by = math.cos(ang) * base_r, math.sin(ang) * base_r
        height = rng.uniform(0.32, 0.56)
        lean = rng.uniform(0.18, 0.38)
        width = rng.uniform(0.032, 0.052)
        side = Vector((-math.sin(ang), math.cos(ang), 0.0))
        out_dir = Vector((math.cos(ang), math.sin(ang), 0.0))

        # 3 segments along arching blade (base -> mid -> upper -> tip)
        p0 = Vector((bx, by, 0.0))
        p1 = p0 + out_dir * (lean * 0.25) + Vector((0.0, 0.0, height * 0.42))
        p2 = p0 + out_dir * (lean * 0.68) + Vector((0.0, 0.0, height * 0.82))
        p3 = p0 + out_dir * lean + Vector((0.0, 0.0, height))

        v0l = bm.verts.new(p0 - side * (width * 0.5))
        v0r = bm.verts.new(p0 + side * (width * 0.5))
        v1l = bm.verts.new(p1 - side * (width * 0.44))
        v1r = bm.verts.new(p1 + side * (width * 0.44))
        v2l = bm.verts.new(p2 - side * (width * 0.28))
        v2r = bm.verts.new(p2 + side * (width * 0.28))
        v3 = bm.verts.new(p3)

        f1 = bm.faces.new((v0l, v0r, v1r, v1l))
        for loop, uv in zip(f1.loops, [(0.0, 0.0), (1.0, 0.0), (1.0, 0.42), (0.0, 0.42)]):
            loop[uv_layer].uv = uv
        f2 = bm.faces.new((v1l, v1r, v2r, v2l))
        for loop, uv in zip(f2.loops, [(0.0, 0.42), (1.0, 0.42), (1.0, 0.82), (0.0, 0.82)]):
            loop[uv_layer].uv = uv
        f3 = bm.faces.new((v2l, v2r, v3))
        for loop, uv in zip(f3.loops, [(0.0, 0.82), (1.0, 0.82), (0.5, 1.0)]):
            loop[uv_layer].uv = uv

    return [finalize_obj("Swale_GreenGrass", bm, mat, smooth=True)]


def build_young_sapling_mulch(mulch_img):
    """Build Young_Sapling_Mulch (~0.85m mulch ring + damp earth basin + ~0.75m sapling)."""
    rng = random.Random(303)
    mulch_mat = make_tex_mat("MulchBasinMat", mulch_img, roughness=0.92, double_sided=False)
    bark_mat = make_solid_mat("SaplingBarkMat", (0.28, 0.20, 0.12), roughness=0.88, double_sided=False)
    leaf_mat = make_solid_mat("SaplingLeafMat", (0.14, 0.36, 0.095), roughness=0.58, double_sided=True)

    # 1. Shallow watering basin + pale woodchip/straw mulch ring (~0.85m diameter)
    bm_ring = bmesh.new()
    uv_ring = bm_ring.loops.layers.uv.new("UVMap")
    segs = 14
    center = bm_ring.verts.new(Vector((0.0, 0.0, 0.008)))
    inner = []
    crest = []
    outer = []
    for i in range(segs):
        a = (i / segs) * math.pi * 2.0
        jitter = rng.uniform(0.95, 1.05)
        ca, sa = math.cos(a), math.sin(a)
        inner.append((bm_ring.verts.new(Vector((ca * 0.17 * jitter, sa * 0.17 * jitter, 0.015))), 0.5 + ca * 0.18, 0.5 + sa * 0.18))
        crest.append((bm_ring.verts.new(Vector((ca * 0.32 * jitter, sa * 0.32 * jitter, 0.085))), 0.5 + ca * 0.35, 0.5 + sa * 0.35))
        outer.append((bm_ring.verts.new(Vector((ca * 0.44 * jitter, sa * 0.44 * jitter, 0.004))), 0.5 + ca * 0.49, 0.5 + sa * 0.49))
    for i in range(segs):
        j = (i + 1) % segs
        f0 = bm_ring.faces.new((center, inner[i][0], inner[j][0]))
        f0.loops[0][uv_ring].uv = (0.5, 0.5)
        f0.loops[1][uv_ring].uv = (inner[i][1], inner[i][2])
        f0.loops[2][uv_ring].uv = (inner[j][1], inner[j][2])
        f1 = bm_ring.faces.new((inner[i][0], crest[i][0], crest[j][0], inner[j][0]))
        for lp, uv in zip(f1.loops, [(inner[i][1], inner[i][2]), (crest[i][1], crest[i][2]), (crest[j][1], crest[j][2]), (inner[j][1], inner[j][2])]):
            lp[uv_ring].uv = uv
        f2 = bm_ring.faces.new((crest[i][0], outer[i][0], outer[j][0], crest[j][0]))
        for lp, uv in zip(f2.loops, [(crest[i][1], crest[i][2]), (outer[i][1], outer[i][2]), (outer[j][1], outer[j][2]), (crest[j][1], crest[j][2])]):
            lp[uv_ring].uv = uv

    # 2. Young branching sapling stem (~0.75m tall)
    bm_stem = bmesh.new()
    trunk_pts = [
        Vector((0.0, 0.0, 0.0)),
        Vector((0.015, -0.01, 0.24)),
        Vector((-0.01, 0.02, 0.50)),
        Vector((0.01, 0.005, 0.74)),
    ]
    add_runner_stem(bm_stem, trunk_pts, r=0.020)

    branch_tips = []
    for bi in range(5):
        ang = bi * (2.0 * math.pi / 5.0) + rng.uniform(-0.22, 0.22)
        z0 = 0.26 + bi * 0.085
        start = Vector((0.0, 0.0, z0))
        length = rng.uniform(0.20, 0.30)
        mid = start + Vector((math.cos(ang) * length * 0.55, math.sin(ang) * length * 0.55, length * 0.42))
        tip = start + Vector((math.cos(ang) * length, math.sin(ang) * length, length * 0.85))
        add_runner_stem(bm_stem, [start, mid, tip], r=0.011)
        branch_tips.append((mid, ang))
        branch_tips.append((tip, ang))
    branch_tips.append((trunk_pts[-1], 0.0))

    # 3. Clusters of vibrant green young leaves at branch mids & tips
    bm_leaf = bmesh.new()
    for pos, base_ang in branch_tips:
        for li in range(3):
            la = base_ang + (li - 1) * 1.15 + rng.uniform(-0.25, 0.25)
            lscale = rng.uniform(0.08, 0.13)
            tilt = rng.uniform(-0.18, 0.38)
            rot = Euler((tilt, 0.0, la), "XYZ").to_matrix()
            p0 = bm_leaf.verts.new(pos)
            p1 = bm_leaf.verts.new(pos + rot @ Vector((-0.45 * lscale, 0.45 * lscale, 0.08 * lscale)))
            p2 = bm_leaf.verts.new(pos + rot @ Vector((0.0, 1.05 * lscale, -0.05 * lscale)))
            p3 = bm_leaf.verts.new(pos + rot @ Vector((0.45 * lscale, 0.45 * lscale, 0.08 * lscale)))
            bm_leaf.faces.new((p0, p1, p2, p3))

    return [
        finalize_obj("Young_Sapling_Mulch_Basin", bm_ring, mulch_mat, smooth=True),
        finalize_obj("Young_Sapling_Mulch_Stem", bm_stem, bark_mat, smooth=True),
        finalize_obj("Young_Sapling_Mulch_Leaves", bm_leaf, leaf_mat, smooth=True),
    ]


def build_all():
    os.makedirs(TEX_DIR, exist_ok=True)
    melon_img = make_watermelon_texture()
    mulch_img = make_mulch_texture()
    grass_img = make_grass_texture()

    groups = [
        build_melon_patch(melon_img),
        build_swale_grass(grass_img),
        build_young_sapling_mulch(mulch_img),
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
    print(f"TOTAL DUSTUPS CULTIVATION TRIS: {total_tris}")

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
        export_yup=True,
    )
    print(f"EXPORTED GLB: {OUT_GLB} ({os.path.getsize(OUT_GLB)} bytes)")

    # Side-by-side preview lineup (offset AFTER export!)
    for o in groups[0]:
        o.location.x = -1.45
    for o in groups[1]:
        o.location.x = 0.25
    for o in groups[2]:
        o.location.x = 1.50

    scene = bpy.context.scene
    engines = [item.identifier for item in bpy.types.RenderSettings.bl_rna.properties["engine"].enum_items]
    scene.render.engine = (
        "BLENDER_EEVEE_NEXT" if "BLENDER_EEVEE_NEXT" in engines else ("BLENDER_EEVEE" if "BLENDER_EEVEE" in engines else "CYCLES")
    )
    scene.render.resolution_x = 1280
    scene.render.resolution_y = 540
    scene.render.image_settings.file_format = "PNG"
    scene.render.filepath = PREVIEW_PNG

    world = bpy.data.worlds.new("DustCultWorld")
    scene.world = world
    world.use_nodes = True
    bg = world.node_tree.nodes.get("Background")
    if bg:
        bg.inputs["Color"].default_value = (0.64, 0.76, 0.90, 1.0)
        bg.inputs["Strength"].default_value = 1.05

    bpy.ops.mesh.primitive_plane_add(size=14.0, location=(0, 0, 0))
    ground = bpy.context.active_object
    ground.data.materials.append(make_solid_mat("PreviewDesert", (0.64, 0.49, 0.34), roughness=0.96, double_sided=False))

    sun = bpy.data.lights.new("Sun", type="SUN")
    sun.energy = 4.6
    sun.color = (1.0, 0.94, 0.82)
    so = bpy.data.objects.new("Sun", sun)
    so.rotation_euler = (math.radians(44), math.radians(-18), math.radians(24))
    scene.collection.objects.link(so)

    cam = bpy.data.cameras.new("Cam")
    cam.lens = 38
    co = bpy.data.objects.new("Cam", cam)
    co.location = (0.05, -4.1, 1.85)
    co.rotation_euler = (Vector((0.05, 0.0, 0.22)) - co.location).to_track_quat("-Z", "Y").to_euler()
    scene.collection.objects.link(co)
    scene.camera = co

    os.makedirs(os.path.dirname(PREVIEW_PNG), exist_ok=True)
    bpy.ops.render.render(write_still=True)
    print(f"RENDERED PREVIEW: {PREVIEW_PNG}")


if __name__ == "__main__":
    clear_scene()
    build_all()
