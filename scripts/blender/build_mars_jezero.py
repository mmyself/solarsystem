"""Build sculpted Mars Jezero Crater geology & Mars 2020 mission props in Blender 5.3.1:
  - Mars_Mesa_Butte        (stratified Jezero river-delta mesa/butte, flat caprock & talus apron)
  - Mars_Layered_Outcrop   (olivine-carbonate sedimentary ledge with overhanging rust strata)
  - Mars_Ventifact_Boulder (wind-faceted dark volcanic basalt boulder w/ subtle dust patina)
  - Mars_Flat_Slab         (fractured polygonal Martian mudstone pavement slab)
  - Mars_Sample_Tube       (Perseverance titanium sample tube w/ gold-anodized collar, resting horizontally)
  - Mars_Aeroshell_Debris  (Mars 2020 orange/white supersonic parachute canopy + scorched backshell dome)

Coordinate convention (glTF converts Blender (x, y, z) -> Three.js (x, z, -y)):
  - Every exported object has origin (0, 0, 0), sits flush at Blender Z = 0.0,
    and carries a single UV layer named "UVMap".

Output: /Users/jan/solarsystem/public/models/mars_jezero_props.glb
Preview: /Users/jan/.gemini/antigravity/brain/545ace0c-92da-46e0-8351-06972056279a/scratch/mars_jezero_preview.png
"""

import math
import os
import struct
import zlib

import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Vector

OUT_GLB = "/Users/jan/solarsystem/public/models/mars_jezero_props.glb"
SCRATCH_DIR = "/Users/jan/.gemini/antigravity/brain/545ace0c-92da-46e0-8351-06972056279a/scratch"
PREVIEW_PNG = os.path.join(SCRATCH_DIR, "mars_jezero_preview.png")
TEX_DIR = os.path.join(SCRATCH_DIR, "mars_jezero_tex")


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


def height_to_normal(height: np.ndarray, strength: float = 2.4) -> np.ndarray:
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


def make_strata_textures():
    """Stratified Jezero clay/hematite/ochre sedimentary rock texture (256x256)."""
    sz = 256
    yy, xx = np.mgrid[0:sz, 0:sz] / float(sz)
    rng = np.random.default_rng(20200218)
    warp = (
        np.sin(xx * math.tau * 2.0 + 0.4) * 0.025
        + np.cos(xx * math.tau * 5.0 - 0.9) * 0.012
        + np.sin(xx * math.tau * 9.0 + yy * 3.0) * 0.006
    )
    yv = np.clip(yy + warp, 0.0, 1.0)
    band = (
        np.sin(yv * math.tau * 7.0) * 0.35
        + np.sin(yv * math.tau * 17.0 + 1.1) * 0.25
        + np.cos(yv * math.tau * 33.0 - 0.6) * 0.16
    )
    grain = rng.normal(0.0, 0.08, (sz, sz)).astype(np.float32)
    t = np.clip(0.5 + band * 0.55 + grain, 0.0, 1.0)

    # Blend deep rust-hematite -> dusty ochre -> pale carbonate clay bands
    col = np.ones((sz, sz, 4), dtype=np.float32)
    col[..., 0] = 0.44 + t * 0.38
    col[..., 1] = 0.21 + t * 0.28
    col[..., 2] = 0.13 + t * 0.18
    # Occasional pale clay veins
    pale = np.clip(np.sin(yv * math.tau * 11.0 + 0.3) - 0.72, 0.0, 1.0) / 0.28
    col[..., 0] = col[..., 0] * (1.0 - pale * 0.35) + 0.86 * pale * 0.35
    col[..., 1] = col[..., 1] * (1.0 - pale * 0.35) + 0.68 * pale * 0.35
    col[..., 2] = col[..., 2] * (1.0 - pale * 0.35) + 0.52 * pale * 0.35

    nrm = height_to_normal(np.clip(t * 0.85 + grain * 0.5, 0.0, 1.0), 3.6)
    return make_image("mars_strata_alb", col, "sRGB"), make_image("mars_strata_nrm", nrm, "Non-Color")


