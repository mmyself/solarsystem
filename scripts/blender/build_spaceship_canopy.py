"""Build a symmetric, ultra-organic, pearlescent-white spacecraft canopy in Blender 5.3.1.

Origin (0, 0, 0) is the exact seated pilot eye position.
glTF converts Blender (X, Y, Z) -> Three.js (X, Z, -Y):
  - Blender +Y = Three.js -Z (forward)
  - Blender +Z = Three.js +Y (up)
  - Blender +X = Three.js +X (right)

Strict eye-clearance & symmetry:
  - Left/right mirror symmetric across X = 0.
  - All seat/headrest geometry stays behind Y <= -0.22 m (Three.js Z >= +0.22 m).
  - Armrests stay below Z <= -0.34 m.
  - Forward prow contour sits gracefully ahead & below (Y = +1.35..+1.90 m, Z = -0.58..-0.80 m).
  - Open transparent glass floor well between pilot's feet (X in [-0.66, +0.66], Y in [+0.28, +1.46]).

Exports 4 named mesh objects (single UV layer "UVMap", uncompressed for Meshopt+KTX2):
  - Canopy_Shell_Pearl  : Flowing symmetric white outer cradle + side rails + forward prow contour
  - Canopy_Seat_Pearl   : Sculpted cantilevered organic lounge chair & curved armrests
  - Canopy_Cove_Glow    : Minimalist recessed indirect light ribbon tracing the inner contour & seat rim
  - Canopy_Glass_Dome   : Seamless teardrop crystal-pearl panoramic glass bubble (top, sides, front, floor)

Usage:
  /opt/homebrew/bin/blender --background --python scripts/blender/build_spaceship_canopy.py
"""

import math
import os
import struct
import zlib

import bmesh
import bpy
import numpy as np
from mathutils import Vector

OUT_GLB = "/Users/jan/solarsystem/public/models/spaceship_canopy.glb"
SCRATCH_DIR = "/Users/jan/.gemini/antigravity/brain/545ace0c-92da-46e0-8351-06972056279a/scratch"
TEX_DIR = os.path.join(SCRATCH_DIR, "spaceship_canopy_tex")
PREVIEW_EXT = os.path.join(SCRATCH_DIR, "spaceship_canopy_exterior.png")
PREVIEW_POV = os.path.join(SCRATCH_DIR, "spaceship_canopy_pov.png")


def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def write_png_rgba(path: str, rgba: np.ndarray) -> None:
    arr = np.flipud(np.clip(rgba * 255.0 + 0.5, 0, 255).astype(np.uint8))
    h, w, c = arr.shape
    assert c == 4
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


def generate_pearl_micro_normal(size: int = 256):
    """Very subtle porcelain/nacre satin micro-grain normal map (seamless, ultra-gentle)."""
    yy = np.linspace(0.0, 2.0 * math.pi, size, endpoint=False)[:, None]
    xx = np.linspace(0.0, 2.0 * math.pi, size, endpoint=False)[None, :]
    rng = np.random.default_rng(2026)
    h = np.zeros((size, size), dtype=np.float32)
    for fx, fy, amp in [(2, 3, 0.30), (5, 4, 0.22), (9, 7, 0.14), (17, 13, 0.08)]:
        p1, p2 = rng.uniform(0, math.tau), rng.uniform(0, math.tau)
        h += amp * (np.sin(fx * xx + p1) * np.cos(fy * yy + p2))
    h = (h - h.min()) / max(1e-6, h.max() - h.min())
    # Keep normal map ultra delicate so the shell reads silky-smooth, not bumpy
    strength = 0.22
    dx = (np.roll(h, -1, axis=1) - np.roll(h, 1, axis=1)) * 0.5 * strength
    dy = (np.roll(h, -1, axis=0) - np.roll(h, 1, axis=0)) * 0.5 * strength
    nz = np.ones_like(h)
    inv = 1.0 / np.sqrt(dx * dx + dy * dy + nz * nz)
    rgba = np.ones((size, size, 4), dtype=np.float32)
    rgba[..., 0] = -dx * inv * 0.5 + 0.5
    rgba[..., 1] = -dy * inv * 0.5 + 0.5
    rgba[..., 2] = nz * inv * 0.5 + 0.5
    return make_image("PearlMicroNormal", rgba, "Non-Color")


def make_pearl_material(name: str, norm_img):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nodes = mat.node_tree.nodes
    links = mat.node_tree.links
    nodes.clear()
    out = nodes.new("ShaderNodeOutputMaterial")
    bsdf = nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.inputs["Base Color"].default_value = (0.94, 0.925, 0.905, 1.0)
    bsdf.inputs["Roughness"].default_value = 0.22
    bsdf.inputs["Metallic"].default_value = 0.06
    if "Coat Weight" in bsdf.inputs:
        bsdf.inputs["Coat Weight"].default_value = 0.65
        bsdf.inputs["Coat Roughness"].default_value = 0.12
    tn = nodes.new("ShaderNodeTexImage")
    tn.image = norm_img
    nm = nodes.new("ShaderNodeNormalMap")
    nm.inputs["Strength"].default_value = 0.25
    links.new(tn.outputs["Color"], nm.inputs["Color"])
    links.new(nm.outputs["Normal"], bsdf.inputs["Normal"])
    links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
    return mat


