"""Build photo-accurate historic Leuchtturm Falshöft (1909 cast-iron tower, 25 m) in Blender 5.3.1:
  - Matches exact dimensions of createApproachFalshoftLighthouseGroup():
      * Plinth base: Z = 0.00 m (glTF Y = 0.00 m)
      * Brick plinth: Z = 0.00 .. 1.50 m + granite water table + arched wooden door + stone steps
      * Tapered cast-iron plate shaft: Z = 1.66 .. 17.30 m (white / red / white bands) with horizontal bolted flanges, vertical riveted seams, recessed brass-trimmed portholes
      * Lower gallery deck: Z = 17.30 .. 17.72 m with 16 curved cast-iron console brackets & red balustrade railing
      * Watchroom drum: Z = 17.72 .. 20.30 m with external steel ladder to upper gallery
      * Upper lantern gallery: Z = 20.16 .. 20.48 m with cross-braced red railing
      * Lantern house & Fresnel optic: centered at Z = 21.42 m (exact match to LANTERN_Y = 21.42!)
      * Ribbed conical roof cupola, eave guard rail, ventilator ball finial, wind vane & lightning spire (to ~25.3 m)

Output: /Users/jan/solarsystem/public/models/falshoft_lighthouse.glb
Preview: /Users/jan/.gemini/antigravity/brain/545ace0c-92da-46e0-8351-06972056279a/scratch/falshoft_preview.png
"""

import math
import os
import struct
import zlib

import bmesh
import bpy
import numpy as np
from mathutils import Vector

OUT_GLB = "/Users/jan/solarsystem/public/models/falshoft_lighthouse.glb"
SCRATCH_DIR = "/Users/jan/.gemini/antigravity/brain/545ace0c-92da-46e0-8351-06972056279a/scratch"
PREVIEW_PNG = os.path.join(SCRATCH_DIR, "falshoft_preview.png")
TEX_DIR = os.path.join(SCRATCH_DIR, "falshoft_tex")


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


def make_image(name: str, rgba: np.ndarray, colorspace: str = "sRGB") -> bpy.types.Image:
    p = os.path.join(TEX_DIR, f"{name}.png")
    write_png_rgba(p, rgba)
    img = bpy.data.images.load(p, check_existing=False)
    img.name = name
    img.colorspace_settings.name = colorspace
    img.pack()
    return img


def height_to_normal(height: np.ndarray, strength: float = 2.0) -> np.ndarray:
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