def make_basalt_textures():
    """Dark wind-pitted volcanic basalt dusted with Martian ferric oxide."""
    sz = 256
    yy, xx = np.mgrid[0:sz, 0:sz] / float(sz)
    rng = np.random.default_rng(77019)
    n = np.zeros((sz, sz), dtype=np.float32)
    for freq, amp in [(4, 0.35), (9, 0.25), (19, 0.20), (37, 0.14)]:
        ang = rng.uniform(0, math.pi)
        ph = rng.uniform(0, math.tau)
        u = xx * math.cos(ang) + yy * math.sin(ang)
        v = -xx * math.sin(ang) + yy * math.cos(ang)
        n += (np.sin(u * math.tau * freq + ph) * np.cos(v * math.tau * freq * 0.9 - ph)) * amp
    n = (n - n.min()) / max(1e-6, n.max() - n.min())
    speck = rng.normal(0.0, 0.07, (sz, sz)).astype(np.float32)
    dust = np.clip(n * 0.85 + speck, 0.0, 1.0)
    # Dark charcoal-basalt core with warm rusty dust settled in micro-pits
    col = np.ones((sz, sz, 4), dtype=np.float32)
    col[..., 0] = 0.20 + dust * 0.34
    col[..., 1] = 0.15 + dust * 0.17
    col[..., 2] = 0.14 + dust * 0.11
    nrm = height_to_normal(dust, 3.2)
    return make_image("mars_basalt_alb", col, "sRGB"), make_image("mars_basalt_nrm", nrm, "Non-Color")


def make_chute_texture():
    """Mars 2020 iconic orange-and-white supersonic parachute stripe pattern."""
    sz = 256
    yy, xx = np.mgrid[0:sz, 0:sz] / float(sz)
    ang = np.arctan2(yy - 0.5, xx - 0.5)
    rad = np.hypot(xx - 0.5, yy - 0.5) * 2.0
    gore = ((ang + math.pi) / math.tau * 20.0) % 2.0
    ring = (rad * 4.0) % 2.0
    is_orange = ((gore < 1.0) ^ ((ring > 0.72) & (rad > 0.32))).astype(np.float32)
    # Add iconic inner band pattern
    is_orange = np.where((rad < 0.22), 0.0, is_orange)
    is_orange = np.where((rad > 0.62) & (rad < 0.82), ((np.floor((ang + math.pi) / math.tau * 16.0) % 2) == 0).astype(np.float32), is_orange)
    col = np.ones((sz, sz, 4), dtype=np.float32)
    col[..., 0] = is_orange * 0.90 + (1.0 - is_orange) * 0.92
    col[..., 1] = is_orange * 0.29 + (1.0 - is_orange) * 0.89
    col[..., 2] = is_orange * 0.11 + (1.0 - is_orange) * 0.84
    # Subtle Martian dust weathering
    col[..., :3] = col[..., :3] * 0.88 + np.array([0.62, 0.34, 0.21], dtype=np.float32) * 0.12
    return make_image("mars_chute_alb", col, "sRGB")


def make_pbr_mat(name: str, base_color=(0.5, 0.5, 0.5, 1.0), metallic=0.0, roughness=0.9, alb_img=None, nrm_img=None, nrm_strength=1.0):
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = nt.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = base_color
    bsdf.inputs["Metallic"].default_value = metallic
    bsdf.inputs["Roughness"].default_value = roughness
    if alb_img is not None:
        tex = nt.nodes.new("ShaderNodeTexImage")
        tex.image = alb_img
        nt.links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])
    if nrm_img is not None:
        ntex = nt.nodes.new("ShaderNodeTexImage")
        ntex.image = nrm_img
        nmap = nt.nodes.new("ShaderNodeNormalMap")
        nmap.inputs["Strength"].default_value = nrm_strength
        nt.links.new(ntex.outputs["Color"], nmap.inputs["Color"])
        nt.links.new(nmap.outputs["Normal"], bsdf.inputs["Normal"])
    return mat