def make_cove_glow_material():
    mat = bpy.data.materials.new("CanopyCoveGlow")
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = (0.95, 0.97, 1.0, 1.0)
    if "Emission Color" in bsdf.inputs:
        bsdf.inputs["Emission Color"].default_value = (0.86, 0.93, 1.0, 1.0)
        bsdf.inputs["Emission Strength"].default_value = 2.6
    bsdf.inputs["Roughness"].default_value = 0.15
    return mat


def make_glass_material():
    mat = bpy.data.materials.new("CanopyGlassDome")
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = (0.93, 0.96, 1.0, 1.0)
    bsdf.inputs["Roughness"].default_value = 0.04
    bsdf.inputs["Metallic"].default_value = 0.0
    if "Alpha" in bsdf.inputs:
        bsdf.inputs["Alpha"].default_value = 0.11
    return mat


def ensure_uv_and_smooth(obj: bpy.types.Object):
    """Apply modifiers cleanly, ensure single UV layer named 'UVMap', smooth shading."""
    bpy.context.view_layer.update()
    deps = bpy.context.evaluated_depsgraph_get()
    ev = obj.evaluated_get(deps)
    new_mesh = bpy.data.meshes.new_from_object(ev)
    new_mesh.name = f"{obj.name}_Mesh"
    obj.modifiers.clear()
    old_mesh = obj.data
    obj.data = new_mesh
    if old_mesh.users == 0:
        bpy.data.meshes.remove(old_mesh)

    for poly in obj.data.polygons:
        poly.use_smooth = True

    # Ensure single box/planar-clean UVMap with no extra layers
    while len(obj.data.uv_layers) > 1:
        obj.data.uv_layers.remove(obj.data.uv_layers[-1])
    if len(obj.data.uv_layers) == 0:
        obj.data.uv_layers.new(name="UVMap")
    else:
        obj.data.uv_layers[0].name = "UVMap"

    uv_layer = obj.data.uv_layers[0].data
    verts = obj.data.vertices
    for poly in obj.data.polygons:
        n = poly.normal
        ax, ay, az = abs(n.x), abs(n.y), abs(n.z)
        for li in poly.loop_indices:
            co = verts[obj.data.loops[li].vertex_index].co
            if az >= ax and az >= ay:
                uv_layer[li].uv = (co.x * 0.65 + 0.5, co.y * 0.65 + 0.5)
            elif ax >= ay:
                uv_layer[li].uv = (co.y * 0.65 + 0.5, co.z * 0.65 + 0.5)
            else:
                uv_layer[li].uv = (co.x * 0.65 + 0.5, co.z * 0.65 + 0.5)


def eval_catmull(pts: list[Vector], t: float) -> Vector:
    n = len(pts)
    if n == 1:
        return pts[0].copy()
    if n == 2:
        return pts[0].lerp(pts[1], t)
    s = t * (n - 1)
    i = min(n - 2, max(0, int(math.floor(s))))
    u = s - i
    p0, p1 = pts[max(0, i - 1)], pts[i]
    p2, p3 = pts[min(n - 1, i + 1)], pts[min(n - 1, i + 2)]
    u2, u3 = u * u, u * u * u
    return 0.5 * (
        (2.0 * p1)
        + (-p0 + p2) * u
        + (2.0 * p0 - 5.0 * p1 + 4.0 * p2 - p3) * u2
        + (-p0 + 3.0 * p1 - 3.0 * p2 + p3) * u3
    )


