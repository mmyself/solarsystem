"""Build anatomically sculpted Gelting coastal & pond wildlife GLB in Blender 5.3.1:
  - Gelting_Porpoise       (Baltic harbor porpoise, Phocoena phocoena, ~1.48 m, blunt melon, low dorsal fin)
  - Gelting_Tern_Body      (Arctic/Common tern body + black cap + red bill + forked swallow tail)
  - Gelting_Tern_WingL     (origin at left shoulder joint, extends +X ~0.39 m)
  - Gelting_Tern_WingR     (origin at right shoulder joint, extends -X ~0.39 m)
  - Gelting_Heron_Body     (Grey Heron body, white streaked breast, slate mantle, tapered tail)
  - Gelting_Heron_Head     (origin at headPivot: white crown, black brow, crest plumes, golden eyes, upper bill)
  - Gelting_Dachshund_Body (Piebald Miniature Dachshund torso, deep chest, tucked waist, spotted coat)
  - Gelting_Dachshund_Head (origin at headPivot: long muzzle, glossy nose, tan eyebrows, expressive eyes)
  - Gelting_Dachshund_Tail (origin at tail root: tapered black-to-white-tip curved tail)

Coordinate convention (glTF converts Blender (x, y, z) -> Three.js (x, z, -y)):
  - Forward (+Z in Three.js) = Blender -Y
  - Up      (+Y in Three.js) = Blender +Z
  - Left    (+X in Three.js) = Blender +X
  - Every exported object has exact origin (0, 0, 0) and a single UV layer named "UVMap".

Output: /Users/jan/solarsystem/public/models/gelting_wildlife.glb
Preview: /Users/jan/.gemini/antigravity/brain/545ace0c-92da-46e0-8351-06972056279a/scratch/gelting_wildlife_preview.png
"""

import math
import os
import struct
import zlib

import bmesh
import bpy
import numpy as np
from mathutils import Vector

OUT_GLB = "/Users/jan/solarsystem/public/models/gelting_wildlife.glb"
SCRATCH_DIR = "/Users/jan/.gemini/antigravity/brain/545ace0c-92da-46e0-8351-06972056279a/scratch"
TEX_DIR = os.path.join(SCRATCH_DIR, "gelting_wildlife_tex")
PREVIEW_PNG = os.path.join(SCRATCH_DIR, "gelting_wildlife_preview.png")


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


def make_mat(name: str, color=(0.5, 0.5, 0.5, 1.0), roughness=0.72, metallic=0.0, alb=None):
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = color
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Metallic"].default_value = metallic
    if alb is not None:
        t = mat.node_tree.nodes.new("ShaderNodeTexImage")
        t.image = alb
        mat.node_tree.links.new(t.outputs["Color"], bsdf.inputs["Base Color"])
    return mat


def make_piebald_coat_tex():
    """Crisp black-and-white American Piebald Miniature Dachshund coat texture."""
    sz = 256
    yy, xx = np.mgrid[0:sz, 0:sz] / float(sz)
    col = np.ones((sz, sz, 4), dtype=np.float32)
    col[..., :3] = [0.95, 0.94, 0.90]
    spots = [
        (0.28, 0.62, 0.22, 0.26),
        (0.72, 0.58, 0.21, 0.24),
        (0.50, 0.30, 0.26, 0.20),
        (0.18, 0.24, 0.16, 0.16),
        (0.84, 0.22, 0.15, 0.17),
        (0.52, 0.78, 0.18, 0.16),
    ]
    mask = np.zeros((sz, sz), dtype=np.float32)
    for cx, cy, rx, ry in spots:
        d = ((xx - cx) / rx) ** 2 + ((yy - cy) / ry) ** 2
        mask = np.maximum(mask, np.clip((1.0 - d) * 6.0, 0.0, 1.0))
    # Subtle warm ticking & fine hair grain
    rng = np.random.default_rng(162)
    grain = rng.normal(0.0, 0.025, (sz, sz)).astype(np.float32)
    black_col = np.array([0.11, 0.11, 0.13], dtype=np.float32)
    col[..., :3] = col[..., :3] * (1.0 - mask[..., None]) + black_col * mask[..., None]
    col[..., :3] = np.clip(col[..., :3] + grain[..., None], 0.0, 1.0)
    return make_image("dackel_piebald_alb", col, "sRGB")


