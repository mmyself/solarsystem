"""Build 7 sculpted Pleistocene North African savanna species in Blender 5.3.1 for Jebel Irhoud (~315 ka):
  - Animal_Gazelle    (Gazella atlantica / cuvieri)
  - Animal_Zebra      (Equus mauritanicus — high-contrast striped coat)
  - Animal_Wildebeest (Connochaetes / Alcelaphus)
  - Animal_Ostrich    (Struthio camelus — neutral plumage tinted per instance for male/female)
  - Animal_Hyena      (Crocuta crocuta — spotted tawny coat & sloping back)
  - Animal_Lion       (Panthera leo — Berberlöwe with lush dark mane)
  - Animal_Vulture    (Gyps fulvus — broad soaring wings with slotted primaries)

STRICT CONTRACT:
  - Every animal faces local +X in Blender (stays +X in Three.js, matching savannaHeading(vx, vz)!)
  - Hooves/feet rest flush at Blender Z = 0.0 (Three.js Y = 0.0); vulture centered at Z = 0.0
  - Every animal is ONE single-material mesh (1 InstancedMesh = 1 draw call per species!)
  - Every mesh has origin at (0, 0, 0) and a single UV layer named "UVMap".

Output: /Users/jan/solarsystem/public/models/irhoud_wildlife.glb
Preview: /Users/jan/.gemini/antigravity/brain/545ace0c-92da-46e0-8351-06972056279a/scratch/irhoud_wildlife_preview.png
"""

import math
import os
import struct
import zlib

import bmesh
import bpy
import numpy as np
from mathutils import Euler, Matrix, Vector

OUT_GLB = "/Users/jan/solarsystem/public/models/irhoud_wildlife.glb"
SCRATCH_DIR = "/Users/jan/.gemini/antigravity/brain/545ace0c-92da-46e0-8351-06972056279a/scratch"
PREVIEW_PNG = os.path.join(SCRATCH_DIR, "irhoud_wildlife_preview.png")
TEX_DIR = os.path.join(SCRATCH_DIR, "wildlife_tex")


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


def make_image(name: str, rgba: np.ndarray) -> bpy.types.Image:
    p = os.path.join(TEX_DIR, f"{name}.png")
    write_png_rgba(p, rgba)
    img = bpy.data.images.load(p, check_existing=False)
    img.name = name
    img.colorspace_settings.name = "sRGB"
    img.pack()
    return img


def make_quad_atlas(name, c_tl, c_tr, c_bl, c_br, pattern=None):
    """Build a crisp 256x256 2x2 swatch atlas so each animal stays strictly 1 material:
       Slot 0 = (0.25, 0.75) TL  (primary coat / body)
       Slot 1 = (0.75, 0.75) TR  (secondary / mane / dark / wings)
       Slot 2 = (0.25, 0.25) BL  (belly / pale / neck)
       Slot 3 = (0.75, 0.25) BR  (accent / horns / hooves / muzzle)
    """
    sz = 256
    h = sz // 2
    col = np.ones((sz, sz, 4), dtype=np.float32)
    # Note: write_png_rgba flips Y so array row 0 is bottom (V=0), row sz-1 is top (V=1)
    col[h:, :h, :3] = np.array(c_tl, dtype=np.float32)
    col[h:, h:, :3] = np.array(c_tr, dtype=np.float32)
    col[:h, :h, :3] = np.array(c_bl, dtype=np.float32)
    col[:h, h:, :3] = np.array(c_br, dtype=np.float32)
    if pattern == "zebra":
        yy, xx = np.mgrid[h:sz, 0:h]
        stripe = np.sin((xx * 0.28 + np.sin(yy * 0.08) * 3.0)) > 0.12
        col[h:, :h, :3] = np.where(stripe[..., None], np.array([0.11, 0.10, 0.09]), np.array([0.94, 0.91, 0.84]))
    elif pattern == "hyena":
        yy, xx = np.mgrid[h:sz, 0:h]
        rng = np.random.default_rng(31500)
        for _ in range(42):
            cx = rng.uniform(4, h - 4)
            cy = rng.uniform(h + 4, sz - 4)
            r = rng.uniform(3.5, 6.8)
            mask = (xx - cx) ** 2 + (yy - cy) ** 2 < r * r
            col[h:, :h, :3][mask] = np.array([0.24, 0.18, 0.13])
    elif pattern == "gazelle":
        # Subtle warm dorsal-to-flank shading
        yy, _ = np.mgrid[0:h, 0:h]
        t = (yy / float(h))[..., None]
        col[h:, :h, :3] = col[h:, :h, :3] * (0.86 + 0.18 * t)
    return make_image(name, np.clip(col, 0.0, 1.0))