def make_brick_textures():
    sz = 256
    rows = 12
    cols = 6
    bh = sz // rows
    bw = sz // cols
    rng = np.random.default_rng(1909)
    col = np.zeros((sz, sz, 4), dtype=np.float32)
    col[..., :3] = np.array([0.62, 0.58, 0.54])  # mortar
    col[..., 3] = 1.0
    hmap = np.full((sz, sz), 0.15, dtype=np.float32)
    for r in range(rows):
        y0 = r * bh + 2
        y1 = min(sz, (r + 1) * bh - 2)
        off = (bw // 2) if (r % 2 == 1) else 0
        for c in range(-1, cols + 1):
            x0 = c * bw + off + 2
            x1 = x0 + bw - 4
            shade = rng.uniform(0.76, 1.15)
            warm = rng.uniform(-0.04, 0.05)
            brick_rgb = np.clip(np.array([0.52 * shade + warm, 0.21 * shade, 0.15 * shade]), 0.05, 0.95)
            xs = np.arange(max(0, x0), min(sz, x1))
            if xs.size > 0 and y1 > y0:
                col[y0:y1, xs, :3] = brick_rgb
                noise = rng.uniform(-0.03, 0.03, (y1 - y0, xs.size, 1))
                col[y0:y1, xs, :3] = np.clip(col[y0:y1, xs, :3] + noise, 0.05, 0.95)
                hmap[y0:y1, xs] = 0.80 + rng.uniform(-0.08, 0.08, (y1 - y0, xs.size))
    return make_image("lh_brick_albedo", col, "sRGB"), make_image("lh_brick_normal", height_to_normal(hmap, 3.8), "Non-Color")


def make_riveted_iron_normal():
    sz = 256
    hmap = np.full((sz, sz), 0.5, dtype=np.float32)
    yy, xx = np.mgrid[0:sz, 0:sz]
    # Vertical and horizontal plate seams
    seam = ((xx % 64) < 3) | ((yy % 64) < 3)
    hmap = np.where(seam, 0.22, hmap)
    # Rivet rows along seams
    for sx in range(0, sz, 64):
        for ry in range(8, sz, 16):
            for ox in (-7, 7):
                cx = (sx + ox) % sz
                dist = np.sqrt(((xx - cx + sz / 2) % sz - sz / 2) ** 2 + ((yy - ry + sz / 2) % sz - sz / 2) ** 2)
                hmap = np.maximum(hmap, 0.5 + 0.42 * np.clip(1.0 - dist / 3.2, 0.0, 1.0))
    for sy in range(0, sz, 64):
        for rx in range(8, sz, 16):
            for oy in (-7, 7):
                cy = (sy + oy) % sz
                dist = np.sqrt(((xx - rx + sz / 2) % sz - sz / 2) ** 2 + ((yy - cy + sz / 2) % sz - sz / 2) ** 2)
                hmap = np.maximum(hmap, 0.5 + 0.42 * np.clip(1.0 - dist / 3.2, 0.0, 1.0))
    # Subtle coastal paint orange-peel grain
    rng = np.random.default_rng(1910)
    hmap += rng.uniform(-0.025, 0.025, (sz, sz))
    return make_image("lh_iron_normal", height_to_normal(np.clip(hmap, 0, 1), 2.4), "Non-Color")


def make_pbr_mat(name, base_color, metallic=0.0, roughness=0.5, albedo_img=None, normal_img=None, normal_str=0.8, alpha=1.0):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = nt.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = (*base_color, 1.0)
    bsdf.inputs["Metallic"].default_value = metallic
    bsdf.inputs["Roughness"].default_value = roughness
    if alpha < 1.0:
        bsdf.inputs["Alpha"].default_value = alpha
        mat.blend_method = "BLEND" if hasattr(mat, "blend_method") else "HASHED"
    if albedo_img is not None:
        tex = nt.nodes.new("ShaderNodeTexImage")
        tex.image = albedo_img
        nt.links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])
    if normal_img is not None:
        ntex = nt.nodes.new("ShaderNodeTexImage")
        ntex.image = normal_img
        nmap = nt.nodes.new("ShaderNodeNormalMap")
        nmap.inputs["Strength"].default_value = normal_str
        nt.links.new(ntex.outputs["Color"], nmap.inputs["Color"])
        nt.links.new(nmap.outputs["Normal"], bsdf.inputs["Normal"])
    return mat


def cyl_uv(obj, u_tiles=4.0, v_scale=0.35):
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    uv_layer = bm.loops.layers.uv.verify()
    for f in bm.faces:
        for loop in f.loops:
            co = loop.vert.co
            ang = math.atan2(co.y, co.x) / math.tau + 0.5
            loop[uv_layer].uv = (ang * u_tiles, co.z * v_scale)
    bm.to_mesh(obj.data)
    bm.free()


def add_cyl(name, r1, r2, depth, verts, z_mid, mat, smooth=True, cap=True, u_tiles=4.0, v_scale=0.35):
    bpy.ops.mesh.primitive_cone_add(vertices=verts, radius1=r1, radius2=r2, depth=depth, end_fill_type="NGON" if cap else "NOTHING", location=(0, 0, z_mid))
    obj = bpy.context.active_object
    obj.name = name
    for p in obj.data.polygons:
        p.use_smooth = smooth and (abs(p.normal.z) < 0.7)
    obj.data.materials.append(mat)
    cyl_uv(obj, u_tiles, v_scale)
    return obj


def add_torus(name, major_r, minor_r, z, mat, maj_seg=44, min_seg=8):
    bpy.ops.mesh.primitive_torus_add(major_segments=maj_seg, minor_segments=min_seg, major_radius=major_r, minor_radius=minor_r, location=(0, 0, z))
    obj = bpy.context.active_object
    obj.name = name
    for p in obj.data.polygons:
        p.use_smooth = True
    obj.data.materials.append(mat)
    return obj


def add_box(name, size, loc, rot=(0, 0, 0), mat=None):
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=loc, rotation=rot)
    obj = bpy.context.active_object
    obj.name = name
    obj.scale = size
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    if mat:
        obj.data.materials.append(mat)
    return obj