def make_porpoise_skin_tex():
    """Authentic wet countershaded Baltic harbor porpoise skin (dark slate back -> pale belly)."""
    sz = 128
    yy, xx = np.mgrid[0:sz, 0:sz] / float(sz)
    # v=0 belly, v=1 dorsal spine
    t = np.clip((yy - 0.18) / 0.62, 0.0, 1.0)
    col = np.ones((sz, sz, 4), dtype=np.float32)
    col[..., 0] = 0.72 * (1 - t) + 0.14 * t
    col[..., 1] = 0.74 * (1 - t) + 0.17 * t
    col[..., 2] = 0.77 * (1 - t) + 0.21 * t
    # Subtle flank mottled grey transition
    wave = np.sin(xx * math.tau * 5.0) * 0.04 * np.exp(-((yy - 0.45) / 0.18) ** 2)
    col[..., :3] = np.clip(col[..., :3] + wave[..., None], 0.0, 1.0)
    return make_image("porpoise_skin_alb", col, "sRGB")


def make_heron_plumage_tex():
    """Grey Heron body plumage: pale ash-grey sides, dark slate mantle stripes, white ventral streaks."""
    sz = 128
    yy, xx = np.mgrid[0:sz, 0:sz] / float(sz)
    # u = ventral/dorsal wrap, v = tail(0)..breast(1)
    dorsal = np.clip((yy - 0.48) * 3.2, 0.0, 1.0)
    col = np.ones((sz, sz, 4), dtype=np.float32)
    # Ash grey base
    col[..., 0] = 0.64 * (1 - dorsal) + 0.28 * dorsal
    col[..., 1] = 0.68 * (1 - dorsal) + 0.32 * dorsal
    col[..., 2] = 0.72 * (1 - dorsal) + 0.37 * dorsal
    # Crisp fine feather line variation
    feathers = np.sin(xx * math.tau * 18.0 + yy * 20.0) * 0.03
    col[..., :3] = np.clip(col[..., :3] + feathers[..., None], 0.0, 1.0)
    return make_image("heron_plumage_alb", col, "sRGB")


def make_loft_along_y(name, sections, mat, n_seg=18, v_from_z=False):
    """Loft elliptical cross-sections along Blender Y (each section = (y, rx, rz, z_offset))."""
    bm = bmesh.new()
    rings = []
    for y, rx, rz, z_off in sections:
        row = []
        for i in range(n_seg):
            a = (i / n_seg) * math.tau
            row.append(bm.verts.new((math.cos(a) * rx, y, math.sin(a) * rz + z_off)))
        rings.append(row)
    uv_l = bm.loops.layers.uv.new("UVMap")
    y_min = min(s[0] for s in sections)
    y_span = max(1e-5, max(s[0] for s in sections) - y_min)
    for r_idx in range(len(rings) - 1):
        for i in range(n_seg):
            ni = (i + 1) % n_seg
            f = bm.faces.new((rings[r_idx][i], rings[r_idx][ni], rings[r_idx + 1][ni], rings[r_idx + 1][i]))
            f.smooth = True
            for loop in f.loops:
                co = loop.vert.co
                ang_v = (math.atan2(co.z, co.x) / math.tau + 0.5) if v_from_z else (co.z * 3.0 + 0.5)
                loop[uv_l].uv = ((co.y - y_min) / y_span, np.clip(ang_v, 0.0, 1.0))
    # Cap both ends smoothly
    f0 = bm.faces.new(list(reversed(rings[0])))
    f0.smooth = True
    f1 = bm.faces.new(rings[-1])
    f1.smooth = True
    for f in (f0, f1):
        for loop in f.loops:
            loop[uv_l].uv = (0.5, 0.5)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(obj)
    obj.data.materials.append(mat)
    return obj


def finalize_obj(obj, name):
    obj.name = name
    obj.data.name = name
    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    while len(obj.data.uv_layers) > 1:
        obj.data.uv_layers.remove(obj.data.uv_layers[-1])
    if len(obj.data.uv_layers) == 0:
        obj.data.uv_layers.new(name="UVMap")
    else:
        obj.data.uv_layers[0].name = "UVMap"
    return obj


