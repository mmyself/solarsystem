"""Build 3 museum-grade ESA flagship spacecraft GLBs in Blender 5.3.1:
  - /Users/jan/solarsystem/public/models/euclid.glb  (ESA Euclid dark-universe space telescope at L2)
  - /Users/jan/solarsystem/public/models/gaia.glb    (ESA Gaia astrometry observatory w/ 12-ribbed sombrero shield)
  - /Users/jan/solarsystem/public/models/hera.glb    (ESA Hera planetary-defense probe w/ 3-panel wings & CubeSats)

Preview: /Users/jan/.gemini/antigravity/brain/545ace0c-92da-46e0-8351-06972056279a/scratch/esa_probes_preview.png
"""

import math
import os
import struct
import zlib

import bmesh
import bpy
import numpy as np
from mathutils import Vector

MODELS_DIR = "/Users/jan/solarsystem/public/models"
SCRATCH_DIR = "/Users/jan/.gemini/antigravity/brain/545ace0c-92da-46e0-8351-06972056279a/scratch"
TEX_DIR = os.path.join(SCRATCH_DIR, "esa_tex")
PREVIEW_PNG = os.path.join(SCRATCH_DIR, "esa_probes_preview.png")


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


def height_to_normal(height: np.ndarray, strength: float = 3.2) -> np.ndarray:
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
    rng = np.random.default_rng(20230701)
    h = np.zeros((sz, sz), dtype=np.float32)
    for freq, amp in [(6, 0.36), (13, 0.28), (27, 0.20), (53, 0.12)]:
        ang, p1, p2 = rng.uniform(0, math.pi), rng.uniform(0, math.tau), rng.uniform(0, math.tau)
        u = xx * math.cos(ang) + yy * math.sin(ang)
        v = -xx * math.sin(ang) + yy * math.cos(ang)
        h += np.abs(np.sin(u * math.tau * freq + p1) * np.cos(v * math.tau * freq * 0.85 + p2)) * amp
    h = (h - h.min()) / max(1e-6, h.max() - h.min())
    col = np.ones((sz, sz, 4), dtype=np.float32)
    col[..., 0] = 0.86 + h * 0.12
    col[..., 1] = 0.62 + h * 0.18
    col[..., 2] = 0.14 + h * 0.08
    return make_image("esa_kapton_alb", col, "sRGB"), make_image("esa_kapton_nrm", height_to_normal(h, 4.6), "Non-Color")


def make_solar_textures():
    sz = 256
    yy, xx = np.mgrid[0:sz, 0:sz] / float(sz)
    grid_x = (xx * 8.0) % 1.0
    grid_y = (yy * 16.0) % 1.0
    bus = ((grid_x < 0.045) | (grid_y < 0.06)).astype(np.float32)
    finger = ((np.abs((grid_x * 6.0) % 1.0 - 0.5) < 0.04) & (bus < 0.5)).astype(np.float32)
    shimmer = 0.06 * np.sin(xx * math.tau * 3.0 + yy * 5.0)
    col = np.ones((sz, sz, 4), dtype=np.float32)
    col[..., 0] = 0.05 + bus * 0.68 + finger * 0.18 + shimmer * 0.3
    col[..., 1] = 0.13 + bus * 0.64 + finger * 0.22 + shimmer * 0.5
    col[..., 2] = 0.38 + bus * 0.44 + finger * 0.20 + shimmer
    h = 1.0 - bus * 0.45
    return make_image("esa_solar_alb", col, "sRGB"), make_image("esa_solar_nrm", height_to_normal(h, 2.2), "Non-Color")


def make_panel_mat(name, base_color, metallic=0.2, roughness=0.45, alb=None, nrm=None, nrm_strength=1.0):
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = base_color
    bsdf.inputs["Metallic"].default_value = metallic
    bsdf.inputs["Roughness"].default_value = roughness
    if alb is not None:
        t = mat.node_tree.nodes.new("ShaderNodeTexImage")
        t.image = alb
        mat.node_tree.links.new(t.outputs["Color"], bsdf.inputs["Base Color"])
    if nrm is not None:
        nt = mat.node_tree.nodes.new("ShaderNodeTexImage")
        nt.image = nrm
        nm = mat.node_tree.nodes.new("ShaderNodeNormalMap")
        nm.inputs["Strength"].default_value = nrm_strength
        mat.node_tree.links.new(nt.outputs["Color"], nm.inputs["Color"])
        mat.node_tree.links.new(nm.outputs["Normal"], bsdf.inputs["Normal"])
    return mat


