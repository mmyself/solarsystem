"""Build sculpted European motorhome & campervan fleet in Blender 5.3.1 for Campingplatz Ostseesonne:
  - Motorhome_Semi      (Teilintegrierter, L=6.90 m, W=2.26 m, H=2.88 m)
  - Motorhome_Alcove    (Alkoven-Wohnmobil, L=6.76 m, W=2.30 m, H=3.16 m)
  - Motorhome_Van       (Kastenwagen / Campervan, L=5.96 m, W=2.04 m, H=2.50 m)
  - Motorhome_AwningSet (Thule striped awning canopy + lead rail + legs + table + 2 blue chairs, X >= 0)
  - Motorhome_PopTop    (Aufstelldach wedge tent + beveled MH_Body lid, base Z = 0)

Coordinate convention (glTF converts Blender (x, y, z) -> Three.js (x, z, -y)):
  - +Y in Blender = -Z in Three.js (FRONT facing the Ostsee!)
  - +X in Blender = +X in Three.js (RIGHT flank where awning extends!)
  - +Z in Blender = +Y in Three.js (UP, all 4 wheels rest flush at Z = 0.0!)

Every mesh strictly uses a single UV layer named "UVMap".
Materials are cleanly named for per-instance tinting / night-glow swapping in motorhomeModels.ts:
  MH_Body, MH_Accent, MH_TrimDark, MH_Glass, MH_WindowLit, MH_Tire, MH_Alloy,
  MH_Headlight, MH_Taillight, MH_Plate, MH_Solar, MH_Awning, MH_ChairBlue, MH_Canvas

Output: /Users/jan/solarsystem/public/models/gelting_motorhomes.glb
Preview: /Users/jan/.gemini/antigravity/brain/545ace0c-92da-46e0-8351-06972056279a/scratch/motorhomes_preview.png
"""

import math
import os
import struct
import zlib

import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Vector

OUT_GLB = "/Users/jan/solarsystem/public/models/gelting_motorhomes.glb"
SCRATCH_DIR = "/Users/jan/.gemini/antigravity/brain/545ace0c-92da-46e0-8351-06972056279a/scratch"
PREVIEW_PNG = os.path.join(SCRATCH_DIR, "motorhomes_preview.png")
TEX_DIR = os.path.join(SCRATCH_DIR, "motorhomes_tex")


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


def make_awning_texture():
    w, h = 256, 128
    yy, xx = np.mgrid[0:h, 0:w]
    stripes = 8
    idx = (yy * stripes // h) % 2
    weave = 0.96 + 0.04 * np.sin(xx * 0.7) * np.sin(yy * 0.9)
    col = np.ones((h, w, 4), dtype=np.float32)
    c0 = np.array([0.93, 0.95, 0.97], dtype=np.float32)
    c1 = np.array([0.24, 0.42, 0.62], dtype=np.float32)
    for c in range(3):
        col[..., c] = np.where(idx == 0, c0[c], c1[c]) * weave
    return make_image("mh_awning_stripe", col, "sRGB")


def make_solar_texture():
    w, h = 256, 128
    yy, xx = np.mgrid[0:h, 0:w]
    col = np.ones((h, w, 4), dtype=np.float32)
    col[..., 0] = 0.06
    col[..., 1] = 0.11
    col[..., 2] = 0.25
    grid = ((xx % 32) < 2) | ((yy % 32) < 2)
    frame = (xx < 6) | (xx >= w - 6) | (yy < 6) | (yy >= h - 6)
    col[..., :3] = np.where(grid[..., None], np.array([0.55, 0.62, 0.72]), col[..., :3])
    col[..., :3] = np.where(frame[..., None], np.array([0.68, 0.71, 0.76]), col[..., :3])
    return make_image("mh_solar_panel", col, "sRGB")


def make_plate_texture():
    # Crisp German EU license plate block (blue Euro band + white field + dark mock glyphs "SL OS 247")
    w, h = 256, 64
    col = np.ones((h, w, 4), dtype=np.float32)
    col[..., :3] = np.array([0.95, 0.96, 0.97])
    # Dark outer border
    border = 4
    col[:border, :, :3] = 0.10
    col[-border:, :, :3] = 0.10
    col[:, :border, :3] = 0.10
    col[:, -border:, :3] = 0.10
    # Left EU blue strip
    col[border:-border, border:40, :3] = np.array([0.08, 0.24, 0.62])
    # Tiny white "D" bar mark & crisp dark character bars representing SL OS 247
    col[34:50, 16:28, :3] = np.array([0.95, 0.96, 0.97])
    col[38:46, 20:24, :3] = np.array([0.08, 0.24, 0.62])
    blocks = [
        (56, 68), (74, 86),         # SL
        (108, 122), (128, 140),     # OS
        (164, 178), (186, 200), (208, 222),  # 247
    ]
    for x0, x1 in blocks:
        col[16:48, x0:x1, :3] = 0.09
        col[24:40, x0 + 4 : x1 - 4, :3] = 0.95
    # Break open a few strokes so glyphs read like letters
    col[28:36, 56:62, :3] = 0.95
    col[16:38, 78:86, :3] = 0.95
    col[28:36, 128:134, :3] = 0.95
    col[24:48, 208:216, :3] = 0.95
    # Round TüV / SH seal dots
    yy, xx = np.mgrid[0:h, 0:w]
    d1 = (xx - 97) ** 2 + (yy - 24) ** 2 < 36
    d2 = (xx - 97) ** 2 + (yy - 42) ** 2 < 36
    col[d1, :3] = np.array([0.16, 0.42, 0.72])
    col[d2, :3] = np.array([0.82, 0.56, 0.14])
    return make_image("mh_plate_sl", col, "sRGB")


def make_mat(name, base_color, metallic=0.0, roughness=0.5, albedo_img=None, emissive=None):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = nt.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = (*base_color, 1.0)
    bsdf.inputs["Metallic"].default_value = metallic
    bsdf.inputs["Roughness"].default_value = roughness
    if emissive is not None and "Emission Color" in bsdf.inputs:
        bsdf.inputs["Emission Color"].default_value = (*emissive, 1.0)
        bsdf.inputs["Emission Strength"].default_value = 0.65
    if albedo_img is not None:
        tex = nt.nodes.new("ShaderNodeTexImage")
        tex.image = albedo_img
        nt.links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])
    return mat


