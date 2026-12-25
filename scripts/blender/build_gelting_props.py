"""Build two authentic sculpted Baltic Ostsee-Strandkörbe in Blender 5.3.1:
  - Strandkorb_Blue  (classic sky-blue & crisp white maritime stripes)
  - Strandkorb_Navy  (deep navy & cream-white stripes)

Both share compact procedural PBR wicker rattan albedo + normal map and woven striped upholstery.
Exact Three.js local orientation after glTF export:
  - Base rests cleanly at Y = 0.0
  - Front seating opens toward +Z in Three.js (-Y in Blender)
  - Width ~1.22 m, depth ~0.82 m (footrests out to +0.76 m), height ~1.42 m

Output: /Users/jan/solarsystem/public/models/gelting_strandkorb.glb
Preview: /Users/jan/.gemini/antigravity/brain/545ace0c-92da-46e0-8351-06972056279a/scratch/strandkorb_preview.png
"""

import math
import os
import struct
import zlib

import bmesh
import bpy
import numpy as np
from mathutils import Vector

OUT_GLB = "/Users/jan/solarsystem/public/models/gelting_strandkorb.glb"
SCRATCH_DIR = "/Users/jan/.gemini/antigravity/brain/545ace0c-92da-46e0-8351-06972056279a/scratch"
PREVIEW_PNG = os.path.join(SCRATCH_DIR, "strandkorb_preview.png")
TEX_DIR = os.path.join(SCRATCH_DIR, "strandkorb_tex")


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


def make_wicker_textures():
    sz = 256
    yy, xx = np.mgrid[0:sz, 0:sz] / float(sz)
    # Classic Baltic PE-rattan over-under diamond weave
    fu = xx * 16.0
    fv = yy * 24.0
    phase = (np.floor(fv) % 2) * 0.5
    strand_u = np.sin((fu + phase) * math.tau)
    strand_v = np.cos(fv * math.tau)
    hmap = np.clip(0.5 + 0.28 * strand_u + 0.22 * strand_v, 0.0, 1.0)
    # Dark crevices between rattan reeds
    crevice = np.clip((np.abs(np.sin(fv * math.pi)) - 0.14) / 0.86, 0.0, 1.0)
    hmap *= (0.45 + 0.55 * crevice)
    col = np.ones((sz, sz, 4), dtype=np.float32)
    # Honey-driftwood natural wicker tone
    tone = 0.62 + hmap * 0.42
    col[..., 0] = np.clip(0.68 * tone, 0.08, 0.92)
    col[..., 1] = np.clip(0.56 * tone, 0.08, 0.88)
    col[..., 2] = np.clip(0.40 * tone, 0.06, 0.80)
    return make_image("sk_wicker_albedo", col, "sRGB"), make_image("sk_wicker_normal", height_to_normal(hmap, 3.8), "Non-Color")


def make_stripe_texture(name, rgb_stripe, rgb_base=(0.95, 0.96, 0.97)):
    sz = 256
    yy, xx = np.mgrid[0:sz, 0:sz]
    stripes = 8
    idx = (xx * stripes // sz) % 2
    col = np.ones((sz, sz, 4), dtype=np.float32)
    weave = 0.96 + 0.04 * np.sin(xx * 0.9) * np.sin(yy * 0.9)
    for c in range(3):
        col[..., c] = np.where(idx == 0, rgb_base[c], rgb_stripe[c]) * weave
    return make_image(name, col, "sRGB")


def make_pbr_mat(name, base_color, metallic=0.0, roughness=0.65, albedo_img=None, normal_img=None, normal_str=0.8):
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


def box_uv(obj, scale=1.4):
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


def add_rounded_box(name, size, loc, rot=(0, 0, 0), bevel_w=0.035, segs=2, mat=None, uv_scale=1.6):
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=loc, rotation=rot)
    obj = bpy.context.active_object
    obj.name = name
    obj.scale = size
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    if bevel_w > 0:
        mod = obj.modifiers.new("Bevel", "BEVEL")
        mod.width = bevel_w
        mod.segments = segs
        bpy.ops.object.modifier_apply(modifier="Bevel")
    for p in obj.data.polygons:
        p.use_smooth = True
    if mat:
        obj.data.materials.append(mat)
    box_uv(obj, uv_scale)
    return obj