def make_shared_mats():
    k_alb, k_nrm = make_kapton_textures()
    s_alb, s_nrm = make_solar_textures()
    return {
        "gold": make_panel_mat("ESA_GoldMLI", (0.90, 0.68, 0.18, 1.0), metallic=0.92, roughness=0.28, alb=k_alb, nrm=k_nrm, nrm_strength=1.35),
        "solar": make_panel_mat("ESA_Solar", (0.08, 0.18, 0.45, 1.0), metallic=0.65, roughness=0.22, alb=s_alb, nrm=s_nrm, nrm_strength=0.9),
        "white": make_panel_mat("ESA_ThermalWhite", (0.90, 0.92, 0.95, 1.0), metallic=0.10, roughness=0.38),
        "silver": make_panel_mat("ESA_AluSilver", (0.76, 0.79, 0.84, 1.0), metallic=0.88, roughness=0.28),
        "dark": make_panel_mat("ESA_CarbonDark", (0.14, 0.15, 0.18, 1.0), metallic=0.32, roughness=0.46),
        "mirror": make_panel_mat("ESA_Mirror", (0.86, 0.90, 0.96, 1.0), metallic=1.0, roughness=0.05),
    }


def box_uv(obj, scale=0.8):
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    uv_l = bm.loops.layers.uv.verify()
    for f in bm.faces:
        n = f.normal
        ax, ay, az = abs(n.x), abs(n.y), abs(n.z)
        for loop in f.loops:
            co = loop.vert.co
            if az >= ax and az >= ay:
                loop[uv_l].uv = (co.x * scale + 0.5, co.y * scale + 0.5)
            elif ax >= ay:
                loop[uv_l].uv = (co.y * scale + 0.5, co.z * scale + 0.5)
            else:
                loop[uv_l].uv = (co.x * scale + 0.5, co.z * scale + 0.5)
    bm.to_mesh(obj.data)
    bm.free()
    if obj.data.uv_layers:
        obj.data.uv_layers[0].name = "UVMap"


def add_box(name, size, loc=(0, 0, 0), rot=(0, 0, 0), mat=None, bevel_w=0.0):
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=loc, rotation=rot)
    o = bpy.context.active_object
    o.name = name
    o.scale = size
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    if bevel_w > 0:
        mod = o.modifiers.new("Bevel", "BEVEL")
        mod.width = bevel_w
        mod.segments = 2
        bpy.ops.object.modifier_apply(modifier=mod.name)
    if mat:
        o.data.materials.append(mat)
    box_uv(o, 0.85)
    return o


def add_cyl(name, r1, r2, depth, verts, loc=(0, 0, 0), rot=(0, 0, 0), mat=None, smooth=False):
    bpy.ops.mesh.primitive_cone_add(vertices=verts, radius1=r1, radius2=r2, depth=depth, location=loc, rotation=rot)
    o = bpy.context.active_object
    o.name = name
    if smooth:
        for p in o.data.polygons:
            p.use_smooth = True
    if mat:
        o.data.materials.append(mat)
    box_uv(o, 0.9)
    return o


def add_dish(name, radius, depth, segs, loc=(0, 0, 0), rot=(0, 0, 0), mat=None):
    bm = bmesh.new()
    rings = 5
    r_verts = []
    for ir in range(1, rings + 1):
        rr = (ir / rings) * radius
        zz = (ir / rings) ** 2 * depth
        r_verts.append([bm.verts.new((math.cos(i / segs * math.tau) * rr, math.sin(i / segs * math.tau) * rr, zz)) for i in range(segs)])
    center = bm.verts.new((0, 0, 0))
    uv_l = bm.loops.layers.uv.new("UVMap")
    for i in range(segs):
        ni = (i + 1) % segs
        f = bm.faces.new((center, r_verts[0][i], r_verts[0][ni]))
        f.smooth = True
        for loop in f.loops:
            loop[uv_l].uv = (loop.vert.co.x / radius * 0.5 + 0.5, loop.vert.co.y / radius * 0.5 + 0.5)
    for ir in range(rings - 1):
        for i in range(segs):
            ni = (i + 1) % segs
            f = bm.faces.new((r_verts[ir][i], r_verts[ir + 1][i], r_verts[ir + 1][ni], r_verts[ir][ni]))
            f.smooth = True
            for loop in f.loops:
                loop[uv_l].uv = (loop.vert.co.x / radius * 0.5 + 0.5, loop.vert.co.y / radius * 0.5 + 0.5)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    o = bpy.data.objects.new(name, mesh)
    o.location = loc
    o.rotation_euler = rot
    bpy.context.scene.collection.objects.link(o)
    if mat:
        o.data.materials.append(mat)
    # Give dish slight physical thickness for clean silhouette from rear
    sol = o.modifiers.new("Solidify", "SOLIDIFY")
    sol.thickness = 0.025
    bpy.ops.object.select_all(action="DESELECT")
    o.select_set(True)
    bpy.context.view_layer.objects.active = o
    bpy.ops.object.modifier_apply(modifier=sol.name)
    return o