def finalize_single_uv(obj: bpy.types.Object, name: str, ground_z: bool = True) -> bpy.types.Object:
    obj.name = name
    obj.data.name = name
    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    mesh = obj.data
    while len(mesh.uv_layers) > 1:
        mesh.uv_layers.remove(mesh.uv_layers[-1])
    if len(mesh.uv_layers) == 0:
        mesh.uv_layers.new(name="UVMap")
    else:
        mesh.uv_layers[0].name = "UVMap"
    if ground_z:
        min_z = min((obj.matrix_world @ v.co).z for v in mesh.vertices)
        obj.location.z -= min_z
        bpy.ops.object.transform_apply(location=True, rotation=False, scale=False)
    # Keep object origin cleanly at (0, 0, 0)
    if obj.location.length > 1e-6:
        bpy.ops.object.transform_apply(location=True, rotation=False, scale=False)
    return obj


def make_mesa_butte(mat):
    """Stratified Jezero river-delta mesa/butte (unit ~24 m dia x ~13 m tall, base flush at Z=0)."""
    bm = bmesh.new()
    rings = [
        (0.00, 14.5, 0.00),
        (0.16, 11.2, 0.05),
        (0.32, 8.6, 0.08),
        (0.42, 8.2, 0.10),
        (0.56, 6.7, 0.11),
        (0.66, 6.4, 0.09),
        (0.80, 5.4, 0.07),
        (0.92, 5.65, 0.05),  # overhanging flat caprock lip!
        (1.00, 4.9, 0.04),
    ]
    n_seg = 24
    height = 12.8
    ring_verts = []
    for rz, rad, amp in rings:
        row = []
        for i in range(n_seg):
            a = (i / n_seg) * math.tau
            lobe = (
                1.0
                + 0.16 * math.sin(a * 3.0 + 0.4)
                + 0.09 * math.cos(a * 5.0 - 0.8)
                + amp * math.sin(a * 7.0 + rz * 14.0)
            )
            rx = math.cos(a) * rad * lobe * 1.18
            ry = math.sin(a) * rad * lobe * 0.86
            zz = rz * height + (0.28 * math.sin(a * 4.0) if rz > 0.9 else 0.0)
            row.append(bm.verts.new((rx, ry, zz)))
        ring_verts.append(row)

    uv_l = bm.loops.layers.uv.new("UVMap")
    for r_idx in range(len(ring_verts) - 1):
        v0 = rings[r_idx][0]
        v1 = rings[r_idx + 1][0]
        for i in range(n_seg):
            ni = (i + 1) % n_seg
            f = bm.faces.new((ring_verts[r_idx][i], ring_verts[r_idx][ni], ring_verts[r_idx + 1][ni], ring_verts[r_idx + 1][i]))
            f.smooth = True
            u0 = i / n_seg * 2.0
            u1 = (i + 1) / n_seg * 2.0
            for loop, uv in zip(f.loops, ((u0, v0), (u1, v0), (u1, v1), (u0, v1))):
                loop[uv_l].uv = uv
    # Flat wind-scoured caprock top
    top_f = bm.faces.new(ring_verts[-1])
    top_f.smooth = False
    for loop in top_f.loops:
        co = loop.vert.co
        loop[uv_l].uv = (co.x * 0.08 + 0.5, co.y * 0.08 + 0.88)

    mesh = bpy.data.meshes.new("Mars_Mesa_Butte")
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new("Mars_Mesa_Butte", mesh)
    bpy.context.scene.collection.objects.link(obj)
    obj.data.materials.append(mat)
    return finalize_single_uv(obj, "Mars_Mesa_Butte")