def add_lofted_tube(
    bm: bmesh.types.BMesh,
    pts: list[Vector],
    radii: list[tuple[float, float]],  # (rx_side, ry_up)
    steps: int = 36,
    sides: int = 16,
    closed_loop: bool = False,
    cap_ends: bool = True,
    roll_bias: float = 0.0,
):
    """Loft a smooth elliptical/super-elliptical organic tube along a Catmull-Rom curve."""
    def interp_r(t: float):
        n = len(radii)
        if n == 1:
            return radii[0]
        s = t * (n - 1)
        i = min(n - 2, max(0, int(math.floor(s))))
        u = s - i
        return (
            radii[i][0] * (1 - u) + radii[i + 1][0] * u,
            radii[i][1] * (1 - u) + radii[i + 1][1] * u,
        )

    if closed_loop:
        # Extend cyclically for smooth tangent wrap
        ext = [pts[-1]] + pts + [pts[0], pts[1]]
        def sample_pt(t):
            s = t * len(pts)
            i = int(math.floor(s)) % len(pts)
            u = s - math.floor(s)
            p0, p1, p2, p3 = ext[i], ext[i + 1], ext[i + 2], ext[i + 3]
            u2, u3 = u * u, u * u * u
            return 0.5 * ((2 * p1) + (-p0 + p2) * u + (2 * p0 - 5 * p1 + 4 * p2 - p3) * u2 + (-p0 + 3 * p1 - 3 * p2 + p3) * u3)
        samples = [sample_pt(k / steps) for k in range(steps)]
    else:
        samples = [eval_catmull(pts, k / max(1, steps - 1)) for k in range(steps)]

    rings = []
    prev_side = Vector((1.0, 0.0, 0.0))
    for i, p in enumerate(samples):
        ft = i / (steps if closed_loop else max(1, steps - 1))
        if closed_loop:
            tang = (samples[(i + 1) % steps] - samples[(i - 1) % steps]).normalized()
        elif i == 0:
            tang = (samples[1] - samples[0]).normalized()
        elif i == steps - 1:
            tang = (samples[-1] - samples[-2]).normalized()
        else:
            tang = (samples[i + 1] - samples[i - 1]).normalized()

        # Keep vertical orientation clean across the horizontal prow/rail curve
        up_ref = Vector((0.0, 0.0, 1.0))
        if abs(tang.dot(up_ref)) > 0.90:
            side = prev_side - tang * prev_side.dot(tang)
            if side.length < 1e-4:
                side = Vector((1.0, 0.0, 0.0))
            side.normalize()
        else:
            side = tang.cross(up_ref).normalized()
        prev_side = side
        up = side.cross(tang).normalized()

        if abs(roll_bias) > 1e-4:
            ca, sa = math.cos(roll_bias), math.sin(roll_bias)
            side, up = (side * ca + up * sa), (-side * sa + up * ca)

        rx, ry = interp_r(ft)
        ring = []
        for s_i in range(sides):
            ang = (s_i / sides) * math.tau
            ca, sa = math.cos(ang), math.sin(ang)
            # Subtle superellipse rounding for high-end sculpted porcelain contour
            ex = math.copysign(abs(ca) ** 0.92, ca) * rx
            ey = math.copysign(abs(sa) ** 0.92, sa) * ry
            ring.append(bm.verts.new(p + side * ex + up * ey))
        rings.append(ring)

    count = len(rings)
    limit = count if closed_loop else count - 1
    for i in range(limit):
        r0 = rings[i]
        r1 = rings[(i + 1) % count]
        for s_i in range(sides):
            sn = (s_i + 1) % sides
            f = bm.faces.new((r0[s_i], r1[s_i], r1[sn], r0[sn]))
            f.smooth = True

    if not closed_loop and cap_ends:
        f0 = bm.faces.new(list(reversed(rings[0])))
        f0.smooth = True
        f1 = bm.faces.new(rings[-1])
        f1.smooth = True


def add_symmetric_shell_ribbon(
    bm: bmesh.types.BMesh,
    centerline_specs: list[tuple[float, float, float, float, float, float]],
    # Each spec: (y_outer, half_w_outer, z_bottom, z_top_edge, thickness, arch_flare)
    u_segs: int = 24,
    v_segs: int = 16,
):
    """Build a closed, solid double-walled curved cradle behind and beneath the seat."""
    # Sample smooth profiles using Catmull-Rom over parameter s in [0, 1] (back -> sides)
    n_spec = len(centerline_specs)
    def eval_spec(t):
        s = t * (n_spec - 1)
        i = min(n_spec - 2, max(0, int(math.floor(s))))
        u = s - i
        def cat(idx):
            p0 = centerline_specs[max(0, i - 1)][idx]
            p1 = centerline_specs[i][idx]
            p2 = centerline_specs[min(n_spec - 1, i + 1)][idx]
            p3 = centerline_specs[min(n_spec - 1, i + 2)][idx]
            u2, u3 = u * u, u * u * u
            return 0.5 * (2 * p1 + (-p0 + p2) * u + (2 * p0 - 5 * p1 + 4 * p2 - p3) * u2 + (-p0 + 3 * p1 - 3 * p2 + p3) * u3)
        return tuple(cat(k) for k in range(6))

    outer_grid = []
    inner_grid = []
    for iv in range(v_segs + 1):
        fv = iv / v_segs  # 0 = rear tail cap, 1 = forward open lip flanking pilot
        yc, hw, zb, zt, th, flare = eval_spec(fv)
        o_row = []
        i_row = []
        for iu in range(u_segs + 1):
            fu = (iu / u_segs) * 2.0 - 1.0  # -1 left top rim .. 0 bottom spine .. +1 right top rim
            ang = fu * (math.pi * 0.5)
            x = math.sin(ang) * hw
            # Smooth U-bowl curving softly inward at the top shoulder edge
            z_norm = 1.0 - math.cos(ang)
            z = zb + (zt - zb) * (z_norm ** 0.88)
            y_bow = yc + flare * (1.0 - math.cos(ang))
            # Outward normal hint for uniform shell thickness
            nx = math.sin(ang)
            nz = -math.cos(ang)
            ny = -0.22 * (1.0 - fv)
            n_vec = Vector((nx, ny, nz)).normalized()
            p_out = Vector((x, y_bow, z))
            p_in = p_out - n_vec * th
            o_row.append(bm.verts.new(p_out))
            i_row.append(bm.verts.new(p_in))
        outer_grid.append(o_row)
        inner_grid.append(i_row)

    # Outer faces
    for iv in range(v_segs):
        for iu in range(u_segs):
            f = bm.faces.new((outer_grid[iv][iu], outer_grid[iv + 1][iu], outer_grid[iv + 1][iu + 1], outer_grid[iv][iu + 1]))
            f.smooth = True
    # Inner faces (reversed winding)
    for iv in range(v_segs):
        for iu in range(u_segs):
            f = bm.faces.new((inner_grid[iv][iu], inner_grid[iv][iu + 1], inner_grid[iv + 1][iu + 1], inner_grid[iv + 1][iu]))
            f.smooth = True
    # Stitch all 4 rim edges into one airtight organic solid
    for iu in range(u_segs):
        f_back = bm.faces.new((outer_grid[0][iu], outer_grid[0][iu + 1], inner_grid[0][iu + 1], inner_grid[0][iu]))
        f_back.smooth = True
        f_front = bm.faces.new((outer_grid[v_segs][iu], inner_grid[v_segs][iu], inner_grid[v_segs][iu + 1], outer_grid[v_segs][iu + 1]))
        f_front.smooth = True
    for iv in range(v_segs):
        f_l = bm.faces.new((outer_grid[iv][0], inner_grid[iv][0], inner_grid[iv + 1][0], outer_grid[iv + 1][0]))
        f_l.smooth = True
        f_r = bm.faces.new((outer_grid[iv][u_segs], outer_grid[iv + 1][u_segs], inner_grid[iv + 1][u_segs], inner_grid[iv][u_segs]))
        f_r.smooth = True