def make_mat(name, img, roughness=0.88):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = nt.nodes.get("Principled BSDF")
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Metallic"].default_value = 0.0
    tex = nt.nodes.new("ShaderNodeTexImage")
    tex.image = img
    nt.links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])
    return mat


def add_sculpt_part(bm, uv_layer, kind, loc, scale, rot_euler=(0, 0, 0), slot=0, segs=10, rings=7, coat_uv=False):
    """Append a smooth ellipsoid or tapered limb/horn directly into a shared BMesh with clean atlas UVs."""
    temp = bmesh.new()
    if kind == "sphere":
        bmesh.ops.create_uvsphere(temp, u_segments=segs, v_segments=rings, radius=1.0)
    elif kind == "cone":
        bmesh.ops.create_cone(temp, cap_ends=True, cap_tris=False, segments=segs, radius1=scale[0], radius2=scale[1], depth=scale[2])
        scale = (1.0, 1.0, 1.0)
    elif kind == "box":
        bmesh.ops.create_cube(temp, size=1.0)
    rot_m = Euler(rot_euler, "XYZ").to_matrix().to_4x4()
    if kind == "cone":
        mat = Matrix.Translation(loc) @ rot_m
    else:
        mat = Matrix.Translation(loc) @ rot_m @ Matrix.Diagonal((*scale, 1.0))
    bmesh.ops.transform(temp, matrix=mat, verts=temp.verts)

    # Copy verts & faces into destination BMesh
    vmap = {}
    for v in temp.verts:
        vmap[v.index] = bm.verts.new(v.co)
    # Atlas slot center
    centers = [(0.25, 0.75), (0.75, 0.75), (0.25, 0.25), (0.75, 0.25)]
    cu, cv = centers[slot]
    for f in temp.faces:
        nf = bm.faces.new([vmap[v.index] for v in f.verts])
        nf.smooth = True
        for loop in nf.loops:
            if coat_uv and slot == 0:
                co = loop.vert.co
                # Map body X/Z cleanly onto TL quadrant [0.04..0.46] x [0.54..0.96]
                u = 0.04 + ((co.x * 0.48 + 0.5) % 1.0) * 0.42
                v = 0.54 + max(0.0, min(1.0, co.z * 0.48)) * 0.42
                loop[uv_layer].uv = (u, v)
            else:
                loop[uv_layer].uv = (cu, cv)
    temp.free()


def finalize_animal(bm, name, mat, ground_z=True):
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    if ground_z and bm.verts:
        min_z = min(v.co.z for v in bm.verts)
        bmesh.ops.translate(bm, vec=(0, 0, -min_z), verts=bm.verts)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    if mesh.uv_layers:
        mesh.uv_layers[0].name = "UVMap"
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(obj)
    obj.data.materials.append(mat)
    bpy.context.view_layer.update()
    return obj


def add_leg(bm, uv, hip_x, side_y, hip_z, knee_x, knee_z, hoof_x, r_top, r_mid, r_bot, slot_up=0, slot_low=3):
    # Upper leg segment
    mid1 = ((hip_x + knee_x) * 0.5, side_y, (hip_z + knee_z) * 0.5)
    l1 = math.hypot(knee_x - hip_x, knee_z - hip_z)
    a1 = math.atan2(knee_x - hip_x, hip_z - knee_z)
    add_sculpt_part(bm, uv, "cone", mid1, (r_mid, r_top, l1), (0, -a1, 0), slot=slot_up, segs=7)
    # Lower shin segment down to hoof at Z = 0
    mid2 = ((knee_x + hoof_x) * 0.5, side_y, knee_z * 0.5)
    l2 = math.hypot(hoof_x - knee_x, knee_z)
    a2 = math.atan2(hoof_x - knee_x, knee_z)
    add_sculpt_part(bm, uv, "cone", mid2, (r_bot, r_mid * 0.85, l2), (0, -a2, 0), slot=slot_low, segs=7)
    # Subtle hoof
    add_sculpt_part(bm, uv, "sphere", (hoof_x + 0.015, side_y, r_bot * 0.9), (r_bot * 1.45, r_bot * 1.15, r_bot * 0.95), slot=3, segs=6, rings=4)