def add_strut(name, p0, p1, r, mat, verts=6):
    v0, v1 = Vector(p0), Vector(p1)
    d = v1 - v0
    length = d.length
    mid = (v0 + v1) * 0.5
    q = Vector((0, 0, 1)).rotation_difference(d.normalized())
    bpy.ops.mesh.primitive_cylinder_add(vertices=verts, radius=r, depth=length, location=mid)
    o = bpy.context.active_object
    o.name = name
    o.rotation_mode = "QUATERNION"
    o.rotation_quaternion = q
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=False)
    o.rotation_mode = "XYZ"
    if mat:
        o.data.materials.append(mat)
    box_uv(o, 1.0)
    return o


def join_and_clean(objs, name):
    bpy.ops.object.select_all(action="DESELECT")
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.object.join()
    out = bpy.context.active_object
    out.name = name
    out.data.name = name
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    while len(out.data.uv_layers) > 1:
        out.data.uv_layers.remove(out.data.uv_layers[-1])
    if len(out.data.uv_layers) == 0:
        out.data.uv_layers.new(name="UVMap")
    else:
        out.data.uv_layers[0].name = "UVMap"
    return out


def build_euclid(mats):
    objs = []
    # Angled sunshield + PV solar array facing -Z/sunward, white thermal shield backing
    objs.append(add_box("Euclid_ShieldBack", (3.05, 0.08, 3.65), (0, -1.05, 0.0), rot=(0.14, 0, 0), mat=mats["white"], bevel_w=0.02))
    objs.append(add_box("Euclid_ShieldPV", (2.82, 0.04, 3.38), (0, -1.11, 0.0), rot=(0.14, 0, 0), mat=mats["solar"]))
    # Structural support ribs on rear thermal side
    for rx in (-1.0, 0.0, 1.0):
        objs.append(add_box(f"Euclid_Rib_{rx}", (0.09, 0.14, 3.45), (rx, -0.98, 0.0), rot=(0.14, 0, 0), mat=mats["silver"]))
    # Baffled Korsch 1.2 m telescope barrel (along Z)
    objs.append(add_cyl("Euclid_Barrel", 0.78, 0.74, 2.85, 24, (0, 0.12, 0.35), mat=mats["dark"], smooth=True))
    objs.append(add_cyl("Euclid_GoldCollar", 0.84, 0.84, 0.24, 24, (0, 0.12, 1.72), mat=mats["gold"], smooth=True))
    # White thermal upper radiator panel & sun-facing collar ring
    objs.append(add_cyl("Euclid_BaffleLip", 0.79, 0.75, 0.36, 24, (0, 0.12, 1.92), mat=mats["white"], smooth=True))
    # Recessed specular primary mirror & tripod secondary spider inside barrel
    objs.append(add_cyl("Euclid_Mirror", 0.64, 0.64, 0.05, 24, (0, 0.12, 1.50), mat=mats["mirror"], smooth=True))
    for k in range(3):
        a = k * math.tau / 3.0 + 0.5
        objs.append(add_strut(f"Euclid_Spider_{k}", (math.cos(a) * 0.72, 0.12 + math.sin(a) * 0.72, 1.75), (0, 0.12, 1.98), 0.025, mats["silver"], 6))
    objs.append(add_cyl("Euclid_M2", 0.18, 0.18, 0.16, 14, (0, 0.12, 1.98), mat=mats["dark"], smooth=True))
    # Octagonal crinkled gold-Kapton Service Module (SVM)
    objs.append(add_cyl("Euclid_SVM", 1.18, 1.12, 1.15, 8, (0, 0.10, -1.35), mat=mats["gold"], smooth=False))
    objs.append(add_box("Euclid_Radiator", (1.42, 0.08, 0.85), (0, 0.96, -1.28), mat=mats["white"], bevel_w=0.015))
    # Rear gimballed K-band parabolic HGA dish
    objs.append(add_strut("Euclid_HGAArm", (0.28, 0.55, -1.78), (0.65, 1.15, -2.18), 0.05, mats["silver"], 6))
    objs.append(add_dish("Euclid_HGA", 0.72, 0.20, 22, (0.65, 1.15, -2.18), rot=(-0.65, 0.45, 0), mat=mats["white"]))
    # Star trackers & RCS pods
    for sx in (-0.65, 0.65):
        objs.append(add_cyl(f"Euclid_ST_{sx}", 0.12, 0.16, 0.34, 10, (sx, 0.82, 0.45), rot=(-0.6, sx * 0.5, 0), mat=mats["silver"], smooth=True))
        objs.append(add_box(f"Euclid_RCS_{sx}", (0.22, 0.22, 0.22), (sx * 1.65, 0.12, -1.45), mat=mats["dark"]))
    return join_and_clean(objs, "Euclid")


