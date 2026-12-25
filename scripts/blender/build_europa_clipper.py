"""Build high-craft NASA Europa Clipper spacecraft GLB in Blender 5.3.1:
  - Radiation-hardened octagonal gold-MLI electronics vault with crinkled Kapton PBR texture + normal map
  - 3.0 m parabolic High-Gain Antenna (HGA) dish with tripod feed struts & subreflector
  - Twin 14.2 m 5-panel solar arrays with procedural photovoltaic cell grid albedo/normal/roughness maps
  - REASON VHF/HF ice-penetrating radar dipole antennas on wing tips
  - 8.5 m deployed magnetometer boom with 3 fluxgate sensors
  - Main thruster cluster, science instrument deck (EIS, E-THEMIS, MISE, Europa-UVS, SUDA, MASPEX), radiators

Output: /Users/jan/solarsystem/public/models/europa-clipper.glb
Preview: /Users/jan/.gemini/antigravity/brain/545ace0c-92da-46e0-8351-06972056279a/scratch/europa_clipper_preview.png
"""

import math
import os
import struct
import zlib

import bmesh
import bpy
import numpy as np
from mathutils import Euler, Matrix, Vector

OUT_GLB = "/Users/jan/solarsystem/public/models/europa-clipper.glb"
SCRATCH_DIR = "/Users/jan/.gemini/antigravity/brain/545ace0c-92da-46e0-8351-06972056279a/scratch"
PREVIEW_PNG = os.path.join(SCRATCH_DIR, "europa_clipper_preview.png")
TEX_DIR = os.path.join(SCRATCH_DIR, "clipper_tex")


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
    # Multi-frequency crinkled foil facets
    rng = np.random.default_rng(7712)
    h = np.zeros((sz, sz), dtype=np.float32)
    for freq, amp in [(6, 0.35), (13, 0.25), (27, 0.18), (51, 0.10)]:
        ph1 = rng.uniform(0, math.tau)
        ph2 = rng.uniform(0, math.tau)
        ang = rng.uniform(0, math.pi)
        u = xx * math.cos(ang) + yy * math.sin(ang)
        v = -xx * math.sin(ang) + yy * math.cos(ang)
        crinkle = np.abs(np.sin(u * math.tau * freq + ph1) * np.cos(v * math.tau * freq * 0.8 + ph2))
        h += crinkle * amp
    h = (h - h.min()) / max(1e-6, (h.max() - h.min()))
    # Subtle stitched seam squares
    seam = ((np.abs((xx * 4) % 1.0 - 0.5) > 0.485) | (np.abs((yy * 4) % 1.0 - 0.5) > 0.485)).astype(np.float32)
    h = np.clip(h - seam * 0.25, 0.0, 1.0)
    col = np.ones((sz, sz, 4), dtype=np.float32)
    col[..., 0] = 0.78 + h * 0.18
    col[..., 1] = 0.54 + h * 0.19
    col[..., 2] = 0.12 + h * 0.10
    col[..., :3] *= (1.0 - seam[..., None] * 0.22)
    return make_image("clipper_kapton_albedo", col, "sRGB"), make_image("clipper_kapton_normal", height_to_normal(h, 4.5), "Non-Color")