def build_curved_hood_shell(name, mat_wicker, mat_fabric):
    """Builds the iconic arched Baltic Strandkorb Oberkorb (curved wicker roof + sloping back)."""
    bm = bmesh.new()
    width = 1.18
    half_w = width * 0.5
    thick = 0.065
    # Profile from rear lower edge (Z=0.32, Y=+0.38) up over arched hood to front eaves (Z=1.30, Y=-0.36)
    pts = [
        (0.32, 0.34),
        (0.56, 0.38),
        (0.84, 0.40),
        (1.06, 0.36),
        (1.22, 0.24),
        (1.30, 0.08),
        (1.31, -0.10),
        (1.26, -0.26),
        (1.20, -0.35),
    ]
    x_segs = 10
    outer_grid = []
    inner_grid = []
    for i, (z, y) in enumerate(pts):
        # approximate normal pointing outward
        if i == 0:
            dz, dy = pts[1][0] - z, pts[1][1] - y
        elif i == len(pts) - 1:
            dz, dy = z - pts[-2][0], y - pts[-2][1]
        else:
            dz, dy = pts[i + 1][0] - pts[i - 1][0], pts[i + 1][1] - pts[i - 1][1]
        length = math.hypot(dz, dy) + 1e-8
        ny, nz = dz / length, -dy / length
        row_o = []
        row_i = []
        for xi in range(x_segs + 1):
            x = -half_w + width * (xi / x_segs)
            # Subtle crown arch across X
            crown = 0.032 * (1.0 - (x / half_w) ** 2) * (z / 1.30)
            row_o.append(bm.verts.new((x, y + ny * thick * 0.5, z + nz * thick * 0.5 + crown)))
            row_i.append(bm.verts.new((x, y - ny * thick * 0.5, z - nz * thick * 0.5 + crown)))
        outer_grid.append(row_o)
        inner_grid.append(row_i)

    uv_layer = bm.loops.layers.uv.verify()
    for i in range(len(pts) - 1):
        for xi in range(x_segs):
            fo = bm.faces.new((outer_grid[i][xi], outer_grid[i][xi + 1], outer_grid[i + 1][xi + 1], outer_grid[i + 1][xi]))
            fo.material_index = 0
            fo.smooth = True
            for loop in fo.loops:
                loop[uv_layer].uv = (loop.vert.co.x * 1.4, loop.vert.co.z * 1.4 + loop.vert.co.y * 0.6)
            fi = bm.faces.new((inner_grid[i][xi], inner_grid[i + 1][xi], inner_grid[i + 1][xi + 1], inner_grid[i][xi + 1]))
            fi.material_index = 1
            fi.smooth = True
            for loop in fi.loops:
                loop[uv_layer].uv = (loop.vert.co.x * 1.8, loop.vert.co.z * 1.8)

    # Cap side edges and front/rear lips with proper wicker UVs
    for i in range(len(pts) - 1):
        for xi, flip in ((0, False), (x_segs, True)):
            vs = (outer_grid[i][xi], outer_grid[i + 1][xi], inner_grid[i + 1][xi], inner_grid[i][xi])
            f = bm.faces.new(vs[::-1] if flip else vs)
            f.material_index = 0
            f.smooth = True
            for loop in f.loops:
                loop[uv_layer].uv = (loop.vert.co.y * 1.6, loop.vert.co.z * 1.6)
    for xi in range(x_segs):
        f0 = bm.faces.new((outer_grid[0][xi], inner_grid[0][xi], inner_grid[0][xi + 1], outer_grid[0][xi + 1]))
        f0.material_index = 0
        for loop in f0.loops:
            loop[uv_layer].uv = (loop.vert.co.x * 1.6, loop.vert.co.y * 1.6)
        f1 = bm.faces.new((outer_grid[-1][xi], outer_grid[-1][xi + 1], inner_grid[-1][xi + 1], inner_grid[-1][xi]))
        f1.material_index = 0
        for loop in f1.loops:
            loop[uv_layer].uv = (loop.vert.co.x * 1.6, loop.vert.co.z * 1.6)

    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    if mesh.uv_layers:
        mesh.uv_layers[0].name = "UVMap"
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(obj)
    obj.data.materials.append(mat_wicker)
    obj.data.materials.append(mat_fabric)
    return obj