def make_layered_outcrop(mat):
    """Stratified olivine-carbonate sedimentary ledge (~5.6 m x 2.8 m x 1.55 m)."""
    bm = bmesh.new()
    n_seg = 18
    layers = [
        (0.00, 2.80),
        (0.35, 2.45),
        (0.62, 2.15),
        (0.84, 2.38),  # weathered overhang shelf
        (1.00, 1.95),
    ]
    h = 1.55
    rings = []
    for rz, rad in layers:
        row = []
        for i in range(n_seg):
            a = (i / n_seg) * math.tau
            lobe = 1.0 + 0.22 * math.sin(a * 2.0 + 0.5) + 0.14 * math.cos(a * 5.0 - 0.3)
            rx = math.cos(a) * rad * lobe * 1.15
            ry = math.sin(a) * rad * lobe * 0.55
            zz = rz * h + 0.06 * math.sin(a * 3.0 + rz * 8.0)
            row.append(bm.verts.new((rx, ry, zz)))
        rings.append(row)
    uv_l = bm.loops.layers.uv.new("UVMap")
    for r_idx in range(len(rings) - 1):
        v0, v1 = layers[r_idx][0], layers[r_idx + 1][0]
        for i in range(n_seg):
            ni = (i + 1) % n_seg
            f = bm.faces.new((rings[r_idx][i], rings[r_idx][ni], rings[r_idx + 1][ni], rings[r_idx + 1][i]))
            f.smooth = True
            u0, u1 = i / n_seg * 1.5, (i + 1) / n_seg * 1.5
            for loop, uv in zip(f.loops, ((u0, v0), (u1, v0), (u1, v1), (u0, v1))):
                loop[uv_l].uv = uv
    top = bm.faces.new(rings[-1])
    top.smooth = False
    for loop in top.loops:
        co = loop.vert.co
        loop[uv_l].uv = (co.x * 0.2 + 0.5, co.y * 0.2 + 0.92)
    mesh = bpy.data.meshes.new("Mars_Layered_Outcrop")
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new("Mars_Layered_Outcrop", mesh)
    bpy.context.scene.collection.objects.link(obj)
    obj.data.materials.append(mat)
    return finalize_single_uv(obj, "Mars_Layered_Outcrop")


def make_ventifact_boulder(mat):
    """Wind-faceted dark basalt ventifact boulder (unit ~1.0 m wide, resting flat at Z=0)."""
    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=2, radius=1.0, location=(0, 0, 0))
    obj = bpy.context.active_object
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    rng = np.random.default_rng(1838)
    planes = [Vector((rng.uniform(-1, 1), rng.uniform(-1, 1), rng.uniform(-0.4, 1.0))).normalized() for _ in range(5)]
    for v in bm.verts:
        p = v.co.copy()
        p.x *= 1.18
        p.y *= 0.92
        p.z *= 0.62
        # Carve subtle wind-eroded flat ventifact facets
        for n in planes:
            d = p.dot(n)
            if d > 0.52:
                p -= n * (d - 0.52) * 0.72
        p += p.normalized() * (0.06 * math.sin(p.x * 5.0 + p.y * 4.0) * math.cos(p.z * 6.0))
        if p.z < -0.25:
            p.z = -0.25 + (p.z + 0.25) * 0.25
        v.co = p
    uv_l = bm.loops.layers.uv.new("UVMap")
    for f in bm.faces:
        f.smooth = True
        for loop in f.loops:
            co = loop.vert.co
            loop[uv_l].uv = (co.x * 0.55 + 0.5, co.y * 0.55 + co.z * 0.45 + 0.5)
    bm.to_mesh(obj.data)
    bm.free()
    obj.data.materials.append(mat)
    return finalize_single_uv(obj, "Mars_Ventifact_Boulder")