def build_gazelle(mat):
    bm = bmesh.new()
    uv = bm.loops.layers.uv.new("UVMap")
    # Graceful slender North African gazelle facing +X (height ~1.18 m at horn tips)
    add_sculpt_part(bm, uv, "sphere", (0.0, 0.0, 0.72), (0.48, 0.16, 0.19), slot=0, coat_uv=True)
    add_sculpt_part(bm, uv, "sphere", (0.0, 0.0, 0.60), (0.38, 0.135, 0.10), slot=2)  # pale belly
    add_sculpt_part(bm, uv, "sphere", (0.30, 0.0, 0.74), (0.19, 0.15, 0.19), (0, -0.22, 0), slot=0)  # chest
    add_sculpt_part(bm, uv, "sphere", (-0.30, 0.0, 0.73), (0.19, 0.155, 0.19), (0, 0.20, 0), slot=0)  # rump
    add_sculpt_part(bm, uv, "sphere", (-0.45, 0.0, 0.73), (0.10, 0.12, 0.14), slot=2)  # white rump patch
    add_sculpt_part(bm, uv, "cone", (-0.52, 0.0, 0.66), (0.016, 0.028, 0.20), (0, 0.28, 0), slot=3, segs=6)  # dark tail
    # Flank stripes
    for s in (-1, 1):
        add_sculpt_part(bm, uv, "sphere", (0.0, s * 0.145, 0.67), (0.36, 0.022, 0.036), slot=3)
    # Arched slender neck & head
    add_sculpt_part(bm, uv, "cone", (0.45, 0.0, 0.94), (0.095, 0.068, 0.42), (0, 0.50, 0), slot=0, segs=8)
    add_sculpt_part(bm, uv, "sphere", (0.62, 0.0, 1.12), (0.14, 0.078, 0.088), (0, 0.35, 0), slot=0)
    add_sculpt_part(bm, uv, "sphere", (0.76, 0.0, 1.07), (0.068, 0.044, 0.046), (0, 0.35, 0), slot=3)  # muzzle
    for s in (-1, 1):
        # Alert ears
        add_sculpt_part(bm, uv, "sphere", (0.54, s * 0.078, 1.18), (0.03, 0.024, 0.085), (s * -0.55, -0.45, 0), slot=2, segs=6, rings=5)
        # Lyre-curved dark horns
        add_sculpt_part(bm, uv, "cone", (0.53, s * 0.042, 1.29), (0.016, 0.008, 0.22), (s * -0.14, -0.28, 0), slot=3, segs=6)
        add_leg(bm, uv, 0.31, s * 0.105, 0.64, 0.34, 0.33, 0.32, 0.052, 0.026, 0.018, 0, 3)
        add_leg(bm, uv, -0.32, s * 0.11, 0.64, -0.39, 0.34, -0.34, 0.062, 0.028, 0.018, 0, 3)
    return finalize_animal(bm, "Animal_Gazelle", mat)


