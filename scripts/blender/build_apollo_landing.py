"""Build museum-grade 1:1 Apollo lunar landing hardware in Blender 5.3.1:
  - Apollo_LM          (Grumman Lunar Module Eagle/Falcon/Challenger, ~7.0 m tall, 9.4 m footpad span)
  - Apollo_Flag        (Deployed US flag on telescopic L-rod, rippled vacuum fabric, 2.35 m tall)
  - Apollo_LRV         (Lunar Roving Vehicle / Moon Buggy for Apollo 15 & 17, 3.1 m x 2.1 m)
  - Apollo_Experiments (EASEP/ALSEP: LRRR laser retroreflector, passive seismic station, solar wind foil, TV camera tripod)

Coordinate convention (glTF converts Blender (x, y, z) -> Three.js (x, z, -y)):
  - Front boarding porch & 9-rung ladder face -Y in Blender (= +Z in Three.js, toward observer!)
  - Base footpads/wheels/legs rest flush at Blender Z = 0.0 (= Three.js Y = 0.0)
  - Every exported object has exact origin (0, 0, 0) and a single UV layer named "UVMap".

Output: /Users/jan/solarsystem/public/models/apollo_landing.glb
Preview: /Users/jan/.gemini/antigravity/brain/545ace0c-92da-46e0-8351-06972056279a/scratch/apollo_landing_preview.png
"""

import math
import os
import struct
import zlib

import bmesh
import bpy
import numpy as np
from mathutils import Vector

OUT_GLB = "/Users/jan/solarsystem/public/models/apollo_landing.glb"
SCRATCH_DIR = "/Users/jan/.gemini/antigravity/brain/545ace0c-92da-46e0-8351-06972056279a/scratch"
PREVIEW_PNG = os.path.join(SCRATCH_DIR, "apollo_landing_preview.png")
TEX_DIR = os.path.join(SCRATCH_DIR, "apollo_tex")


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


def make_kapton_textures():
    sz = 256
    yy, xx = np.mgrid[0:sz, 0:sz] / float(sz)
    rng = np.random.default_rng(1969)
    h = np.zeros((sz, sz), dtype=np.float32)
    for freq, amp in [(5, 0.36), (11, 0.28), (23, 0.20), (47, 0.12)]:
        ph1, ph2, ang = rng.uniform(0, math.tau), rng.uniform(0, math.tau), rng.uniform(0, math.pi)
        u = xx * math.cos(ang) + yy * math.sin(ang)
        v = -xx * math.sin(ang) + yy * math.cos(ang)
        h += np.abs(np.sin(u * math.tau * freq + ph1) * np.cos(v * math.tau * freq * 0.85 + ph2)) * amp
    h = (h - h.min()) / max(1e-6, h.max() - h.min())
    seam = ((np.abs((xx * 3) % 1.0 - 0.5) > 0.485) | (np.abs((yy * 3) % 1.0 - 0.5) > 0.485)).astype(np.float32)
    h = np.clip(h - seam * 0.22, 0, 1)
    col = np.ones((sz, sz, 4), dtype=np.float32)
    col[..., 0] = 0.84 + h * 0.15
    col[..., 1] = 0.60 + h * 0.18
    col[..., 2] = 0.14 + h * 0.08
    col[..., :3] *= (1.0 - seam[..., None] * 0.28)
    return make_image("ap_kapton_alb", col, "sRGB"), make_image("ap_kapton_nrm", height_to_normal(h, 4.8), "Non-Color")