def build_canopy_shell(pearl_mat):
    """Symmetric pearlescent outer cockpit contour, sweeping side rails, connected keel & rear cradle shell."""
    bm = bmesh.new()

    # 1. Rear sweeping organic cradle hugging behind & under the pilot (tucks seamlessly into the perimeter ring)
    cradle_specs = [
        (-1.02, 0.34, -0.82, -0.22, 0.068, 0.05),   # meets rear collar ring cleanly with zero gap
        (-0.84, 0.78, -0.94, -0.26, 0.074, 0.16),   # sculpted fairing flanking headrest
        (-0.52, 0.99, -0.98, -0.36, 0.072, 0.24),   # wide sculptural shoulder cradle
        (-0.18, 1.02, -0.99, -0.46, 0.066, 0.26),   # curves seamlessly down to side rails
        (0.16, 0.96, -0.98, -0.58, 0.058, 0.12),    # tapers smoothly into lower hull before open glass floor
    ]
    add_symmetric_shell_ribbon(bm, cradle_specs, u_segs=24, v_segs=14)

    # 2. Continuous symmetric organic cockpit perimeter ring (visible prow contour + side rails + rear collar)
    perimeter_pts = [
        Vector((0.00, 1.80, -0.65)),    # sleek rounded forward prow center
        Vector((0.48, 1.65, -0.65)),    # right front bow curve
        Vector((0.86, 1.24, -0.61)),    # right front cheek
        Vector((1.03, 0.56, -0.56)),    # right mid panoramic sill
        Vector((1.00, -0.18, -0.45)),   # right rising flank
        Vector((0.76, -0.78, -0.28)),   # right rear shoulder curve
        Vector((0.00, -0.98, -0.22)),   # rear sculptural collar crest (well behind eye!)
        Vector((-0.76, -0.78, -0.28)),  # left rear shoulder curve
        Vector((-1.00, -0.18, -0.45)),  # left rising flank
        Vector((-1.03, 0.56, -0.56)),   # left mid panoramic sill
        Vector((-0.86, 1.24, -0.61)),   # left front cheek
        Vector((-0.48, 1.65, -0.65)),   # left front bow curve
    ]
    perimeter_radii = [
        (0.095, 0.054),
        (0.088, 0.050),
        (0.076, 0.048),
        (0.070, 0.046),
        (0.078, 0.056),
        (0.096, 0.078),
        (0.118, 0.092),
        (0.096, 0.078),
        (0.078, 0.056),
        (0.070, 0.046),
        (0.076, 0.048),
        (0.088, 0.050),
    ]
    add_lofted_tube(bm, perimeter_pts, perimeter_radii, steps=64, sides=16, closed_loop=True)

    # 3. Continuous lower keel spine sweeping from forward prow straight underneath into the rear cradle
    keel_pts = [
        Vector((0.00, 1.79, -0.66)),
        Vector((0.00, 1.64, -0.84)),
        Vector((0.00, 1.26, -0.98)),
        Vector((0.00, 0.66, -1.01)),
        Vector((0.00, 0.06, -0.98)),
        Vector((0.00, -0.26, -0.94)),
    ]
    keel_radii = [(0.052, 0.032), (0.046, 0.030), (0.038, 0.026), (0.042, 0.028), (0.060, 0.034), (0.080, 0.042)]
    add_lofted_tube(bm, keel_pts, keel_radii, steps=28, sides=12, closed_loop=False, cap_ends=True)

    # 4. Wide swept symmetric lower ribs framing an expansive open glass floor well between pilot's feet
    for side in (-1.0, 1.0):
        rib_pts = [
            Vector((side * 0.02, 1.69, -0.74)),
            Vector((side * 0.40, 1.50, -0.81)),
            Vector((side * 0.72, 1.12, -0.86)),
            Vector((side * 0.86, 0.56, -0.89)),
            Vector((side * 0.84, 0.02, -0.91)),
        ]
        rib_radii = [(0.024, 0.016), (0.026, 0.018), (0.026, 0.018), (0.030, 0.022), (0.052, 0.032)]
        add_lofted_tube(bm, rib_pts, rib_radii, steps=24, sides=10, closed_loop=False, cap_ends=True)

    # 5. Seamless footrest arc anchored directly into both left & right lower ribs (zero floating ends!)
    foot_pts = [
        Vector((-0.80, 0.84, -0.87)),
        Vector((-0.52, 0.90, -0.88)),
        Vector((0.00, 0.96, -0.93)),
        Vector((0.52, 0.90, -0.88)),
        Vector((0.80, 0.84, -0.87)),
    ]
    foot_radii = [(0.026, 0.018), (0.026, 0.018), (0.032, 0.020), (0.026, 0.018), (0.026, 0.018)]
    add_lofted_tube(bm, foot_pts, foot_radii, steps=24, sides=10, closed_loop=False, cap_ends=True)

    # 6. ONE continuous swept rear dorsal arch behind shoulders (zero center pinch!)
    dorsal_pts = [
        Vector((-0.88, -0.44, -0.37)),
        Vector((-0.72, -0.78, -0.18)),
        Vector((-0.42, -0.96, 0.08)),
        Vector((0.00, -1.03, 0.22)),
        Vector((0.42, -0.96, 0.08)),
        Vector((0.72, -0.78, -0.18)),
        Vector((0.88, -0.44, -0.37)),
    ]
    dorsal_radii = [
        (0.046, 0.030), (0.052, 0.034), (0.046, 0.032), (0.040, 0.028),
        (0.046, 0.032), (0.052, 0.034), (0.046, 0.030),
    ]
    add_lofted_tube(bm, dorsal_pts, dorsal_radii, steps=36, sides=12, closed_loop=False, cap_ends=True)

    mesh = bpy.data.meshes.new("Canopy_Shell_Pearl_Raw")
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new("Canopy_Shell_Pearl", mesh)
    obj.data.materials.append(pearl_mat)
    bpy.context.scene.collection.objects.link(obj)
    ensure_uv_and_smooth(obj)
    return obj