def build_zebra(mat):
    bm = bmesh.new()
    uv = bm.loops.layers.uv.new("UVMap")
    # Muscular striped Equus mauritanicus facing +X (shoulder ~1.35 m)
    add_sculpt_part(bm, uv, "sphere", (0.0, 0.0, 1.06), (0.76, 0.30, 0.34), slot=0, coat_uv=True, segs=14, rings=9)
    add_sculpt_part(bm, uv, "sphere", (0.48, 0.0, 1.10), (0.30, 0.27, 0.32), slot=0, coat_uv=True, segs=10, rings=7)
    add_sculpt_part(bm, uv, "sphere", (-0.50, 0.0, 1.08), (0.32, 0.28, 0.31), slot=0, coat_uv=True, segs=10, rings=7)
    # Sturdy neck + upright black/striped mane + head
    add_sculpt_part(bm, uv, "cone", (0.68, 0.0, 1.38), (0.20, 0.13, 0.56), (0, 0.64, 0), slot=0, coat_uv=True, segs=9)
    add_sculpt_part(bm, uv, "box", (0.58, 0.0, 1.48), (0.42, 0.055, 0.12), (0, -0.78, 0), slot=1)  # upright mane
    add_sculpt_part(bm, uv, "sphere", (0.98, 0.0, 1.56), (0.25, 0.125, 0.135), (0, 0.58, 0), slot=0, coat_uv=True)
    add_sculpt_part(bm, uv, "sphere", (1.16, 0.0, 1.45), (0.095, 0.072, 0.078), slot=3)  # dark snout
    add_sculpt_part(bm, uv, "cone", (-0.82, 0.0, 0.90), (0.025, 0.04, 0.38), (0, 0.26, 0), slot=1, segs=6)  # tufted tail
    for s in (-1, 1):
        add_sculpt_part(bm, uv, "sphere", (0.86, s * 0.088, 1.69), (0.04, 0.032, 0.095), (s * -0.22, -0.25, 0), slot=1, segs=6, rings=4)
        add_leg(bm, uv, 0.48, s * 0.18, 0.92, 0.50, 0.46, 0.49, 0.085, 0.052, 0.040, 0, 0)
        add_leg(bm, uv, -0.50, s * 0.19, 0.92, -0.58, 0.46, -0.52, 0.098, 0.055, 0.040, 0, 0)
    return finalize_animal(bm, "Animal_Zebra", mat)


def build_wildebeest(mat):
    bm = bmesh.new()
    uv = bm.loops.layers.uv.new("UVMap")
    # Heavy high-shouldered sloping antelope facing +X
    add_sculpt_part(bm, uv, "sphere", (-0.05, 0.0, 1.02), (0.76, 0.31, 0.33), (0, -0.10, 0), slot=0, segs=12, rings=8)
    add_sculpt_part(bm, uv, "sphere", (0.44, 0.0, 1.16), (0.36, 0.32, 0.38), slot=0, segs=10, rings=7)  # high shoulders
    add_sculpt_part(bm, uv, "box", (0.32, 0.0, 1.46), (0.44, 0.075, 0.16), (0, 0.22, 0), slot=1)  # dark shoulder mane
    add_sculpt_part(bm, uv, "sphere", (0.62, 0.0, 0.94), (0.16, 0.09, 0.20), slot=1)  # beard
    # Heavy lowered head & sweeping curved horns
    add_sculpt_part(bm, uv, "sphere", (0.86, 0.0, 1.18), (0.28, 0.15, 0.17), (0, 0.72, 0), slot=1)
    add_sculpt_part(bm, uv, "sphere", (0.98, 0.0, 1.01), (0.11, 0.088, 0.095), slot=3)
    add_sculpt_part(bm, uv, "cone", (-0.82, 0.0, 0.84), (0.025, 0.045, 0.42), (0, 0.22, 0), slot=1, segs=6)
    for s in (-1, 1):
        add_sculpt_part(bm, uv, "cone", (0.76, s * 0.16, 1.38), (0.038, 0.018, 0.28), (s * -0.95, -0.25, 0), slot=3, segs=6)
        add_sculpt_part(bm, uv, "cone", (0.80, s * 0.27, 1.46), (0.020, 0.008, 0.18), (s * -0.15, 0.25, 0), slot=3, segs=6)
        add_leg(bm, uv, 0.48, s * 0.19, 0.94, 0.50, 0.47, 0.49, 0.088, 0.048, 0.036, 0, 1)
        add_leg(bm, uv, -0.52, s * 0.19, 0.88, -0.59, 0.44, -0.54, 0.085, 0.045, 0.034, 0, 1)
    return finalize_animal(bm, "Animal_Wildebeest", mat)