def join_parts(objs, name):
    bpy.ops.object.select_all(action="DESELECT")
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.object.join()
    return finalize_obj(bpy.context.active_object, name)


def add_sphere(name, scale, loc, mat, segs=12, rings=8):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=segs, ring_count=rings, radius=1.0, location=loc)
    o = bpy.context.active_object
    o.name = name
    o.scale = scale
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    for p in o.data.polygons:
        p.use_smooth = True
    bm = bmesh.new()
    bm.from_mesh(o.data)
    uv_l = bm.loops.layers.uv.verify()
    for f in bm.faces:
        for loop in f.loops:
            loop[uv_l].uv = (loop.vert.co.x * 2.0 + 0.5, loop.vert.co.z * 2.0 + 0.5)
    bm.to_mesh(o.data)
    bm.free()
    o.data.materials.append(mat)
    return o


def add_extruded_fin(name, pts_yz, thickness, mat, loc=(0, 0, 0), rot=(0, 0, 0)):
    bm = bmesh.new()
    left = [bm.verts.new((thickness * 0.5, y, z)) for (y, z) in pts_yz]
    right = [bm.verts.new((-thickness * 0.5, y, z)) for (y, z) in pts_yz]
    uv_l = bm.loops.layers.uv.new("UVMap")
    n = len(pts_yz)
    for i in range(n):
        ni = (i + 1) % n
        f = bm.faces.new((left[i], left[ni], right[ni], right[i]))
        f.smooth = True
        for loop in f.loops:
            loop[uv_l].uv = (0.5, 0.85)
    fl = bm.faces.new(left)
    fr = bm.faces.new(list(reversed(right)))
    for f in (fl, fr):
        f.smooth = True
        for loop in f.loops:
            loop[uv_l].uv = (0.5, 0.85)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    o = bpy.data.objects.new(name, mesh)
    o.location = loc
    o.rotation_euler = rot
    bpy.context.scene.collection.objects.link(o)
    o.data.materials.append(mat)
    return o


def build_porpoise(skin_mat, dark_mat):
    """Baltic harbor porpoise (~1.48 m), nose facing Blender -Y (= Three.js +Z)."""
    sections = [
        (-0.74, 0.012, 0.012, -0.01),
        (-0.68, 0.072, 0.068, 0.00),
        (-0.56, 0.125, 0.118, 0.01),
        (-0.36, 0.165, 0.155, 0.02),
        (-0.10, 0.172, 0.162, 0.02),
        (0.18, 0.145, 0.142, 0.01),
        (0.42, 0.095, 0.102, 0.00),
        (0.62, 0.044, 0.062, -0.01),
        (0.73, 0.016, 0.032, -0.01),
    ]
    body = make_loft_along_y("P_Body", sections, skin_mat, n_seg=20, v_from_z=True)
    # Iconic low broad-based triangular dorsal fin (no hooked dolphin fin!)
    dorsal = add_extruded_fin(
        "P_Dorsal",
        [(-0.11, 0.13), (0.06, 0.28), (0.14, 0.27), (0.20, 0.12)],
        0.022,
        dark_mat,
    )
    # Swept pectoral flippers & horizontal notched tail fluke
    flukes = []
    for side in (-1, 1):
        p = add_extruded_fin(
            f"P_Flip_{side}",
            [(-0.32, -0.05), (-0.18, -0.18), (-0.08, -0.15), (-0.16, -0.03)],
            0.018,
            dark_mat,
            loc=(side * 0.12, 0.0, 0.0),
            rot=(0.0, side * 1.15, 0.0),
        )
        flukes.append(p)
        tf = add_extruded_fin(
            f"P_Fluke_{side}",
            [(0.64, -0.01), (0.76, -0.22), (0.81, -0.18), (0.72, -0.01)],
            0.014,
            dark_mat,
            rot=(0.0, side * (math.pi / 2), 0.0),
        )
        flukes.append(tf)
    return join_parts([body, dorsal] + flukes, "Gelting_Porpoise")