def build_pilot_seat(pearl_mat):
    """Sculpted cantilevered pearlescent-white organic lounge seat & symmetric curved armrests."""
    bm = bmesh.new()

    # Main continuous organic seat-shell loft (front thigh lip -> seat pan -> lumbar -> headrest)
    # Eye is at (0, 0, 0) -> headrest & backrest stay strictly behind Y <= -0.24 m!
    spine_stations = [
        # (y_center, z_center, half_width, thickness, curl_up)
        (0.46, -0.64, 0.23, 0.044, 0.02),   # softly rounded forward thigh cushion lip
        (0.28, -0.66, 0.28, 0.056, 0.05),   # knee curve
        (0.04, -0.71, 0.30, 0.068, 0.08),   # deep cradled seat pan directly beneath pilot
        (-0.20, -0.68, 0.31, 0.072, 0.10),  # tailbone transition curve
        (-0.34, -0.50, 0.30, 0.066, 0.09),  # lumbar support
        (-0.41, -0.28, 0.29, 0.060, 0.08),  # mid back
        (-0.44, -0.06, 0.25, 0.056, 0.05),  # shoulder curve
        (-0.41, 0.12, 0.20, 0.050, 0.02),   # wide smooth headrest cushion (strictly behind pilot eye!)
        (-0.38, 0.22, 0.15, 0.042, 0.00),   # velvety rounded crest (zero pinch!)
    ]
    u_segs = 18
    v_steps = 24

    def eval_station(t):
        s = t * (len(spine_stations) - 1)
        i = min(len(spine_stations) - 2, max(0, int(math.floor(s))))
        u = s - i
        def cat(k):
            p0 = spine_stations[max(0, i - 1)][k]
            p1 = spine_stations[i][k]
            p2 = spine_stations[min(len(spine_stations) - 1, i + 1)][k]
            p3 = spine_stations[min(len(spine_stations) - 1, i + 2)][k]
            u2, u3 = u * u, u * u * u
            return 0.5 * (2 * p1 + (-p0 + p2) * u + (2 * p0 - 5 * p1 + 4 * p2 - p3) * u2 + (-p0 + 3 * p1 - 3 * p2 + p3) * u3)
        return tuple(cat(k) for k in range(5))

    front_grid = []
    back_grid = []
    for iv in range(v_steps + 1):
        fv = iv / v_steps
        yc, zc, hw, th, curl = eval_station(fv)
        # Approximate curve normal along backrest vs seat pan
        if fv < 0.99:
            yn, zn, _, _, _ = eval_station(min(1.0, fv + 0.03))
            ty, tz = yn - yc, zn - zc
        else:
            yp, zp, _, _, _ = eval_station(max(0.0, fv - 0.03))
            ty, tz = yc - yp, zc - zp
        tl = math.hypot(ty, tz) or 1.0
        ty, tz = ty / tl, tz / tl
        # Normal pointing toward the seated pilot (up/forward)
        ny, nz = -tz, ty

        # Smooth taper at very ends so seat looks like a sculpted seamless cocoon pebble
        end_round = math.sin(max(0.02, min(0.98, fv)) * math.pi) ** 0.22
        f_row = []
        b_row = []
        for iu in range(u_segs + 1):
            fu = (iu / u_segs) * 2.0 - 1.0  # -1..+1
            x = fu * hw * end_round
            # Gentle ergonomic bucket bolster curling slightly toward pilot
            bolster = curl * (fu ** 2)
            p_front = Vector((x, yc + ny * bolster, zc + nz * bolster))
            # Soft rounded edge thickness tapering slightly at outer bolsters
            local_th = th * (0.45 + 0.55 * math.sqrt(max(0.0, 1.0 - 0.72 * fu * fu)))
            p_back = p_front - Vector((0.0, ny * local_th, nz * local_th))
            f_row.append(bm.verts.new(p_front))
            b_row.append(bm.verts.new(p_back))
        front_grid.append(f_row)
        back_grid.append(b_row)

    for iv in range(v_steps):
        for iu in range(u_segs):
            f1 = bm.faces.new((front_grid[iv][iu], front_grid[iv][iu + 1], front_grid[iv + 1][iu + 1], front_grid[iv + 1][iu]))
            f1.smooth = True
            f2 = bm.faces.new((back_grid[iv][iu], back_grid[iv + 1][iu], back_grid[iv + 1][iu + 1], back_grid[iv][iu + 1]))
            f2.smooth = True
    for iu in range(u_segs):
        bm.faces.new((front_grid[0][iu], back_grid[0][iu], back_grid[0][iu + 1], front_grid[0][iu + 1])).smooth = True
        bm.faces.new((front_grid[v_steps][iu], front_grid[v_steps][iu + 1], back_grid[v_steps][iu + 1], back_grid[v_steps][iu])).smooth = True
    for iv in range(v_steps):
        bm.faces.new((front_grid[iv][0], front_grid[iv + 1][0], back_grid[iv + 1][0], back_grid[iv][0])).smooth = True
        bm.faces.new((front_grid[iv][u_segs], back_grid[iv][u_segs], back_grid[iv + 1][u_segs], front_grid[iv + 1][u_segs])).smooth = True

    # Sculpted cantilevered pedestal flowing smoothly from seat underside into rear shell spine
    ped_pts = [
        Vector((0.0, -0.02, -0.74)),
        Vector((0.0, -0.22, -0.84)),
        Vector((0.0, -0.52, -0.91)),
        Vector((0.0, -0.84, -0.82)),
    ]
    ped_radii = [(0.16, 0.055), (0.14, 0.065), (0.18, 0.075), (0.24, 0.085)]
    add_lofted_tube(bm, ped_pts, ped_radii, steps=18, sides=14, closed_loop=False, cap_ends=True)

    # Graceful symmetric floating curved armrests (clearly visible in peripheral/downward POV, below Z=-0.34)
    for side in (-1.0, 1.0):
        arm_pts = [
            Vector((side * 0.28, -0.34, -0.44)),
            Vector((side * 0.42, -0.18, -0.39)),
            Vector((side * 0.44, 0.08, -0.37)),
            Vector((side * 0.42, 0.30, -0.40)),
            Vector((side * 0.36, 0.40, -0.50)),
            Vector((side * 0.28, 0.34, -0.63)),
        ]
        arm_radii = [(0.044, 0.032), (0.048, 0.030), (0.052, 0.026), (0.044, 0.024), (0.034, 0.022), (0.028, 0.020)]
        add_lofted_tube(bm, arm_pts, arm_radii, steps=24, sides=12, closed_loop=False, cap_ends=True)

    mesh = bpy.data.meshes.new("Canopy_Seat_Pearl_Raw")
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new("Canopy_Seat_Pearl", mesh)
    obj.data.materials.append(pearl_mat)
    bpy.context.scene.collection.objects.link(obj)
    ensure_uv_and_smooth(obj)
    return obj


