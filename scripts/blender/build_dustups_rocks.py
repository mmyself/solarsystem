"""Build 3 authentic Eagle Mountains / West Texas desert rock variants in Blender,
sharing one stratified Cretaceous limestone / volcanic rhyolite PBR texture set:
  1. Rock_Slab      (Flat-bedded limestone slab for dry-stone arroyo check dams)
  2. Rock_Rhyolite  (Angular fractured volcanic rhyolite boulder)
  3. Rock_Caliche   (Weathered stratified caliche / limestone outcrop ledge)

Exports centered meshes to:
  /Users/jan/solarsystem/public/models/dustups_rocks.glb

Usage:
  /Applications/Blender.app/Contents/MacOS/Blender --background --python scripts/blender/build_dustups_rocks.py
"""

import math
import os
import random
import struct
import zlib

import bmesh
import bpy
import numpy as np
from mathutils import Vector

OUT_GLB = "/Users/jan/solarsystem/public/models/dustups_rocks.glb"
PREVIEW_PNG = "/Users/jan/.gemini/antigravity/brain/545ace0c-92da-46e0-8351-06972056279a/scratch/dustups_rocks_preview.png"
TEX_DIR = "/Users/jan/.gemini/antigravity/brain/545ace0c-92da-46e0-8351-06972056279a/scratch/dustups_rock_tex"


def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def write_png_rgba(path: str, rgba: np.ndarray) -> None:
    arr = np.flipud(np.clip(rgba * 255.0 + 0.5, 0, 255).astype(np.uint8))
    h, w, c = arr.shape
    raw = b"".join(b"\x00" + arr[y].tobytes() for y in range(h))

    def chunk(tag: bytes, data: bytes) -> bytes:
        crc = zlib.crc32(tag + data) & 0xFFFFFFFF
        return struct.pack(">I", len(data)) + tag + data + struct.pack(">I", crc)

    ihdr = struct.pack(">IIBBBBB", w, h, 8, 6, 0, 0, 0)
    png = b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", ihdr) + chunk(b"IDAT", zlib.compress(raw, 6)) + chunk(b"IEND", b"")
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "wb") as f:
        f.write(png)


def make_image_from_array(name: str, rgba: np.ndarray, colorspace="sRGB"):
    path = os.path.join(TEX_DIR, f"{name}.png")
    write_png_rgba(path, rgba)
    img = bpy.data.images.load(path, check_existing=False)
    img.name = name
    img.colorspace_settings.name = colorspace
    img.pack()
    return img


def height_to_normal_rgba(height: np.ndarray, strength: float = 4.6) -> np.ndarray:
    h = height.astype(np.float32)
    dx = (
        np.roll(h, -1, axis=1) * 2.0
        + np.roll(np.roll(h, -1, axis=1), -1, axis=0)
        + np.roll(np.roll(h, -1, axis=1), 1, axis=0)
        - np.roll(h, 1, axis=1) * 2.0
        - np.roll(np.roll(h, 1, axis=1), -1, axis=0)
        - np.roll(np.roll(h, 1, axis=1), 1, axis=0)
    ) * (strength / 8.0)
    dy = (
        np.roll(h, -1, axis=0) * 2.0
        + np.roll(np.roll(h, -1, axis=0), -1, axis=1)
        + np.roll(np.roll(h, -1, axis=0), 1, axis=1)
        - np.roll(h, 1, axis=0) * 2.0
        - np.roll(np.roll(h, 1, axis=0), -1, axis=1)
        - np.roll(np.roll(h, 1, axis=0), 1, axis=1)
    ) * (strength / 8.0)
    nx, ny, nz = -dx, -dy, np.ones_like(h)
    inv = 1.0 / np.sqrt(nx * nx + ny * ny + nz * nz + 1e-8)
    out = np.ones((h.shape[0], h.shape[1], 4), dtype=np.float32)
    out[..., 0], out[..., 1], out[..., 2] = nx * inv * 0.5 + 0.5, ny * inv * 0.5 + 0.5, nz * inv * 0.5 + 0.5
    return out


def periodic_fbm(size: int, seed: int, freqs):
    rng = np.random.default_rng(seed)
    acc = np.zeros((size, size), dtype=np.float32)
    yy = np.linspace(0, 2 * math.pi, size, endpoint=False)[:, None]
    xx = np.linspace(0, 2 * math.pi, size, endpoint=False)[None, :]
    for fx, fy, amp in freqs:
        p1, p2, p3 = rng.uniform(0, 6.28), rng.uniform(0, 6.28), rng.uniform(0, 6.28)
        acc += amp * (np.sin(fx * xx + p1 + 0.5 * np.sin(fy * yy + p2)) * 0.55 + np.cos(fx * xx - fy * yy + p3) * 0.45)
    return (acc - acc.min()) / max(1e-6, acc.max() - acc.min())