def build_scalloped_valance(name, mat_fabric):
    bm = bmesh.new()
    w = 1.12
    segs = 28
    top_z = 1.22
    y_pos = -0.355
    top_v = []
    bot_v = []
    for i in range(segs + 1):
        t = i / segs
        x = -w * 0.5 + w * t
        scallop = abs(math.sin(t * math.pi * 6.0)) * 0.055
        bot_z = 1.07 - scallop
        top_v.append(bm.verts.new((x, y_pos, top_z)))
        bot_v.append(bm.verts.new((x, y_pos - 0.012, bot_z)))
    for i in range(segs):
        f = bm.faces.new((top_v[i], bot_v[i], bot_v[i + 1], top_v[i + 1]))
        f.smooth = True
    # Give valance thickness via solidify
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    if mesh.uv_layers:
        mesh.uv_layers[0].name = "UVMap"
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(obj)
    obj.data.materials.append(mat_fabric)
    mod = obj.modifiers.new("Solidify", "SOLIDIFY")
    mod.thickness = 0.012
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.modifier_apply(modifier="Solidify")
    # Assign crisp planar striped UVs AFTER solidify so both front & back show stripes
    if obj.data.uv_layers:
        obj.data.uv_layers[0].name = "UVMap"
    else:
        obj.data.uv_layers.new(name="UVMap")
    bm2 = bmesh.new()
    bm2.from_mesh(obj.data)
    uv2 = bm2.loops.layers.uv.get("UVMap") or bm2.loops.layers.uv.new("UVMap")
    for f in bm2.faces:
        for loop in f.loops:
            co = loop.vert.co
            loop[uv2].uv = (co.x * 1.65 + 0.5, co.z * 2.0)
    bm2.to_mesh(obj.data)
    bm2.free()
    return obj