def build_gaia(mats):
    objs = []
    # Iconic 10.2 m circular 12-ribbed deployable sunshield ("sombrero")
    objs.append(add_cyl("Gaia_ShieldDisc", 2.95, 2.95, 0.06, 36, (0, 0, -0.45), mat=mats["silver"], smooth=True))
    # Concentric dark-blue solar cell array ring on bottom/sunward face
    objs.append(add_cyl("Gaia_SolarRing", 2.68, 2.68, 0.04, 36, (0, 0, -0.49), mat=mats["solar"], smooth=True))
    objs.append(add_cyl("Gaia_InnerShield", 1.12, 1.12, 0.05, 24, (0, 0, -0.50), mat=mats["gold"], smooth=True))
    # 12 radial deployable structural boom ribs across the sombrero
    for r in range(12):
        a = r * math.tau / 12.0
        objs.append(add_strut(f"Gaia_Rib_{r}", (math.cos(a) * 1.02, math.sin(a) * 1.02, -0.39), (math.cos(a) * 2.96, math.sin(a) * 2.96, -0.43), 0.036, mats["dark"], 6))
    # Octagonal white/gold thermal payload tent
    objs.append(add_cyl("Gaia_Tent", 1.32, 0.96, 1.48, 8, (0, 0, 0.32), mat=mats["white"], smooth=False))
    objs.append(add_cyl("Gaia_GoldCap", 0.98, 0.92, 0.22, 8, (0, 0, 1.14), mat=mats["gold"], smooth=False))
    # Twin astrometric telescope aperture hoods separated by exact 106.5 deg
    for a_deg in (-53.25, 53.25):
        rad = math.radians(a_deg)
        objs.append(add_box(f"Gaia_Hood_{a_deg}", (0.58, 0.44, 0.56), (math.cos(rad) * 1.16, math.sin(rad) * 1.16, 0.44), rot=(0, 0, rad), mat=mats["dark"], bevel_w=0.02))
        objs.append(add_cyl(f"Gaia_Optic_{a_deg}", 0.16, 0.16, 0.06, 14, (math.cos(rad) * 1.42, math.sin(rad) * 1.42, 0.44), rot=(0, math.pi / 2, rad), mat=mats["mirror"], smooth=True))
    # Lower octagonal Kapton SVM & phased-array HGA ring
    objs.append(add_cyl("Gaia_SVM", 1.05, 0.98, 0.72, 12, (0, 0, -0.82), mat=mats["gold"], smooth=False))
    objs.append(add_cyl("Gaia_HGARing", 0.48, 0.48, 0.12, 18, (0, 0, -1.24), mat=mats["white"], smooth=True))
    return join_and_clean(objs, "Gaia")