def make_us_flag_texture():
    w, h = 256, 160
    col = np.ones((h, w, 4), dtype=np.float32)
    # 13 stripes (array row 0 is bottom -> flipped by write_png_rgba)
    for r in range(h):
        stripe = int((h - 1 - r) * 13 / h)
        if stripe % 2 == 0:
            col[r, :, :3] = np.array([0.74, 0.10, 0.14])
        else:
            col[r, :, :3] = np.array([0.96, 0.96, 0.96])
    # Blue canton at top-left (rows h*6//13 .. h, cols 0 .. w*0.40)
    c_bot = int(h * 6 / 13)
    c_right = int(w * 0.40)
    col[c_bot:, :c_right, :3] = np.array([0.08, 0.16, 0.42])
    # 50 stars arranged in staggered rows (9 rows: 6,5,6,5,6,5,6,5,6)
    yy, xx = np.mgrid[0:h, 0:w]
    for row_i in range(9):
        cnt = 6 if row_i % 2 == 0 else 5
        sy = c_bot + 7 + row_i * ((h - c_bot - 14) / 8.0)
        for col_i in range(cnt):
            sx = (10 if row_i % 2 == 0 else 19) + col_i * ((c_right - 20) / 5.0)
            m = (xx - sx) ** 2 + (yy - sy) ** 2 < 4.5
            col[m, :3] = np.array([0.97, 0.97, 0.98])
    return make_image("ap_us_flag", col, "sRGB")