def build_ostrich(mat):
    bm = bmesh.new()
    uv = bm.loops.layers.uv.new("UVMap")
    # Neutral light plumage tinted per instance (dark male / sandy female)
    add_sculpt_part(bm, uv, "sphere", (0.0, 0.0, 1.24), (0.52, 0.36, 0.36), (0, -0.08, 0), slot=0, segs=12, rings=8)
    for s in (-1, 1):
        add_sculpt_part(bm, uv, "sphere", (-0.08, s * 0.30, 1.22), (0.34, 0.09, 0.19), (0, 0.06, 0), slot=2)  # white wing plumes
    add_sculpt_part(bm, uv, "sphere", (-0.54, 0.0, 1.20), (0.18, 0.18, 0.16), (0, -0.35, 0), slot=2)  # tail plume
    # Long graceful S-curved bare neck + tiny head + beak
    add_sculpt_part(bm, uv, "cone", (0.42, 0.0, 1.66), (0.11, 0.065, 0.56), (0, 0.30, 0), slot=2, segs=8)
    add_sculpt_part(bm, uv, "cone", (0.52, 0.0, 2.08), (0.065, 0.052, 0.44), (0, -0.10, 0), slot=2, segs=8)
    add_sculpt_part(bm, uv, "sphere", (0.57, 0.0, 2.34), (0.125, 0.088, 0.085), slot=2)
    add_sculpt_part(bm, uv, "cone", (0.72, 0.0, 2.31), (0.036, 0.008, 0.14), (0, math.pi / 2 + 0.08, 0), slot=3, segs=6)
    # Sturdy bipedal ostrich legs
    for s in (-1, 1):
        add_leg(bm, uv, 0.04, s * 0.16, 1.02, 0.00, 0.52, 0.04, 0.095, 0.046, 0.036, 2, 3)
        add_sculpt_part(bm, uv, "sphere", (0.12, s * 0.16, 0.03), (0.11, 0.065, 0.032), slot=3, segs=6, rings=4)
    return finalize_animal(bm, "Animal_Ostrich", mat)


def build_hyena(mat):
    bm = bmesh.new()
    uv = bm.loops.layers.uv.new("UVMap")
    # Distinctive sloping back (tall forequarters, lower hindquarters) facing +X
    add_sculpt_part(bm, uv, "sphere", (-0.02, 0.0, 0.68), (0.50, 0.21, 0.24), (0, -0.18, 0), slot=0, coat_uv=True, segs=12, rings=8)
    add_sculpt_part(bm, uv, "sphere", (0.32, 0.0, 0.78), (0.26, 0.22, 0.25), slot=0, coat_uv=True)
    add_sculpt_part(bm, uv, "cone", (0.52, 0.0, 0.86), (0.14, 0.12, 0.30), (0, 0.72, 0), slot=0, coat_uv=True, segs=8)
    add_sculpt_part(bm, uv, "sphere", (0.68, 0.0, 0.90), (0.16, 0.135, 0.135), slot=0, coat_uv=True)
    add_sculpt_part(bm, uv, "sphere", (0.82, 0.0, 0.84), (0.085, 0.075, 0.072), slot=3)  # dark snout
    add_sculpt_part(bm, uv, "cone", (-0.54, 0.0, 0.52), (0.025, 0.04, 0.26), (0, 0.32, 0), slot=1, segs=6)  # bushy tail
    for s in (-1, 1):
        add_sculpt_part(bm, uv, "sphere", (0.60, s * 0.11, 1.02), (0.048, 0.032, 0.068), slot=1, segs=6, rings=4)  # rounded ears
        add_leg(bm, uv, 0.36, s * 0.14, 0.68, 0.38, 0.34, 0.37, 0.065, 0.042, 0.032, 0, 1)
        add_leg(bm, uv, -0.36, s * 0.14, 0.58, -0.42, 0.29, -0.37, 0.065, 0.040, 0.030, 0, 1)
    return finalize_animal(bm, "Animal_Hyena", mat)