def build_hera(mats):
    objs = []
    # Cubic crinkled gold-Kapton bus (~1.6 m cube)
    objs.append(add_box("Hera_Bus", (1.62, 1.62, 1.56), (0, 0, 0), mat=mats["gold"], bevel_w=0.04))
    # Silver thermal radiator louvers on side faces
    for sy in (-0.82, 0.82):
        objs.append(add_box(f"Hera_Rad_{sy}", (1.12, 0.05, 0.98), (0, sy, -0.06), mat=mats["white"], bevel_w=0.01))
    # Top-mounted 1.13 m parabolic HGA dish with tripod feed horn
    objs.append(add_dish("Hera_HGA", 0.82, 0.24, 24, (0, 0, 0.86), rot=(0, 0, 0), mat=mats["white"]))
    objs.append(add_cyl("Hera_Feed", 0.08, 0.06, 0.46, 10, (0, 0, 1.24), mat=mats["dark"], smooth=True))
    for k in range(3):
        a = k * math.tau / 3.0
        objs.append(add_strut(f"Hera_Tripod_{k}", (math.cos(a) * 0.56, math.sin(a) * 0.56, 0.96), (0, 0, 1.42), 0.02, mats["silver"], 6))
    # Asteroid Framing Cameras (AFC-1/2) & PALT laser altimeter on -Y science deck
    for ax in (-0.28, 0.28):
        objs.append(add_cyl(f"Hera_AFC_{ax}", 0.14, 0.16, 0.32, 12, (ax, -0.92, 0.26), rot=(math.pi / 2, 0, 0), mat=mats["silver"], smooth=True))
        objs.append(add_cyl(f"Hera_AFCLens_{ax}", 0.10, 0.10, 0.05, 12, (ax, -1.07, 0.26), rot=(math.pi / 2, 0, 0), mat=mats["mirror"], smooth=True))
    objs.append(add_cyl("Hera_PALT", 0.18, 0.18, 0.26, 14, (0.0, -0.91, -0.22), rot=(math.pi / 2, 0, 0), mat=mats["dark"], smooth=True))
    # Milani & Juventas 6U CubeSat deployer bays flanking the bus
    objs.append(add_box("Hera_Milani", (0.48, 0.72, 0.58), (-1.04, 0.18, -0.18), mat=mats["white"], bevel_w=0.02))
    objs.append(add_box("Hera_Juventas", (0.48, 0.72, 0.58), (1.04, -0.18, -0.18), mat=mats["dark"], bevel_w=0.02))
    # Twin 3-panel articulated deep-blue solar wings on silver yokes
    for side in (-1, 1):
        objs.append(add_strut(f"Hera_YokeA_{side}", (side * 0.80, 0.28, 0.10), (side * 1.62, 0.0, 0.0), 0.04, mats["silver"], 6))
        objs.append(add_strut(f"Hera_YokeB_{side}", (side * 0.80, -0.28, -0.10), (side * 1.62, 0.0, 0.0), 0.04, mats["silver"], 6))
        for p_idx in range(3):
            px = side * (2.32 + p_idx * 1.38)
            objs.append(add_box(f"Hera_PanelFrame_{side}_{p_idx}", (1.32, 1.18, 0.05), (px, 0, 0), mat=mats["silver"], bevel_w=0.01))
            objs.append(add_box(f"Hera_PanelCells_{side}_{p_idx}", (1.24, 1.10, 0.06), (px, 0, 0), mat=mats["solar"]))
    return join_and_clean(objs, "Hera")


def export_single_glb(obj, path):
    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    bpy.ops.export_scene.gltf(
        filepath=path,
        export_format="GLB",
        use_selection=True,
        export_apply=True,
        export_yup=True,
        export_texcoords=True,
        export_normals=True,
        export_materials="EXPORT",
    )
    print(f"Exported {obj.name} -> {path} ({os.path.getsize(path) // 1024} KB)")


def main():
    clear_scene()
    mats = make_shared_mats()
    euclid = build_euclid(mats)
    gaia = build_gaia(mats)
    hera = build_hera(mats)

    export_single_glb(euclid, os.path.join(MODELS_DIR, "euclid.glb"))
    export_single_glb(gaia, os.path.join(MODELS_DIR, "gaia.glb"))
    export_single_glb(hera, os.path.join(MODELS_DIR, "hera.glb"))

    # Arrange side-by-side solely for visual inspection preview
    euclid.location = Vector((-6.2, 0, 0))
    gaia.location = Vector((0.0, 0, 0))
    hera.location = Vector((6.8, 0, 0))
    hera.scale = Vector((0.72, 0.72, 0.72))

    bpy.ops.object.light_add(type="SUN", location=(12, -16, 14))
    sun = bpy.context.active_object
    sun.data.energy = 4.5
    sun.rotation_euler = (math.radians(52), 0.0, math.radians(32))

    bpy.ops.object.light_add(type="AREA", location=(-10, -8, -6))
    fill = bpy.context.active_object
    fill.data.energy = 280.0
    fill.data.color = (0.68, 0.80, 1.0)
    fill.data.size = 12.0

    bpy.ops.object.camera_add(location=(0.2, -15.5, 6.2))
    cam = bpy.context.active_object
    cam.rotation_euler = (Vector((0.2, 0.0, 0.0)) - cam.location).to_track_quat("-Z", "Y").to_euler()
    scene = bpy.context.scene
    scene.camera = cam
    scene.world = bpy.data.worlds.new("SpaceWorld")
    scene.world.use_nodes = True
    scene.world.node_tree.nodes["Background"].inputs["Color"].default_value = (0.02, 0.03, 0.06, 1.0)
    scene.render.engine = "BLENDER_EEVEE"
    scene.render.resolution_x = 1280
    scene.render.resolution_y = 600
    scene.render.filepath = PREVIEW_PNG
    os.makedirs(SCRATCH_DIR, exist_ok=True)
    bpy.ops.render.render(write_still=True)


if __name__ == "__main__":
    main()