def build_strandkorb_variant(obj_name, mat_wicker, mat_teak, mat_fabric, mat_steel, mat_pillow):
    objs = []
    # Base runners touching Z = 0.0
    for s in (-1, 1):
        objs.append(add_rounded_box(f"{obj_name}_Runner_{s}", (0.06, 0.72, 0.045), (s * 0.50, 0.0, 0.0225), bevel_w=0.01, segs=1, mat=mat_teak))
    # Lower woven wicker seat box (Z = 0.04 .. 0.34 m)
    objs.append(add_rounded_box(f"{obj_name}_BaseBox", (1.16, 0.70, 0.30), (0, 0.01, 0.19), bevel_w=0.032, segs=2, mat=mat_wicker, uv_scale=1.5))

    # Iconic arched wicker hood & back shell
    objs.append(build_curved_hood_shell(f"{obj_name}_Hood", mat_wicker, mat_fabric))

    # Side cheek panels with rounded front edge + curved teak trim + carry handles
    for s in (-1, 1):
        objs.append(add_rounded_box(f"{obj_name}_Side_{s}", (0.075, 0.68, 0.88), (s * 0.56, 0.03, 0.74), bevel_w=0.028, segs=2, mat=mat_wicker, uv_scale=1.5))
        # Teak front cheek rail
        objs.append(add_rounded_box(f"{obj_name}_Trim_{s}", (0.06, 0.06, 0.90), (s * 0.56, -0.31, 0.74), bevel_w=0.018, segs=2, mat=mat_teak))
        # Curved teak armrest
        objs.append(add_rounded_box(f"{obj_name}_Arm_{s}", (0.11, 0.50, 0.042), (s * 0.50, -0.14, 0.58), bevel_w=0.015, segs=2, mat=mat_teak))
        # Galvanized steel side carry handles
        objs.append(add_rounded_box(f"{obj_name}_Handle_{s}", (0.028, 0.18, 0.028), (s * 0.615, 0.02, 0.56), bevel_w=0.008, segs=1, mat=mat_steel))
        # Stainless reclining arc bracket
        objs.append(add_rounded_box(f"{obj_name}_Latch_{s}", (0.018, 0.14, 0.032), (s * 0.60, 0.18, 0.36), (0.35, 0, 0), bevel_w=0.005, segs=1, mat=mat_steel))

    # Folding cocktail side tray on right cheek (mounted outward cleanly)
    objs.append(add_rounded_box(f"{obj_name}_Tray", (0.28, 0.22, 0.022), (0.71, -0.22, 0.56), bevel_w=0.008, segs=1, mat=mat_teak))
    objs.append(add_rounded_box(f"{obj_name}_TrayStay", (0.025, 0.025, 0.22), (0.64, -0.22, 0.46), (0, 0.42, 0), bevel_w=0.004, segs=1, mat=mat_steel))

    # Plush dual seat cushions & angled back cushions
    for s in (-1, 1):
        objs.append(add_rounded_box(f"{obj_name}_SeatCush_{s}", (0.50, 0.58, 0.115), (s * 0.26, -0.02, 0.385), bevel_w=0.038, segs=2, mat=mat_fabric, uv_scale=1.6))
        objs.append(add_rounded_box(f"{obj_name}_BackCush_{s}", (0.49, 0.095, 0.66), (s * 0.26, 0.26, 0.75), (math.radians(-11), 0, 0), bevel_w=0.032, segs=2, mat=mat_fabric, uv_scale=1.6))
        # Cozy accent throw pillow
        objs.append(add_rounded_box(f"{obj_name}_Pillow_{s}", (0.29, 0.085, 0.24), (s * 0.28, 0.14, 0.56), (math.radians(-18), s * math.radians(8), s * math.radians(10)), bevel_w=0.032, segs=2, mat=mat_pillow))

    # Pull-out wooden footrests with padded cushions extending toward -Y (Three.js +Z)
    for s in (-1, 1):
        objs.append(add_rounded_box(f"{obj_name}_FootWood_{s}", (0.42, 0.40, 0.028), (s * 0.25, -0.52, 0.225), bevel_w=0.008, segs=1, mat=mat_teak))
        objs.append(add_rounded_box(f"{obj_name}_FootPad_{s}", (0.40, 0.38, 0.042), (s * 0.25, -0.52, 0.258), bevel_w=0.016, segs=2, mat=mat_fabric, uv_scale=1.7))

    # Scalloped front awning valance (Volant)
    objs.append(build_scalloped_valance(f"{obj_name}_Valance", mat_fabric))

    # Join all parts into ONE crisp multi-material object centered at (0, 0, 0)
    bpy.ops.object.select_all(action="DESELECT")
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.object.join()
    korb = bpy.context.active_object
    korb.name = obj_name
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    return korb


