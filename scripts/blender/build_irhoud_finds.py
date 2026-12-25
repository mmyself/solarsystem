"""Assemble Jebel Irhoud hominin & lithic archaeological finds in Blender:
  - Find0_Irhoud10   (Sculpted archaic cranial vault fragments with brow ridge)
  - Find1_Irhoud11   (CC-BY-4.0 Zenodo scan: Irhoud 11 mandible, decimated + 512px tex)
  - Find2_Irhoud13   (Sculpted human femoral diaphysis shaft with linea aspera & marrow)
  - Find3_Levallois  (CC-BY-4.0 Zenodo scan: Levallois preferential core, decimated + 512px tex)

Exports centered real-world metre meshes to:
  /Users/jan/solarsystem/public/models/irhoud_finds.glb

Usage:
  /Applications/Blender.app/Contents/MacOS/Blender --background --python scripts/blender/build_irhoud_finds.py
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

RAW_IRHOUD11 = "/Users/jan/.gemini/antigravity/brain/545ace0c-92da-46e0-8351-06972056279a/scratch/zenodo_raw/irhoud11_raw.glb"
RAW_LEVALLOIS = "/Users/jan/.gemini/antigravity/brain/545ace0c-92da-46e0-8351-06972056279a/scratch/zenodo_raw/levallois_raw.glb"
OUT_GLB = "/Users/jan/solarsystem/public/models/irhoud_finds.glb"
PREVIEW_PNG = "/Users/jan/.gemini/antigravity/brain/545ace0c-92da-46e0-8351-06972056279a/scratch/irhoud_finds_preview.png"
TEX_DIR = "/Users/jan/.gemini/antigravity/brain/545ace0c-92da-46e0-8351-06972056279a/scratch/finds_tex"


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


def make_bone_material():
    """Fossilized ochre-ivory breccia-stained bone PBR material (isotropic mottled pores, no radial stripes)."""
    size = 512
    rng = np.random.default_rng(1047)
    yy = np.linspace(0, 2 * math.pi, size, endpoint=False)[:, None]
    xx = np.linspace(0, 2 * math.pi, size, endpoint=False)[None, :]
    n = np.zeros((size, size), dtype=np.float32)
    for fx, fy, amp in [(3, 3, 0.30), (6, 5, 0.25), (11, 13, 0.22), (21, 19, 0.16), (37, 31, 0.10)]:
        p1, p2 = rng.uniform(0, 6.28), rng.uniform(0, 6.28)
        n += amp * (0.5 + 0.5 * np.sin(fx * xx + p1) * np.cos(fy * yy + p2))
    n = (n - n.min()) / max(1e-6, n.max() - n.min())
    pores = rng.random((size, size)).astype(np.float32) * 0.14
    h = np.clip(n * 0.86 + pores, 0, 1)

    c_stain = np.array([0.44, 0.29, 0.18], dtype=np.float32)
    c_mid = np.array([0.72, 0.56, 0.39], dtype=np.float32)
    c_ivory = np.array([0.85, 0.72, 0.54], dtype=np.float32)
    rgb = np.where(
        h[..., None] < 0.5,
        c_stain * (1 - h[..., None] * 2) + c_mid * (h[..., None] * 2),
        c_mid * (1 - (h[..., None] - 0.5) * 2) + c_ivory * ((h[..., None] - 0.5) * 2),
    )
    rgba = np.ones((size, size, 4), dtype=np.float32)
    rgba[..., :3] = np.clip(rgb, 0, 1)
    img_c = make_image_from_array("IrhoudFossilBoneColor", rgba, "sRGB")

    dx = (np.roll(h, -1, axis=1) - np.roll(h, 1, axis=1)) * 1.4
    dy = (np.roll(h, -1, axis=0) - np.roll(h, 1, axis=0)) * 1.4
    nx, ny, nz = -dx, -dy, np.ones_like(h)
    inv = 1.0 / np.sqrt(nx * nx + ny * ny + nz * nz + 1e-8)
    nrgba = np.ones((size, size, 4), dtype=np.float32)
    nrgba[..., 0], nrgba[..., 1], nrgba[..., 2] = nx * inv * 0.5 + 0.5, ny * inv * 0.5 + 0.5, nz * inv * 0.5 + 0.5
    img_n = make_image_from_array("IrhoudFossilBoneNormal", nrgba, "Non-Color")

    mat = bpy.data.materials.new("IrhoudFossilBoneMat")
    mat.use_nodes = True
    nodes, links = mat.node_tree.nodes, mat.node_tree.links
    nodes.clear()
    out = nodes.new("ShaderNodeOutputMaterial")
    bsdf = nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.inputs["Roughness"].default_value = 0.86
    tc = nodes.new("ShaderNodeTexImage"); tc.image = img_c
    tn = nodes.new("ShaderNodeTexImage"); tn.image = img_n
    nm = nodes.new("ShaderNodeNormalMap"); nm.inputs["Strength"].default_value = 0.85
    links.new(tc.outputs["Color"], bsdf.inputs["Base Color"])
    links.new(tn.outputs["Color"], nm.inputs["Color"])
    links.new(nm.outputs["Normal"], bsdf.inputs["Normal"])
    links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
    return mat


def rebuild_opaque_materials(obj, prefix: str, roughness: float, max_res: int = 512):
    """Replace imported Zenodo/Sketchfab shaders (e.g. Transparent/HASHED/Emission) with clean OPAQUE Principled BSDF."""
    os.makedirs(TEX_DIR, exist_ok=True)
    for si, slot in enumerate(obj.material_slots):
        mat = slot.material
        if not mat or not mat.use_nodes:
            continue
        # Find the first image texture node inside the original material
        tex_img = None
        for node in mat.node_tree.nodes:
            if node.type == "TEX_IMAGE" and node.image and node.image.size[0] > 0:
                tex_img = node.image
                break
        if tex_img is None:
            continue

        orig_w, orig_h = tex_img.size[0], tex_img.size[1]
        if max(orig_w, orig_h) > max_res:
            scale = max_res / max(orig_w, orig_h)
            nw, nh = max(64, int(orig_w * scale)), max(64, int(orig_h * scale))
            tex_img.scale(nw, nh)
        w, h = tex_img.size[0], tex_img.size[1]

        # Force alpha = 1.0 opaque in real PNG saved to disk (avoids Blender 5.3 empty pack & HASHED cutouts)
        px = np.empty(w * h * 4, dtype=np.float32)
        tex_img.pixels.foreach_get(px)
        rgba = px.reshape((h, w, 4))
        rgba[..., 3] = 1.0
        out_png = os.path.join(TEX_DIR, f"{prefix}_opaque_{si}.png")
        write_png_rgba(out_png, rgba)
        reloaded = bpy.data.images.load(out_png, check_existing=False)
        reloaded.name = f"{prefix}_Tex_{si}"
        reloaded.colorspace_settings.name = "sRGB"
        reloaded.pack()

        # Rebuild clean opaque Principled BSDF node tree
        nodes, links = mat.node_tree.nodes, mat.node_tree.links
        nodes.clear()
        out_node = nodes.new("ShaderNodeOutputMaterial")
        bsdf = nodes.new("ShaderNodeBsdfPrincipled")
        bsdf.inputs["Roughness"].default_value = roughness
        bsdf.inputs["Metallic"].default_value = 0.0
        bsdf.inputs["Alpha"].default_value = 1.0
        t_node = nodes.new("ShaderNodeTexImage")
        t_node.image = reloaded
        links.new(t_node.outputs["Color"], bsdf.inputs["Base Color"])
        links.new(bsdf.outputs["BSDF"], out_node.inputs["Surface"])

        if hasattr(mat, "blend_method"):
            mat.blend_method = "OPAQUE"
        if hasattr(mat, "shadow_method"):
            mat.shadow_method = "OPAQUE"
        mat.use_backface_culling = False
        print(f"Rebuilt OPAQUE material {mat.name}: {orig_w}x{orig_h} -> {w}x{h} ({out_png})")


def report_topology(label: str, obj):
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    bm.faces.ensure_lookup_table()
    bnd = sum(1 for e in bm.edges if e.is_boundary)
    nm = sum(1 for e in bm.edges if not e.is_manifold)
    print(f"TOPOLOGY {label}: verts={len(bm.verts)} faces={len(bm.faces)} boundary_edges={bnd} non_manifold={nm}")
    bm.free()


def import_and_decimate(glb_path: str, target_name: str, target_max_dim: float, target_tris: int, roughness: float):
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=glb_path)
    added = [o for o in bpy.data.objects if o not in before]
    meshes = [o for o in added if o.type == "MESH"]
    assert meshes, f"No mesh imported from {glb_path}"

    # Apply transforms & join all glTF chunks into one object
    bpy.ops.object.select_all(action="DESELECT")
    for m in meshes:
        m.select_set(True)
    bpy.context.view_layer.objects.active = meshes[0]
    bpy.ops.object.parent_clear(type="CLEAR_KEEP_TRANSFORM")
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    if len(meshes) > 1:
        bpy.ops.object.join()
    obj = bpy.context.view_layer.objects.active
    obj.name = target_name

    # Delete empty helpers imported from glTF (joined mesh objects are already removed)
    for o in list(bpy.data.objects):
        if o in added and o != obj and o.type != "MESH":
            bpy.data.objects.remove(o, do_unlink=True)

    # CRITICAL FIX: Weld glTF chunk seams FIRST so Decimate preserves a watertight manifold!
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    v_before = len(bm.verts)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-4)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    v_after = len(bm.verts)
    bm.to_mesh(obj.data)
    bm.free()
    obj.data.update()
    print(f"Welded {target_name}: {v_before} -> {v_after} verts")

    # Gentle watertight decimation preserving UVs & silhouette
    deps = bpy.context.evaluated_depsgraph_get()
    em = obj.evaluated_get(deps).to_mesh()
    em.calc_loop_triangles()
    cur_tris = len(em.loop_triangles)
    obj.evaluated_get(deps).to_mesh_clear()
    print(f"Imported {target_name}: {cur_tris} welded tris")
    if cur_tris > target_tris:
        mod = obj.modifiers.new("Decimate", "DECIMATE")
        mod.decimate_type = "COLLAPSE"
        mod.use_collapse_triangulate = True
        mod.ratio = max(0.004, target_tris / cur_tris)
        bpy.ops.object.modifier_apply(modifier=mod.name)

    # Second normal recalc + smooth shading after decimation
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    for f in bm.faces:
        f.smooth = True
    bm.to_mesh(obj.data)
    bm.free()
    obj.data.update()
    report_topology(target_name, obj)

    # Center & normalize to real-world metre size
    bb = [obj.matrix_world @ Vector(c) for c in obj.bound_box]
    mn = Vector((min(v.x for v in bb), min(v.y for v in bb), min(v.z for v in bb)))
    mx = Vector((max(v.x for v in bb), max(v.y for v in bb), max(v.z for v in bb)))
    size = mx - mn
    center = (mn + mx) * 0.5
    s = target_max_dim / max(size.x, size.y, size.z, 1e-5)
    for v in obj.data.vertices:
        v.co = (v.co - center) * s
    obj.data.update()
    obj.location = (0, 0, 0)
    obj.rotation_euler = (0, 0, 0)
    obj.scale = (1, 1, 1)

    rebuild_opaque_materials(obj, target_name, roughness=roughness, max_res=384)
    return obj


def build_irhoud10_cranium(bone_mat):
    """Sculpted Jebel Irhoud 10 elongated archaic Homo sapiens cranial vault (full closed arch, thick brow ridge)."""
    rng = random.Random(1010)
    bm = bmesh.new()
    uv = bm.loops.layers.uv.new("UVMap")

    nx, ny = 32, 18
    rx, ry, rz = 0.073, 0.095, 0.058
    thick = 0.0085
    outer_v = []
    inner_v = []
    for iy in range(ny + 1):
        v = iy / ny
        phi = 0.10 + v * 1.24
        row_o, row_i = [], []
        for ix in range(nx):
            u = ix / nx
            th = u * math.pi * 2.0
            brow = math.exp(-((v - 0.90) / 0.13) ** 2) * math.exp(-((math.sin(th * 0.5)) / 0.42) ** 2)
            brow_bump = 0.012 * brow
            jag = 0.0028 * math.sin(th * 5.0 + v * 7.0) + 0.0016 * rng.uniform(-1, 1)
            if iy == ny:
                jag += 0.005 * math.sin(th * 6.0)
            sp, cp = math.sin(phi), math.cos(phi)
            sx, sy = math.sin(th), math.cos(th)
            x = (rx + brow_bump * 0.35) * sp * sx
            y = (ry + brow_bump) * sp * sy
            z = rz * cp + jag * 0.45
            # Slight fossil fracture groove running diagonally across parietal
            if abs(x - 0.012 - y * 0.22) < 0.004:
                z -= 0.0022
            p_out = Vector((x, y, z))
            p_in = p_out.normalized() * max(0.02, p_out.length - thick)
            # Planar top-down UVs prevent radial polar stretching
            uu, vv = (x / 0.20) + 0.5, (y / 0.22) + 0.5
            row_o.append((bm.verts.new(p_out), uu, vv))
            row_i.append((bm.verts.new(p_in), uu, vv))
        outer_v.append(row_o)
        inner_v.append(row_i)

    def quad(a, b, c, d, smooth=True):
        f = bm.faces.new((a[0], b[0], c[0], d[0]))
        f.smooth = smooth
        for loop, uv_c in zip(f.loops, ((a[1], a[2]), (b[1], b[2]), (c[1], c[2]), (d[1], d[2]))):
            loop[uv].uv = uv_c

    for iy in range(ny):
        for ix in range(nx):
            ixn = (ix + 1) % nx
            quad(outer_v[iy][ix], outer_v[iy][ixn], outer_v[iy + 1][ixn], outer_v[iy + 1][ix])
            quad(inner_v[iy][ixn], inner_v[iy][ix], inner_v[iy + 1][ix], inner_v[iy + 1][ixn])
    # Stitch lower fracture rim & close tiny apex pole
    for ix in range(nx):
        ixn = (ix + 1) % nx
        quad(outer_v[ny][ix], outer_v[ny][ixn], inner_v[ny][ixn], inner_v[ny][ix], False)
        quad(outer_v[0][ixn], outer_v[0][ix], inner_v[0][ix], inner_v[0][ixn], True)

    for v in bm.verts:
        v.co.z -= 0.015

    mesh = bpy.data.meshes.new("Find0_Irhoud10Mesh")
    bm.to_mesh(mesh); bm.free()
    obj = bpy.data.objects.new("Find0_Irhoud10", mesh)
    obj.data.materials.append(bone_mat)
    bpy.context.scene.collection.objects.link(obj)
    return obj


def build_irhoud13_femur(bone_mat):
    """Sculpted Jebel Irhoud 13 partial human femoral diaphysis with linea aspera & fractured ends."""
    rng = random.Random(1013)
    bm = bmesh.new()
    uv = bm.loops.layers.uv.new("UVMap")

    rings = 24
    sides = 18
    length = 0.235
    outer_rings = []
    inner_rings = []
    for ri in range(rings + 1):
        t = ri / rings
        s = (t - 0.5) * 2.0  # -1..1
        y = s * length * 0.5
        bow_z = 0.011 * (1.0 - s * s)  # natural anterior femoral bow
        flare = 1.0 + 0.42 * max(0.0, abs(s) - 0.65) ** 1.3
        rx = 0.0145 * flare
        ry = 0.0158 * flare
        ro, r_in = [], []
        for si in range(sides):
            ang = si / sides * 2.0 * math.pi
            # Prominent posterior linea aspera ridge along -Z
            aspera = 0.0038 * math.exp(-((ang - math.pi * 1.5) / 0.34) ** 2)
            # Jagged oblique fracture edges at both ends
            jag_y = 0.0
            if ri == 0 or ri == rings:
                jag_y = 0.009 * math.sin(ang * 3.0 + (0.6 if ri else -0.4)) + 0.004 * rng.uniform(-1, 1)
            px = math.cos(ang) * rx
            pz = bow_z + math.sin(ang) * (ry + aspera)
            pxi = math.cos(ang) * (rx * 0.56)
            pzi = bow_z + math.sin(ang) * (ry * 0.56)
            ro.append((bm.verts.new((px, y + jag_y, pz)), si / sides, t * 2.0))
            r_in.append((bm.verts.new((pxi, y + jag_y * 0.85, pzi)), si / sides, t * 2.0))
        outer_rings.append(ro)
        inner_rings.append(r_in)

    for ri in range(rings):
        for si in range(sides):
            sn = (si + 1) % sides
            f = bm.faces.new((outer_rings[ri][si][0], outer_rings[ri][sn][0], outer_rings[ri + 1][sn][0], outer_rings[ri + 1][si][0]))
            f.smooth = True
            for loop, uv_c in zip(f.loops, ((si/sides, ri/rings), ((si+1)/sides, ri/rings), ((si+1)/sides, (ri+1)/rings), (si/sides, (ri+1)/rings))):
                loop[uv].uv = uv_c
    # Hollow medullary cavity rims at fractured ends
    for end_i, flip in ((0, True), (rings, False)):
        for si in range(sides):
            sn = (si + 1) % sides
            vs = (outer_rings[end_i][si][0], outer_rings[end_i][sn][0], inner_rings[end_i][sn][0], inner_rings[end_i][si][0])
            f = bm.faces.new(vs[::-1] if flip else vs)
            f.smooth = False
            for loop, uv_c in zip(f.loops, ((0, 0), (1, 0), (1, 0.2), (0, 0.2))):
                loop[uv].uv = uv_c

    mesh = bpy.data.meshes.new("Find2_Irhoud13Mesh")
    bm.to_mesh(mesh); bm.free()
    obj = bpy.data.objects.new("Find2_Irhoud13", mesh)
    obj.data.materials.append(bone_mat)
    bpy.context.scene.collection.objects.link(obj)
    return obj


def build_all():
    bone_mat = make_bone_material()
    f0 = build_irhoud10_cranium(bone_mat)
    f1 = import_and_decimate(RAW_IRHOUD11, "Find1_Irhoud11", target_max_dim=0.138, target_tris=12000, roughness=0.85)
    f2 = build_irhoud13_femur(bone_mat)
    f3 = import_and_decimate(RAW_LEVALLOIS, "Find3_Levallois", target_max_dim=0.115, target_tris=5500, roughness=0.52)

    all_objs = [f0, f1, f2, f3]
    bpy.context.view_layer.update()
    for o in all_objs:
        deps = bpy.context.evaluated_depsgraph_get()
        em = o.evaluated_get(deps).to_mesh()
        em.calc_loop_triangles()
        bb = [o.matrix_world @ Vector(c) for c in o.bound_box]
        sx = max(v.x for v in bb) - min(v.x for v in bb)
        sy = max(v.y for v in bb) - min(v.y for v in bb)
        sz = max(v.z for v in bb) - min(v.z for v in bb)
        print(f"FINAL {o.name}: {len(em.loop_triangles)} tris | size=({sx:.3f} x {sy:.3f} x {sz:.3f} m)")
        o.evaluated_get(deps).to_mesh_clear()

    os.makedirs(os.path.dirname(OUT_GLB), exist_ok=True)
    bpy.ops.object.select_all(action="DESELECT")
    for o in all_objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = f0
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

    # Side-by-side closeup preview (ONLY after exporting centered GLB!)
    for obj, x_off in zip(all_objs, (-0.30, -0.10, 0.10, 0.30)):
        obj.location.x = x_off

    scene = bpy.context.scene
    engines = [item.identifier for item in bpy.types.RenderSettings.bl_rna.properties["engine"].enum_items]
    scene.render.engine = "BLENDER_EEVEE_NEXT" if "BLENDER_EEVEE_NEXT" in engines else ("BLENDER_EEVEE" if "BLENDER_EEVEE" in engines else "CYCLES")
    scene.render.resolution_x = 1200
    scene.render.resolution_y = 460
    scene.render.image_settings.file_format = "PNG"
    scene.render.filepath = PREVIEW_PNG

    world = bpy.data.worlds.new("FindsWorld")
    scene.world = world
    world.use_nodes = True
    bg = world.node_tree.nodes.get("Background")
    if bg:
        bg.inputs["Color"].default_value = (0.20, 0.19, 0.18, 1.0)
        bg.inputs["Strength"].default_value = 0.85

    sun = bpy.data.lights.new("Key", type="SUN")
    sun.energy = 3.8
    sun.color = (1.0, 0.94, 0.84)
    so = bpy.data.objects.new("Key", sun)
    so.rotation_euler = (math.radians(48), math.radians(-18), math.radians(32))
    scene.collection.objects.link(so)

    cam = bpy.data.cameras.new("Cam")
    cam.lens = 45
    co = bpy.data.objects.new("Cam", cam)
    co.location = (0.0, -0.68, 0.34)
    co.rotation_euler = (Vector((0.0, 0.0, 0.005)) - co.location).to_track_quat("-Z", "Y").to_euler()
    scene.collection.objects.link(co)
    scene.camera = co

    os.makedirs(os.path.dirname(PREVIEW_PNG), exist_ok=True)
    bpy.ops.render.render(write_still=True)
    print(f"RENDERED PREVIEW: {PREVIEW_PNG}")


if __name__ == "__main__":
    clear_scene()
    build_all()