def ensure_single_uv(obj, uv_func=None):
    mesh = obj.data
    if not mesh.uv_layers:
        mesh.uv_layers.new(name="UVMap")
    else:
        while len(mesh.uv_layers) > 1:
            mesh.uv_layers.remove(mesh.uv_layers[-1])
        mesh.uv_layers[0].name = "UVMap"
    if uv_func is not None:
        bm = bmesh.new()
        bm.from_mesh(mesh)
        uv_layer = bm.loops.layers.uv.get("UVMap") or bm.loops.layers.uv.new("UVMap")
        for f in bm.faces:
            for loop in f.loops:
                loop[uv_layer].uv = uv_func(loop.vert.co, f.normal)
        bm.to_mesh(mesh)
        bm.free()


def box_uv(obj, scale=0.6):
    def fn(co, n):
        ax, ay, az = abs(n.x), abs(n.y), abs(n.z)
        if az >= ax and az >= ay:
            return (co.x * scale, co.y * scale)
        if ax >= ay:
            return (co.y * scale, co.z * scale)
        return (co.x * scale, co.z * scale)

    ensure_single_uv(obj, fn)


def make_profile_shell(name, profile_yz, width, mat, bevel_w=0.08, bevel_segs=2):
    """Extrude a closed 2D (Y=forward, Z=up) silhouette symmetrically along X."""
    bm = bmesh.new()
    hw = width * 0.5
    left = [bm.verts.new((-hw, y, z)) for (y, z) in profile_yz]
    right = [bm.verts.new((hw, y, z)) for (y, z) in profile_yz]
    n = len(profile_yz)
    bm.faces.new(left)
    bm.faces.new(list(reversed(right)))
    for i in range(n):
        j = (i + 1) % n
        bm.faces.new((left[i], left[j], right[j], right[i]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(obj)
    obj.data.materials.append(mat)
    if bevel_w > 0:
        mod = obj.modifiers.new("Bevel", "BEVEL")
        mod.width = bevel_w
        mod.segments = bevel_segs
        mod.limit_method = "ANGLE"
        mod.angle_limit = math.radians(24)
        bpy.context.view_layer.objects.active = obj
        bpy.ops.object.modifier_apply(modifier="Bevel")
    for p in obj.data.polygons:
        p.use_smooth = True
    box_uv(obj, 0.35)
    return obj


def add_rounded_box(name, size, loc, rot=(0, 0, 0), mat=None, bevel_w=0.02, segs=1, planar_uv=False):
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=loc, rotation=rot)
    obj = bpy.context.active_object
    obj.name = name
    obj.scale = size
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    if bevel_w > 0:
        mod = obj.modifiers.new("Bevel", "BEVEL")
        mod.width = bevel_w
        mod.segments = segs
        bpy.context.view_layer.objects.active = obj
        bpy.ops.object.modifier_apply(modifier="Bevel")
    for p in obj.data.polygons:
        p.use_smooth = bevel_w > 0.008
    if mat:
        obj.data.materials.append(mat)
    if planar_uv:
        sx, sy, sz = size
        ensure_single_uv(obj, lambda co, _n: (co.x / max(sx, 1e-4) + 0.5, co.y / max(sy, 1e-4) + 0.5))
    else:
        box_uv(obj, 0.7)
    return obj


def add_oriented_plate(name, size, loc, normal_dir, mat):
    """Add a flat horizontal quad mapped cleanly 0..1 across its face (e.g., German license plates)."""
    w, h = size[0], size[1]
    bm = bmesh.new()
    # Build directly horizontal in X-Z plane facing +Y (front) or -Y (rear)
    front = normal_dir[1] >= 0
    if front:
        v0 = bm.verts.new((-w * 0.5, 0, -h * 0.5))
        v1 = bm.verts.new((w * 0.5, 0, -h * 0.5))
        v2 = bm.verts.new((w * 0.5, 0, h * 0.5))
        v3 = bm.verts.new((-w * 0.5, 0, h * 0.5))
        uvs = [(1.0, 0.0), (0.0, 0.0), (0.0, 1.0), (1.0, 1.0)]
    else:
        v0 = bm.verts.new((-w * 0.5, 0, -h * 0.5))
        v1 = bm.verts.new((w * 0.5, 0, -h * 0.5))
        v2 = bm.verts.new((w * 0.5, 0, h * 0.5))
        v3 = bm.verts.new((-w * 0.5, 0, h * 0.5))
        uvs = [(0.0, 0.0), (1.0, 0.0), (1.0, 1.0), (0.0, 1.0)]
    f = bm.faces.new((v0, v1, v2, v3))
    uv_l = bm.loops.layers.uv.new("UVMap")
    for loop, uv in zip(f.loops, uvs):
        loop[uv_l].uv = uv
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(obj)
    obj.location = loc
    obj.data.materials.append(mat)
    ensure_single_uv(obj)
    return obj


def add_wheel(tag, wx, wy, r_tire, tire_w, mat_tire, mat_alloy, mat_dark):
    objs = []
    # Rubber tire cylinder aligned along X
    bpy.ops.mesh.primitive_cylinder_add(vertices=24, radius=r_tire, depth=tire_w, location=(wx, wy, r_tire), rotation=(0, math.pi / 2, 0))
    tire = bpy.context.active_object
    tire.name = f"Tire_{tag}"
    for p in tire.data.polygons:
        p.use_smooth = abs(p.normal.x) < 0.7
    mod = tire.modifiers.new("Bevel", "BEVEL")
    mod.width = 0.025
    mod.segments = 1
    bpy.ops.object.modifier_apply(modifier="Bevel")
    tire.data.materials.append(mat_tire)
    box_uv(tire, 1.0)
    objs.append(tire)

    # Alloy wheel rim face
    side = 1 if wx >= 0 else -1
    bpy.ops.mesh.primitive_cylinder_add(vertices=18, radius=r_tire * 0.62, depth=tire_w + 0.022, location=(wx, wy, r_tire), rotation=(0, math.pi / 2, 0))
    rim = bpy.context.active_object
    rim.name = f"Rim_{tag}"
    rim.data.materials.append(mat_alloy)
    box_uv(rim, 1.2)
    objs.append(rim)

    # 5 alloy spokes + center cap on outer side
    hub_x = wx + side * (tire_w * 0.5 + 0.015)
    for k in range(5):
        a = k * math.tau / 5.0
        sy = wy + math.cos(a) * r_tire * 0.30
        sz = r_tire + math.sin(a) * r_tire * 0.30
        sp = add_rounded_box(f"Spoke_{tag}_{k}", (0.022, 0.048, r_tire * 0.52), (hub_x, sy, sz), rot=(a + math.pi / 2, 0, 0), mat=mat_dark if False else mat_alloy, bevel_w=0.005, segs=1)
        objs.append(sp)
    bpy.ops.mesh.primitive_cylinder_add(vertices=12, radius=0.055, depth=0.032, location=(hub_x, wy, r_tire), rotation=(0, math.pi / 2, 0))
    cap = bpy.context.active_object
    cap.data.materials.append(mat_dark)
    box_uv(cap, 1.5)
    objs.append(cap)
    return objs


def add_wheel_arch(tag, side, wy, width, r_tire, mat_dark):
    """Dark flared wheel arch lip + recessed well backing around each tire."""
    objs = []
    ax = side * (width * 0.5 + 0.015)
    r_arch = r_tire + 0.065
    segs = 10
    bm = bmesh.new()
    thick = 0.055
    depth = 0.09
    inner_f, outer_f, inner_b, outer_b = [], [], [], []
    for i in range(segs + 1):
        a = math.pi * (i / segs)
        dy = math.cos(a)
        dz = math.sin(a)
        inner_f.append(bm.verts.new((ax - side * depth, wy + dy * r_arch, r_tire + dz * r_arch)))
        outer_f.append(bm.verts.new((ax - side * depth, wy + dy * (r_arch + thick), r_tire + dz * (r_arch + thick))))
        inner_b.append(bm.verts.new((ax + side * 0.025, wy + dy * r_arch, r_tire + dz * r_arch)))
        outer_b.append(bm.verts.new((ax + side * 0.025, wy + dy * (r_arch + thick), r_tire + dz * (r_arch + thick))))
    for i in range(segs):
        bm.faces.new((inner_b[i], outer_b[i], outer_b[i + 1], inner_b[i + 1]))
        bm.faces.new((outer_f[i], outer_b[i], outer_b[i + 1], outer_f[i + 1]))
        bm.faces.new((inner_f[i], inner_f[i + 1], inner_b[i + 1], inner_b[i]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new(f"Arch_{tag}")
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(f"Arch_{tag}", mesh)
    bpy.context.scene.collection.objects.link(obj)
    obj.data.materials.append(mat_dark)
    for p in obj.data.polygons:
        p.use_smooth = True
    box_uv(obj, 1.0)
    objs.append(obj)
    return objs


def add_framed_window(tag, loc, size, normal_dir, mat_frame, mat_glass, frame_t=0.04):
    """Flush Seitz-style framed motorhome window."""
    objs = []
    # Orientation: base face lies in X-Z with normal pointing along -Y, rotated to normal_dir
    w, h = size
    bm_frame = bmesh.new()
    # Slight rounded outer frame box
    bmesh.ops.create_cube(bm_frame, size=1.0, matrix=Matrix.Diagonal((w + frame_t * 2, 0.036, h + frame_t * 2, 1.0)))
    m_f = bpy.data.meshes.new(f"WinFrame_{tag}")
    bm_frame.to_mesh(m_f)
    bm_frame.free()
    f_obj = bpy.data.objects.new(f"WinFrame_{tag}", m_f)
    bpy.context.scene.collection.objects.link(f_obj)
    f_obj.data.materials.append(mat_frame)

    bm_g = bmesh.new()
    bmesh.ops.create_cube(bm_g, size=1.0, matrix=Matrix.Diagonal((w, 0.044, h, 1.0)))
    m_g = bpy.data.meshes.new(f"WinGlass_{tag}")
    bm_g.to_mesh(m_g)
    bm_g.free()
    g_obj = bpy.data.objects.new(f"WinGlass_{tag}", m_g)
    bpy.context.scene.collection.objects.link(g_obj)
    g_obj.data.materials.append(mat_glass)

    quat = Vector((0, -1, 0)).rotation_difference(Vector(normal_dir).normalized())
    for o in (f_obj, g_obj):
        o.location = loc
        o.rotation_mode = "QUATERNION"
        o.rotation_quaternion = quat
        bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
        box_uv(o, 1.0)
        objs.append(o)
    return objs


def join_and_name(objs, name):
    bpy.ops.object.select_all(action="DESELECT")
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.object.join()
    res = bpy.context.active_object
    res.name = name
    # CRITICAL: Apply location too so every exported asset has exact origin (0, 0, 0)!
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    ensure_single_uv(res)
    return res


def add_common_details(objs, spec, mats):
    w = spec["w"]
    front_y = spec["front_y"]
    rear_y = spec["rear_y"]
    cab_w = spec["cab_w"]
    roof_z = spec["roof_z"]

    # Front sculpted bumper, intake grille, headlights & EU license plate (facing +Y)
    objs.append(add_rounded_box("Bumper_F", (w * 0.94, 0.22, 0.34), (0, front_y - 0.04, 0.44), mat=mats["trim"], bevel_w=0.045, segs=2))
    objs.append(add_rounded_box("Grille", (cab_w * 0.54, 0.09, 0.26), (0, front_y + 0.02, 0.86), mat=mats["trim"], bevel_w=0.02, segs=1))
    # Chrome slat accents across grille
    for gz in (0.80, 0.86, 0.92):
        objs.append(add_rounded_box(f"GrilleSlat_{gz}", (cab_w * 0.50, 0.03, 0.018), (0, front_y + 0.06, gz), mat=mats["alloy"], bevel_w=0.004, segs=1))
    objs.append(add_oriented_plate("Plate_F", (0.52, 0.125), (0, front_y + 0.075, 0.46), (0, 1, 0), mats["plate"]))

    # Rear bumper, taillights, license plate & bike rack (facing -Y)
    objs.append(add_rounded_box("Bumper_R", (w * 0.95, 0.18, 0.30), (0, rear_y + 0.03, 0.44), mat=mats["trim"], bevel_w=0.04, segs=2))
    objs.append(add_oriented_plate("Plate_R", (0.52, 0.125), (0, rear_y - 0.068, 0.46), (0, -1, 0), mats["plate"]))
    objs.append(add_rounded_box("BikeRail_V", (1.20, 0.045, 0.72), (0, rear_y - 0.06, 1.38), mat=mats["alloy"], bevel_w=0.008, segs=1))
    objs.append(add_rounded_box("BikeTray", (1.38, 0.36, 0.05), (0, rear_y - 0.22, 1.04), mat=mats["alloy"], bevel_w=0.008, segs=1))
    for bx in (-0.54, 0.54):
        objs.append(add_rounded_box(f"BikeStrut_{bx}", (0.04, 0.32, 0.04), (bx, rear_y - 0.16, 1.66), mat=mats["alloy"], bevel_w=0.006, segs=1))

    for side in (-1, 1):
        # Headlights
        objs.append(add_rounded_box(f"HL_{side}", (0.36, 0.12, 0.16), (side * cab_w * 0.41, front_y - 0.02, 0.90), mat=mats["headlight"], bevel_w=0.02, segs=1))
        # Ruby taillights
        objs.append(add_rounded_box(f"TL_{side}", (0.16, 0.09, 0.38), (side * w * 0.43, rear_y + 0.01, 0.92), mat=mats["taillight"], bevel_w=0.018, segs=1))
        # Wing mirrors
        my = spec["ws_y"] - 0.26
        objs.append(add_rounded_box(f"MirrorArm_{side}", (0.24, 0.045, 0.045), (side * (cab_w * 0.5 + 0.18), my, 1.48), mat=mats["trim"], bevel_w=0.008, segs=1))
        objs.append(add_rounded_box(f"MirrorHead_{side}", (0.085, 0.15, 0.30), (side * (cab_w * 0.5 + 0.29), my + 0.04, 1.54), mat=mats["trim"], bevel_w=0.02, segs=1))

    # Panoramic front windshield (tilted back toward -Y)
    objs.extend(
        add_framed_window(
            "Windshield",
            (0, spec["ws_y"], spec["ws_z"]),
            (cab_w * 0.92, spec["ws_h"]),
            (0, spec["ws_ny"], spec["ws_nz"]),
            mats["trim"],
            mats["glass"],
            frame_t=0.045,
        )
    )

    # 4 detailed wheels + dark flared wheel arches (flush at Z = 0.0)
    r_tire = 0.35
    for ay_idx, ay in enumerate(spec["axles_y"]):
        for side in (-1, 1):
            wx = side * (w * 0.455)
            objs.extend(add_wheel(f"{ay_idx}_{side}", wx, ay, r_tire, 0.24, mats["tire"], mats["alloy"], mats["trim"]))
            objs.extend(add_wheel_arch(f"{ay_idx}_{side}", side, ay, w, r_tire, mats["trim"]))

    # Side cab windows, livery accent stripes, entry door, and living windows (MH_WindowLit swaps at night!)
    for side in (-1, 1):
        sx = side * (w * 0.5 + 0.008)
        # Cab side window
        objs.extend(
            add_framed_window(
                f"CabWin_{side}",
                (side * (cab_w * 0.5 + 0.085), spec["ws_y"] - 0.68, 1.66),
                (0.76, 0.54),
                (side, 0, 0),
                mats["trim"],
                mats["glass"],
                frame_t=0.03,
            )
        )
        # Sleek curved-edge livery accent stripe (tinted per spot via MH_Accent)
        objs.append(
            add_rounded_box(
                f"Accent_{side}",
                (0.028, spec["length"] * 0.62, 0.22),
                (sx + side * 0.012, -0.58, 1.24),
                mat=mats["accent"],
                bevel_w=0.005,
                segs=1,
            )
        )
        # Main living cabin window (MH_WindowLit -> warm interior glow at night)
        objs.extend(
            add_framed_window(
                f"LivWin_{side}",
                (sx, -0.18, 1.82),
                (1.12, 0.56),
                (side, 0, 0),
                mats["trim"],
                mats["window_lit"],
                frame_t=0.038,
            )
        )
        # Rear bedroom window
        objs.extend(
            add_framed_window(
                f"BedWin_{side}",
                (sx, -1.96, 1.84),
                (0.90, 0.52),
                (side, 0, 0),
                mats["trim"],
                mats["glass"],
                frame_t=0.035,
            )
        )

    # Living entry door outline on right (+X) side
    objs.append(add_rounded_box("EntryDoorFrame", (0.032, 0.66, 1.82), (w * 0.5 + 0.005, 0.80, 1.38), mat=mats["trim"], bevel_w=0.006, segs=1))
    objs.append(add_rounded_box("EntryDoorPanel", (0.038, 0.58, 1.74), (w * 0.5 + 0.008, 0.80, 1.38), mat=mats["body"], bevel_w=0.005, segs=1))
    objs.append(add_rounded_box("EntryHandle", (0.045, 0.14, 0.032), (w * 0.5 + 0.025, 0.58, 1.28), mat=mats["trim"], bevel_w=0.005, segs=1))

    # Rear wall window
    objs.extend(
        add_framed_window(
            "RearWin",
            (0, rear_y - 0.008, 1.98),
            (1.12, 0.52),
            (0, -1, 0),
            mats["trim"],
            mats["glass"],
            frame_t=0.035,
        )
    )

    # Roof cassette (right flank), Heki skylight & solar panel
    objs.append(add_rounded_box("AwningCassette", (0.14, spec["length"] * 0.56, 0.13), (w * 0.48, -0.58, roof_z - 0.16), mat=mats["trim"], bevel_w=0.02, segs=1))
    if not spec.get("skip_roof_props"):
        objs.append(add_rounded_box("Heki", (0.76, 0.58, 0.11), (0, -0.05, roof_z + 0.04), mat=mats["body"], bevel_w=0.028, segs=1))
        objs.append(add_rounded_box("Solar", (1.06, 0.68, 0.045), (0, -1.45, roof_z + 0.025), mat=mats["solar"], bevel_w=0.006, segs=1, planar_uv=True))


def build_semi(mats):
    # Teilintegrierter (L=6.90 m, W=2.26 m, H=2.88 m)
    profile = [
        (-3.45, 0.36),
        (2.70, 0.32),
        (3.40, 0.46),
        (3.45, 0.84),
        (3.22, 1.20),
        (2.50, 1.32),
        (1.82, 2.26),
        (1.22, 2.74),
        (0.32, 2.86),
        (-3.36, 2.84),
        (-3.45, 2.54),
    ]
    objs = [make_profile_shell("SemiShell", profile, 2.20, mats["body"], bevel_w=0.085, bevel_segs=2)]
    # Sleek Skyroof skylight recessed on the sloped Hutze fairing
    objs.extend(
        add_framed_window(
            "Skyroof",
            (0, 1.54, 2.54),
            (1.18, 0.46),
            (0, 0.54, 0.84),
            mats["trim"],
            mats["glass"],
            frame_t=0.035,
        )
    )
    spec = {
        "w": 2.26,
        "length": 6.90,
        "cab_w": 1.78,
        "front_y": 3.43,
        "rear_y": -3.45,
        "ws_y": 2.18,
        "ws_z": 1.80,
        "ws_h": 1.10,
        "ws_ny": 0.92,
        "ws_nz": 0.70,
        "axles_y": [2.06, -1.66],
        "roof_z": 2.86,
    }
    add_common_details(objs, spec, mats)
    return join_and_name(objs, "Motorhome_Semi")


def build_alcove(mats):
    # Alkoven-Wohnmobil (L=6.76 m, W=2.30 m, H=3.16 m)
    profile = [
        (-3.38, 0.36),
        (2.65, 0.32),
        (3.34, 0.46),
        (3.38, 0.84),
        (3.16, 1.20),
        (2.48, 1.32),
        (1.86, 2.18),
        (2.74, 2.34),
        (2.98, 2.68),
        (2.82, 3.04),
        (2.18, 3.15),
        (-3.30, 3.14),
        (-3.38, 2.84),
    ]
    objs = [make_profile_shell("AlcoveShell", profile, 2.24, mats["body"], bevel_w=0.09, bevel_segs=2)]
    for side in (-1, 1):
        objs.extend(
            add_framed_window(
                f"AlcWin_{side}",
                (side * 1.13, 2.18, 2.74),
                (0.58, 0.36),
                (side, 0, 0),
                mats["trim"],
                mats["glass"],
                frame_t=0.03,
            )
        )
    spec = {
        "w": 2.30,
        "length": 6.76,
        "cab_w": 1.80,
        "front_y": 3.36,
        "rear_y": -3.38,
        "ws_y": 2.18,
        "ws_z": 1.78,
        "ws_h": 1.02,
        "ws_ny": 0.86,
        "ws_nz": 0.62,
        "axles_y": [2.00, -1.58],
        "roof_z": 3.15,
    }
    add_common_details(objs, spec, mats)
    return join_and_name(objs, "Motorhome_Alcove")


def build_van(mats):
    # Kastenwagen / Campervan (L=5.96 m, W=2.04 m, H=2.50 m)
    profile = [
        (-2.96, 0.32),
        (2.26, 0.29),
        (2.94, 0.42),
        (2.98, 0.84),
        (2.74, 1.24),
        (2.04, 2.16),
        (1.44, 2.48),
        (-2.78, 2.48),
        (-2.96, 2.24),
    ]
    objs = [make_profile_shell("VanShell", profile, 1.98, mats["body"], bevel_w=0.10, bevel_segs=2)]
    # Protective matte black side rubbing strip & sliding-door rail crease
    for side in (-1, 1):
        objs.append(add_rounded_box(f"VanRub_{side}", (0.04, 4.40, 0.14), (side * 1.005, -0.35, 0.72), mat=mats["trim"], bevel_w=0.012, segs=1))
    objs.append(add_rounded_box("SlideRail", (0.032, 1.90, 0.036), (1.005, -0.68, 1.48), mat=mats["trim"], bevel_w=0.005, segs=1))
    spec = {
        "w": 2.04,
        "length": 5.96,
        "cab_w": 1.68,
        "front_y": 2.96,
        "rear_y": -2.96,
        "ws_y": 2.40,
        "ws_z": 1.72,
        "ws_h": 1.12,
        "ws_ny": 0.92,
        "ws_nz": 0.71,
        "axles_y": [1.84, -1.52],
        "roof_z": 2.48,
        "skip_roof_props": True,
    }
    add_common_details(objs, spec, mats)
    return join_and_name(objs, "Motorhome_Van")


def build_awning_set(mats):
    # Anchored at X = 0 (right vehicle wall), Y = 0 (centered along awning span), Z = 0 (ground)
    objs = []
    cw = 2.05
    cl = 3.60
    h_wall = 2.44
    h_out = 2.18
    tilt = math.atan2(h_wall - h_out, cw)
    canopy = add_rounded_box("AwningCanvas", (cw, cl, 0.028), (cw * 0.5, 0, (h_wall + h_out) * 0.5), rot=(0, tilt, 0), mat=mats["awning"], bevel_w=0.004, segs=1, planar_uv=True)
    objs.append(canopy)
    # Front aluminum lead rail & valance lip
    objs.append(add_rounded_box("LeadRail", (0.075, cl + 0.04, 0.085), (cw, 0, h_out), mat=mats["alloy"], bevel_w=0.012, segs=1))
    # Two slender telescopic support legs reaching cleanly to Z = 0.0
    for ly in (-cl * 0.44, cl * 0.44):
        bpy.ops.mesh.primitive_cylinder_add(vertices=8, radius=0.024, depth=h_out, location=(cw - 0.06, ly, h_out * 0.5))
        leg = bpy.context.active_object
        leg.data.materials.append(mats["alloy"])
        box_uv(leg, 1.0)
        objs.append(leg)
        objs.append(add_rounded_box(f"LegFoot_{ly}", (0.10, 0.10, 0.025), (cw - 0.06, ly, 0.0125), mat=mats["trim"], bevel_w=0.004, segs=1))
        # Diagonal awning rafter arm
        objs.append(add_rounded_box(f"Rafter_{ly}", (cw, 0.04, 0.045), (cw * 0.5, ly, (h_wall + h_out) * 0.5 - 0.03), rot=(0, tilt, 0), mat=mats["alloy"], bevel_w=0.006, segs=1))

    # Compact folding aluminum camping table in center
    objs.append(add_rounded_box("CampTableTop", (0.68, 1.02, 0.032), (1.06, 0, 0.72), mat=mats["body"], bevel_w=0.01, segs=1))
    for tx in (0.78, 1.34):
        for ty in (-0.42, 0.42):
            objs.append(add_rounded_box(f"TableLeg_{tx}_{ty}", (0.028, 0.028, 0.70), (tx, ty, 0.35), mat=mats["alloy"], bevel_w=0.004, segs=1))

    # Two sculpted blue folding camping chairs
    for ci, cy in enumerate((-0.82, 0.82)):
        cx = 1.08
        objs.append(add_rounded_box(f"ChairSeat_{ci}", (0.46, 0.46, 0.045), (cx, cy, 0.43), mat=mats["chair_blue"], bevel_w=0.012, segs=1))
        objs.append(add_rounded_box(f"ChairBack_{ci}", (0.46, 0.048, 0.54), (cx, cy - 0.21, 0.69), rot=(math.radians(-12), 0, 0), mat=mats["chair_blue"], bevel_w=0.012, segs=1))
        for lx in (-0.21, 0.21):
            for ly in (-0.19, 0.19):
                objs.append(add_rounded_box(f"ChairLeg_{ci}_{lx}_{ly}", (0.022, 0.022, 0.42), (cx + lx, cy + ly, 0.21), mat=mats["alloy"], bevel_w=0.003, segs=1))
            objs.append(add_rounded_box(f"ChairArm_{ci}_{lx}", (0.045, 0.42, 0.025), (cx + lx, cy - 0.02, 0.62), mat=mats["trim"], bevel_w=0.005, segs=1))

    return join_and_name(objs, "Motorhome_AwningSet")


def build_poptop(mats):
    # Wedge-shaped Aufstelldach tent resting on campervan roof (Z = 0)
    objs = []
    # Wedge canvas tent body (taller at front +Y, hinged at rear -Y)
    bm = bmesh.new()
    hw = 0.72
    y_back, y_front = -1.25, 1.25
    z_bot = 0.0
    z_top_back, z_top_front = 0.08, 0.78
    v = [
        bm.verts.new((-hw, y_back, z_bot)),
        bm.verts.new((hw, y_back, z_bot)),
        bm.verts.new((hw, y_front, z_bot)),
        bm.verts.new((-hw, y_front, z_bot)),
        bm.verts.new((-hw, y_back, z_top_back)),
        bm.verts.new((hw, y_back, z_top_back)),
        bm.verts.new((hw, y_front, z_top_front)),
        bm.verts.new((-hw, y_front, z_top_front)),
    ]
    bm.faces.new((v[0], v[3], v[2], v[1]))
    bm.faces.new((v[4], v[5], v[6], v[7]))
    bm.faces.new((v[0], v[1], v[5], v[4]))
    bm.faces.new((v[2], v[3], v[7], v[6]))
    bm.faces.new((v[1], v[2], v[6], v[5]))
    bm.faces.new((v[3], v[0], v[4], v[7]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    m = bpy.data.meshes.new("PopTent")
    bm.to_mesh(m)
    bm.free()
    tent = bpy.data.objects.new("PopTent", m)
    bpy.context.scene.collection.objects.link(tent)
    tent.data.materials.append(mats["canvas"])
    box_uv(tent, 0.8)
    objs.append(tent)

    # Dark mesh ventilation windows on sides & front of tent
    for side in (-1, 1):
        objs.append(add_rounded_box(f"PopMesh_{side}", (0.025, 0.78, 0.28), (side * (hw + 0.004), 0.56, 0.42), mat=mats["trim"], bevel_w=0.004, segs=1))
    # Beveled fiberglass roof lid (MH_Body so it matches van color!)
    lid_tilt = math.atan2(z_top_front - z_top_back, y_front - y_back)
    objs.append(add_rounded_box("PopLid", (1.58, 2.74, 0.075), (0, 0.0, (z_top_front + z_top_back) * 0.5 + 0.03), rot=(lid_tilt, 0, 0), mat=mats["body"], bevel_w=0.026, segs=2))
    return join_and_name(objs, "Motorhome_PopTop")


def build_all():
    awning_img = make_awning_texture()
    solar_img = make_solar_texture()
    plate_img = make_plate_texture()

    mats = {
        "body": make_mat("MH_Body", (0.94, 0.94, 0.95), metallic=0.14, roughness=0.38),
        "accent": make_mat("MH_Accent", (0.92, 0.92, 0.92), metallic=0.20, roughness=0.40),
        "trim": make_mat("MH_TrimDark", (0.14, 0.16, 0.19), metallic=0.12, roughness=0.72),
        "glass": make_mat("MH_Glass", (0.07, 0.12, 0.18), metallic=0.72, roughness=0.12),
        "window_lit": make_mat("MH_WindowLit", (0.09, 0.14, 0.20), metallic=0.68, roughness=0.14),
        "tire": make_mat("MH_Tire", (0.09, 0.10, 0.11), metallic=0.0, roughness=0.92),
        "alloy": make_mat("MH_Alloy", (0.76, 0.79, 0.84), metallic=0.84, roughness=0.28),
        "headlight": make_mat("MH_Headlight", (0.98, 0.96, 0.88), metallic=0.22, roughness=0.16, emissive=(0.45, 0.42, 0.34)),
        "taillight": make_mat("MH_Taillight", (0.72, 0.08, 0.07), metallic=0.18, roughness=0.28),
        "plate": make_mat("MH_Plate", (0.95, 0.95, 0.95), metallic=0.05, roughness=0.50, albedo_img=plate_img),
        "solar": make_mat("MH_Solar", (0.08, 0.14, 0.28), metallic=0.55, roughness=0.22, albedo_img=solar_img),
        "awning": make_mat("MH_Awning", (0.9, 0.9, 0.9), metallic=0.0, roughness=0.82, albedo_img=awning_img),
        "chair_blue": make_mat("MH_ChairBlue", (0.15, 0.44, 0.74), metallic=0.0, roughness=0.78),
        "canvas": make_mat("MH_Canvas", (0.22, 0.25, 0.29), metallic=0.0, roughness=0.94),
    }

    semi = build_semi(mats)
    alcove = build_alcove(mats)
    van = build_van(mats)
    awning = build_awning_set(mats)
    poptop = build_poptop(mats)

    all_objs = [semi, alcove, van, awning, poptop]
    bpy.ops.object.select_all(action="DESELECT")
    for o in all_objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = semi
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

    # Side-by-side preview render (offset ONLY after export!)
    semi.location.x = -5.4
    awning.location = (-5.4 + 1.13, -0.58, 0.0)
    alcove.location.x = 0.0
    van.location.x = 4.6
    poptop.location = (4.6, -0.35, 2.46)

    scene = bpy.context.scene
    engines = [item.identifier for item in bpy.types.RenderSettings.bl_rna.properties["engine"].enum_items]
    scene.render.engine = "BLENDER_EEVEE" if "BLENDER_EEVEE" in engines else ("BLENDER_EEVEE_NEXT" if "BLENDER_EEVEE_NEXT" in engines else "CYCLES")
    scene.render.resolution_x = 1280
    scene.render.resolution_y = 640
    scene.render.image_settings.file_format = "PNG"
    scene.render.filepath = PREVIEW_PNG

    world = bpy.data.worlds.new("CampWorld")
    scene.world = world
    world.use_nodes = True
    bg = world.node_tree.nodes.get("Background")
    if bg:
        bg.inputs["Color"].default_value = (0.58, 0.74, 0.92, 1.0)
        bg.inputs["Strength"].default_value = 1.05

    bpy.ops.mesh.primitive_plane_add(size=40.0, location=(0, 0, 0))
    ground = bpy.context.active_object
    ground.data.materials.append(make_mat("PreviewGrass", (0.36, 0.50, 0.24), roughness=0.94))

    sun = bpy.data.lights.new("Sun", type="SUN")
    sun.energy = 4.8
    sun.color = (1.0, 0.95, 0.85)
    so = bpy.data.objects.new("Sun", sun)
    so.rotation_euler = (math.radians(48), math.radians(-16), math.radians(32))
    scene.collection.objects.link(so)

    cam = bpy.data.cameras.new("Cam")
    cam.lens = 30
    co = bpy.data.objects.new("Cam", cam)
    co.location = (1.6, 13.8, 3.8)
    co.rotation_euler = (Vector((-0.4, 0.0, 1.35)) - co.location).to_track_quat("-Z", "Y").to_euler()
    scene.collection.objects.link(co)
    scene.camera = co

    os.makedirs(os.path.dirname(PREVIEW_PNG), exist_ok=True)
    bpy.ops.render.render(write_still=True)
    print(f"PREVIEW: {PREVIEW_PNG}")


if __name__ == "__main__":
    clear_scene()
    build_all()