def make_flat_slab(mat):
    """Fractured polygonal Martian mudstone pavement slab (~1.9 m x 1.35 m x 0.16 m)."""
    bm = bmesh.new()
    pts_2d = [
        (-0.92, -0.35), (-0.55, -0.68), (0.28, -0.62), (0.94, -0.24),
        (0.86, 0.42), (0.34, 0.66), (-0.42, 0.58), (-0.88, 0.28),
    ]
    bot = [bm.verts.new((x, y, 0.0)) for (x, y) in pts_2d]
    top = [bm.verts.new((x * 0.91, y * 0.91, 0.14 + 0.025 * math.sin(x * 3.0 - y * 2.5))) for (x, y) in pts_2d]
    uv_l = bm.loops.layers.uv.new("UVMap")
    n = len(pts_2d)
    for i in range(n):
        ni = (i + 1) % n
        f = bm.faces.new((bot[i], bot[ni], top[ni], top[i]))
        f.smooth = False
        for loop in f.loops:
            co = loop.vert.co
            loop[uv_l].uv = (co.x * 0.5 + 0.5, co.z * 3.0)
    ft = bm.faces.new(top)
    for loop in ft.loops:
        co = loop.vert.co
        loop[uv_l].uv = (co.x * 0.5 + 0.5, co.y * 0.65 + 0.5)
    fb = bm.faces.new(list(reversed(bot)))
    for loop in fb.loops:
        co = loop.vert.co
        loop[uv_l].uv = (co.x * 0.5 + 0.5, co.y * 0.65 + 0.5)
    mesh = bpy.data.meshes.new("Mars_Flat_Slab")
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new("Mars_Flat_Slab", mesh)
    bpy.context.scene.collection.objects.link(obj)
    obj.data.materials.append(mat)
    return finalize_single_uv(obj, "Mars_Flat_Slab")


def make_sample_tube(ti_mat, gold_mat):
    """Perseverance titanium sample tube (~0.34 m heroic display length resting horizontally at Z=0)."""
    objs = []
    # Main brushed titanium barrel
    bpy.ops.mesh.primitive_cylinder_add(vertices=16, radius=0.032, depth=0.25, location=(0, 0, 0.042), rotation=(0, math.pi / 2, 0))
    body = bpy.context.active_object
    body.data.materials.append(ti_mat)
    objs.append(body)
    # Gold-anodized flared sealing ferrule & end-cap
    bpy.ops.mesh.primitive_cylinder_add(vertices=16, radius=0.042, depth=0.068, location=(0.145, 0, 0.042), rotation=(0, math.pi / 2, 0))
    collar = bpy.context.active_object
    collar.data.materials.append(gold_mat)
    objs.append(collar)
    # Rear dark-gold locking ring
    bpy.ops.mesh.primitive_cylinder_add(vertices=16, radius=0.037, depth=0.036, location=(-0.132, 0, 0.042), rotation=(0, math.pi / 2, 0))
    cap = bpy.context.active_object
    cap.data.materials.append(gold_mat)
    objs.append(cap)

    for o in objs:
        bpy.ops.object.select_all(action="DESELECT")
        o.select_set(True)
        bpy.context.view_layer.objects.active = o
        bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
        mesh = o.data
        if not mesh.uv_layers:
            mesh.uv_layers.new(name="UVMap")
        else:
            mesh.uv_layers[0].name = "UVMap"
        bm = bmesh.new()
        bm.from_mesh(mesh)
        uv_l = bm.loops.layers.uv.verify()
        for f in bm.faces:
            f.smooth = True
            for loop in f.loops:
                co = loop.vert.co
                loop[uv_l].uv = (co.x * 2.5 + 0.5, co.y * 4.0 + 0.5)
        bm.to_mesh(mesh)
        bm.free()

    bpy.ops.object.select_all(action="DESELECT")
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.object.join()
    return finalize_single_uv(bpy.context.active_object, "Mars_Sample_Tube")