def build_tern(white_mat, mantle_mat, cap_mat, bill_mat):
    """Arctic/Common Tern (~0.38 m) facing Blender -Y (= Three.js +Z) + articulated L/R wings."""
    parts = []
    # Streamlined torso (Blender -Y forward)
    torso = make_loft_along_y(
        "T_Torso",
        [(-0.11, 0.018, 0.016, 0.0), (-0.07, 0.038, 0.032, 0.0), (0.0, 0.044, 0.036, 0.0), (0.08, 0.030, 0.024, 0.0), (0.14, 0.012, 0.008, 0.0)],
        white_mat,
        n_seg=14,
    )
    parts.append(torso)
    # Pearl-grey mantle cape
    parts.append(add_sphere("T_Mantle", (0.039, 0.095, 0.021), (0, 0.01, 0.017), mantle_mat, 12, 8))
    # Head + crisp black crown cap + pointed red bill
    parts.append(add_sphere("T_Head", (0.028, 0.034, 0.028), (0, -0.115, 0.016), white_mat, 12, 8))
    parts.append(add_sphere("T_Cap", (0.029, 0.036, 0.019), (0, -0.112, 0.028), cap_mat, 12, 8))
    bpy.ops.mesh.primitive_cone_add(vertices=8, radius1=0.008, radius2=0.001, depth=0.078, location=(0, -0.175, 0.011), rotation=(math.pi / 2, 0, 0))
    bill = bpy.context.active_object
    bill.data.materials.append(bill_mat)
    parts.append(bill)
    # Deeply forked swallow tail streamers (extending +Y = Three.js -Z)
    for side in (-1, 1):
        bpy.ops.mesh.primitive_cube_add(size=1.0, location=(side * 0.026, 0.21, 0.004), rotation=(0, 0, -side * 0.19))
        st = bpy.context.active_object
        st.scale = (0.014, 0.17, 0.004)
        bpy.ops.object.transform_apply(scale=True)
        st.data.materials.append(white_mat)
        parts.append(st)
    for o in parts:
        bm = bmesh.new()
        bm.from_mesh(o.data)
        uv_l = bm.loops.layers.uv.verify()
        for f in bm.faces:
            for loop in f.loops:
                loop[uv_l].uv = (0.5, 0.5)
        bm.to_mesh(o.data)
        bm.free()
    body = join_parts(parts, "Gelting_Tern_Body")

    def make_wing(side, name):
        bm = bmesh.new()
        pts = [
            (0.0, -0.042, 0.008), (side * 0.16, -0.030, 0.016), (side * 0.30, 0.012, 0.008), (side * 0.40, 0.076, -0.002),
            (side * 0.28, 0.056, -0.002), (side * 0.14, 0.040, 0.002), (0.0, 0.046, 0.000),
        ]
        top = [bm.verts.new((x, y, z + 0.005)) for (x, y, z) in pts]
        bot = [bm.verts.new((x, y, z - 0.003)) for (x, y, z) in pts]
        uv_l = bm.loops.layers.uv.new("UVMap")
        ft = bm.faces.new(top if side > 0 else list(reversed(top)))
        fb = bm.faces.new(list(reversed(bot)) if side > 0 else bot)
        ft.smooth = fb.smooth = True
        for f in (ft, fb):
            for loop in f.loops:
                loop[uv_l].uv = (abs(loop.vert.co.x) / 0.42, loop.vert.co.y * 4.0 + 0.5)
        mesh = bpy.data.meshes.new(name)
        bm.to_mesh(mesh)
        bm.free()
        o = bpy.data.objects.new(name, mesh)
        bpy.context.scene.collection.objects.link(o)
        o.data.materials.append(mantle_mat)
        return finalize_obj(o, name)

    return body, make_wing(1, "Gelting_Tern_WingL"), make_wing(-1, "Gelting_Tern_WingR")