def build_lion(mat):
    bm = bmesh.new()
    uv = bm.loops.layers.uv.new("UVMap")
    # Powerful tawny Berberlöwe with lush dark mane wrapping head, neck & chest facing +X
    add_sculpt_part(bm, uv, "sphere", (-0.06, 0.0, 0.72), (0.68, 0.26, 0.26), slot=0, segs=12, rings=8)
    add_sculpt_part(bm, uv, "sphere", (0.42, 0.0, 0.78), (0.30, 0.28, 0.30), slot=0)  # broad chest
    # Sculpted lush dark-brown Berber mane
    add_sculpt_part(bm, uv, "sphere", (0.58, 0.0, 0.88), (0.30, 0.29, 0.33), slot=1, segs=12, rings=8)
    add_sculpt_part(bm, uv, "sphere", (0.48, 0.0, 0.72), (0.24, 0.25, 0.25), slot=1)  # chest mane ruff
    # Alert feline head & muzzle
    add_sculpt_part(bm, uv, "sphere", (0.76, 0.0, 0.94), (0.18, 0.155, 0.155), slot=0)
    add_sculpt_part(bm, uv, "sphere", (0.93, 0.0, 0.89), (0.092, 0.088, 0.082), slot=3)
    # Long curved tail with dark tuft
    add_sculpt_part(bm, uv, "cone", (-0.86, 0.0, 0.62), (0.022, 0.036, 0.56), (0, 0.78, 0), slot=0, segs=6)
    add_sculpt_part(bm, uv, "sphere", (-1.10, 0.0, 0.44), (0.055, 0.046, 0.046), slot=1)
    for s in (-1, 1):
        add_sculpt_part(bm, uv, "sphere", (0.70, s * 0.13, 1.10), (0.048, 0.030, 0.052), slot=0, segs=6, rings=4)
        add_leg(bm, uv, 0.44, s * 0.18, 0.66, 0.46, 0.33, 0.45, 0.098, 0.068, 0.054, 0, 0)
        add_leg(bm, uv, -0.50, s * 0.18, 0.66, -0.56, 0.33, -0.50, 0.105, 0.066, 0.052, 0, 0)
    return finalize_animal(bm, "Animal_Lion", mat)


def build_vulture(mat):
    bm = bmesh.new()
    uv = bm.loops.layers.uv.new("UVMap")
    # Broad soaring Gyps fulvus (Gänsegeier) facing +X (~2.4 m wingspan)
    add_sculpt_part(bm, uv, "sphere", (0.0, 0.0, 0.0), (0.42, 0.14, 0.11), slot=1, segs=10, rings=7)
    add_sculpt_part(bm, uv, "sphere", (0.36, 0.0, 0.02), (0.11, 0.11, 0.10), slot=2)  # pale neck ruff
    add_sculpt_part(bm, uv, "sphere", (0.50, 0.0, 0.01), (0.11, 0.058, 0.055), slot=2)  # head
    add_sculpt_part(bm, uv, "cone", (0.61, 0.0, 0.00), (0.024, 0.006, 0.085), (0, math.pi / 2 + 0.25, 0), slot=3, segs=5)  # hooked beak
    # Short fanned tail
    add_sculpt_part(bm, uv, "box", (-0.42, 0.0, 0.00), (0.28, 0.26, 0.03), slot=1)
    # Cambered broad wings with slightly raised dihedral & dark primary tips
    for s in (-1, 1):
        # Inner pale sandy wing coverts
        add_sculpt_part(bm, uv, "box", (0.04, s * 0.48, 0.06), (0.46, 0.72, 0.038), (s * 0.10, 0, s * -0.06), slot=0)
        # Outer dark flight feathers with slight upward tip curl
        add_sculpt_part(bm, uv, "box", (-0.04, s * 1.00, 0.15), (0.38, 0.46, 0.028), (s * 0.20, 0, s * -0.14), slot=1)
        # Slotted primary wingtip fingers
        for fi, fx in enumerate([0.11, 0.03, -0.05, -0.13]):
            add_sculpt_part(bm, uv, "box", (fx, s * 1.28, 0.24 + fi * 0.01), (0.045, 0.22, 0.018), (s * 0.30, 0, s * (-0.22 + fi * 0.12)), slot=1)
    return finalize_animal(bm, "Animal_Vulture", mat, ground_z=False)