def make_aeroshell_debris(chute_mat, shell_mat, char_mat):
    """Mars 2020 supersonic parachute canopy billowing across dunes + scorched backshell dome."""
    objs = []

    # 1. Collapsed scalloped parachute canopy (~11.5 m long x 8.2 m wide)
    bm = bmesh.new()
    nr, na = 7, 22
    rings = []
    for ir in range(nr + 1):
        rr = ir / nr
        row = []
        for ia in range(na):
            ang = (ia / na) * math.tau
            scallop = 1.0 + (0.06 * math.sin(ang * 11.0) if rr > 0.7 else 0.0)
            rad = (0.35 + rr * 5.2) * scallop
            x = math.cos(ang) * rad * 1.12 - 2.2
            y = math.sin(ang) * rad * 0.78
            # Draped billow waves resting organically on ground
            z = max(0.0, (1.0 - rr * 0.85) * 1.15 + math.sin(ang * 6.0 + rr * 4.0) * 0.28 * (1.0 - rr * 0.4) + 0.14 * (1.0 - rr))
            row.append(bm.verts.new((x, y, z)))
        rings.append(row)
    uv_l = bm.loops.layers.uv.new("UVMap")
    for ir in range(nr):
        for ia in range(na):
            nia = (ia + 1) % na
            f = bm.faces.new((rings[ir][ia], rings[ir][nia], rings[ir + 1][nia], rings[ir + 1][ia]))
            f.smooth = True
            for loop in f.loops:
                co = loop.vert.co
                u = (co.x + 2.2) / 11.6 + 0.5
                v = co.y / 8.8 + 0.5
                loop[uv_l].uv = (u, v)
    chute_mesh = bpy.data.meshes.new("Mars_Chute")
    bm.to_mesh(chute_mesh)
    bm.free()
    chute = bpy.data.objects.new("Mars_Chute", chute_mesh)
    bpy.context.scene.collection.objects.link(chute)
    chute.data.materials.append(chute_mat)
    objs.append(chute)

    # 2. Scorched conical Mars 2020 backshell dome resting tilted beside canopy
    bpy.ops.mesh.primitive_cone_add(vertices=20, radius1=2.15, radius2=0.55, depth=1.55, location=(4.2, 0.5, 0.62), rotation=(0.24, -0.32, 0.5))
    bs = bpy.context.active_object
    bs.data.materials.append(shell_mat)
    objs.append(bs)

    # Scorched thermal rim collar
    bpy.ops.mesh.primitive_cylinder_add(vertices=20, radius=2.18, depth=0.28, location=(4.2, 0.5, 0.16), rotation=(0.24, -0.32, 0.5))
    rim = bpy.context.active_object
    rim.data.materials.append(char_mat)
    objs.append(rim)

    for o in (bs, rim):
        bpy.ops.object.select_all(action="DESELECT")
        o.select_set(True)
        bpy.context.view_layer.objects.active = o
        bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
        mesh = o.data
        if not mesh.uv_layers:
            mesh.uv_layers.new(name="UVMap")
        else:
            mesh.uv_layers[0].name = "UVMap"
        bm2 = bmesh.new()
        bm2.from_mesh(mesh)
        uv2 = bm2.loops.layers.uv.verify()
        for f in bm2.faces:
            f.smooth = True
            for loop in f.loops:
                co = loop.vert.co
                loop[uv2].uv = (co.x * 0.25 + 0.5, co.y * 0.25 + 0.5)
        bm2.to_mesh(mesh)
        bm2.free()

    bpy.ops.object.select_all(action="DESELECT")
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.object.join()
    return finalize_single_uv(bpy.context.active_object, "Mars_Aeroshell_Debris")


