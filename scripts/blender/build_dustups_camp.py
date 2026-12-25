"""Build Shaun Overton's DUSTUPS Off-Grid Permaculture Ranch Camp in Blender 5.3.1:
  - 20-ft corrugated steel shipping container workshop (6.10 x 2.45 x 2.60 m) with ISO corner castings,
    real trapezoidal ribs, double cargo doors at +X, vertical locking bars, louvers & dusty ochre PBR texture
  - Galvanized steel shade canopy & rainwater harvesting roof (8.4 x 5.4 m) with concrete footings,
    rafters/purlins, corrugated metal roof panels sloped toward -X cisterns, eaves gutter & PVC downspout
  - Dual 2,500-gallon ribbed desert-sand HDPE rainwater cisterns (X=-5.2, Y=+-1.30) on timber-framed gravel pad,
    with equalizer manifold pipe & brass valve
  - Off-grid 2x4 monocrystalline solar array rack at (X=+6.4, Y=+3.2 in Blender -> Z=-3.2 in Three.js),
    tilted south (-Y in Blender = +Z in Three.js), with junction box & battery enclosure
  - Shaded heavy timber workbench, red steel tool chest, stacked water jerrycans/earthbags,
    and weathered split-rail corner fence framing the east camp pad

Coordinate convention (glTF converts Blender (x, y, z) -> Three.js (x, z, -y)):
  - Base rests flush at Blender Z = 0.0 (Three.js Y = 0.0)
  - Origin applied to world (0, 0, 0); single "UVMap" layer

Output: /Users/jan/solarsystem/public/models/dustups_camp.glb
Preview: /Users/jan/.gemini/antigravity/brain/545ace0c-92da-46e0-8351-06972056279a/scratch/dustups_camp_preview.png
"""

import math
import os
import struct
import zlib

import bmesh
import bpy
import numpy as np
from mathutils import Vector

OUT_GLB = "/Users/jan/solarsystem/public/models/dustups_camp.glb"
SCRATCH_DIR = "/Users/jan/.gemini/antigravity/brain/545ace0c-92da-46e0-8351-06972056279a/scratch"
PREVIEW_PNG = os.path.join(SCRATCH_DIR, "dustups_camp_preview.png")
TEX_DIR = os.path.join(SCRATCH_DIR, "dustups_camp_tex")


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


def make_container_textures():
    sz = 256
    yy, xx = np.mgrid[0:sz, 0:sz] / float(sz)
    # Trapezoidal corrugation ribs along X + desert dust gradient from bottom
    wave = np.clip(np.sin(xx * math.tau * 22.0) * 1.4, -1.0, 1.0)
    hmap = 0.5 + wave * 0.35
    rng = np.random.default_rng(79855)
    speck = rng.uniform(-0.04, 0.04, (sz, sz))
    hmap = np.clip(hmap + speck * 0.6, 0.0, 1.0)
    dust = np.clip(1.0 - yy * 1.8, 0.0, 1.0) ** 1.6
    # Desert tan-ochre weathered paint + warm dust near ground + faint rust flecks
    base = np.array([0.66, 0.53, 0.38], dtype=np.float32)
    dust_c = np.array([0.74, 0.58, 0.41], dtype=np.float32)
    col = np.ones((sz, sz, 4), dtype=np.float32)
    for c in range(3):
        col[..., c] = base[c] * (1.0 - dust * 0.45) + dust_c[c] * (dust * 0.45)
        col[..., c] = np.clip(col[..., c] * (0.90 + hmap * 0.20) + speck, 0.08, 0.94)
    return make_image("dc_container_alb", col, "sRGB"), make_image("dc_container_nrm", height_to_normal(hmap, 3.6), "Non-Color")


def make_roof_textures():
    sz = 256
    yy, xx = np.mgrid[0:sz, 0:sz] / float(sz)
    rib = np.sin(yy * math.tau * 18.0) * 0.5 + 0.5
    rng = np.random.default_rng(79856)
    grain = rng.uniform(-0.03, 0.03, (sz, sz))
    col = np.ones((sz, sz, 4), dtype=np.float32)
    shade = 0.72 + rib * 0.14 + grain
    col[..., 0] = np.clip(shade * 0.96, 0.2, 0.95)
    col[..., 1] = np.clip(shade * 0.97, 0.2, 0.95)
    col[..., 2] = np.clip(shade * 0.99, 0.2, 0.95)
    return make_image("dc_roof_alb", col, "sRGB"), make_image("dc_roof_nrm", height_to_normal(rib, 3.2), "Non-Color")