def build_cove_glow(glow_mat):
    """Minimalist indirect recessed light ribbon tracing the symmetric inner contour."""
    bm = bmesh.new()

    # Main inner contour light groove tracing left rail -> prow -> right rail
    inner_pts = [
        Vector((-0.94, -0.14, -0.43)),
        Vector((-0.96, 0.56, -0.52)),
        Vector((-0.78, 1.21, -0.58)),
        Vector((-0.42, 1.60, -0.62)),
        Vector((0.00, 1.73, -0.61)),
        Vector((0.42, 1.60, -0.62)),
        Vector((0.78, 1.21, -0.58)),
        Vector((0.96, 0.56, -0.52)),
        Vector((0.94, -0.14, -0.43)),
    ]
    inner_radii = [(0.011, 0.008)] * len(inner_pts)
    add_lofted_tube(bm, inner_pts, inner_radii, steps=44, sides=8, closed_loop=False, cap_ends=True)

    # Subtle curved rear halo strip behind the headrest collar
    rear_pts = [
        Vector((-0.70, -0.74, -0.27)),
        Vector((-0.40, -0.87, -0.22)),
        Vector((0.00, -0.90, -0.20)),
        Vector((0.40, -0.87, -0.22)),
        Vector((0.70, -0.74, -0.27)),
    ]
    add_lofted_tube(bm, rear_pts, [(0.010, 0.008)] * len(rear_pts), steps=24, sides=8, closed_loop=False, cap_ends=True)

    mesh = bpy.data.meshes.new("Canopy_Cove_Glow_Raw")
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new("Canopy_Cove_Glow", mesh)
    obj.data.materials.append(glow_mat)
    bpy.context.scene.collection.objects.link(obj)
    ensure_uv_and_smooth(obj)
    return obj