def make_solar_textures():
    w, h = 512, 256
    yy, xx = np.mgrid[0:h, 0:w]
    col = np.ones((h, w, 4), dtype=np.float32)
    # Deep silicon indigo-blue cells
    col[..., 0] = 0.045
    col[..., 1] = 0.088
    col[..., 2] = 0.225
    # Subtle cell shimmer variation
    cell_u = xx // 32
    cell_v = yy // 16
    rng = np.random.default_rng(4211)
    cell_tint = rng.uniform(0.86, 1.16, (h // 16 + 1, w // 32 + 1))
    tint = cell_tint[cell_v, cell_u]
    col[..., 0] *= tint
    col[..., 1] *= tint
    col[..., 2] *= tint
    # Silver interconnect grid lines between solar cells
    border_x = (xx % 32) < 2
    border_y = (yy % 16) < 2
    bus = (xx % 16 == 8)
    grid = (border_x | border_y).astype(np.float32)
    col[..., 0] = col[..., 0] * (1.0 - grid) + 0.62 * grid
    col[..., 1] = col[..., 1] * (1.0 - grid) + 0.68 * grid
    col[..., 2] = col[..., 2] * (1.0 - grid) + 0.76 * grid
    col[..., :3] = np.where(bus[..., None] & (grid[..., None] < 0.5), col[..., :3] * 1.18 + 0.05, col[..., :3])
    # Slight panel hinge divider strips (5 panels along X)
    hinge = ((xx % (w // 5)) < 4) & (xx > 4)
    col[..., :3] = np.where(hinge[..., None], np.array([0.12, 0.13, 0.16]), col[..., :3])
    hmap = 0.5 + 0.35 * (1.0 - grid) - 0.3 * hinge.astype(np.float32)
    return make_image("clipper_solar_albedo", col, "sRGB"), make_image("clipper_solar_normal", height_to_normal(hmap, 3.0), "Non-Color")


def make_pbr_mat(name, base_color, metallic=0.0, roughness=0.5, albedo_img=None, normal_img=None, normal_str=0.8):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = nt.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = (*base_color, 1.0)
    bsdf.inputs["Metallic"].default_value = metallic
    bsdf.inputs["Roughness"].default_value = roughness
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


def box_project_uv(obj, scale=1.0):
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    uv_layer = bm.loops.layers.uv.verify()
    for f in bm.faces:
        n = f.normal
        ax, ay, az = abs(n.x), abs(n.y), abs(n.z)
        for loop in f.loops:
            co = loop.vert.co
            if az >= ax and az >= ay:
                loop[uv_layer].uv = (co.x * scale, co.y * scale)
            elif ax >= ay:
                loop[uv_layer].uv = (co.y * scale, co.z * scale)
            else:
                loop[uv_layer].uv = (co.x * scale, co.z * scale)
    bm.to_mesh(obj.data)
    bm.free()


def add_cyl(name, r1, r2, depth, verts, loc, rot=(0, 0, 0), mat=None, cap=True):
    bpy.ops.mesh.primitive_cone_add(vertices=verts, radius1=r1, radius2=r2, depth=depth, end_fill_type="NGON" if cap else "NOTHING", location=loc, rotation=rot)
    obj = bpy.context.active_object
    obj.name = name
    for p in obj.data.polygons:
        p.use_smooth = verts >= 16
    if mat:
        obj.data.materials.append(mat)
    box_project_uv(obj, 0.7)
    return obj


def add_box(name, size, loc, rot=(0, 0, 0), mat=None, uv_scale=0.6):
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=loc, rotation=rot)
    obj = bpy.context.active_object
    obj.name = name
    obj.scale = size
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    if mat:
        obj.data.materials.append(mat)
    box_project_uv(obj, uv_scale)
    return obj


def add_strut(name, p0, p1, radius, mat, verts=8):
    v0 = Vector(p0)
    v1 = Vector(p1)
    diff = v1 - v0
    mid = (v0 + v1) * 0.5
    length = diff.length
    bpy.ops.mesh.primitive_cylinder_add(vertices=verts, radius=radius, depth=length, location=mid)
    obj = bpy.context.active_object
    obj.name = name
    obj.rotation_mode = "QUATERNION"
    obj.rotation_quaternion = diff.normalized().to_track_quat("Z", "Y")
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    if mat:
        obj.data.materials.append(mat)
    return obj


def build_parabolic_dish(name, radius, depth, mat_front, mat_back):
    bm = bmesh.new()
    rings = 10
    segs = 36
    # Front parabolic concave surface (+Z facing)
    center = bm.verts.new((0, 0, 0))
    ring_verts = []
    for ri in range(1, rings + 1):
        t = ri / rings
        r = radius * t
        z = depth * t * t
        rv = []
        for si in range(segs):
            a = si / segs * math.tau
            rv.append(bm.verts.new((math.cos(a) * r, math.sin(a) * r, z)))
        ring_verts.append(rv)
    for si in range(segs):
        sn = (si + 1) % segs
        f = bm.faces.new((center, ring_verts[0][si], ring_verts[0][sn]))
        f.material_index = 0
        f.smooth = True
    for ri in range(rings - 1):
        for si in range(segs):
            sn = (si + 1) % segs
            f = bm.faces.new((ring_verts[ri][si], ring_verts[ri + 1][si], ring_verts[ri + 1][sn], ring_verts[ri][sn]))
            f.material_index = 0
            f.smooth = True
    # Slight backing shell offset
    thick = 0.08
    b_center = bm.verts.new((0, 0, -thick))
    b_rings = []
    for ri in range(1, rings + 1):
        t = ri / rings
        r = radius * t
        z = depth * t * t - thick * (1.0 - 0.55 * t)
        rv = []
        for si in range(segs):
            a = si / segs * math.tau
            rv.append(bm.verts.new((math.cos(a) * r, math.sin(a) * r, z)))
        b_rings.append(rv)
    for si in range(segs):
        sn = (si + 1) % segs
        f = bm.faces.new((b_center, b_rings[0][sn], b_rings[0][si]))
        f.material_index = 1
        f.smooth = True
    for ri in range(rings - 1):
        for si in range(segs):
            sn = (si + 1) % segs
            f = bm.faces.new((b_rings[ri][si], b_rings[ri][sn], b_rings[ri + 1][sn], b_rings[ri + 1][si]))
            f.material_index = 1
            f.smooth = True
    # Rim cap
    for si in range(segs):
        sn = (si + 1) % segs
        f = bm.faces.new((ring_verts[-1][si], b_rings[-1][si], b_rings[-1][sn], ring_verts[-1][sn]))
        f.material_index = 1
        f.smooth = True

    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(obj)
    obj.data.materials.append(mat_front)
    obj.data.materials.append(mat_back)
    return obj


def build_all():
    kapton_alb, kapton_nrm = make_kapton_textures()
    solar_alb, solar_nrm = make_solar_textures()

    mat_gold = make_pbr_mat("EC_GoldMLI", (0.88, 0.64, 0.16), metallic=0.92, roughness=0.28, albedo_img=kapton_alb, normal_img=kapton_nrm, normal_str=0.85)
    mat_white = make_pbr_mat("EC_ThermalWhite", (0.91, 0.92, 0.94), metallic=0.08, roughness=0.40)
    mat_dark = make_pbr_mat("EC_CarbonComposite", (0.14, 0.16, 0.19), metallic=0.35, roughness=0.52)
    mat_silver = make_pbr_mat("EC_Aluminum", (0.76, 0.79, 0.83), metallic=0.88, roughness=0.28)
    mat_copper = make_pbr_mat("EC_Copper", (0.72, 0.42, 0.24), metallic=0.85, roughness=0.32)
    mat_solar = make_pbr_mat("EC_SolarCells", (0.08, 0.14, 0.32), metallic=0.65, roughness=0.22, albedo_img=solar_alb, normal_img=solar_nrm, normal_str=0.55)
    mat_lens = make_pbr_mat("EC_OpticGlass", (0.08, 0.12, 0.18), metallic=0.92, roughness=0.08)

    objs = []

    # 1. Central propulsion module & radiation vault (real Europa Clipper ~5.8 m tall, ~1.8 m dia)
    objs.append(add_cyl("Vault_Lower", 0.92, 0.96, 1.55, 8, (0, 0, -0.55), mat=mat_gold))
    objs.append(add_cyl("Vault_Upper", 0.98, 0.88, 1.35, 8, (0, 0, 0.90), mat=mat_gold))
    objs.append(add_cyl("Top_Adapter_Deck", 1.04, 0.96, 0.26, 8, (0, 0, 1.65), mat=mat_dark))
    objs.append(add_cyl("Mid_Structural_Ring", 1.02, 1.02, 0.18, 16, (0, 0, 0.22), mat=mat_silver))
    objs.append(add_cyl("Base_Aft_Ring", 0.96, 0.82, 0.24, 16, (0, 0, -1.42), mat=mat_dark))

    # Corner vertical structural ribs on the octagonal vault
    for i in range(8):
        a = i * math.tau / 8.0 + math.pi / 8.0
        objs.append(add_box(f"Vault_Rib_{i}", (0.10, 0.10, 2.85), (math.cos(a) * 0.96, math.sin(a) * 0.96, 0.18), (0, 0, a), mat=mat_dark))

    # Aft main engine nozzles (clustered propulsion)
    for idx, (ex, ey) in enumerate([(0.32, 0.18), (-0.32, 0.18), (0.0, -0.34)]):
        objs.append(add_cyl(f"Engine_Bell_{idx}", 0.18, 0.08, 0.36, 16, (ex, ey, -1.72), mat=mat_dark))

    # 2. 3.0 m High-Gain Antenna (HGA) dish facing +Z
    dish = build_parabolic_dish("HGA_Dish", 1.50, 0.42, mat_white, mat_silver)
    dish.location = (0, 0, 1.98)
    objs.append(dish)
    # Dish mounting pedestal & backing ribs
    objs.append(add_cyl("HGA_Pedestal", 0.26, 0.34, 0.30, 16, (0, 0, 1.82), mat=mat_dark))
    for i in range(6):
        a = i * math.tau / 6.0
        objs.append(add_strut(f"HGA_BackRib_{i}", (math.cos(a) * 0.22, math.sin(a) * 0.22, 1.86), (math.cos(a) * 1.15, math.sin(a) * 1.15, 2.15), 0.032, mat_silver))
    # Tripod feed struts & subreflector
    for i in range(3):
        a = i * math.tau / 3.0 + math.pi / 6.0
        objs.append(add_strut(f"HGA_Strut_{i}", (math.cos(a) * 1.24, math.sin(a) * 1.24, 2.26), (math.cos(a) * 0.12, math.sin(a) * 0.12, 3.08), 0.028, mat_white))
    objs.append(add_cyl("HGA_Subreflector", 0.22, 0.16, 0.12, 20, (0, 0, 3.08), mat=mat_silver))
    objs.append(add_cyl("HGA_FeedHorn", 0.11, 0.05, 0.34, 16, (0, 0, 2.16), mat=mat_copper))

    # Secondary MGA/LGA antenna booms
    objs.append(add_strut("MGA_Boom", (0.85, 0.35, 1.55), (1.35, 0.55, 2.15), 0.03, mat_silver))
    objs.append(add_cyl("MGA_Horn", 0.12, 0.04, 0.24, 14, (1.38, 0.56, 2.22), (0.3, 0.4, 0), mat=mat_white))

    # 3. Science instrument deck mounted cleanly on nadir (-Y) & side faces
    objs.append(add_box("Instrument_Pallet", (1.28, 0.55, 1.45), (0, -1.16, 0.32), mat=mat_white))
    # EIS wide & narrow-angle cameras
    objs.append(add_cyl("EIS_NAC_Tube", 0.17, 0.17, 0.62, 16, (-0.32, -1.52, 0.56), (math.pi / 2, 0, 0), mat=mat_dark))
    objs.append(add_cyl("EIS_NAC_Lens", 0.14, 0.14, 0.06, 16, (-0.32, -1.82, 0.56), (math.pi / 2, 0, 0), mat=mat_lens))
    objs.append(add_box("EIS_WAC_Box", (0.28, 0.32, 0.28), (0.15, -1.48, 0.66), mat=mat_silver))
    # MISE / E-THEMIS thermal shields & radiators
    objs.append(add_box("E_THEMIS_Box", (0.36, 0.38, 0.32), (0.35, -1.45, 0.12), mat=mat_white))
    objs.append(add_box("SUDA_Collector", (0.26, 0.26, 0.24), (-0.30, -1.44, -0.08), mat=mat_gold))
    objs.append(add_box("Radiator_Plate", (0.85, 0.08, 1.25), (0, 1.04, 0.42), mat=mat_white))
    # Star trackers angled out
    for s in (-1, 1):
        objs.append(add_cyl(f"StarTracker_{s}", 0.09, 0.06, 0.24, 12, (s * 0.72, 0.72, 1.28), (math.radians(-35), s * math.radians(28), 0), mat=mat_dark))

    # 4. Twin 5-panel solar arrays (extending along ±X, total span ~18 m for crisp silhouette)
    panel_w = 1.44
    panel_h = 2.65
    panel_t = 0.055
    for side in (-1, 1):
        tag = "L" if side < 0 else "R"
        # Yoke truss from vault to first panel
        objs.append(add_strut(f"SolarYokeTop_{tag}", (side * 0.94, 0.22, 0.48), (side * 1.98, 0.05, 0.08), 0.036, mat_dark))
        objs.append(add_strut(f"SolarYokeBot_{tag}", (side * 0.94, -0.22, -0.18), (side * 1.98, -0.05, -0.08), 0.036, mat_dark))
        objs.append(add_cyl(f"SolarGimbal_{tag}", 0.14, 0.14, 0.34, 12, (side * 1.05, 0, 0.14), (0, math.pi / 2, 0), mat=mat_silver))

        for pi in range(5):
            px = side * (2.72 + pi * (panel_w + 0.09))
            # Dark structural frame
            objs.append(add_box(f"SolarFrame_{tag}_{pi}", (panel_w, panel_h, panel_t), (px, 0, 0), mat=mat_dark))
            # Photovoltaic face (+Z and -Z with mapped solar texture)
            pface = add_box(f"SolarCells_{tag}_{pi}", (panel_w - 0.08, panel_h - 0.10, panel_t + 0.012), (px, 0, 0), mat=mat_solar, uv_scale=0.1)
            # Clean planar UV across the solar face
            bm = bmesh.new()
            bm.from_mesh(pface.data)
            uv_layer = bm.loops.layers.uv.verify()
            for f in bm.faces:
                for loop in f.loops:
                    co = loop.vert.co
                    u = (co.x / panel_w + 0.5 + pi) / 5.0
                    v = co.y / panel_h + 0.5
                    loop[uv_layer].uv = (u, v)
            bm.to_mesh(pface.data)
            bm.free()
            objs.append(pface)
            # Aluminum hinge knuckles between panels
            if pi < 4:
                hx = side * (2.72 + (pi + 0.5) * (panel_w + 0.09))
                for hy in (-0.95, 0.0, 0.95):
                    objs.append(add_box(f"Hinge_{tag}_{pi}_{hy}", (0.10, 0.14, 0.09), (hx, hy, 0), mat=mat_gold))

        # REASON ice-penetrating radar VHF dipole booms perpendicular to wing panels
        for ri, rpx in enumerate([4.8, 7.6]):
            rx = side * rpx
            rlen = 4.6 if ri == 1 else 3.2
            objs.append(add_cyl(f"REASON_Dipole_{tag}_{ri}", 0.022, 0.014, rlen, 8, (rx, 0, 0.08), (math.pi / 2, 0, 0), mat=mat_silver))
            objs.append(add_box(f"REASON_Mount_{tag}_{ri}", (0.16, 0.22, 0.14), (rx, 0, 0.06), mat=mat_dark))

    # 5. Deployed 7.2 m Magnetometer Boom (+Y direction away from instrument deck)
    objs.append(add_strut("Mag_Boom_A", (0.28, 0.92, -0.35), (0.28, 6.20, -1.60), 0.028, mat_white))
    objs.append(add_strut("Mag_Boom_B", (-0.18, 0.92, -0.25), (0.28, 6.20, -1.60), 0.020, mat_silver))
    for mi, mt in enumerate([0.46, 0.76, 1.0]):
        mx = 0.28
        my = 0.92 + (6.20 - 0.92) * mt
        mz = -0.35 + (-1.60 - (-0.35)) * mt
        objs.append(add_box(f"Mag_Sensor_{mi}", (0.16, 0.16, 0.14), (mx, my, mz), mat=mat_gold if mi == 2 else mat_silver))

    # Join? Keep clean separate objects per material? Actually join static objects into one multi-material mesh
    # OR keep clean named parts — joining into a single clean mesh minimizes draw calls (only 7 materials!).
    bpy.ops.object.select_all(action="DESELECT")
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.object.join()
    hero = bpy.context.active_object
    hero.name = "EuropaClipper"
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)

    # Export GLB (raw; scripts/optimize-assets.mjs applies Meshopt FILTER + KTX2)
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
    scene.render.resolution_x = 1024
    scene.render.resolution_y = 576
    scene.render.image_settings.file_format = "PNG"
    scene.render.filepath = PREVIEW_PNG

    world = bpy.data.worlds.new("SpaceWorld")
    scene.world = world
    world.use_nodes = True
    bg = world.node_tree.nodes.get("Background")
    if bg:
        bg.inputs["Color"].default_value = (0.02, 0.03, 0.06, 1.0)
        bg.inputs["Strength"].default_value = 0.8

    sun = bpy.data.lights.new("Sun", type="SUN")
    sun.energy = 5.5
    sun.color = (1.0, 0.96, 0.90)
    so = bpy.data.objects.new("Sun", sun)
    so.rotation_euler = (math.radians(52), math.radians(-18), math.radians(38))
    scene.collection.objects.link(so)

    rim = bpy.data.lights.new("Rim", type="AREA")
    rim.energy = 280
    rim.size = 12
    rim.color = (0.55, 0.72, 1.0)
    ro = bpy.data.objects.new("Rim", rim)
    ro.location = (-8, 10, -4)
    ro.rotation_euler = (Vector((0, 0, 0)) - ro.location).to_track_quat("-Z", "Y").to_euler()
    scene.collection.objects.link(ro)

    cam = bpy.data.cameras.new("Cam")
    cam.lens = 38
    co = bpy.data.objects.new("Cam", cam)
    co.location = (9.5, -13.5, 6.2)
    co.rotation_euler = (Vector((0, 0, 0.2)) - co.location).to_track_quat("-Z", "Y").to_euler()
    scene.collection.objects.link(co)
    scene.camera = co

    os.makedirs(os.path.dirname(PREVIEW_PNG), exist_ok=True)
    bpy.ops.render.render(write_still=True)
    print(f"PREVIEW: {PREVIEW_PNG}")


if __name__ == "__main__":
    clear_scene()
    build_all()