def make_desert_rock_material():
    """Shared stratified limestone / buff-terracotta volcanic rhyolite PBR material (organic grain, no plaid)."""
    size = 512
    rng = np.random.default_rng(4091)
    yy = np.linspace(0, 2 * math.pi, size, endpoint=False)[:, None]
    xx = np.linspace(0, 2 * math.pi, size, endpoint=False)[None, :]
    # Diagonal rotated wave strata + fine isotropic mineral grit
    strata = np.zeros((size, size), dtype=np.float32)
    for fy, amp, warp in [(3, 0.42, 1.3), (7, 0.28, 1.8), (13, 0.16, 2.2)]:
        ph = rng.uniform(0, 6.28)
        strata += amp * (0.5 + 0.5 * np.sin(fy * yy + warp * np.sin(xx * rng.integers(1, 4) + ph) + ph))
    strata /= 0.86
    cracks = np.zeros((size, size), dtype=np.float32)
    for k, amp in [(5, 0.34), (11, 0.26), (23, 0.20), (41, 0.14)]:
        ang = rng.uniform(0, math.pi)
        u = math.cos(ang) * xx * k + math.sin(ang) * yy * k
        v = -math.sin(ang) * xx * (k + 2) + math.cos(ang) * yy * (k + 1)
        cracks += amp * (0.5 + 0.5 * np.sin(u + 0.8 * np.cos(v + rng.uniform(0, 6.28))))
    cracks = (cracks - cracks.min()) / max(1e-6, cracks.max() - cracks.min())
    grit = rng.random((size, size)).astype(np.float32) * 0.12
    height = np.clip(0.42 * strata + 0.46 * cracks + grit, 0.0, 1.0)
    height = np.power(np.clip((height - 0.10) / 0.90, 0.0, 1.0), 0.82)

    # Neutral bright buff/limestone base so Three.js instance colors shift cleanly from caliche to red rhyolite!
    c_varnish = np.array([0.34, 0.25, 0.19], dtype=np.float32)
    c_mid = np.array([0.66, 0.55, 0.43], dtype=np.float32)
    c_caliche = np.array([0.86, 0.79, 0.68], dtype=np.float32)

    tl = np.clip(height * 1.5, 0, 1)[..., None]
    th = np.clip((height - 0.58) / 0.42, 0, 1)[..., None]
    rgb = c_varnish * (1 - tl) + c_mid * tl
    rgb = rgb * (1 - th * 0.75) + c_caliche * (th * 0.75)

    rgba = np.ones((size, size, 4), dtype=np.float32)
    rgba[..., :3] = np.clip(rgb, 0, 1)

    rough = np.clip(0.96 - 0.14 * height + 0.05 * (1 - cracks), 0.82, 0.99)
    r_rgba = np.ones((size, size, 4), dtype=np.float32)
    r_rgba[..., 0] = r_rgba[..., 1] = r_rgba[..., 2] = rough

    n_rgba = height_to_normal_rgba(height, strength=4.8)

    ic = make_image_from_array("DustupsRockColor", rgba, "sRGB")
    ir = make_image_from_array("DustupsRockRough", r_rgba, "Non-Color")
    inorm = make_image_from_array("DustupsRockNormal", n_rgba, "Non-Color")

    mat = bpy.data.materials.new("DustupsRockMat")
    mat.use_nodes = True
    nodes, links = mat.node_tree.nodes, mat.node_tree.links
    nodes.clear()
    out = nodes.new("ShaderNodeOutputMaterial")
    bsdf = nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.inputs["Metallic"].default_value = 0.0
    tc = nodes.new("ShaderNodeTexImage"); tc.image = ic
    tr = nodes.new("ShaderNodeTexImage"); tr.image = ir
    tn = nodes.new("ShaderNodeTexImage"); tn.image = inorm
    nm = nodes.new("ShaderNodeNormalMap"); nm.inputs["Strength"].default_value = 1.15
    links.new(tc.outputs["Color"], bsdf.inputs["Base Color"])
    links.new(tr.outputs["Color"], bsdf.inputs["Roughness"])
    links.new(tn.outputs["Color"], nm.inputs["Color"])
    links.new(nm.outputs["Normal"], bsdf.inputs["Normal"])
    links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
    return mat