def build_glass_dome(glass_mat):
    """Seamless teardrop panoramic glass bubble enclosing front, top, sides & open floor well."""
    bm = bmesh.new()
    u_segs = 32  # azimuth around vertical Z axis
    v_segs = 22  # bottom floor -> equator -> zenith overhead

    # Build a smooth teardrop bubble hugging the pearlescent shell perimeter cleanly
    rings = []
    for iv in range(v_segs + 1):
        fv = iv / v_segs  # 0 = bottom floor nadir, 0.5 = equator, 1 = zenith overhead
        phi = -math.pi * 0.46 + fv * math.pi * 0.96
        cp, sp = math.cos(phi), math.sin(phi)
        # Slightly flattened lower floor & graceful vaulted overhead dome
        z_local = sp * (1.06 if sp > 0 else 1.01)
        if z_local < -0.98:
            z_local = -0.98 + (z_local + 0.98) * 0.25
        rad_scale = max(0.03, cp)
        ring = []
        for iu in range(u_segs):
            th = (iu / u_segs) * math.tau
            st, ct = math.sin(th), math.cos(th)  # ct=+1 forward (+Y), st=+1 right (+X)
            # Teardrop elongation forward (+Y up to +1.84 m) & softer tucked rear (-Y to -1.10 m)
            y_len = 1.84 if ct >= 0 else 1.10
            # Subtle graceful bow narrowing toward the forward prow tip
            bow_narrow = 1.0 - 0.14 * max(0.0, ct) ** 2
            x = st * 1.06 * rad_scale * bow_narrow
            y = 0.26 + ct * y_len * rad_scale * (0.94 if ct < 0 else 1.0)
            z = 0.04 + z_local - 0.04 * max(0.0, ct)
            ring.append(bm.verts.new(Vector((x, y, z))))
        rings.append(ring)

    # Side quads
    for iv in range(v_segs):
        r0, r1 = rings[iv], rings[iv + 1]
        for iu in range(u_segs):
            inext = (iu + 1) % u_segs
            bm.faces.new((r0[iu], r0[inext], r1[inext], r1[iu])).smooth = True

    # Smooth center caps at nadir & zenith
    bot_c = bm.verts.new(Vector((0.0, 0.26, -0.99)))
    top_c = bm.verts.new(Vector((0.0, 0.26, 1.10)))
    for iu in range(u_segs):
        inext = (iu + 1) % u_segs
        bm.faces.new((bot_c, rings[0][inext], rings[0][iu])).smooth = True
        bm.faces.new((top_c, rings[v_segs][iu], rings[v_segs][inext])).smooth = True

    mesh = bpy.data.meshes.new("Canopy_Glass_Dome_Raw")
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new("Canopy_Glass_Dome", mesh)
    obj.data.materials.append(glass_mat)
    bpy.context.scene.collection.objects.link(obj)
    ensure_uv_and_smooth(obj)
    return obj


def report_stats(objs):
    total = 0
    for obj in objs:
        deps = bpy.context.evaluated_depsgraph_get()
        ev = obj.evaluated_get(deps)
        mesh = ev.to_mesh()
        mesh.calc_loop_triangles()
        tris = len(mesh.loop_triangles)
        total += tris
        bb = [obj.matrix_world @ Vector(c) for c in obj.bound_box]
        sx = max(v.x for v in bb) - min(v.x for v in bb)
        sy = max(v.y for v in bb) - min(v.y for v in bb)
        sz = max(v.z for v in bb) - min(v.z for v in bb)
        uv_names = [u.name for u in mesh.uv_layers]
        print(f"Mesh {obj.name}: {tris} tris, {len(mesh.vertices)} verts | span=({sx:.2f}x{sy:.2f}x{sz:.2f}m) uv={uv_names}")
        ev.to_mesh_clear()
    print(f"GRAND TOTAL TRIS: {total}")