def make_wire_wheel_texture():
    w, h = 256, 128
    yy, xx = np.mgrid[0:h, 0:w]
    diag1 = np.abs(np.sin((xx + yy) * 0.34)) < 0.22
    diag2 = np.abs(np.sin((xx - yy) * 0.34)) < 0.22
    chevron = (yy % 24 < 5) & (((xx // 20) % 2) == 0)
    mesh_hit = diag1 | diag2 | chevron
    col = np.ones((h, w, 4), dtype=np.float32)
    col[..., :3] = np.where(mesh_hit[..., None], np.array([0.62, 0.62, 0.60]), np.array([0.14, 0.14, 0.15]))
    return make_image("ap_wire_wheel", col, "sRGB")


def make_mat(name, base_color, metallic=0.0, roughness=0.5, albedo_img=None, normal_img=None, normal_str=0.85, double_sided=False):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = nt.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = (*base_color, 1.0)
    bsdf.inputs["Metallic"].default_value = metallic
    bsdf.inputs["Roughness"].default_value = roughness
    if double_sided:
        mat.use_backface_culling = False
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


def box_uv(obj, scale=0.55):
    def fn(co, n):
        ax, ay, az = abs(n.x), abs(n.y), abs(n.z)
        if az >= ax and az >= ay:
            return (co.x * scale, co.y * scale)
        if ax >= ay:
            return (co.y * scale, co.z * scale)
        return (co.x * scale, co.z * scale)

    ensure_single_uv(obj, fn)


def add_box(name, size, loc, rot=(0, 0, 0), mat=None, bevel_w=0.0):
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=loc, rotation=rot)
    obj = bpy.context.active_object
    obj.name = name
    obj.scale = size
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    if bevel_w > 0:
        mod = obj.modifiers.new("Bevel", "BEVEL")
        mod.width = bevel_w
        mod.segments = 1
        bpy.context.view_layer.objects.active = obj
        bpy.ops.object.modifier_apply(modifier="Bevel")
    if mat:
        obj.data.materials.append(mat)
    box_uv(obj, 0.55)
    return obj


def add_cyl(name, r1, r2, depth, verts, loc, rot=(0, 0, 0), mat=None, smooth=True):
    bpy.ops.mesh.primitive_cone_add(vertices=verts, radius1=r1, radius2=r2, depth=depth, end_fill_type="NGON", location=loc, rotation=rot)
    obj = bpy.context.active_object
    obj.name = name
    for p in obj.data.polygons:
        p.use_smooth = smooth and (abs(p.normal.z) < 0.7)
    if mat:
        obj.data.materials.append(mat)
    box_uv(obj, 0.6)
    return obj


def add_strut(name, p0, p1, radius, mat, verts=8):
    v0 = Vector(p0)
    v1 = Vector(p1)
    diff = v1 - v0
    mid = (v0 + v1) * 0.5
    bpy.ops.mesh.primitive_cylinder_add(vertices=verts, radius=radius, depth=diff.length, location=mid)
    obj = bpy.context.active_object
    obj.name = name
    obj.rotation_mode = "QUATERNION"
    obj.rotation_quaternion = diff.normalized().to_track_quat("Z", "Y")
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    if mat:
        obj.data.materials.append(mat)
    box_uv(obj, 0.7)
    return obj


def join_and_name(objs, name):
    bpy.ops.object.select_all(action="DESELECT")
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.object.join()
    res = bpy.context.active_object
    res.name = name
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    ensure_single_uv(res)
    return res


def build_lm(mats):
    objs = []
    # 1. Octagonal Descent Stage (gold Kapton MLI foil, Z = 1.60 .. 3.28 m)
    objs.append(add_cyl("LM_DescentCore", 2.15, 2.15, 1.68, 8, (0, 0, 2.44), rot=(0, 0, math.pi / 8), mat=mats["gold"], smooth=False))
    objs.append(add_cyl("LM_DescentTop", 2.22, 2.16, 0.14, 8, (0, 0, 3.32), rot=(0, 0, math.pi / 8), mat=mats["dark"], smooth=False))
    # Dark structural lower outrigger bays
    for i in range(4):
        a = i * math.pi / 2.0 + math.pi / 4.0
        objs.append(add_box(f"LM_Bay_{i}", (1.32, 0.36, 1.48), (math.cos(a) * 2.05, math.sin(a) * 2.05, 2.44), (0, 0, a + math.pi / 2), mat=mats["dark"]))
    # DPS descent engine bell underneath
    objs.append(add_cyl("LM_DPS_Bell", 0.86, 0.34, 1.12, 20, (0, 0, 1.06), mat=mats["dark"], smooth=True))
    objs.append(add_cyl("LM_DPS_Rim", 0.88, 0.88, 0.08, 20, (0, 0, 0.52), mat=mats["silver"], smooth=True))

    # 2. 4 Splayed tubular landing legs + gold dish footpads flush at Z = 0.0 + contact probes
    pad_r = 4.68
    for i in range(4):
        # Legs at N/S/E/W so front boarding porch & ladder sit on -Y leg!
        a = i * math.pi / 2.0 - math.pi / 2.0
        ux, uy = math.cos(a), math.sin(a)
        tx, ty = -uy, ux
        px, py = ux * pad_r, uy * pad_r
        # Circular gold dish footpad resting flush at Z = 0.0
        objs.append(add_cyl(f"Pad_{i}", 0.50, 0.32, 0.12, 16, (px, py, 0.06), mat=mats["gold"], smooth=True))
        # Contact probe wire
        objs.append(add_strut(f"Probe_{i}", (px + ux * 0.25, py + uy * 0.25, 0.04), (px + ux * 0.52, py + uy * 0.52, -0.02 if False else 0.92), 0.014, mats["silver"], 5))
        # Main angled primary strut
        objs.append(add_strut(f"LegMain_{i}", (px, py, 0.12), (ux * 2.15, uy * 2.15, 3.25), 0.085, mats["gold"], 8))
        # Secondary side A-frame struts to descent body
        for s in (-1, 1):
            objs.append(add_strut(f"LegMid_{i}_{s}", (px * 0.72 + tx * s * 0.04, py * 0.72 + ty * s * 0.04, 1.38), (ux * 2.05 + tx * s * 1.12, uy * 2.05 + ty * s * 1.12, 2.05), 0.052, mats["silver"], 6))
            objs.append(add_strut(f"LegBot_{i}_{s}", (px * 0.92, py * 0.92, 0.38), (ux * 2.02 + tx * s * 0.75, uy * 2.02 + ty * s * 0.75, 1.66), 0.045, mats["dark"], 6))

    # Front boarding porch & 9-rung descent ladder on -Y leg (facing Three.js +Z observer!)
    objs.append(add_box("LM_Porch", (1.28, 0.86, 0.08), (0, -2.55, 3.36), mat=mats["silver"]))
    for s in (-0.58, 0.58):
        objs.append(add_strut(f"PorchRail_{s}", (s, -2.92, 3.36), (s, -2.92, 4.16), 0.024, mats["silver"], 6))
        objs.append(add_strut(f"PorchBack_{s}", (s, -2.92, 4.16), (s, -1.95, 4.16), 0.024, mats["silver"], 6))
    # Angled ladder rails down front (-Y) leg
    for s in (-0.28, 0.28):
        objs.append(add_strut(f"LadderRail_{s}", (s, -4.42, 0.72), (s, -2.62, 3.36), 0.022, mats["silver"], 6))
    for k in range(9):
        t = k / 8.0
        ly = -4.34 + t * 1.62
        lz = 0.86 + t * 2.38
        objs.append(add_strut(f"Rung_{k}", (-0.28, ly, lz), (0.28, ly, lz), 0.016, mats["silver"], 5))

    # 3. Faceted asymmetrical Ascent Stage (Z = 3.40 .. 6.25 m)
    objs.append(add_box("LM_AscentMain", (2.68, 2.36, 2.28), (0, 0.15, 4.56), mat=mats["grey"], bevel_w=0.14))
    objs.append(add_box("LM_AscentFwd", (2.16, 1.48, 1.88), (0, -1.12, 4.66), mat=mats["silver"], bevel_w=0.12))
    objs.append(add_box("LM_AscentAft", (1.88, 1.32, 1.72), (0, 1.56, 4.46), mat=mats["dark"], bevel_w=0.08))
    # Side propellant tank blisters
    for s in (-1, 1):
        objs.append(add_cyl(f"LM_SideTank_{s}", 0.82, 0.68, 1.48, 12, (s * 1.58, 0.25, 4.46), rot=(0, math.pi / 2, 0), mat=mats["grey"], smooth=True))
    # Forward dark square egress hatch
    objs.append(add_box("LM_Hatch", (0.82, 0.08, 0.94), (0, -1.87, 4.18), mat=mats["dark"]))
    # Iconic canted triangular crew windows
    for s in (-1, 1):
        objs.append(add_box(f"LM_Window_{s}", (0.56, 0.10, 0.44), (s * 0.54, -1.86, 5.14), rot=(0.24, 0, s * -0.18), mat=mats["glass"]))
    # Overhead docking hatch cylinder
    objs.append(add_cyl("LM_DockHatch", 0.52, 0.52, 0.28, 16, (0, -0.35, 5.84), mat=mats["dark"], smooth=True))
    # S-band steerable parabolic dish antenna on roof mast
    objs.append(add_strut("LM_DishMast", (0.95, 0.22, 5.65), (1.35, 0.35, 6.45), 0.04, mats["silver"], 6))
    objs.append(add_cyl("LM_SBandDish", 0.48, 0.08, 0.24, 18, (1.42, 0.18, 6.56), rot=(0.65, -0.35, 0), mat=mats["white"], smooth=True))
    # Rendezvous radar dish
    objs.append(add_strut("LM_RRMast", (-0.52, -0.68, 5.58), (-0.52, -0.68, 6.32), 0.032, mats["dark"], 6))
    objs.append(add_cyl("LM_RRDish", 0.34, 0.08, 0.16, 16, (-0.52, -0.78, 6.36), rot=(1.2, 0, 0), mat=mats["gold"], smooth=True))
    # 4 quad RCS thruster clusters
    for sx in (-1, 1):
        for sy in (-1, 1):
            objs.append(add_box(f"RCS_Pod_{sx}_{sy}", (0.28, 0.28, 0.28), (sx * 1.66, sy * 1.05, 5.26), mat=mats["dark"]))
            objs.append(add_cyl(f"RCS_N_{sx}_{sy}", 0.06, 0.025, 0.22, 8, (sx * 1.66, sy * 1.05, 5.48), mat=mats["silver"]))
            objs.append(add_cyl(f"RCS_S_{sx}_{sy}", 0.06, 0.025, 0.22, 8, (sx * 1.66, sy * 1.05, 5.04), mat=mats["silver"]))
            objs.append(add_cyl(f"RCS_X_{sx}_{sy}", 0.06, 0.025, 0.22, 8, (sx * 1.88, sy * 1.05, 5.26), rot=(0, math.pi / 2, 0), mat=mats["silver"]))
    # VHF whip antennas
    for ax, ay in [(-1.05, 0.85), (1.05, 0.85)]:
        objs.append(add_strut(f"VHF_{ax}", (ax, ay, 5.65), (ax, ay, 6.95), 0.012, mats["silver"], 5))

    return join_and_name(objs, "Apollo_LM")


def build_flag(mats):
    objs = []
    # Brushed aluminum telescopic pole & top L-bar
    objs.append(add_cyl("Flag_Mast", 0.022, 0.018, 2.38, 10, (0, 0, 1.19), mat=mats["silver"], smooth=True))
    objs.append(add_cyl("Flag_BaseCap", 0.032, 0.026, 0.08, 10, (0, 0, 0.04), mat=mats["dark"]))
    objs.append(add_strut("Flag_CrossBar", (0.0, 0.0, 2.34), (1.44, 0.0, 2.34), 0.014, mats["silver"], 8))
    # Gently rippled 3D vacuum-frozen US flag mesh (1.42 x 0.88 m)
    bm = bmesh.new()
    nx, nz = 14, 8
    w, h = 1.42, 0.88
    grid = []
    for iz in range(nz + 1):
        row = []
        vz = iz / nz
        for ix in range(nx + 1):
            ux = ix / nx
            ripple = math.sin(ux * math.pi * 3.2) * 0.045 * ux + math.cos(vz * math.pi * 2.0) * 0.018 * ux
            row.append(bm.verts.new((0.02 + ux * w, ripple, 1.46 + vz * h)))
        grid.append(row)
    uv_l = bm.loops.layers.uv.new("UVMap")
    for iz in range(nz):
        for ix in range(nx):
            f = bm.faces.new((grid[iz][ix], grid[iz][ix + 1], grid[iz + 1][ix + 1], grid[iz + 1][ix]))
            f.smooth = True
            for loop in f.loops:
                co = loop.vert.co
                loop[uv_l].uv = ((co.x - 0.02) / w, (co.z - 1.46) / h)
    mesh = bpy.data.meshes.new("Flag_Cloth")
    bm.to_mesh(mesh)
    bm.free()
    if mesh.uv_layers:
        mesh.uv_layers[0].name = "UVMap"
    cloth = bpy.data.objects.new("Flag_Cloth", mesh)
    bpy.context.scene.collection.objects.link(cloth)
    cloth.data.materials.append(mats["flag"])
    objs.append(cloth)
    return join_and_name(objs, "Apollo_Flag")


def build_lrv(mats):
    objs = []
    # Lightweight tubular aluminum/gold-foil chassis (L=3.10 m along X, W=2.06 m along Y)
    objs.append(add_box("LRV_Chassis", (2.65, 1.52, 0.14), (0, 0, 0.56), mat=mats["silver"], bevel_w=0.02))
    objs.append(add_box("LRV_FwdBay", (0.76, 1.32, 0.42), (0.98, 0, 0.80), mat=mats["gold"], bevel_w=0.02))
    # 4 Woven wire-mesh wheels + curved orange-white dust fenders
    r_w = 0.41
    for wx in (-1.12, 1.12):
        for side in (-1, 1):
            wy = side * 0.92
            bpy.ops.mesh.primitive_cylinder_add(vertices=20, radius=r_w, depth=0.23, location=(wx, wy, r_w), rotation=(math.pi / 2, 0, 0))
            whl = bpy.context.active_object
            whl.data.materials.append(mats["wheel"])
            box_uv(whl, 0.85)
            objs.append(whl)
            # Suspension wishbone arm
            objs.append(add_strut(f"LRV_Arm_{wx}_{side}", (wx, side * 0.72, 0.56), (wx, wy, r_w), 0.032, mats["silver"], 6))
            # Dust fender above wheel
            objs.append(add_box(f"LRV_Fender_{wx}_{side}", (0.76, 0.28, 0.04), (wx, wy, r_w + 0.46), mat=mats["orange"], bevel_w=0.01))
    # Dual folding astronaut seats + center T-handle console
    for sy in (-0.36, 0.36):
        objs.append(add_box(f"LRV_Seat_{sy}", (0.50, 0.52, 0.06), (-0.12, sy, 0.68), mat=mats["dark"]))
        objs.append(add_box(f"LRV_Back_{sy}", (0.06, 0.52, 0.62), (-0.38, sy, 0.96), rot=(0, -0.18, 0), mat=mats["dark"]))
    objs.append(add_box("LRV_Console", (0.34, 0.28, 0.34), (0.38, 0, 0.84), mat=mats["silver"]))
    objs.append(add_strut("LRV_THandle", (0.28, 0, 0.98), (0.14, 0, 1.12), 0.018, mats["dark"], 6))
    # Front umbrella high-gain mesh dish antenna + low-gain mast + TV camera
    objs.append(add_strut("LRV_HGAMast", (1.05, 0.48, 0.96), (1.05, 0.48, 1.78), 0.025, mats["silver"], 6))
    objs.append(add_cyl("LRV_HGADish", 0.52, 0.08, 0.22, 18, (1.05, 0.48, 1.92), rot=(-0.45, -0.35, 0), mat=mats["gold"], smooth=True))
    objs.append(add_strut("LRV_LGMast", (1.15, -0.52, 0.96), (1.15, -0.52, 2.08), 0.016, mats["silver"], 5))
    objs.append(add_strut("LRV_TVMast", (1.28, -0.18, 0.96), (1.28, -0.18, 1.38), 0.02, mats["dark"], 6))
    objs.append(add_box("LRV_TVCam", (0.26, 0.16, 0.18), (1.28, -0.18, 1.46), mat=mats["white"], bevel_w=0.01))
    # Rear tool carrier / sample rack
    objs.append(add_box("LRV_RearRack", (0.78, 1.18, 0.46), (-1.05, 0, 0.86), mat=mats["gold"], bevel_w=0.02))
    return join_and_name(objs, "Apollo_LRV")


def build_experiments(mats):
    objs = []
    # 1. LRRR Laser Retroreflector tilted toward Earth
    objs.append(add_box("LRRR_Base", (0.68, 0.68, 0.08), (-1.4, 0.2, 0.04), mat=mats["silver"]))
    objs.append(add_strut("LRRR_Post", (-1.4, 0.2, 0.08), (-1.4, 0.2, 0.42), 0.035, mats["silver"], 6))
    objs.append(add_box("LRRR_Tray", (0.62, 0.56, 0.08), (-1.4, 0.2, 0.48), rot=(0.48, 0, 0), mat=mats["dark"]))
    objs.append(add_box("LRRR_Cells", (0.52, 0.46, 0.092), (-1.4, 0.2, 0.49), rot=(0.48, 0, 0), mat=mats["white"]))
    # 2. Passive Seismic Experiment (PSE) with twin gold-foil solar wings
    objs.append(add_cyl("PSE_Core", 0.34, 0.30, 0.38, 14, (0.0, 0.0, 0.19), mat=mats["gold"], smooth=True))
    objs.append(add_box("PSE_SolarL", (0.78, 0.38, 0.03), (-0.72, 0.0, 0.18), mat=mats["dark"]))
    objs.append(add_box("PSE_SolarR", (0.78, 0.38, 0.03), (0.72, 0.0, 0.18), mat=mats["dark"]))
    objs.append(add_strut("PSE_Ant", (0.0, 0.0, 0.38), (0.0, 0.0, 1.15), 0.014, mats["silver"], 5))
    # 3. Westinghouse TV camera on tripod aimed toward LM
    tx, ty = 1.65, -0.45
    objs.append(add_box("TV_Body", (0.34, 0.20, 0.20), (tx, ty, 1.18), rot=(0, 0, 0.25), mat=mats["white"], bevel_w=0.015))
    objs.append(add_cyl("TV_Lens", 0.055, 0.048, 0.14, 12, (tx - 0.18, ty - 0.04, 1.18), rot=(0, math.pi / 2, 0.25), mat=mats["dark"]))
    for k in range(3):
        a = k * math.tau / 3.0
        objs.append(add_strut(f"TV_Leg_{k}", (tx + math.cos(a) * 0.42, ty + math.sin(a) * 0.42, 0.0), (tx, ty, 1.08), 0.018, mats["silver"], 6))
    return join_and_name(objs, "Apollo_Experiments")


def build_all():
    kap_alb, kap_nrm = make_kapton_textures()
    flag_img = make_us_flag_texture()
    wheel_img = make_wire_wheel_texture()

    mats = {
        "gold": make_mat("AP_GoldMLI", (0.90, 0.66, 0.16), metallic=0.92, roughness=0.26, albedo_img=kap_alb, normal_img=kap_nrm, normal_str=0.90),
        "silver": make_mat("AP_Aluminum", (0.78, 0.80, 0.83), metallic=0.86, roughness=0.30),
        "grey": make_mat("AP_AerospaceGrey", (0.58, 0.60, 0.62), metallic=0.32, roughness=0.52),
        "white": make_mat("AP_ThermalWhite", (0.93, 0.93, 0.92), metallic=0.08, roughness=0.42),
        "dark": make_mat("AP_CarbonDark", (0.14, 0.15, 0.17), metallic=0.45, roughness=0.50),
        "glass": make_mat("AP_VisorGlass", (0.04, 0.07, 0.10), metallic=0.92, roughness=0.08),
        "orange": make_mat("AP_FenderOrange", (0.86, 0.42, 0.14), metallic=0.10, roughness=0.55),
        "wheel": make_mat("AP_WireWheel", (0.6, 0.6, 0.6), metallic=0.72, roughness=0.48, albedo_img=wheel_img),
        "flag": make_mat("AP_USFlag", (0.95, 0.95, 0.95), metallic=0.0, roughness=0.84, albedo_img=flag_img, double_sided=True),
    }

    lm = build_lm(mats)
    flag = build_flag(mats)
    lrv = build_lrv(mats)
    exp = build_experiments(mats)

    all_objs = [lm, flag, lrv, exp]
    bpy.ops.object.select_all(action="DESELECT")
    for o in all_objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = lm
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

    # Preview render (offset ONLY after export!)
    flag.location = (-5.2, -1.6, 0.0)
    exp.location = (5.0, -1.5, 0.0)
    lrv.location = (7.8, 0.6, 0.0)
    lrv.rotation_euler.z = math.radians(-28)

    scene = bpy.context.scene
    engines = [item.identifier for item in bpy.types.RenderSettings.bl_rna.properties["engine"].enum_items]
    scene.render.engine = "BLENDER_EEVEE" if "BLENDER_EEVEE" in engines else ("BLENDER_EEVEE_NEXT" if "BLENDER_EEVEE_NEXT" in engines else "CYCLES")
    scene.render.resolution_x = 1280
    scene.render.resolution_y = 640
    scene.render.image_settings.file_format = "PNG"
    scene.render.filepath = PREVIEW_PNG

    world = bpy.data.worlds.new("MoonWorld")
    scene.world = world
    world.use_nodes = True
    bg = world.node_tree.nodes.get("Background")
    if bg:
        bg.inputs["Color"].default_value = (0.01, 0.01, 0.018, 1.0)
        bg.inputs["Strength"].default_value = 0.25

    bpy.ops.mesh.primitive_plane_add(size=60.0, location=(0, 0, 0))
    ground = bpy.context.active_object
    ground.data.materials.append(make_mat("PreviewRegolith", (0.42, 0.42, 0.41), roughness=0.96))

    sun = bpy.data.lights.new("Sun", type="SUN")
    sun.energy = 6.5
    sun.color = (1.0, 0.99, 0.96)
    so = bpy.data.objects.new("Sun", sun)
    so.rotation_euler = (math.radians(66), math.radians(-22), math.radians(38))
    scene.collection.objects.link(so)

    cam = bpy.data.cameras.new("Cam")
    cam.lens = 30
    co = bpy.data.objects.new("Cam", cam)
    co.location = (1.2, -16.5, 4.2)
    co.rotation_euler = (Vector((1.2, 0.0, 2.4)) - co.location).to_track_quat("-Z", "Y").to_euler()
    scene.collection.objects.link(co)
    scene.camera = co

    os.makedirs(os.path.dirname(PREVIEW_PNG), exist_ok=True)
    bpy.ops.render.render(write_still=True)
    print(f"PREVIEW: {PREVIEW_PNG}")


if __name__ == "__main__":
    clear_scene()
    build_all()