def shaft_r(z):
    return 3.02 + (1.98 - 3.02) * ((z - 1.66) / (17.30 - 1.66))


def build_all():
    brick_alb, brick_nrm = make_brick_textures()
    iron_nrm = make_riveted_iron_normal()

    mat_red = make_pbr_mat("LH_Red", (0.58, 0.035, 0.04), metallic=0.18, roughness=0.44, normal_img=iron_nrm, normal_str=0.65)
    mat_white = make_pbr_mat("LH_White", (0.90, 0.91, 0.93), metallic=0.14, roughness=0.46, normal_img=iron_nrm, normal_str=0.55)
    mat_brick = make_pbr_mat("LH_Brick", (0.52, 0.21, 0.14), metallic=0.0, roughness=0.88, albedo_img=brick_alb, normal_img=brick_nrm, normal_str=0.95)
    mat_dark = make_pbr_mat("LH_DarkIron", (0.10, 0.13, 0.16), metallic=0.55, roughness=0.46)
    mat_brass = make_pbr_mat("LH_Brass", (0.80, 0.64, 0.30), metallic=0.88, roughness=0.28)
    mat_wood = make_pbr_mat("LH_Wood", (0.20, 0.12, 0.06), metallic=0.0, roughness=0.72)
    mat_glass = make_pbr_mat("LH_Glass", (0.18, 0.30, 0.38), metallic=0.15, roughness=0.08, alpha=0.38)
    mat_optic = make_pbr_mat("LH_Optic", (0.90, 0.84, 0.62), metallic=0.35, roughness=0.12)
    mat_granite = make_pbr_mat("LH_Granite", (0.48, 0.49, 0.51), metallic=0.0, roughness=0.82)

    objs = []

    # 1. Brick plinth with granite water-table ledge & flashing (Z = 0 .. 1.66 m)
    objs.append(add_cyl("Plinth_Base", 3.44, 3.38, 0.22, 32, 0.11, mat_granite, smooth=False, u_tiles=6, v_scale=0.5))
    objs.append(add_cyl("Plinth_Brick", 3.36, 3.30, 1.30, 32, 0.86, mat_brick, smooth=True, u_tiles=10, v_scale=0.85))
    objs.append(add_cyl("Plinth_Flashing", 3.40, 3.04, 0.18, 40, 1.59, mat_dark, smooth=True))

    # Arched entrance porch facing +Z in Three.js (-Y in Blender)
    objs.append(add_box("Door_Surround", (1.28, 0.48, 2.38), (0, -3.12, 1.19), mat=mat_granite))
    objs.append(add_box("Door_Leaf", (0.96, 0.14, 2.08), (0, -3.32, 1.04), mat=mat_wood))
    objs.append(add_box("Door_Header", (1.46, 0.58, 0.22), (0, -3.14, 2.42), mat=mat_granite))
    objs.append(add_box("Door_Step1", (1.58, 0.52, 0.16), (0, -3.48, 0.08), mat=mat_granite))
    objs.append(add_box("Door_Step2", (1.36, 0.34, 0.16), (0, -3.38, 0.24), mat=mat_granite))
    bpy.ops.mesh.primitive_uv_sphere_add(radius=0.055, location=(0.30, -3.41, 1.02))
    knob = bpy.context.active_object
    knob.data.materials.append(mat_brass)
    objs.append(knob)

    # 2. Tapered cast-iron plate shaft (Z = 1.66 .. 17.30 m), authentic white/red/white bands
    bands = [
        (1.66, 7.15, mat_white),
        (7.15, 12.45, mat_red),
        (12.45, 17.30, mat_white),
    ]
    for idx, (z0, z1, bm) in enumerate(bands):
        objs.append(add_cyl(f"Shaft_Band_{idx}", shaft_r(z0), shaft_r(z1), z1 - z0, 48, (z0 + z1) * 0.5, bm, smooth=True, cap=False, u_tiles=4.0, v_scale=0.35))

    # Horizontal bolted cast-iron plate flange rings
    for fy in [3.50, 5.30, 7.15, 8.90, 10.70, 12.45, 14.25, 16.00]:
        fmat = mat_red if (7.15 <= fy < 12.45) else mat_white
        objs.append(add_torus(f"Flange_{fy}", shaft_r(fy) + 0.015, 0.036, fy, fmat, maj_seg=44, min_seg=6))

    # Vertical seam ribs (12 segments around circumference)
    for i in range(12):
        a = i * math.tau / 12.0
        for z0, z1, bm in bands:
            r_mid = shaft_r((z0 + z1) * 0.5) + 0.012
            tilt = math.atan2(shaft_r(z0) - shaft_r(z1), z1 - z0)
            seg_len = math.hypot(shaft_r(z0) - shaft_r(z1), z1 - z0)
            obj = add_box(f"Seam_{i}_{z0}", (0.04, 0.045, seg_len), (math.cos(a) * r_mid, math.sin(a) * r_mid, (z0 + z1) * 0.5), (0, -tilt, a), mat=bm)
            objs.append(obj)

    # Recessed brass-rimmed porthole windows
    def add_porthole(z, a, rad=0.18):
        rm = shaft_r(z) + 0.02
        px, py = math.cos(a) * rm, math.sin(a) * rm
        bpy.ops.mesh.primitive_cylinder_add(vertices=14, radius=rad, depth=0.10, location=(px, py, z), rotation=(0, math.pi / 2, a))
        pane = bpy.context.active_object
        pane.data.materials.append(mat_dark)
        objs.append(pane)
        bpy.ops.mesh.primitive_torus_add(major_segments=16, minor_segments=6, major_radius=rad + 0.01, minor_radius=0.034, location=(px + math.cos(a) * 0.03, py + math.sin(a) * 0.03, z), rotation=(0, math.pi / 2, a))
        rim = bpy.context.active_object
        rim.data.materials.append(mat_brass)
        objs.append(rim)

    for i in range(8):
        ang = i * math.pi / 4.0 + 0.2
        add_porthole(7.37, ang, 0.17)
        add_porthole(16.30, ang, 0.17)
        if i % 2 == 0:
            add_porthole(10.65, ang + 0.6, 0.18)
            add_porthole(13.95, ang, 0.18)

    # 3. Lower gallery deck + 16 sculpted curved console brackets + red railing
    objs.append(add_cyl("Lower_Deck", 2.52, 2.76, 0.42, 40, 17.51, mat_white, smooth=True))
    objs.append(add_torus("Lower_Deck_Lip", 2.76, 0.05, 17.70, mat_red, maj_seg=44, min_seg=6))
    for i in range(16):
        a = i * math.tau / 16.0
        # Sculpted stepped corbel console
        for step_idx, (rr, zz, h, d) in enumerate([(2.10, 16.70, 0.56, 0.28), (2.28, 17.08, 0.48, 0.46), (2.44, 17.28, 0.22, 0.62)]):
            br = add_box(f"Corbel_{i}_{step_idx}", (d, 0.11, h), (math.cos(a) * rr, math.sin(a) * rr, zz), (0, 0, a), mat=mat_white)
            objs.append(br)

    def add_railing(z_base, rad, height, posts, cross_braced=False):
        for rz in (z_base + height, z_base + height * 0.52):
            objs.append(add_torus(f"Rail_{z_base}_{rz}", rad, 0.036, rz, mat_red, maj_seg=40, min_seg=6))
        for i in range(posts):
            a = i * math.tau / posts
            px, py = math.cos(a) * rad, math.sin(a) * rad
            bpy.ops.mesh.primitive_cylinder_add(vertices=6, radius=0.026, depth=height, location=(px, py, z_base + height * 0.5))
            post = bpy.context.active_object
            post.data.materials.append(mat_red)
            objs.append(post)
            if cross_braced:
                a_mid = (i + 0.5) * math.tau / posts
                span = 2.0 * rad * math.sin(math.pi / posts)
                dlen = math.hypot(span, height)
                cr = rad * math.cos(math.pi / posts)
                ang_x = math.atan2(span, height)
                for sgn in (-1, 1):
                    bpy.ops.mesh.primitive_cylinder_add(vertices=5, radius=0.018, depth=dlen, location=(math.cos(a_mid) * cr, math.sin(a_mid) * cr, z_base + height * 0.5), rotation=(sgn * ang_x, 0, a_mid))
                    st = bpy.context.active_object
                    st.data.materials.append(mat_red)
                    objs.append(st)

    add_railing(17.72, 2.68, 1.12, 28, cross_braced=False)

    # 4. Red watchroom drum (Z = 17.72 .. 20.30 m) + external steel ladder
    objs.append(add_cyl("Watchroom", 1.84, 1.82, 2.58, 36, 19.01, mat_red, smooth=True))
    objs.append(add_box("Watchroom_Door", (0.72, 0.16, 1.75), (0, -1.84, 18.62), mat=mat_dark))
    lad_a = math.radians(-18)
    for lx_off in (-0.18, 0.18):
        bx = math.cos(lad_a) * 1.96 - math.sin(lad_a) * lx_off
        by = math.sin(lad_a) * 1.96 + math.cos(lad_a) * lx_off
        bpy.ops.mesh.primitive_cylinder_add(vertices=6, radius=0.025, depth=2.85, location=(bx, by, 19.05))
        sb = bpy.context.active_object
        sb.data.materials.append(mat_red)
        objs.append(sb)
    for rz in np.arange(17.95, 20.35, 0.36):
        bpy.ops.mesh.primitive_cylinder_add(vertices=5, radius=0.018, depth=0.36, location=(math.cos(lad_a) * 1.96, math.sin(lad_a) * 1.96, float(rz)), rotation=(math.pi / 2, 0, lad_a))
        rg = bpy.context.active_object
        rg.data.materials.append(mat_red)
        objs.append(rg)

    # 5. Upper gallery deck + cross-braced railing
    objs.append(add_cyl("Upper_Deck", 2.02, 2.34, 0.32, 36, 20.32, mat_red, smooth=True))
    add_railing(20.48, 2.24, 1.08, 16, cross_braced=True)

    # 6. Lantern house (exact center Z = 21.42 m matching LANTERN_Y!) + multi-ring Fresnel optic
    lantern_z = 21.42
    objs.append(add_cyl("Lantern_Base_Curb", 1.70, 1.70, 0.24, 32, 20.60, mat_dark, smooth=True))
    objs.append(add_cyl("Lantern_Glass", 1.62, 1.62, 1.88, 24, lantern_z, mat_glass, smooth=True, cap=False))
    # 12 glazing mullions
    for i in range(12):
        a = i * math.tau / 12.0
        objs.append(add_box(f"Mullion_{i}", (0.075, 0.055, 1.92), (math.cos(a) * 1.63, math.sin(a) * 1.63, lantern_z), (0, 0, a), mat=mat_dark))
    # Seaward blind shield arc
    bm = bmesh.new()
    segs = 12
    a0, a1 = math.radians(170), math.radians(280)
    z0, z1 = lantern_z - 0.96, lantern_z + 0.96
    r_sh = 1.67
    for i in range(segs):
        t0 = a0 + (a1 - a0) * (i / segs)
        t1 = a0 + (a1 - a0) * ((i + 1) / segs)
        v0 = bm.verts.new((math.cos(t0) * r_sh, math.sin(t0) * r_sh, z0))
        v1 = bm.verts.new((math.cos(t1) * r_sh, math.sin(t1) * r_sh, z0))
        v2 = bm.verts.new((math.cos(t1) * r_sh, math.sin(t1) * r_sh, z1))
        v3 = bm.verts.new((math.cos(t0) * r_sh, math.sin(t0) * r_sh, z1))
        f = bm.faces.new((v0, v1, v2, v3))
        f.smooth = True
    sh_mesh = bpy.data.meshes.new("BlindArc")
    bm.to_mesh(sh_mesh)
    bm.free()
    sh_obj = bpy.data.objects.new("BlindArc", sh_mesh)
    bpy.context.scene.collection.objects.link(sh_obj)
    sh_obj.data.materials.append(mat_red)
    objs.append(sh_obj)

    # Brass pedestal + detailed multi-ring stepped Fresnel optic lens
    objs.append(add_cyl("Optic_Pedestal", 0.56, 0.44, 0.58, 16, 20.78, mat_brass, smooth=True))
    objs.append(add_cyl("Optic_Drum", 0.62, 0.62, 1.18, 20, lantern_z + 0.05, mat_optic, smooth=True))
    for rz_off, rr in [(-0.42, 0.72), (-0.22, 0.78), (0.0, 0.80), (0.22, 0.78), (0.42, 0.70)]:
        objs.append(add_torus(f"Fresnel_Ring_{rz_off}", rr * 0.90, 0.055, lantern_z + 0.05 + rz_off, mat_optic, maj_seg=24, min_seg=6))
    objs.append(add_cyl("Optic_Cap", 0.62, 0.30, 0.24, 16, lantern_z + 0.72, mat_brass, smooth=True))

    # 7. Ribbed red conical cupola roof + cornice + eave rail + ventilator ball + wind vane + spire
    objs.append(add_cyl("Eave_Band", 1.78, 1.88, 0.42, 32, 22.52, mat_red, smooth=True))
    objs.append(add_cyl("Roof_Cone", 1.92, 0.24, 1.24, 16, 23.35, mat_red, smooth=False))
    for i in range(16):
        a = i * math.tau / 16.0
        tilt = math.atan2(1.68, 1.24)
        objs.append(add_box(f"Roof_Rib_{i}", (0.06, 0.06, 2.02), (math.cos(a) * 1.08, math.sin(a) * 1.08, 23.34), (0, -tilt, a), mat=mat_dark))
    objs.append(add_torus("Eave_Rail", 1.96, 0.036, 22.92, mat_red, maj_seg=36, min_seg=6))
    objs.append(add_cyl("Finial_Base", 0.28, 0.16, 0.30, 14, 24.00, mat_red, smooth=True))
    bpy.ops.mesh.primitive_uv_sphere_add(radius=0.25, location=(0, 0, 24.22))
    ball = bpy.context.active_object
    ball.data.materials.append(mat_red)
    for p in ball.data.polygons:
        p.use_smooth = True
    objs.append(ball)
    objs.append(add_cyl("Finial_Spire", 0.045, 0.012, 0.98, 8, 24.88, mat_brass, smooth=True))
    # Subtle weather vane
    objs.append(add_box("WindVane_Bar", (0.85, 0.02, 0.04), (0.05, 0, 24.92), mat=mat_brass))
    objs.append(add_box("WindVane_Tail", (0.24, 0.02, 0.18), (-0.34, 0, 24.92), mat=mat_brass))

    # Join into ONE clean multi-material mesh (tiny draw call count, crisp normals & UVs!)
    bpy.ops.object.select_all(action="DESELECT")
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.object.join()
    hero = bpy.context.active_object
    hero.name = "FalshoftLighthouse"
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)

    # Export GLB
    bpy.ops.object.select_all(action="DESELECT")
    hero.select_set(True)
    bpy.context.view_layer.objects.active = hero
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
    print(f"EXPORTED: {OUT_GLB} ({os.path.getsize(OUT_GLB)} bytes)")

    # Preview render
    scene = bpy.context.scene
    engines = [item.identifier for item in bpy.types.RenderSettings.bl_rna.properties["engine"].enum_items]
    scene.render.engine = "BLENDER_EEVEE" if "BLENDER_EEVEE" in engines else ("BLENDER_EEVEE_NEXT" if "BLENDER_EEVEE_NEXT" in engines else "CYCLES")
    scene.render.resolution_x = 768
    scene.render.resolution_y = 960
    scene.render.image_settings.file_format = "PNG"
    scene.render.filepath = PREVIEW_PNG

    world = bpy.data.worlds.new("CoastWorld")
    scene.world = world
    world.use_nodes = True
    bg = world.node_tree.nodes.get("Background")
    if bg:
        bg.inputs["Color"].default_value = (0.56, 0.72, 0.90, 1.0)
        bg.inputs["Strength"].default_value = 1.05

    sun = bpy.data.lights.new("Sun", type="SUN")
    sun.energy = 4.6
    sun.color = (1.0, 0.95, 0.85)
    so = bpy.data.objects.new("Sun", sun)
    so.rotation_euler = (math.radians(48), math.radians(-18), math.radians(34))
    scene.collection.objects.link(so)

    cam = bpy.data.cameras.new("Cam")
    cam.lens = 42
    co = bpy.data.objects.new("Cam", cam)
    co.location = (18.0, -34.0, 15.5)
    co.rotation_euler = (Vector((0, 0, 12.6)) - co.location).to_track_quat("-Z", "Y").to_euler()
    scene.collection.objects.link(co)
    scene.camera = co

    os.makedirs(os.path.dirname(PREVIEW_PNG), exist_ok=True)
    bpy.ops.render.render(write_still=True)
    print(f"PREVIEW: {PREVIEW_PNG}")


if __name__ == "__main__":
    clear_scene()
    build_all()