def build_heron(plumage_mat, white_mat, dark_mat, bill_mat, eye_mat):
    """Grey Heron body & head (Blender -Y forward = Three.js +Z, leaving lowerBillPivot free)."""
    b_parts = []
    torso = make_loft_along_y(
        "H_Torso",
        [(-0.22, 0.05, 0.05, 0.0), (-0.14, 0.125, 0.115, 0.0), (0.0, 0.135, 0.118, 0.0), (0.14, 0.105, 0.095, -0.01), (0.26, 0.048, 0.040, -0.02)],
        plumage_mat,
        n_seg=18,
        v_from_z=True,
    )
    b_parts.append(torso)
    # Plumed white breast ruff + dark slate ventral streak tufts
    b_parts.append(add_sphere("H_Breast", (0.096, 0.11, 0.105), (0, -0.11, -0.02), white_mat, 14, 10))
    for sx in (-0.026, 0.026):
        b_parts.append(add_sphere(f"H_Streak_{sx}", (0.011, 0.018, 0.068), (sx, -0.205, -0.02), dark_mat, 8, 6))
    # Feathered slate mantle & tail
    b_parts.append(add_sphere("H_Mantle", (0.098, 0.16, 0.048), (0, 0.02, 0.062), dark_mat, 12, 8))
    bpy.ops.mesh.primitive_cone_add(vertices=8, radius1=0.068, radius2=0.012, depth=0.22, location=(0, 0.25, -0.015), rotation=(-math.pi * 0.56, 0, 0))
    htail = bpy.context.active_object
    htail.data.materials.append(dark_mat)
    b_parts.append(htail)
    for o in b_parts:
        if not o.data.uv_layers:
            o.data.uv_layers.new(name="UVMap")
    heron_body = join_parts(b_parts, "Gelting_Heron_Body")

    # Head centered at headPivot (0, 0, 0), bill pointing -Y (= Three.js +Z)
    h_parts = []
    h_parts.append(add_sphere("HH_Skull", (0.038, 0.056, 0.036), (0, 0, 0), white_mat, 12, 10))
    for side in (-1, 1):
        # Black supercilium mask + flowing occipital crest plumes
        h_parts.append(add_sphere(f"HH_Brow_{side}", (0.011, 0.046, 0.010), (side * 0.028, 0.014, 0.018), dark_mat, 8, 6))
        h_parts.append(add_sphere(f"HH_Eye_{side}", (0.008, 0.008, 0.008), (side * 0.031, -0.024, 0.009), eye_mat, 8, 6))
        h_parts.append(add_sphere(f"HH_Pupil_{side}", (0.004, 0.004, 0.004), (side * 0.034, -0.026, 0.009), dark_mat, 6, 5))
        bpy.ops.mesh.primitive_cone_add(vertices=6, radius1=0.011, radius2=0.002, depth=0.17, location=(side * 0.015, 0.092, 0.016), rotation=(-math.pi * 0.56, 0, side * 0.08))
        pl = bpy.context.active_object
        pl.data.materials.append(dark_mat)
        h_parts.append(pl)
    # Sharp amber-yellow upper dagger bill (leaves underside open for articulated lowerBillPivot!)
    bpy.ops.mesh.primitive_cone_add(vertices=8, radius1=0.016, radius2=0.002, depth=0.185, location=(0, -0.115, 0.004), rotation=(math.pi * 0.51, 0, 0))
    ub = bpy.context.active_object
    ub.scale = (0.85, 1.0, 0.65)
    bpy.ops.object.transform_apply(scale=True)
    ub.data.materials.append(bill_mat)
    h_parts.append(ub)
    for o in h_parts:
        if not o.data.uv_layers:
            o.data.uv_layers.new(name="UVMap")
    heron_head = join_parts(h_parts, "Gelting_Heron_Head")
    return heron_body, heron_head