def sculpt_angular_rock(
    name: str,
    seed: int,
    scale: tuple[float, float, float],
    planes: list[tuple[Vector, float]],
    subdiv: int,
    strata_amp: float,
    mat,
    z_offset: float = 0.0,
):
    """Sculpt an angular fractured rock via planar cleavage cuts + stepped sedimentary strata."""
    rng = random.Random(seed)
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=subdiv, radius=1.0)

    sx, sy, sz = scale
    for v in bm.verts:
        p = v.co.copy()
        # Apply non-uniform base proportions
        p.x *= sx; p.y *= sy; p.z *= sz
        # Planar cleavage flattening (produces realistic sharp desert rock faces instead of lumpy spheres!)
        for n_raw, dist in planes:
            n = n_raw.normalized()
            proj = p.dot(n)
            if proj > dist:
                p -= n * (proj - dist) * 0.88
        # Subtle stepped sedimentary bedding lines
        bed = math.sin(p.z * 16.0 + p.x * 2.4) * strata_amp
        chip = 0.032 * math.sin(p.x * 7.2 + p.y * 5.8 + seed) * math.cos(p.z * 8.4 - p.y * 4.1)
        p += p.normalized() * (bed + chip + rng.uniform(-0.008, 0.008))
        p.z += z_offset
        v.co = p

    # Triplanar-like box UV mapping so stratified bark/rock textures never stretch
    uv = bm.loops.layers.uv.new("UVMap")
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    for f in bm.faces:
        f.smooth = False
        n = f.normal
        ax, ay, az = abs(n.x), abs(n.y), abs(n.z)
        for loop in f.loops:
            co = loop.vert.co
            if az >= ax and az >= ay:
                loop[uv].uv = (co.x * 0.85 + 0.5, co.y * 0.85 + 0.5)
            elif ax >= ay:
                loop[uv].uv = (co.y * 0.85 + 0.5, co.z * 1.45 + 0.5)
            else:
                loop[uv].uv = (co.x * 0.85 + 0.5, co.z * 1.45 + 0.5)

    mesh = bpy.data.meshes.new(f"{name}Mesh")
    bm.to_mesh(mesh); bm.free()
    obj = bpy.data.objects.new(name, mesh)
    obj.data.materials.append(mat)
    bpy.context.scene.collection.objects.link(obj)
    return obj