def build_all():
    m_gaz = make_mat("WL_Gazelle", make_quad_atlas("wl_gaz", (0.74, 0.52, 0.29), (0.28, 0.18, 0.12), (0.93, 0.88, 0.74), (0.20, 0.14, 0.10), "gazelle"))
    m_zeb = make_mat("WL_Zebra", make_quad_atlas("wl_zeb", (0.94, 0.91, 0.84), (0.14, 0.12, 0.11), (0.92, 0.89, 0.82), (0.18, 0.15, 0.13), "zebra"))
    m_wil = make_mat("WL_Wildebeest", make_quad_atlas("wl_wil", (0.36, 0.33, 0.30), (0.16, 0.14, 0.12), (0.48, 0.44, 0.38), (0.20, 0.18, 0.16)))
    m_ost = make_mat("WL_Ostrich", make_quad_atlas("wl_ost", (0.86, 0.83, 0.79), (0.28, 0.25, 0.23), (0.92, 0.87, 0.80), (0.76, 0.65, 0.56)))
    m_hye = make_mat("WL_Hyena", make_quad_atlas("wl_hye", (0.64, 0.54, 0.38), (0.34, 0.27, 0.20), (0.74, 0.64, 0.48), (0.20, 0.16, 0.13), "hyena"))
    m_lio = make_mat("WL_Lion", make_quad_atlas("wl_lio", (0.76, 0.59, 0.34), (0.30, 0.20, 0.12), (0.84, 0.70, 0.46), (0.22, 0.15, 0.10)))
    m_vul = make_mat("WL_Vulture", make_quad_atlas("wl_vul", (0.58, 0.46, 0.34), (0.20, 0.15, 0.12), (0.82, 0.76, 0.66), (0.28, 0.22, 0.18)))

    animals = [
        build_gazelle(m_gaz),
        build_zebra(m_zeb),
        build_wildebeest(m_wil),
        build_ostrich(m_ost),
        build_hyena(m_hye),
        build_lion(m_lio),
        build_vulture(m_vul),
    ]

    bpy.ops.object.select_all(action="DESELECT")
    for a in animals:
        a.select_set(True)
    bpy.context.view_layer.objects.active = animals[0]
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

    # Side-by-side lineup preview render (offset ONLY after export!)
    offsets = [-5.4, -3.5, -1.5, 0.5, 2.3, 4.1, 6.2]
    for a, ox in zip(animals, offsets):
        a.location.x = ox
        if a.name == "Animal_Vulture":
            a.location.z = 1.9
        a.rotation_euler.z = math.radians(-18)

    scene = bpy.context.scene
    engines = [item.identifier for item in bpy.types.RenderSettings.bl_rna.properties["engine"].enum_items]
    scene.render.engine = "BLENDER_EEVEE" if "BLENDER_EEVEE" in engines else ("BLENDER_EEVEE_NEXT" if "BLENDER_EEVEE_NEXT" in engines else "CYCLES")
    scene.render.resolution_x = 1280
    scene.render.resolution_y = 540
    scene.render.image_settings.file_format = "PNG"
    scene.render.filepath = PREVIEW_PNG

    world = bpy.data.worlds.new("SavannaWorld")
    scene.world = world
    world.use_nodes = True
    bg = world.node_tree.nodes.get("Background")
    if bg:
        bg.inputs["Color"].default_value = (0.64, 0.76, 0.90, 1.0)
        bg.inputs["Strength"].default_value = 1.1

    bpy.ops.mesh.primitive_plane_add(size=40.0, location=(0, 0, 0))
    ground = bpy.context.active_object
    ground.data.materials.append(make_mat("PreviewSavanna", make_quad_atlas("pv_sav", (0.68, 0.60, 0.34), (0.68, 0.60, 0.34), (0.68, 0.60, 0.34), (0.68, 0.60, 0.34))))

    sun = bpy.data.lights.new("Sun", type="SUN")
    sun.energy = 4.8
    sun.color = (1.0, 0.94, 0.80)
    so = bpy.data.objects.new("Sun", sun)
    so.rotation_euler = (math.radians(48), math.radians(-16), math.radians(32))
    scene.collection.objects.link(so)

    cam = bpy.data.cameras.new("Cam")
    cam.lens = 38
    co = bpy.data.objects.new("Cam", cam)
    co.location = (0.4, -12.8, 2.5)
    co.rotation_euler = (Vector((0.4, 0.0, 1.05)) - co.location).to_track_quat("-Z", "Y").to_euler()
    scene.collection.objects.link(co)
    scene.camera = co

    os.makedirs(os.path.dirname(PREVIEW_PNG), exist_ok=True)
    bpy.ops.render.render(write_still=True)
    print(f"PREVIEW: {PREVIEW_PNG}")


if __name__ == "__main__":
    clear_scene()
    build_all()