def build_dachshund(piebald_mat, black_mat, white_mat, tan_mat, nose_mat):
    """Piebald Miniature Dachshund body, head & curved wagging tail (Blender -Y forward = Three.js +Z)."""
    torso = make_loft_along_y(
        "D_Torso",
        [
            (-0.215, 0.022, 0.024, 0.014),
            (-0.185, 0.056, 0.068, 0.006),
            (-0.125, 0.068, 0.082, -0.008),
            (-0.045, 0.064, 0.072, -0.004),
            (0.040, 0.054, 0.060, 0.004),
            (0.115, 0.060, 0.064, 0.002),
            (0.175, 0.054, 0.056, 0.005),
            (0.205, 0.022, 0.024, 0.010),
        ],
        piebald_mat,
        n_seg=22,
    )
    chest = add_sphere("D_Chest", (0.048, 0.058, 0.054), (0, -0.155, -0.006), white_mat, 14, 10)
    d_body = join_parts([torso, chest], "Gelting_Dachshund_Body")

    # Head centered at headPivot (0, 0, 0), long muzzle facing -Y (= Three.js +Z)
    h_parts = []
    skull = make_loft_along_y(
        "DH_Skull",
        [
            (-0.128, 0.014, 0.013, -0.016),
            (-0.095, 0.024, 0.023, -0.015),
            (-0.052, 0.036, 0.030, -0.010),
            (-0.012, 0.048, 0.048, 0.003),
            (0.024, 0.050, 0.052, 0.006),
            (0.052, 0.032, 0.036, 0.004),
        ],
        black_mat,
        n_seg=18,
    )
    h_parts.append(skull)
    h_parts.append(add_sphere("DH_Nose", (0.019, 0.014, 0.014), (0, -0.129, -0.009), nose_mat, 12, 8))
    h_parts.append(add_sphere("DH_Chin", (0.024, 0.048, 0.013), (0, -0.068, -0.034), white_mat, 12, 8))
    for side in (-1, 1):
        # Signature Dachshund tan eyebrow pips, cheeks & glossy dark eyes w/ catchlights
        h_parts.append(add_sphere(f"DH_Brow_{side}", (0.012, 0.009, 0.006), (side * 0.024, -0.034, 0.027), tan_mat, 8, 6))
        h_parts.append(add_sphere(f"DH_Cheek_{side}", (0.012, 0.046, 0.012), (side * 0.026, -0.056, -0.022), tan_mat, 8, 6))
        h_parts.append(add_sphere(f"DH_Eye_{side}", (0.009, 0.009, 0.0095), (side * 0.034, -0.040, 0.011), nose_mat, 10, 8))
        h_parts.append(add_sphere(f"DH_Glint_{side}", (0.0022, 0.0022, 0.0022), (side * 0.038, -0.047, 0.015), white_mat, 6, 5))
    d_head = join_parts(h_parts, "Gelting_Dachshund_Head")

    # Curved tapered wagging tail with white flag tip (root at (0,0,0), sweeps +Z up & +Y back)
    bm = bmesh.new()
    segs_t = 10
    n_c = 10
    rings = []
    for s in range(segs_t + 1):
        t = s / segs_t
        cy = 0.032 + t * 0.115
        cz = t * 0.175 - (t * t) * 0.025
        rad = 0.016 * (1.0 - t * 0.68)
        row = []
        for i in range(n_c):
            a = (i / n_c) * math.tau
            row.append(bm.verts.new((math.cos(a) * rad, cy + math.sin(a) * rad * 0.6, cz)))
        rings.append(row)
    uv_l = bm.loops.layers.uv.new("UVMap")
    for s in range(segs_t):
        for i in range(n_c):
            ni = (i + 1) % n_c
            f = bm.faces.new((rings[s][i], rings[s][ni], rings[s + 1][ni], rings[s + 1][i]))
            f.smooth = True
            for loop in f.loops:
                loop[uv_l].uv = (0.5, 0.5)
    mesh = bpy.data.meshes.new("D_TailBase")
    bm.to_mesh(mesh)
    bm.free()
    t_base = bpy.data.objects.new("D_TailBase", mesh)
    bpy.context.scene.collection.objects.link(t_base)
    t_base.data.materials.append(black_mat)
    t_tip = add_sphere("D_TailTip", (0.0085, 0.016, 0.022), (0, 0.155, 0.160), white_mat, 10, 8)
    d_tail = join_parts([t_base, t_tip], "Gelting_Dachshund_Tail")
    return d_body, d_head, d_tail