def build_all():
    wicker_alb, wicker_nrm = make_wicker_textures()
    stripe_blue_alb = make_stripe_texture("sk_stripe_blue", (0.14, 0.42, 0.72), (0.94, 0.96, 0.98))
    stripe_navy_alb = make_stripe_texture("sk_stripe_navy", (0.09, 0.16, 0.32), (0.95, 0.93, 0.88))

    mat_wicker = make_pbr_mat("SK_Wicker", (0.68, 0.56, 0.40), metallic=0.0, roughness=0.80, albedo_img=wicker_alb, normal_img=wicker_nrm, normal_str=1.0)
    mat_teak = make_pbr_mat("SK_Teak", (0.30, 0.17, 0.08), metallic=0.0, roughness=0.56)
    mat_steel = make_pbr_mat("SK_Steel", (0.75, 0.78, 0.82), metallic=0.88, roughness=0.28)
    mat_blue = make_pbr_mat("SK_FabricBlue", (0.9, 0.9, 0.9), metallic=0.0, roughness=0.86, albedo_img=stripe_blue_alb)
    mat_navy = make_pbr_mat("SK_FabricNavy", (0.9, 0.9, 0.9), metallic=0.0, roughness=0.86, albedo_img=stripe_navy_alb)
    mat_pillow_blue = make_pbr_mat("SK_PillowCream", (0.92, 0.89, 0.80), metallic=0.0, roughness=0.88)
    mat_pillow_navy = make_pbr_mat("SK_PillowCoral", (0.66, 0.18, 0.14), metallic=0.0, roughness=0.88)

    sk_blue = build_strandkorb_variant("Strandkorb_Blue", mat_wicker, mat_teak, mat_blue, mat_steel, mat_pillow_blue)
    sk_navy = build_strandkorb_variant("Strandkorb_Navy", mat_wicker, mat_teak, mat_navy, mat_steel, mat_pillow_navy)

    # Export BOTH centered at (0, 0, 0) so geltingDikeScene can mount either cleanly
    bpy.ops.object.select_all(action="DESELECT")
    sk_blue.select_set(True)
    sk_navy.select_set(True)
    bpy.context.view_layer.objects.active = sk_blue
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
    sk_blue.location.x = -0.95
    sk_navy.location.x = 0.95
    sk_navy.rotation_euler.z = math.radians(-18)
    sk_blue.rotation_euler.z = math.radians(14)

    scene = bpy.context.scene
    engines = [item.identifier for item in bpy.types.RenderSettings.bl_rna.properties["engine"].enum_items]
    scene.render.engine = "BLENDER_EEVEE" if "BLENDER_EEVEE" in engines else ("BLENDER_EEVEE_NEXT" if "BLENDER_EEVEE_NEXT" in engines else "CYCLES")
    scene.render.resolution_x = 1024
    scene.render.resolution_y = 576
    scene.render.image_settings.file_format = "PNG"
    scene.render.filepath = PREVIEW_PNG

    world = bpy.data.worlds.new("BeachWorld")
    scene.world = world
    world.use_nodes = True
    bg = world.node_tree.nodes.get("Background")
    if bg:
        bg.inputs["Color"].default_value = (0.62, 0.76, 0.92, 1.0)
        bg.inputs["Strength"].default_value = 1.1

    bpy.ops.mesh.primitive_plane_add(size=12.0, location=(0, 0, 0))
    ground = bpy.context.active_object
    ground.data.materials.append(make_pbr_mat("PreviewPavers", (0.72, 0.69, 0.63), roughness=0.92))

    sun = bpy.data.lights.new("Sun", type="SUN")
    sun.energy = 4.6
    sun.color = (1.0, 0.95, 0.85)
    so = bpy.data.objects.new("Sun", sun)
    so.rotation_euler = (math.radians(46), math.radians(-18), math.radians(28))
    scene.collection.objects.link(so)

    cam = bpy.data.cameras.new("Cam")
    cam.lens = 40
    co = bpy.data.objects.new("Cam", cam)
    co.location = (0.0, -4.1, 1.45)
    co.rotation_euler = (Vector((0, 0, 0.62)) - co.location).to_track_quat("-Z", "Y").to_euler()
    scene.collection.objects.link(co)
    scene.camera = co

    os.makedirs(os.path.dirname(PREVIEW_PNG), exist_ok=True)
    bpy.ops.render.render(write_still=True)
    print(f"PREVIEW: {PREVIEW_PNG}")


if __name__ == "__main__":
    clear_scene()
    build_all()