def render_preview(objs):
    """Arrange props cleanly for a single inspection render without touching exported origins."""
    orig_locs = [o.location.copy() for o in objs]
    orig_scales = [o.scale.copy() for o in objs]
    layout = [
        (Vector((0.0, 12.0, 0.0)), 0.72),    # Mesa_Butte
        (Vector((-7.0, 0.0, 0.0)), 1.0),     # Layered_Outcrop
        (Vector((-1.8, -2.5, 0.0)), 1.25),   # Ventifact_Boulder
        (Vector((1.2, -2.8, 0.0)), 1.25),    # Flat_Slab
        (Vector((0.0, -5.2, 0.0)), 3.2),     # Sample_Tube (enlarged for preview legibility)
        (Vector((8.5, 2.5, 0.0)), 0.85),     # Aeroshell_Debris
    ]
    for o, (loc, sc) in zip(objs, layout):
        o.location = loc
        o.scale = Vector((sc, sc, sc))

    # Ground plane for preview shadow reference
    bpy.ops.mesh.primitive_plane_add(size=80, location=(0, 4, 0))
    gnd = bpy.context.active_object
    gnd.data.materials.append(make_pbr_mat("PreviewGnd", base_color=(0.48, 0.24, 0.14, 1.0), roughness=0.95))

    bpy.ops.object.light_add(type="SUN", location=(14, -12, 16))
    sun = bpy.context.active_object
    sun.data.energy = 4.2
    sun.rotation_euler = (math.radians(52), 0.0, math.radians(38))

    bpy.ops.object.camera_add(location=(0.5, -16.5, 7.2))
    cam = bpy.context.active_object
    direction = Vector((0.8, 3.0, 1.6)) - cam.location
    cam.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()
    scene = bpy.context.scene
    scene.camera = cam
    scene.world = bpy.data.worlds.new("MarsWorld")
    scene.world.use_nodes = True
    scene.world.node_tree.nodes["Background"].inputs["Color"].default_value = (0.42, 0.22, 0.13, 1.0)
    scene.render.engine = "BLENDER_EEVEE"
    scene.render.resolution_x = 1280
    scene.render.resolution_y = 640
    scene.render.filepath = PREVIEW_PNG
    os.makedirs(SCRATCH_DIR, exist_ok=True)
    bpy.ops.render.render(write_still=True)

    # Restore clean export state & remove preview helpers
    bpy.data.objects.remove(gnd, do_unlink=True)
    bpy.data.objects.remove(sun, do_unlink=True)
    bpy.data.objects.remove(cam, do_unlink=True)
    for o, loc, sc in zip(objs, orig_locs, orig_scales):
        o.location = loc
        o.scale = sc


def main():
    clear_scene()
    strata_alb, strata_nrm = make_strata_textures()
    basalt_alb, basalt_nrm = make_basalt_textures()
    chute_alb = make_chute_texture()

    strata_mat = make_pbr_mat("Mars_Strata", roughness=0.92, alb_img=strata_alb, nrm_img=strata_nrm, nrm_strength=1.2)
    basalt_mat = make_pbr_mat("Mars_Basalt", roughness=0.88, alb_img=basalt_alb, nrm_img=basalt_nrm, nrm_strength=1.15)
    ti_mat = make_pbr_mat("Mars_Titanium", base_color=(0.76, 0.78, 0.82, 1.0), metallic=0.92, roughness=0.26)
    gold_mat = make_pbr_mat("Mars_GoldAnodized", base_color=(0.90, 0.68, 0.22, 1.0), metallic=0.90, roughness=0.24)
    chute_mat = make_pbr_mat("Mars_Parachute", roughness=0.82, alb_img=chute_alb)
    shell_mat = make_pbr_mat("Mars_Backshell", base_color=(0.82, 0.76, 0.68, 1.0), roughness=0.72)
    char_mat = make_pbr_mat("Mars_BackshellChar", base_color=(0.18, 0.13, 0.11, 1.0), roughness=0.90)

    objs = [
        make_mesa_butte(strata_mat),
        make_layered_outcrop(strata_mat),
        make_ventifact_boulder(basalt_mat),
        make_flat_slab(strata_mat),
        make_sample_tube(ti_mat, gold_mat),
        make_aeroshell_debris(chute_mat, shell_mat, char_mat),
    ]

    render_preview(objs)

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
    print(f"Exported {len(objs)} Mars Jezero objects -> {OUT_GLB} ({os.path.getsize(OUT_GLB) // 1024} KB)")


if __name__ == "__main__":
    main()