def make_solar_textures():
    w, h = 512, 256
    yy, xx = np.mgrid[0:h, 0:w]
    col = np.ones((h, w, 4), dtype=np.float32)
    # 4 columns x 2 rows of dark monocrystalline panels
    col[..., 0] = 0.04
    col[..., 1] = 0.08
    col[..., 2] = 0.22
    cell = ((xx % 16) < 1) | ((yy % 16) < 1)
    panel_gap = ((xx % (w // 4)) < 5) | ((yy % (h // 2)) < 5)
    col[..., :3] = np.where(cell[..., None], np.array([0.46, 0.54, 0.64]), col[..., :3])
    col[..., :3] = np.where(panel_gap[..., None], np.array([0.72, 0.75, 0.78]), col[..., :3])
    hmap = 0.65 - 0.2 * cell.astype(np.float32) + 0.25 * panel_gap.astype(np.float32)
    return make_image("dc_solar_alb", col, "sRGB"), make_image("dc_solar_nrm", height_to_normal(hmap, 2.5), "Non-Color")


def make_mat(name, base_color, metallic=0.0, roughness=0.65, albedo_img=None, normal_img=None, normal_str=0.8):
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


def box_uv(obj, scale=0.45):
    def fn(co, n):
        ax, ay, az = abs(n.x), abs(n.y), abs(n.z)
        if az >= ax and az >= ay:
            return (co.x * scale, co.y * scale)
        if ax >= ay:
            return (co.y * scale, co.z * scale)
        return (co.x * scale, co.z * scale)

    ensure_single_uv(obj, fn)


def add_box(name, size, loc, rot=(0, 0, 0), mat=None, bevel_w=0.0, planar_uv=False, uv_scale=0.45):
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
    if planar_uv:
        sx, sy, _ = size
        ensure_single_uv(obj, lambda co, _n: (co.x / max(sx, 1e-4) + 0.5, co.y / max(sy, 1e-4) + 0.5))
    else:
        box_uv(obj, uv_scale)
    return obj


def add_cyl(name, r1, r2, depth, verts, loc, rot=(0, 0, 0), mat=None, smooth=True):
    bpy.ops.mesh.primitive_cone_add(vertices=verts, radius1=r1, radius2=r2, depth=depth, end_fill_type="NGON", location=loc, rotation=rot)
    obj = bpy.context.active_object
    obj.name = name
    for p in obj.data.polygons:
        p.use_smooth = smooth and (abs(p.normal.z) < 0.7)
    if mat:
        obj.data.materials.append(mat)
    box_uv(obj, 0.5)
    return obj


def add_torus(name, major_r, minor_r, loc, mat, maj_seg=28, min_seg=6):
    bpy.ops.mesh.primitive_torus_add(major_segments=maj_seg, minor_segments=min_seg, major_radius=major_r, minor_radius=minor_r, location=loc)
    obj = bpy.context.active_object
    obj.name = name
    for p in obj.data.polygons:
        p.use_smooth = True
    obj.data.materials.append(mat)
    box_uv(obj, 0.6)
    return obj


def build_all():
    cont_alb, cont_nrm = make_container_textures()
    roof_alb, roof_nrm = make_roof_textures()
    solar_alb, solar_nrm = make_solar_textures()

    mat_cont = make_mat("DC_Container", (0.72, 0.58, 0.42), metallic=0.28, roughness=0.72, albedo_img=cont_alb, normal_img=cont_nrm, normal_str=0.95)
    mat_dark_steel = make_mat("DC_DarkSteel", (0.20, 0.19, 0.18), metallic=0.62, roughness=0.58)
    mat_galv = make_mat("DC_Galvanized", (0.68, 0.71, 0.74), metallic=0.78, roughness=0.38)
    mat_roof = make_mat("DC_RoofMetal", (0.78, 0.80, 0.82), metallic=0.58, roughness=0.44, albedo_img=roof_alb, normal_img=roof_nrm, normal_str=0.85)
    mat_concrete = make_mat("DC_Concrete", (0.60, 0.57, 0.52), metallic=0.0, roughness=0.94)
    mat_tank = make_mat("DC_CisternHDPE", (0.82, 0.77, 0.66), metallic=0.0, roughness=0.62)
    mat_pvc = make_mat("DC_PVC", (0.88, 0.88, 0.85), metallic=0.0, roughness=0.48)
    mat_solar = make_mat("DC_Solar", (0.08, 0.14, 0.30), metallic=0.60, roughness=0.20, albedo_img=solar_alb, normal_img=solar_nrm, normal_str=0.55)
    mat_wood = make_mat("DC_Wood", (0.44, 0.30, 0.18), metallic=0.0, roughness=0.88)
    mat_red = make_mat("DC_RedMetal", (0.66, 0.12, 0.10), metallic=0.35, roughness=0.46)
    mat_gravel = make_mat("DC_GravelPad", (0.68, 0.60, 0.48), metallic=0.0, roughness=0.96)
    mat_earthbag = make_mat("DC_Earthbag", (0.76, 0.66, 0.50), metallic=0.0, roughness=0.95)
    mat_brass = make_mat("DC_Brass", (0.78, 0.62, 0.28), metallic=0.88, roughness=0.30)

    objs = []

    # 1. 20-ft corrugated steel shipping container (6.10 x 2.45 x 2.60 m) sitting on concrete sleepers
    for sx in (-2.75, 0.0, 2.75):
        objs.append(add_box(f"Sleeper_{sx}", (0.34, 2.62, 0.14), (sx, 0, 0.07), mat=mat_concrete))
    objs.append(add_box("Container_Body", (6.08, 2.44, 2.58), (0, 0, 1.43), mat=mat_cont, uv_scale=0.52))
    # Corner structural posts & ISO corner castings
    for cx in (-2.99, 2.99):
        for cy in (-1.18, 1.18):
            objs.append(add_box(f"CornerPost_{cx}_{cy}", (0.14, 0.14, 2.62), (cx, cy, 1.44), mat=mat_dark_steel, bevel_w=0.01))
            for cz in (0.18, 2.70):
                objs.append(add_box(f"ISO_{cx}_{cy}_{cz}", (0.18, 0.18, 0.14), (cx, cy, cz), mat=mat_dark_steel))
    # Side ventilation louvers
    for lx in (-2.1, 2.1):
        objs.append(add_box(f"Louver_{lx}", (0.34, 0.06, 0.26), (lx, -1.23, 2.28), mat=mat_dark_steel))
    # Double cargo doors at +X with 4 galvanized vertical locking bars & handles
    objs.append(add_box("Door_Recess", (0.08, 2.20, 2.34), (3.04, 0, 1.40), mat=mat_dark_steel))
    for dy in (-0.54, 0.54):
        objs.append(add_box(f"Door_Leaf_{dy}", (0.07, 1.04, 2.28), (3.07, dy, 1.40), mat=mat_cont, bevel_w=0.01))
    for by in (-0.82, -0.22, 0.22, 0.82):
        objs.append(add_cyl(f"LockBar_{by}", 0.022, 0.022, 2.32, 8, (3.13, by, 1.40), mat=mat_galv))
        objs.append(add_box(f"LockHandle_{by}", (0.06, 0.14, 0.04), (3.15, by + (0.06 if by > 0 else -0.06), 1.12), mat=mat_dark_steel))
    # Subtle side steel roof rails
    for cy in (-1.18, 1.18):
        objs.append(add_box(f"TopRail_{cy}", (6.12, 0.12, 0.12), (0, cy, 2.68), mat=mat_dark_steel))

    # 2. Galvanized steel shade canopy & rainwater harvesting roof (8.6 x 5.4 m) sloped toward -X cisterns
    # Roof plane spans X = -3.7..+4.9, Y = -2.7..+2.1 (front/open shade bay toward -Y)
    roof_cx, roof_cy = 0.6, -0.3
    roof_slope = math.radians(5.5)  # slopes DOWN toward -X (rainwater cisterns!), higher at +X
    roof_z_mid = 3.24
    # 6 steel support posts on concrete pier footings
    for px in (-3.4, 0.6, 4.5):
        for py in (-2.5, 1.9):
            post_h = roof_z_mid - 0.12 + (px - roof_cx) * math.tan(roof_slope)
            objs.append(add_box(f"Footing_{px}_{py}", (0.34, 0.34, 0.24), (px, py, 0.12), mat=mat_concrete))
            objs.append(add_box(f"CanopyPost_{px}_{py}", (0.11, 0.11, post_h), (px, py, post_h * 0.5), mat=mat_galv))
    # Steel purlins & rafters under roof
    for py in (-2.5, -1.0, 0.45, 1.9):
        objs.append(add_box(f"Rafter_{py}", (8.6, 0.08, 0.12), (roof_cx, py, roof_z_mid - 0.09), rot=(0, -roof_slope, 0), mat=mat_galv))
    objs.append(add_box("Canopy_Roof", (8.8, 5.4, 0.09), (roof_cx, roof_cy, roof_z_mid + 0.02), rot=(0, -roof_slope, 0), mat=mat_roof, uv_scale=0.35))
    # Eaves rain gutter on low (-X) edge + PVC downspout straight into cistern header
    gx = roof_cx - 4.42
    gz = roof_z_mid - 4.4 * math.tan(roof_slope)
    objs.append(add_box("Gutter", (0.16, 5.46, 0.14), (gx, roof_cy, gz - 0.06), mat=mat_galv))
    objs.append(add_cyl("Downspout", 0.055, 0.055, gz - 2.22, 10, (gx - 0.08, -1.30, (gz + 2.22) * 0.5), mat=mat_pvc))
    objs.append(add_box("PipeCross", (1.42, 0.09, 0.09), (-4.52, -1.30, 2.22), mat=mat_pvc))

    # 3. Dual 2,500-gallon ribbed HDPE rainwater cisterns on timber-framed gravel pad (X = -5.2, Y = +-1.30)
    objs.append(add_box("Cistern_Pad", (2.95, 5.50, 0.12), (-5.2, 0.0, 0.06), mat=mat_gravel))
    for py in (-2.75, 2.75):
        objs.append(add_box(f"PadTimberY_{py}", (3.08, 0.14, 0.16), (-5.2, py, 0.08), mat=mat_wood))
    for px in (-6.70, -3.70):
        objs.append(add_box(f"PadTimberX_{px}", (0.14, 5.62, 0.16), (px, 0.0, 0.08), mat=mat_wood))
    for ty in (-1.30, 1.30):
        objs.append(add_cyl(f"Cistern_{ty}", 1.15, 1.15, 2.10, 28, (-5.2, ty, 1.17), mat=mat_tank, smooth=True))
        objs.append(add_cyl(f"CisternDome_{ty}", 1.15, 0.96, 0.18, 28, (-5.2, ty, 2.31), mat=mat_tank, smooth=True))
        for rz in (0.34, 0.68, 1.02, 1.36, 1.70, 2.04):
            objs.append(add_torus(f"CisternRib_{ty}_{rz}", 1.155, 0.032, (-5.2, ty, rz), mat_tank, maj_seg=28, min_seg=6))
        objs.append(add_cyl(f"Manway_{ty}", 0.34, 0.34, 0.16, 16, (-5.2, ty, 2.44), mat=mat_dark_steel, smooth=True))
    # PVC equalizer manifold pipe connecting both tanks + brass valve
    objs.append(add_cyl("ManifoldPipe", 0.045, 0.045, 2.60, 10, (-4.12, 0.0, 0.42), rot=(math.pi / 2, 0, 0), mat=mat_pvc))
    objs.append(add_box("BrassValve", (0.14, 0.16, 0.12), (-4.12, 0.0, 0.42), mat=mat_brass))

    # 4. Off-grid 2x4 solar array rack (X=+6.4, Y=+3.2 in Blender -> Z=-3.2 in Three.js, tilted South = -Y in Blender)
    sx, sy = 6.4, 3.2
    tilt_x = math.radians(28)
    for lx in (sx - 1.5, sx + 1.5):
        objs.append(add_box(f"SolFootF_{lx}", (0.36, 0.36, 0.22), (lx, sy - 0.65, 0.11), mat=mat_concrete))
        objs.append(add_box(f"SolFootB_{lx}", (0.36, 0.36, 0.22), (lx, sy + 0.65, 0.11), mat=mat_concrete))
        objs.append(add_cyl(f"SolLegF_{lx}", 0.055, 0.055, 1.12, 8, (lx, sy - 0.65, 0.58), mat=mat_galv))
        objs.append(add_cyl(f"SolLegB_{lx}", 0.055, 0.055, 1.80, 8, (lx, sy + 0.65, 0.92), mat=mat_galv))
        objs.append(add_box(f"SolStrut_{lx}", (0.06, 2.15, 0.08), (lx, sy, 1.48), rot=(tilt_x, 0, 0), mat=mat_galv))
    objs.append(add_box("Solar_Frame", (4.54, 2.34, 0.07), (sx, sy, 1.55), rot=(tilt_x, 0, 0), mat=mat_galv))
    objs.append(add_box("Solar_Cells", (4.42, 2.22, 0.084), (sx, sy, 1.56), rot=(tilt_x, 0, 0), mat=mat_solar, planar_uv=True))
    # Weatherproof inverter/battery cabinet beside rack
    objs.append(add_box("BatteryBox", (0.72, 0.48, 0.92), (sx - 2.3, sy + 0.35, 0.46), mat=mat_galv, bevel_w=0.015))

    # 5. Shaded workbench, red tool chest, stacked earthbags & rustic timber corner fence
    objs.append(add_box("Workbench_Top", (2.10, 0.72, 0.07), (0.85, -1.78, 0.88), mat=mat_wood, bevel_w=0.01))
    for wx in (-0.12, 1.82):
        for wy in (-2.08, -1.48):
            objs.append(add_box(f"BenchLeg_{wx}_{wy}", (0.08, 0.08, 0.85), (wx, wy, 0.425), mat=mat_wood))
    objs.append(add_box("ToolChest", (0.64, 0.36, 0.42), (1.38, -1.78, 1.12), mat=mat_red, bevel_w=0.01))
    for ex, ey, ez in [(-2.1, -1.85, 0.14), (-1.45, -1.82, 0.14), (-1.78, -1.84, 0.36)]:
        objs.append(add_box(f"Earthbag_{ex}_{ez}", (0.62, 0.40, 0.24), (ex, ey, ez), mat=mat_earthbag, bevel_w=0.06))
    # Rustic split-rail fence framing the south-east corner of the camp pad
    fence_posts = [(4.9, -2.9), (6.8, -2.9), (8.7, -2.9), (8.7, -0.8)]
    for fx, fy in fence_posts:
        objs.append(add_cyl(f"FPost_{fx}_{fy}", 0.075, 0.065, 1.24, 7, (fx, fy, 0.62), mat=mat_wood, smooth=False))
    for (x0, y0), (x1, y1) in [(fence_posts[0], fence_posts[2]), (fence_posts[2], fence_posts[3])]:
        dx, dy = x1 - x0, y1 - y0
        ln = math.hypot(dx, dy)
        ang = math.atan2(dy, dx)
        for rz in (0.48, 0.94):
            objs.append(add_box(f"FRail_{x0}_{rz}", (ln, 0.055, 0.095), ((x0 + x1) * 0.5, (y0 + y1) * 0.5, rz), rot=(0, 0, ang), mat=mat_wood))

    # Join into ONE clean multi-material object at exact origin (0, 0, 0)
    bpy.ops.object.select_all(action="DESELECT")
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.object.join()
    hero = bpy.context.active_object
    hero.name = "DustupsCamp"
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    ensure_single_uv(hero)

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
    scene.render.resolution_x = 1280
    scene.render.resolution_y = 640
    scene.render.image_settings.file_format = "PNG"
    scene.render.filepath = PREVIEW_PNG

    world = bpy.data.worlds.new("TexasWorld")
    scene.world = world
    world.use_nodes = True
    bg = world.node_tree.nodes.get("Background")
    if bg:
        bg.inputs["Color"].default_value = (0.64, 0.78, 0.94, 1.0)
        bg.inputs["Strength"].default_value = 1.1

    bpy.ops.mesh.primitive_plane_add(size=45.0, location=(0, 0, 0))
    ground = bpy.context.active_object
    ground.data.materials.append(make_mat("PreviewHardpan", (0.76, 0.60, 0.44), roughness=0.96))

    sun = bpy.data.lights.new("Sun", type="SUN")
    sun.energy = 5.0
    sun.color = (1.0, 0.93, 0.80)
    so = bpy.data.objects.new("Sun", sun)
    so.rotation_euler = (math.radians(44), math.radians(-18), math.radians(36))
    scene.collection.objects.link(so)

    cam = bpy.data.cameras.new("Cam")
    cam.lens = 32
    co = bpy.data.objects.new("Cam", cam)
    co.location = (9.5, -13.5, 5.4)
    co.rotation_euler = (Vector((0.8, 0.2, 1.4)) - co.location).to_track_quat("-Z", "Y").to_euler()
    scene.collection.objects.link(co)
    scene.camera = co

    os.makedirs(os.path.dirname(PREVIEW_PNG), exist_ok=True)
    bpy.ops.render.render(write_still=True)
    print(f"PREVIEW: {PREVIEW_PNG}")


if __name__ == "__main__":
    clear_scene()
    build_all()