def main():
    clear_scene()
    piebald_mat = make_mat("Dackel_Piebald", roughness=0.76, alb=make_piebald_coat_tex())
    black_mat = make_mat("Dackel_Black", (0.12, 0.12, 0.14, 1.0), roughness=0.58)
    white_mat = make_mat("Wildlife_White", (0.94, 0.94, 0.91, 1.0), roughness=0.74)
    tan_mat = make_mat("Dackel_Tan", (0.78, 0.50, 0.25, 1.0), roughness=0.76)
    nose_mat = make_mat("Wildlife_GlossBlack", (0.05, 0.05, 0.07, 1.0), roughness=0.14, metallic=0.10)
    porpoise_mat = make_mat("Porpoise_Skin", roughness=0.22, metallic=0.06, alb=make_porpoise_skin_tex())
    porpoise_dark = make_mat("Porpoise_Fin", (0.14, 0.17, 0.21, 1.0), roughness=0.24, metallic=0.08)
    tern_mantle = make_mat("Tern_Mantle", (0.78, 0.82, 0.86, 1.0), roughness=0.72)
    tern_bill = make_mat("Tern_Bill", (0.85, 0.18, 0.12, 1.0), roughness=0.38)
    heron_plum = make_mat("Heron_Plumage", roughness=0.74, alb=make_heron_plumage_tex())
    heron_dark = make_mat("Heron_Dark", (0.16, 0.19, 0.23, 1.0), roughness=0.70)
    heron_bill = make_mat("Heron_Bill", (0.89, 0.66, 0.17, 1.0), roughness=0.45)
    heron_eye = make_mat("Heron_Eye", (0.95, 0.78, 0.20, 1.0), roughness=0.22)

    porpoise = build_porpoise(porpoise_mat, porpoise_dark)
    tern_body, tern_wl, tern_wr = build_tern(white_mat, tern_mantle, black_mat, tern_bill)
    heron_body, heron_head = build_heron(heron_plum, white_mat, heron_dark, heron_bill, heron_eye)
    dackel_body, dackel_head, dackel_tail = build_dachshund(piebald_mat, black_mat, white_mat, tan_mat, nose_mat)

    objs = [porpoise, tern_body, tern_wl, tern_wr, heron_body, heron_head, dackel_body, dackel_head, dackel_tail]
    bpy.ops.object.select_all(action="DESELECT")
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.export_scene.gltf(
        filepath=OUT_GLB,
        export_format="GLB",
        use_selection=True,
        export_apply=True,
        export_yup=True,
        export_texcoords=True,
        export_normals=True,
        export_materials="EXPORT",
    )
    print(f"Exported {len(objs)} Gelting wildlife objects -> {OUT_GLB} ({os.path.getsize(OUT_GLB) // 1024} KB)")

    # Quick inspection render
    porpoise.location = Vector((-1.1, 0, 0.2))
    heron_body.location = Vector((0.35, 0.0, 0.45))
    heron_head.location = Vector((0.35, -0.18, 0.85))
    tern_body.location = Vector((1.25, 0.0, 0.55))
    tern_wl.location = Vector((1.28, 0.0, 0.56))
    tern_wr.location = Vector((1.22, 0.0, 0.56))
    dackel_body.location = Vector((0.35, -0.55, 0.14))
    dackel_head.location = Vector((0.35, -0.76, 0.24))
    dackel_tail.location = Vector((0.35, -0.35, 0.17))

    bpy.ops.object.light_add(type="SUN", location=(4, -6, 6))
    sun = bpy.context.active_object
    sun.data.energy = 4.2
    sun.rotation_euler = (math.radians(52), 0.0, math.radians(32))
    bpy.ops.object.camera_add(location=(0.3, -2.55, 0.95))
    cam = bpy.context.active_object
    cam.rotation_euler = (Vector((0.2, -0.1, 0.35)) - cam.location).to_track_quat("-Z", "Y").to_euler()
    scene = bpy.context.scene
    scene.camera = cam
    scene.world = bpy.data.worlds.new("CoastWorld")
    scene.world.use_nodes = True
    scene.world.node_tree.nodes["Background"].inputs["Color"].default_value = (0.38, 0.50, 0.62, 1.0)
    scene.render.engine = "BLENDER_EEVEE"
    scene.render.resolution_x = 1280
    scene.render.resolution_y = 600
    scene.render.filepath = PREVIEW_PNG
    os.makedirs(SCRATCH_DIR, exist_ok=True)
    bpy.ops.render.render(write_still=True)


if __name__ == "__main__":
    main()