def build_all():
    mat = make_desert_rock_material()

    # 1. Rock_Slab — flat-bedded angular Cretaceous limestone slab for hand-stacked check dams
    slab = sculpt_angular_rock(
        "Rock_Slab",
        seed=8101,
        scale=(0.46, 0.34, 0.16),
        planes=[
            (Vector((0, 0, 1)), 0.115),
            (Vector((0, 0, -1)), 0.110),
            (Vector((1, 0.25, 0.15)), 0.34),
            (Vector((-0.9, -0.3, 0.12)), 0.33),
            (Vector((0.2, 1, 0.2)), 0.24),
            (Vector((-0.15, -1, -0.1)), 0.25),
        ],
        subdiv=2,
        strata_amp=0.012,
        mat=mat,
        z_offset=0.04,
    )

    # 2. Rock_Rhyolite — sharp fractured Tertiary volcanic rhyolite boulder
    rhyolite = sculpt_angular_rock(
        "Rock_Rhyolite",
        seed=8207,
        scale=(0.54, 0.44, 0.39),
        planes=[
            (Vector((0, 0, -1)), 0.19),
            (Vector((0.55, 0.35, 0.75)), 0.28),
            (Vector((-0.72, 0.25, 0.48)), 0.29),
            (Vector((0.2, -0.82, 0.36)), 0.26),
            (Vector((-0.3, -0.6, 0.7)), 0.31),
            (Vector((0.9, -0.2, -0.1)), 0.36),
            (Vector((-0.88, -0.18, -0.12)), 0.34),
            (Vector((0.1, 0.92, -0.1)), 0.30),
        ],
        subdiv=3,
        strata_amp=0.016,
        mat=mat,
        z_offset=0.12,
    )

    # 3. Rock_Caliche — low weathered stratified limestone/caliche outcrop cluster
    bm_out = bmesh.new()
    ledge_specs = [
        (Vector((0.0, 0.0, 0.04)), (0.68, 0.52, 0.24), 8311),
        (Vector((0.34, -0.22, -0.01)), (0.44, 0.36, 0.18), 8329),
        (Vector((-0.30, 0.24, -0.02)), (0.38, 0.32, 0.16), 8353),
    ]
    tmp_objs = []
    for idx, (off, sc, sd) in enumerate(ledge_specs):
        lo = sculpt_angular_rock(
            f"_CalicheTmp_{idx}",
            seed=sd,
            scale=sc,
            planes=[
                (Vector((0, 0, 1)), sc[2] * 0.68),
                (Vector((0, 0, -1)), sc[2] * 0.62),
                (Vector((0.8, 0.4, 0.2)), sc[0] * 0.72),
                (Vector((-0.75, -0.3, 0.25)), sc[0] * 0.70),
                (Vector((0.2, -0.9, 0.2)), sc[1] * 0.72),
            ],
            subdiv=2,
            strata_amp=0.018,
            mat=mat,
            z_offset=off.z + 0.06,
        )
        lo.location = (off.x, off.y, 0.0)
        tmp_objs.append(lo)
    bpy.ops.object.select_all(action="DESELECT")
    for lo in tmp_objs:
        lo.select_set(True)
    bpy.context.view_layer.objects.active = tmp_objs[0]
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    bpy.ops.object.join()
    caliche = bpy.context.view_layer.objects.active
    caliche.name = "Rock_Caliche"
    bm_out.free()

    all_objs = [slab, rhyolite, caliche]
    bpy.context.view_layer.update()
    total_tris = 0
    for o in all_objs:
        deps = bpy.context.evaluated_depsgraph_get()
        em = o.evaluated_get(deps).to_mesh()
        em.calc_loop_triangles()
        total_tris += len(em.loop_triangles)
        bb = [o.matrix_world @ Vector(c) for c in o.bound_box]
        sx = max(v.x for v in bb) - min(v.x for v in bb)
        sy = max(v.y for v in bb) - min(v.y for v in bb)
        sz = max(v.z for v in bb) - min(v.z for v in bb)
        print(f"Mesh {o.name}: {len(em.loop_triangles)} tris | size=({sx:.2f}x{sy:.2f}x{sz:.2f} m)")
        o.evaluated_get(deps).to_mesh_clear()
    print(f"TOTAL ROCK TRIS: {total_tris}")

    os.makedirs(os.path.dirname(OUT_GLB), exist_ok=True)
    bpy.ops.object.select_all(action="DESELECT")
    for o in all_objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = slab
    bpy.ops.export_scene.gltf(
        filepath=OUT_GLB,
        export_format="GLB",
        use_selection=True,
        export_apply=True,
        export_normals=True,
        export_texcoords=True,
        export_materials="EXPORT",
        export_draco_mesh_compression_enable=True,
        export_draco_mesh_compression_level=6,
    )
    print(f"EXPORTED GLB: {OUT_GLB} ({os.path.getsize(OUT_GLB)} bytes)")

    # Side-by-side preview (offset ONLY after export!)
    slab.location.x = -1.45
    rhyolite.location.x = 0.0
    caliche.location.x = 1.65

    scene = bpy.context.scene
    engines = [item.identifier for item in bpy.types.RenderSettings.bl_rna.properties["engine"].enum_items]
    scene.render.engine = "BLENDER_EEVEE_NEXT" if "BLENDER_EEVEE_NEXT" in engines else ("BLENDER_EEVEE" if "BLENDER_EEVEE" in engines else "CYCLES")
    scene.render.resolution_x = 1100
    scene.render.resolution_y = 440
    scene.render.image_settings.file_format = "PNG"
    scene.render.filepath = PREVIEW_PNG

    world = bpy.data.worlds.new("RockWorld")
    scene.world = world
    world.use_nodes = True
    bg = world.node_tree.nodes.get("Background")
    if bg:
        bg.inputs["Color"].default_value = (0.64, 0.74, 0.88, 1.0)
        bg.inputs["Strength"].default_value = 1.0

    bpy.ops.mesh.primitive_plane_add(size=18.0, location=(0, 0, -0.02))
    ground = bpy.context.active_object
    gmat = bpy.data.materials.new("PreviewSand")
    gmat.use_nodes = True
    gbsdf = gmat.node_tree.nodes.get("Principled BSDF")
    if gbsdf:
        gbsdf.inputs["Base Color"].default_value = (0.64, 0.49, 0.34, 1.0)
        gbsdf.inputs["Roughness"].default_value = 0.96
    ground.data.materials.append(gmat)

    sun = bpy.data.lights.new("Sun", type="SUN")
    sun.energy = 4.4
    sun.color = (1.0, 0.93, 0.80)
    so = bpy.data.objects.new("Sun", sun)
    so.rotation_euler = (math.radians(46), math.radians(-18), math.radians(32))
    scene.collection.objects.link(so)

    cam = bpy.data.cameras.new("Cam")
    cam.lens = 35
    co = bpy.data.objects.new("Cam", cam)
    co.location = (0.0, -4.1, 1.55)
    co.rotation_euler = (Vector((0.0, 0.0, 0.14)) - co.location).to_track_quat("-Z", "Y").to_euler()
    scene.collection.objects.link(co)
    scene.camera = co

    os.makedirs(os.path.dirname(PREVIEW_PNG), exist_ok=True)
    bpy.ops.render.render(write_still=True)
    print(f"RENDERED PREVIEW: {PREVIEW_PNG}")


if __name__ == "__main__":
    clear_scene()
    build_all()