def render_previews(glass_obj):
    scene = bpy.context.scene
    engines = [item.identifier for item in bpy.types.RenderSettings.bl_rna.properties["engine"].enum_items]
    if "BLENDER_EEVEE_NEXT" in engines:
        scene.render.engine = "BLENDER_EEVEE_NEXT"
    elif "BLENDER_EEVEE" in engines:
        scene.render.engine = "BLENDER_EEVEE"
    else:
        scene.render.engine = "CYCLES"
        scene.cycles.samples = 16

    scene.render.resolution_x = 1280
    scene.render.resolution_y = 720
    scene.render.image_settings.file_format = "PNG"

    world = bpy.data.worlds.new("SpacePreviewWorld")
    scene.world = world
    world.use_nodes = True
    bg = world.node_tree.nodes.get("Background")
    if bg:
        bg.inputs["Color"].default_value = (0.04, 0.06, 0.12, 1.0)
        bg.inputs["Strength"].default_value = 0.85

    # Soft studio key + cool rim fill to showcase pure pearlescent curves
    key_data = bpy.data.lights.new("KeyLight", type="AREA")
    key_data.energy = 160.0
    key_data.size = 4.0
    key_data.color = (1.0, 0.96, 0.90)
    key_obj = bpy.data.objects.new("KeyLight", key_data)
    key_obj.location = (2.8, 3.2, 3.0)
    key_obj.rotation_euler = (Vector((0, 0.1, -0.3)) - key_obj.location).to_track_quat("-Z", "Y").to_euler()
    scene.collection.objects.link(key_obj)

    fill_data = bpy.data.lights.new("FillLight", type="AREA")
    fill_data.energy = 90.0
    fill_data.size = 4.5
    fill_data.color = (0.76, 0.88, 1.0)
    fill_obj = bpy.data.objects.new("FillLight", fill_data)
    fill_obj.location = (-3.0, -1.5, 2.2)
    fill_obj.rotation_euler = (Vector((0, 0.2, -0.4)) - fill_obj.location).to_track_quat("-Z", "Y").to_euler()
    scene.collection.objects.link(fill_obj)

    # 1. Exterior 3/4 view (hide glass temporarily for crystal-clear seat/shell inspection)
    glass_obj.hide_render = True
    cam_data = bpy.data.cameras.new("PreviewCam")
    cam_data.lens = 30
    cam_obj = bpy.data.objects.new("PreviewCam", cam_data)
    scene.collection.objects.link(cam_obj)
    scene.camera = cam_obj

    cam_obj.location = (3.1, 2.9, 1.95)
    cam_obj.rotation_euler = (Vector((0.0, 0.25, -0.48)) - cam_obj.location).to_track_quat("-Z", "Y").to_euler()
    scene.render.filepath = PREVIEW_EXT
    os.makedirs(SCRATCH_DIR, exist_ok=True)
    bpy.ops.render.render(write_still=True)
    print(f"RENDERED EXTERIOR: {PREVIEW_EXT}")

    # 2. Seated Pilot Eye POV from exact origin (0, 0, 0) looking slightly forward-down
    cam_data.lens = 18  # wide panoramic VR-like FOV (~90 deg horizontal)
    cam_obj.location = (0.0, 0.0, 0.0)
    cam_obj.rotation_euler = (Vector((0.0, 1.85, -0.58)) - cam_obj.location).to_track_quat("-Z", "Y").to_euler()
    scene.render.filepath = PREVIEW_POV
    bpy.ops.render.render(write_still=True)
    print(f"RENDERED POV: {PREVIEW_POV}")
    glass_obj.hide_render = False


def main():
    clear_scene()
    norm_img = generate_pearl_micro_normal(256)
    pearl_mat = make_pearl_material("CanopyPearlWhite", norm_img)
    glow_mat = make_cove_glow_material()
    glass_mat = make_glass_material()

    shell = build_canopy_shell(pearl_mat)
    seat = build_pilot_seat(pearl_mat)
    cove = build_cove_glow(glow_mat)
    glass = build_glass_dome(glass_mat)

    objs = [shell, seat, cove, glass]
    bpy.context.view_layer.update()
    report_stats(objs)

    # Export uncompressed GLB centered at exact pilot eye origin (0, 0, 0)
    os.makedirs(os.path.dirname(OUT_GLB), exist_ok=True)
    bpy.ops.object.select_all(action="DESELECT")
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = shell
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
    print(f"EXPORTED GLB: {OUT_GLB} ({os.path.getsize(OUT_GLB)} bytes)")

    render_previews(glass)


if __name__ == "__main__":
    main()
