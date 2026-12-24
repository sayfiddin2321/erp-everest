"""Namuna katalog rasmlari: mebellar kod bilan modellanadi va Blender'da (Cycles) chiqariladi.

Ishga tushirish (Python 3.13, `pip install bpy --extra-index-url https://download.blender.org/pypi/`):
    python scripts/render/furniture.py CHIQISH_PAPKASI [nom ...]
"""

import math
import random
import sys
from pathlib import Path

import bpy  # bmesh va mathutils shundan keyin ochiladi
import bmesh
from bpy_extras.object_utils import world_to_camera_view
from mathutils import Vector

# ---------- Sahna va materiallar


def rgb(code: str):
    parts = [int(code[i : i + 2], 16) / 255 for i in (1, 3, 5)]
    return (*[p / 12.92 if p <= 0.04045 else ((p + 0.055) / 1.055) ** 2.4 for p in parts], 1)


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    random.seed(7)


def material(name, color, rough=0.5, metal=0.0, kind="", dark=None, scale=1.0):
    if name in bpy.data.materials:
        return bpy.data.materials[name]
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nodes, links = mat.node_tree.nodes, mat.node_tree.links
    shader = next(n for n in nodes if n.type == "BSDF_PRINCIPLED")
    shader.inputs["Base Color"].default_value = rgb(color)
    shader.inputs["Roughness"].default_value = rough
    shader.inputs["Metallic"].default_value = metal
    if not kind:
        return mat
    where = nodes.new("ShaderNodeTexCoord")
    space = nodes.new("ShaderNodeMapping")
    links.new(where.outputs["Object"], space.inputs["Vector"])
    noise = nodes.new("ShaderNodeTexNoise")
    links.new(space.outputs["Vector"], noise.inputs["Vector"])
    bump = nodes.new("ShaderNodeBump")
    if kind == "wood":  # tola uzun tomon bo'ylab cho'zilgan
        space.inputs["Scale"].default_value = (1.1 * scale, 16 * scale, 16 * scale)
        noise.inputs["Scale"].default_value = 2.2
        noise.inputs["Detail"].default_value = 9
        noise.inputs["Distortion"].default_value = 0.7
        ramp = nodes.new("ShaderNodeValToRGB")
        ramp.color_ramp.elements[0].position = 0.32
        ramp.color_ramp.elements[1].position = 0.68
        ramp.color_ramp.elements[0].color = rgb(dark)
        ramp.color_ramp.elements[1].color = rgb(color)
        links.new(noise.outputs[0], ramp.inputs["Fac"])
        links.new(ramp.outputs["Color"], shader.inputs["Base Color"])
        bump.inputs["Strength"].default_value = 0.06
    else:  # mato
        noise.inputs["Scale"].default_value = 420 if kind == "fabric" else 160
        noise.inputs["Detail"].default_value = 3
        bump.inputs["Strength"].default_value = 0.35 if kind == "fabric" else 0.12
        bump.inputs["Distance"].default_value = 0.002
        if kind == "fabric":
            shader.inputs["Sheen Weight"].default_value = 0.35
            shader.inputs["Sheen Roughness"].default_value = 0.5
    links.new(noise.outputs[0], bump.inputs["Height"])
    links.new(bump.outputs["Normal"], shader.inputs["Normal"])
    return mat


def walnut():
    return material("walnut", "#8a5a38", 0.42, kind="wood", dark="#54301b")


def oak():
    return material("oak", "#d2a878", 0.5, kind="wood", dark="#ac7d4d")


def upright(mat):
    """Tik turgan taxtada tola yuqoriga ketadi."""
    name = mat.name + "-up"
    if name in bpy.data.materials:
        return bpy.data.materials[name]
    copy = mat.copy()
    copy.name = name
    node = next(n for n in copy.node_tree.nodes if n.type == "MAPPING")
    x, y, z = node.inputs["Scale"].default_value
    node.inputs["Scale"].default_value = (y, z, x)
    return copy


def white():
    return material("white", "#eeece6", 0.38)


def black():
    return material("black", "#1c1c1e", 0.42)


def steel():
    return material("steel", "#c9cbce", 0.25, 1.0)


def brass():
    return material("brass", "#c79a4b", 0.28, 1.0)


def cloth(code):
    return material("cloth" + code, code, 0.88, kind="fabric")


def leather(code):
    return material("leather" + code, code, 0.42, kind="leather")


# ---------- Shakllar


def add(mesh, name, mat, loc=(0, 0, 0), rot=(0, 0, 0), smooth=True):
    item = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(item)
    item.location, item.rotation_euler = loc, rot
    if mat:
        mesh.materials.append(mat)
    if smooth:
        for face in mesh.polygons:
            face.use_smooth = True
    return item


def soften(item, width, segments=3):
    if width:
        mod = item.modifiers.new("bevel", "BEVEL")
        mod.width, mod.segments, mod.limit_method = width, segments, "ANGLE"
        item.modifiers.new("normal", "WEIGHTED_NORMAL")
    return item


def box(size, loc, mat, bevel=0.003, rot=(0, 0, 0)):
    mesh = bpy.data.meshes.new("box")
    form = bmesh.new()
    bmesh.ops.create_cube(form, size=1)
    bmesh.ops.scale(form, vec=size, verts=form.verts)
    form.to_mesh(mesh)
    form.free()
    return soften(add(mesh, "box", mat, loc, rot), bevel)


def cylinder(radius, height, loc, mat, rot=(0, 0, 0), top=None, bevel=0.002, sides=64):
    mesh = bpy.data.meshes.new("cylinder")
    form = bmesh.new()
    bmesh.ops.create_cone(
        form, cap_ends=True, segments=sides, radius1=radius,
        radius2=radius if top is None else top, depth=height,
    )
    form.to_mesh(mesh)
    form.free()
    return soften(add(mesh, "cylinder", mat, loc, rot), bevel, 2)


def ball(radius, loc, mat, scale=(1, 1, 1)):
    mesh = bpy.data.meshes.new("ball")
    form = bmesh.new()
    bmesh.ops.create_uvsphere(form, u_segments=40, v_segments=24, radius=radius)
    bmesh.ops.scale(form, vec=scale, verts=form.verts)
    form.to_mesh(mesh)
    form.free()
    return add(mesh, "ball", mat, loc)


def cushion(size, loc, mat, rot=(0, 0, 0), puff=0.12, edge=5.0, bend=None):
    """Yumshoq yostiq: burchaklari yumaloq, o'rtasi ko'tarilgan. `bend` nuqtalarni egadi."""
    mesh = bpy.data.meshes.new("cushion")
    form = bmesh.new()
    bmesh.ops.create_cube(form, size=2)
    bmesh.ops.subdivide_edges(form, edges=form.edges, cuts=17, use_grid_fill=True)
    for vert in form.verts:
        p = vert.co
        norm = sum(abs(v) ** edge for v in p) ** (1 / edge)
        x, y, z = (v / norm for v in p)
        swell = 1 + puff * (1 - x * x) * (1 - y * y)
        x, y, z = x * size[0] / 2, y * size[1] / 2, z * size[2] / 2 * swell
        vert.co = bend(Vector((x, y, z))) if bend else (x, y, z)
    form.to_mesh(mesh)
    form.free()
    return add(mesh, "cushion", mat, loc, rot)


def tube(points, radius, mat, smooth=False, closed=False):
    curve = bpy.data.curves.new("tube", "CURVE")
    curve.dimensions, curve.bevel_depth, curve.bevel_resolution = "3D", radius, 6
    curve.use_fill_caps = True
    if smooth:
        line = curve.splines.new("BEZIER")
        line.bezier_points.add(len(points) - 1)
        for point, place in zip(line.bezier_points, points, strict=True):
            point.co = place
            point.handle_left_type = point.handle_right_type = "AUTO"
    else:
        line = curve.splines.new("POLY")
        line.points.add(len(points) - 1)
        for point, place in zip(line.points, points, strict=True):
            point.co = (*place, 1)
    line.use_cyclic_u = closed
    item = bpy.data.objects.new("tube", curve)
    bpy.context.collection.objects.link(item)
    curve.materials.append(mat)
    return item


def slab(outline, thick, z, mat, bevel=0.006):
    mesh = bpy.data.meshes.new("slab")
    form = bmesh.new()
    face = form.faces.new([form.verts.new((x, y, 0)) for x, y in outline])
    made = bmesh.ops.extrude_face_region(form, geom=[face])
    moved = [v for v in made["geom"] if isinstance(v, bmesh.types.BMVert)]
    bmesh.ops.translate(form, vec=(0, 0, thick), verts=moved)
    bmesh.ops.recalc_face_normals(form, faces=form.faces)
    form.to_mesh(mesh)
    form.free()
    return soften(add(mesh, "slab", mat, (0, 0, z)), bevel)


def oval(a, b, power=2.0, count=96):
    result = []
    for i in range(count):
        t = 2 * math.pi * i / count
        c, s = math.cos(t), math.sin(t)
        result.append((
            a * math.copysign(abs(c) ** (2 / power), c), b * math.copysign(abs(s) ** (2 / power), s)
        ))
    return result


class Group:
    """Shu blok ichida yaratilgan narsalarni birga suradi va buradi."""

    def __init__(self, loc=(0, 0, 0), turn=0.0):
        self.loc, self.turn = loc, turn

    def __enter__(self):
        self.before = set(bpy.data.objects)
        return self

    def __exit__(self, *_):
        holder = bpy.data.objects.new("group", None)
        bpy.context.collection.objects.link(holder)
        for item in set(bpy.data.objects) - self.before - {holder}:
            if item.parent is None:
                item.parent = holder
        holder.location, holder.rotation_euler = self.loc, (0, 0, math.radians(self.turn))


# ---------- Buyumlar

BOOKS = ["#2b2c30", "#e9e6e1", "#8b8d92", "#b51220", "#b9a58a", "#4a4c52", "#d8d3ca", "#6d5443"]


def books(x, y, z, width, height=0.24, depth=0.17):
    end = x + width
    while x < end - 0.02:
        w = random.uniform(0.018, 0.045)
        h = height * random.uniform(0.78, 1)
        box((w, depth, h), (x + w / 2, y, z + h / 2), material("b" + (c := random.choice(BOOKS)), c, 0.7), 0.002)
        x += w + 0.002


def binders(x, y, z, count, colors=BOOKS):
    for i in range(count):
        color = colors[i % len(colors)]
        cx = x + 0.04 + i * 0.079
        box((0.074, 0.27, 0.31), (cx, y, z + 0.155), material("d" + color, color, 0.55), 0.004)
        box((0.045, 0.002, 0.09), (cx, y - 0.136, z + 0.21), white(), 0.001)
        cylinder(0.011, 0.003, (cx, y - 0.136, z + 0.07), steel(), (math.pi / 2, 0, 0))


def plant(loc, size=1.0):
    pot = material("pot", "#e6e0d6", 0.7)
    leaf = material("leaf", "#4d6b43", 0.5)
    x, y, z = loc
    cylinder(0.075 * size, 0.15 * size, (x, y, z + 0.075 * size), pot, top=0.095 * size, bevel=0.005)
    for i in range(16):
        turn = i * 2.4
        lean = random.uniform(0.25, 1.0)
        length = size * random.uniform(0.22, 0.4)
        mesh = bpy.data.meshes.new("leaf")
        rows = 9
        verts, faces = [], []
        for r in range(rows):
            t = r / (rows - 1)
            wide = 0.045 * size * math.sin(math.pi * min(1, t * 0.95 + 0.05)) ** 0.8
            bow = lean * t * t * length
            for side in (-1, 0, 1):
                verts.append((bow + lean * 0.1 * t, side * wide, length * t * (1 - 0.25 * lean * t) - abs(side) * -0.008))
        for r in range(rows - 1):
            for c in range(2):
                a = r * 3 + c
                faces.append((a, a + 1, a + 4, a + 3))
        mesh.from_pydata(verts, [], faces)
        item = add(mesh, "leaf", leaf, (x, y, z + 0.13 * size), (0, 0, turn))
        item.modifiers.new("s", "SUBSURF").render_levels = 1


def laptop(loc, turn=0):
    with Group(loc, turn):
        shell = material("shell", "#8d9096", 0.35, 0.8)
        box((0.33, 0.23, 0.014), (0, 0, 0.007), shell, 0.004)
        box((0.33, 0.012, 0.22), (0, 0.15, 0.115), shell, 0.004, (math.radians(-18), 0, 0))
        box((0.31, 0.002, 0.2), (0, 0.143, 0.115), black(), 0.001, (math.radians(-18), 0, 0))


def drawers(x, y, z, width, heights, mat, handle):
    """Old tomoni -y ga qaragan tortmalar."""
    for height in heights:
        box((width - 0.006, 0.019, height - 0.006), (x, y, z + height / 2), mat, 0.002)
        box((width * 0.42, 0.014, 0.012), (x, y - 0.018, z + height * 0.72), handle, 0.004)
        z += height


def smoked():
    return material("smoked", "#6f4c37", 0.42, kind="wood", dark="#3b261b")


def graphite():
    return material("graphite", "#2c2d31", 0.4)


def manager_desk():
    """-y tomonda tortmalar (rahbar o'tiradi), +y tomonda mijozga qaragan panel."""
    wood, side, dark = smoked(), upright(smoked()), graphite()
    box((2.2, 0.98, 0.055), (0, 0, 0.75), wood, 0.005)
    box((2.12, 0.9, 0.025), (0, 0, 0.711), dark, 0.002)
    for sign in (-1, 1):
        x = sign * 0.78
        box((0.56, 0.84, 0.64), (x, 0, 0.375), side, 0.004)
        box((0.5, 0.78, 0.055), (x, 0, 0.0275), dark, 0.002)
        drawers(x, -0.43, 0.06, 0.55, [0.27, 0.19, 0.17], wood, dark)
        for z in (0.06, 0.38):
            box((0.55, 0.018, 0.31), (x, 0.43, z + 0.155), wood, 0.002)
    box((1.0, 0.03, 0.6), (0, 0.36, 0.4), dark, 0.002)
    box((1.0, 0.034, 0.006), (0, 0.362, 0.46), steel(), 0)


def manager_desk_front():
    with Group(turn=180):
        manager_desk()


def desk_things():
    box((0.72, 0.42, 0.004), (0, -0.2, 0.78), leather("#232326"), 0.001)
    laptop((0, -0.12, 0.782))
    box((0.24, 0.3, 0.09), (0.72, 0.12, 0.823), black(), 0.004)
    books(-0.92, 0.2, 0.778, 0.16, 0.2, 0.15)


def star_base(metal):
    frame = black()
    for i in range(5):
        turn = math.radians(90 + 72 * i)
        c, s = math.cos(turn), math.sin(turn)
        tube([(0.03 * c, 0.03 * s, 0.13), (0.18 * c, 0.18 * s, 0.115), (0.33 * c, 0.33 * s, 0.085)], 0.02, metal, True)
        for off in (-0.016, 0.016):
            cylinder(0.03, 0.02, (0.33 * c - off * s, 0.33 * s + off * c, 0.031), frame, (math.pi / 2, 0, turn), bevel=0.004)
    cylinder(0.036, 0.1, (0, 0, 0.14), metal)
    cylinder(0.026, 0.3, (0, 0, 0.28), metal)
    box((0.3, 0.3, 0.04), (0, 0.02, 0.41), frame, 0.012)


def executive_chair(code="#1d1d20"):
    skin, metal = leather(code), steel()
    star_base(metal)

    def curve(p):
        return Vector((p.x, p.y - 0.5 * p.x * p.x, p.z))

    cushion((0.56, 0.55, 0.13), (0, -0.01, 0.485), skin, puff=0.16, edge=5)
    cushion((0.52, 0.5, 0.07), (0, -0.02, 0.555), skin, puff=0.3, edge=6)
    tilt = (math.radians(-9), 0, 0)
    cushion((0.55, 0.1, 0.86), (0, 0.325, 0.96), skin, tilt, 0, 6, curve)
    for z, y, height, width in ((0.7, 0.245, 0.24, 0.47), (0.93, 0.275, 0.24, 0.48), (1.14, 0.31, 0.2, 0.46), (1.32, 0.33, 0.17, 0.4)):
        cushion((width, 0.12, height), (0, y, z), skin, tilt, 0.05, 4.5, curve)
    for side in (-1, 1):
        x = side * 0.32
        tube([(side * 0.2, 0.05, 0.42), (x, 0.05, 0.45), (x + side * 0.015, -0.12, 0.6), (x + side * 0.01, -0.16, 0.7), (x, 0.0, 0.715), (x, 0.25, 0.7)], 0.014, metal, True)
        cushion((0.075, 0.3, 0.045), (x, -0.0, 0.735), skin, edge=5)


def visitor_chair(code="#1d1d20"):
    skin, metal = leather(code), steel()
    cushion((0.5, 0.5, 0.09), (0, -0.02, 0.46), skin, puff=0.2, edge=5)
    cushion((0.5, 0.085, 0.5), (0, 0.26, 0.77), skin, (math.radians(-12), 0, 0), 0.1, 5)
    for side in (-1, 1):
        x = side * 0.275
        tube([(x, 0.32, 0.95), (x, 0.24, 0.55), (x, 0.16, 0.44), (x, -0.2, 0.42), (x, -0.3, 0.32), (x, -0.27, 0.06), (x, -0.18, 0.015), (x, 0.28, 0.015)], 0.0125, metal, True)
        tube([(x, 0.27, 0.66), (x, 0.05, 0.67), (x, -0.18, 0.64), (x, -0.27, 0.42)], 0.0125, metal, True)
        cushion((0.05, 0.26, 0.03), (x, 0.03, 0.685), black(), edge=5)
    tube([(-0.275, 0.28, 0.015), (0.275, 0.28, 0.015)], 0.0125, metal)


def cabinet():
    body, inner = white(), material("inner", "#cdb693", 0.6)
    w, d, h = 0.92, 0.42, 2.0
    box((w, d - 0.03, 0.07), (0, 0.01, 0.035), material("plinth", "#8f8b84", 0.5), 0.002)
    for side in (-1, 1):
        box((0.02, d, h - 0.07), (side * (w / 2 - 0.01), 0, 0.07 + (h - 0.07) / 2), body, 0.002)
    box((w - 0.04, 0.01, h - 0.09), (0, d / 2 - 0.006, 1.03), inner, 0)
    for z in (0.08, 0.86, 1.24, 1.62, h - 0.01):
        box((w - 0.04, d - 0.012, 0.02), (0, 0, z), body if z in (0.08, h - 0.01) else inner, 0.001)
    for side in (-1, 1):
        box((w / 2 - 0.004, 0.02, 0.775), (side * w / 4, -d / 2 - 0.011, 0.47), body, 0.002)
        box((0.014, 0.018, 0.22), (side * 0.045, -d / 2 - 0.03, 0.66), brass(), 0.005)
    binders(-0.43, 0.02, 0.87, 7, ["#2b2c30"] * 4 + ["#b51220"] * 3)
    binders(-0.43, 0.02, 1.25, 5, ["#8b8d92"] * 3 + ["#e9e6e1"] * 2)
    plant((0.28, 0, 1.25), 0.62)
    box((0.3, 0.22, 0.07), (-0.24, 0, 1.665), material("carton", "#c08a5a", 0.8), 0.004)
    box((0.27, 0.2, 0.06), (-0.24, 0, 1.73), material("carton2", "#e7dcc8", 0.8), 0.004)
    ball(0.075, (0.22, -0.02, 1.705), material("vase", "#3a3b40", 0.35), (1, 1, 1.05))


def linea_desk(top=None):
    top, frame = top or oak(), white()
    box((1.6, 0.8, 0.028), (0, 0, 0.736), top, 0.004)
    for side in (-1, 1):
        x = side * 0.66
        tube([(x, -0.34, 0.012), (x, -0.27, 0.7)], 0.018, frame)
        tube([(x, 0.34, 0.012), (x, 0.27, 0.7)], 0.018, frame)
        tube([(x, -0.27, 0.706), (x, 0.27, 0.706)], 0.018, frame)
    for y in (-0.2, 0.2):
        tube([(-0.66, y, 0.706), (0.66, y, 0.706)], 0.015, frame)
    laptop((-0.08, 0.0, 0.75), 6)
    plant((0.6, 0.2, 0.75), 0.75)
    cylinder(0.037, 0.09, (-0.5, -0.05, 0.795), material("cup", "#2b2c30", 0.4), top=0.041)
    books(0.3, 0.24, 0.75, 0.13, 0.2, 0.14)


def compact_desk():
    body, wood = white(), oak()
    box((1.3, 0.62, 0.025), (0, 0, 0.735), wood, 0.003)
    for x in (-0.635, 0.28, 0.635):
        box((0.022, 0.58, 0.722), (x, 0.01, 0.361), body, 0.002)
    box((0.9, 0.018, 0.3), (-0.18, 0.28, 0.57), body, 0.002)
    drawers(0.457, -0.29, 0.46, 0.35, [0.13, 0.13], body, brass())
    for z in (0.08, 0.44):
        box((0.335, 0.56, 0.018), (0.457, 0.01, z), body, 0.001)
    binders(0.3, 0.02, 0.09, 3, ["#2b2c30", "#8b8d92", "#b51220"])
    box((0.62, 0.24, 0.018), (-0.18, 0.16, 0.86), wood, 0.003)
    for x in (-0.47, 0.11):
        box((0.018, 0.22, 0.103), (x, 0.16, 0.799), body, 0.002)
    screen = black()
    box((0.56, 0.022, 0.33), (-0.18, 0.18, 1.13), screen, 0.006)
    box((0.535, 0.002, 0.3), (-0.18, 0.168, 1.133), material("screen", "#27455a", 0.18), 0)
    box((0.05, 0.03, 0.14), (-0.18, 0.2, 0.94), screen, 0.004)
    box((0.2, 0.15, 0.008), (-0.18, 0.18, 0.873), screen, 0.003)
    box((0.42, 0.13, 0.014), (-0.18, -0.12, 0.755), material("keys", "#dcdcdc", 0.5), 0.004)
    cushion((0.06, 0.1, 0.03), (0.13, -0.12, 0.762), white())


def guest_chair(code="#c98f2e"):
    fabric, wood = cloth(code), upright(oak())
    for x, y, tx, ty in ((-0.24, -0.23, -0.19, -0.17), (0.24, -0.23, 0.19, -0.17), (-0.23, 0.25, -0.18, 0.17), (0.23, 0.25, 0.18, 0.17)):
        low, high = Vector((x, y, 0)), Vector((tx, ty, 0.42))
        way = high - low
        cylinder(0.012, way.length, (low + high) / 2, wood, way.to_track_quat("Z", "Y").to_euler(), top=0.02)
    box((0.38, 0.36, 0.022), (0, 0, 0.415), oak(), 0.006)

    def shell(p):
        return Vector((p.x, p.y - 1.05 * p.x * p.x, p.z + 0.25 * p.x * p.x))

    cushion((0.52, 0.5, 0.1), (0, -0.01, 0.47), fabric, puff=0.18, edge=4)
    cushion((0.55, 0.08, 0.42), (0, 0.27, 0.68), fabric, (math.radians(-13), 0, 0), 0.0, 4, shell)


def conference():
    wood = walnut()
    slab(oval(1.75, 0.62, 3.2), 0.045, 0.715, wood, 0.008)
    slab(oval(1.6, 0.5, 3.2), 0.02, 0.695, material("graphite", "#2c2b2d", 0.45), 0.002)
    for x in (-0.95, 0.95):
        box((0.09, 0.62, 0.68), (x, 0, 0.36), upright(walnut()), 0.006)
        box((0.32, 0.72, 0.03), (x, 0, 0.015), black(), 0.006)
    box((1.8, 0.03, 0.24), (0, 0, 0.5), wood, 0.003)
    box((0.42, 0.14, 0.006), (0, 0, 0.764), black(), 0.002)
    for i, x in enumerate((-1.02, 0, 1.02)):
        with Group((x, -0.84, 0), 180):
            guest_chair("#2a2b2f")
        with Group((x, 0.84, 0), 0):
            guest_chair("#2a2b2f")
        if i != 1:
            box((0.21, 0.297, 0.006), (x, -0.33, 0.764), white(), 0.001, (0, 0, 0.1 * (i - 1)))
    with Group((-0.4, 0, 0.76)):
        plant((0, 0, 0), 0.6)


def archive_shelf():
    wood, frame = oak(), black()
    w, d = 1.1, 0.36
    for x in (-w / 2, w / 2):
        for y in (-d / 2, d / 2):
            box((0.025, 0.025, 1.92), (x, y, 0.96), frame, 0.002)
        for z in (0.02, 1.9):
            box((0.02, d, 0.02), (x, 0, z), frame, 0.002)
    levels = (0.12, 0.54, 0.96, 1.38, 1.8)
    for z in levels:
        box((w - 0.03, d + 0.01, 0.026), (0, 0, z), wood, 0.002)
    tube([(-w / 2, d / 2, 0.14), (w / 2, d / 2, 1.88)], 0.006, frame)
    tube([(w / 2, d / 2, 0.14), (-w / 2, d / 2, 1.88)], 0.006, frame)
    binders(-0.52, 0, 0.134, 13, ["#2b2c30"] * 6 + ["#e9e6e1"] * 4 + ["#8b8d92"] * 3)
    binders(-0.52, 0, 0.554, 8, ["#b51220"] * 4 + ["#2b2c30"] * 4)
    box((0.3, 0.27, 0.2), (0.33, 0, 0.655), material("carton", "#c08a5a", 0.8), 0.006)
    binders(-0.1, 0, 0.974, 7, ["#4a4c52"] * 4 + ["#e9e6e1"] * 3)
    box((0.32, 0.27, 0.22), (-0.32, 0, 1.085), material("carton3", "#d9cbb2", 0.8), 0.006)
    binders(-0.52, 0, 1.394, 9, ["#8b8d92"] * 4 + ["#2b2c30"] * 5)
    plant((0.38, 0, 1.394), 0.7)


def reception():
    wood, top = upright(walnut()), white()
    slab_outline = [(-1.3, -0.3), (1.3, -0.3), (1.3, 0.3), (-1.3, 0.3)]
    box((2.5, 0.5, 0.96), (0, 0.02, 0.56), material("core", "#1c1c1e", 0.5), 0.004)
    count = 62
    for i in range(count):
        x = -1.25 + 2.5 * (i + 0.5) / count
        box((0.026, 0.03, 0.96), (x, -0.245, 0.56), wood, 0.005)
    for side in (-1, 1):
        for j in range(12):
            box((0.03, 0.026, 0.96), (side * 1.265, -0.22 + 0.04 * j, 0.56), wood, 0.005)
    slab(slab_outline, 0.045, 1.06, top, 0.006)
    box((2.44, 0.46, 0.07), (0, 0.02, 0.04), black(), 0.002)
    glow = material("glow", "#ffd9a0", 0.5)
    shader = next(n for n in glow.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    shader.inputs["Emission Color"].default_value = rgb("#ffc98a")
    shader.inputs["Emission Strength"].default_value = 5
    box((2.5, 0.012, 0.014), (0, -0.268, 1.046), glow, 0)
    laptop((0.55, 0.02, 1.105), 180)
    plant((-0.98, 0, 1.105), 0.95)
    cylinder(0.04, 0.035, (0.05, -0.1, 1.122), brass(), top=0.012)


def seat_block(width, seats, code, depth=0.92, pillows=()):
    fabric, wood = cloth(code), upright(walnut())
    arm = 0.17
    inside = width - 2 * arm
    for x in (-width / 2 + 0.12, width / 2 - 0.12):
        for y in (-depth / 2 + 0.12, depth / 2 - 0.12):
            cylinder(0.014, 0.15, (x, y, 0.075), wood, top=0.024)
    cushion((width - 0.04, depth - 0.04, 0.2), (0, 0, 0.235), fabric, puff=0, edge=9)
    each = inside / seats
    for i in range(seats):
        x = -inside / 2 + each * (i + 0.5)
        cushion((each - 0.006, 0.68, 0.17), (x, -0.105, 0.4), fabric, puff=0.2, edge=6)
        cushion((each - 0.012, 0.2, 0.44), (x, 0.235, 0.62), fabric, (math.radians(-10), 0, 0), 0.08, 7)
    cushion((width - 0.02, 0.19, 0.62), (0, depth / 2 - 0.1, 0.5), fabric, (math.radians(-4), 0, 0), 0, 11)
    for side in (-1, 1):
        cushion((arm, depth - 0.02, 0.46), (side * (width / 2 - arm / 2), 0, 0.4), fabric, puff=0, edge=7)
    for x, color, turn in pillows:
        cushion((0.44, 0.44, 0.13), (x, 0.045, 0.67), cloth(color), (math.radians(68), math.radians(turn), 0), 0.7, 6.5)


def sofa(code="#4f6f5c"):
    seat_block(2.25, 3, code, pillows=((-0.72, "#d9a441", 7), (0.7, "#efe4d0", -8)))


def armchair(code="#b4532f"):
    seat_block(0.95, 1, code, 0.86)


def coffee_table(light=False):
    wood = oak() if light else walnut()
    slab(oval(0.45, 0.45), 0.03, 0.39, wood, 0.01)
    slab(oval(0.31, 0.31), 0.022, 0.15, wood, 0.006)
    for i in range(3):
        turn = math.radians(90 + 120 * i)
        c, s = math.cos(turn), math.sin(turn)
        low, high = Vector((0.36 * c, 0.36 * s, 0)), Vector((0.29 * c, 0.29 * s, 0.39))
        way = high - low
        cylinder(0.014, way.length, (low + high) / 2, upright(wood), way.to_track_quat("Z", "Y").to_euler(), top=0.021)
    box((0.27, 0.2, 0.025), (-0.12, 0.06, 0.433), material("mag1", "#b51220", 0.6), 0.003, (0, 0, 0.35))
    box((0.23, 0.17, 0.02), (-0.12, 0.06, 0.456), material("mag2", "#e7dcc8", 0.6), 0.003, (0, 0, 0.2))
    ball(0.075, (0.17, 0.05, 0.49), material("vase2", "#3a3b40", 0.3), (1, 1, 1.05))
    cylinder(0.026, 0.09, (0.17, 0.05, 0.585), material("vase2", "#3a3b40", 0.3), top=0.03)
    for i in range(5):
        a = i * 1.3
        tip = (0.17 + 0.11 * math.cos(a), 0.05 + 0.11 * math.sin(a), 0.84 + 0.03 * (i % 3))
        tube([(0.17, 0.05, 0.58), (0.17 + 0.03 * math.cos(a), 0.05 + 0.03 * math.sin(a), 0.72), tip], 0.0022, material("twig", "#7c5a35", 0.8), True)
        ball(0.017, tip, material("bud", "#d9a441", 0.8), (1, 1, 1.5))


def bookcase():
    wood, side = oak(), upright(oak())
    w, d, h = 1.2, 0.34, 1.9
    for x in (-w / 2, w / 2):
        box((0.028, d, h), (x, 0, h / 2 + 0.06), side, 0.003)
    box((w, 0.012, h - 0.04), (0, d / 2 - 0.01, h / 2 + 0.06), material("backing", "#5d4636", 0.7), 0)
    rows = (0.075, 0.46, 0.82, 1.18, 1.54, 1.945)
    for z in rows:
        box((w - 0.03, d - 0.02, 0.028), (0, -0.002, z), wood, 0.002)
    for x, i in ((0.12, 1), (-0.2, 2), (0.2, 3)):
        box((0.024, d - 0.03, rows[i + 1] - rows[i] - 0.028), (x, 0, (rows[i] + rows[i + 1]) / 2), side, 0.002)
    for x in (-w / 4, w / 4):
        box((w / 2 - 0.02, 0.02, 0.35), (x, -d / 2 + 0.004, 0.268), wood, 0.002)
        ball(0.012, (x + (0.24 if x < 0 else -0.24), -d / 2 - 0.018, 0.3), brass())
    for sx in (-1, 1):
        for sy in (-1, 1):
            cylinder(0.016, 0.07, (sx * (w / 2 - 0.05), sy * 0.12, 0.035), black(), top=0.02)
    books(-0.57, -0.01, 0.475, 0.52)
    plant((0.36, 0, 0.475), 0.62)
    ball(0.085, (-0.4, 0, 0.92), material("vase3", "#c9c4bb", 0.4))
    books(-0.16, -0.01, 0.835, 0.6, 0.26)
    books(-0.57, -0.01, 1.195, 0.55, 0.26)
    cylinder(0.05, 0.2, (0.4, 0, 1.295), material("vase4", "#2b2c30", 0.35), top=0.035, bevel=0.01)
    books(0.02, -0.01, 1.555, 0.5, 0.27)
    box((0.26, 0.018, 0.3), (-0.32, 0.06, 1.71), black(), 0.002, (math.radians(-8), 0, 0))
    box((0.21, 0.002, 0.25), (-0.32, 0.048, 1.71), material("art", "#d8d3ca", 0.8), 0, (math.radians(-8), 0, 0))


def bed(code="#7b8f9c"):
    fabric, linen = cloth(code), cloth("#f1ece2")
    box((1.72, 2.08, 0.22), (0, 0, 0.23), fabric, 0.03)
    for x in (-0.75, 0.75):
        for y in (-0.92, 0.92):
            cylinder(0.02, 0.13, (x, y, 0.065), upright(walnut()), top=0.028)
    for i in range(4):
        cushion((0.44, 0.13, 0.78), (-0.66 + 0.44 * i, 1.08, 0.72), fabric, puff=0, edge=5)
    cushion((1.62, 2.0, 0.26), (0, -0.02, 0.44), linen, puff=0.05, edge=9)

    def drape(p):
        fold = 0.012 * math.sin(p.x * 13 + p.y * 3) * math.sin(p.y * 5 + 1)
        over = max(0, abs(p.x) - 0.78)
        return Vector((p.x, p.y, p.z + fold - 5.5 * over * over * 3))

    cushion((1.78, 1.36, 0.13), (0, -0.36, 0.585), cloth("#e9dfcd"), puff=0.15, edge=7, bend=drape)
    cushion((1.8, 0.5, 0.075), (0, -0.72, 0.655), cloth("#b4532f"), puff=0.05, edge=7, bend=drape)
    for x in (-0.4, 0.4):
        cushion((0.7, 0.46, 0.13), (x, 0.7, 0.66), linen, (math.radians(24), 0, 0), 0.7, 6)
    cushion((0.44, 0.42, 0.12), (0, 0.45, 0.7), cloth("#d9a441"), (math.radians(38), 0, 0), 0.7, 6)


def light(kind, loc, power, color="#ffffff", size=1.0, target=None):
    data = bpy.data.lights.new("light", kind)
    data.energy, data.color = power, rgb(color)[:3]
    if kind == "AREA":
        data.shape, data.size = "DISK", size
    elif kind == "SUN":
        data.angle = size
    else:
        data.shadow_soft_size = size
    item = bpy.data.objects.new("light", data)
    bpy.context.collection.objects.link(item)
    item.location = loc
    if target is not None:
        item.rotation_euler = (Vector(target) - Vector(loc)).to_track_quat("-Z", "Y").to_euler()


def backdrop(code):
    mat = material("backdrop", code, 0.9)
    profile = [(-14, 0), (2.2, 0)]
    profile += [(2.2 + 1.6 * math.sin(t), 1.6 - 1.6 * math.cos(t)) for t in [math.pi / 2 * i / 24 for i in range(1, 25)]]
    profile.append((3.8, 12))
    verts = [(x, y, z) for x in (-18, 18) for y, z in profile]
    n = len(profile)
    mesh = bpy.data.meshes.new("backdrop")
    mesh.from_pydata(verts, [], [(i, i + 1, n + i + 1, n + i) for i in range(n - 1)])
    add(mesh, "backdrop", mat)


def world(color, strength):
    space = bpy.data.worlds.new("world")
    bpy.context.scene.world = space
    space.use_nodes = True
    back = next(n for n in space.node_tree.nodes if n.type == "BACKGROUND")
    back.inputs["Color"].default_value = rgb(color)
    back.inputs["Strength"].default_value = strength


def engine(width, height, samples):
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.render.resolution_x, scene.render.resolution_y = width, height
    scene.cycles.samples = samples
    scene.cycles.use_denoising = True
    scene.cycles.max_bounces = 7
    scene.view_settings.view_transform = "Khronos PBR Neutral"
    scene.render.image_settings.file_format = "PNG"
    prefs = bpy.context.preferences.addons["cycles"].preferences
    for kind in ("CUDA",):
        try:
            prefs.compute_device_type = kind
            prefs.get_devices()
        except TypeError:
            continue
        if any(d.type == kind for d in prefs.devices):
            for device in prefs.devices:
                device.use = device.type == kind
            scene.cycles.device = "GPU"
            break


def camera(spot, target, lens):
    data = bpy.data.cameras.new("camera")
    data.lens = lens
    item = bpy.data.objects.new("camera", data)
    bpy.context.collection.objects.link(item)
    item.location = spot
    item.rotation_euler = (Vector(target) - Vector(spot)).to_track_quat("-Z", "Y").to_euler()
    bpy.context.scene.camera = item
    return item


def frame(turn, tilt, lens, fill):
    """Kamerani mebel kadrga `fill` ulushda sig'adigan masofaga qo'yadi."""
    bpy.context.view_layer.update()
    corners = [
        item.matrix_world @ Vector(corner)
        for item in bpy.data.objects
        if item.type in ("MESH", "CURVE") and item.name.split(".")[0] != "backdrop"
        for corner in item.bound_box
    ]
    low = Vector(map(min, zip(*corners, strict=True)))
    high = Vector(map(max, zip(*corners, strict=True)))
    middle = (low + high) / 2
    a, b = math.radians(turn), math.radians(tilt)
    way = Vector((math.sin(a) * math.cos(b), -math.cos(a) * math.cos(b), math.sin(b)))
    item = camera(middle + way * 5, middle, lens)
    near, far = 0.8, 30.0
    for _ in range(30):
        distance = (near + far) / 2
        for _ in range(3):
            item.location = middle + way * distance
            bpy.context.view_layer.update()
            seen = [world_to_camera_view(bpy.context.scene, item, corner) for corner in corners]
            xs, ys = [p.x for p in seen], [p.y for p in seen]
            item.data.shift_x += (max(xs) + min(xs)) / 2 - 0.5
            item.data.shift_y += ((max(ys) + min(ys)) / 2 - 0.5) * 0.75
        if max(max(xs) - min(xs), max(ys) - min(ys)) > fill:
            near = distance
        else:
            far = distance


def studio(build, turn=28, tilt=16, lens=62, fill=0.76):
    build()
    backdrop("#dddcda")
    world("#ffffff", 0.35)
    light("AREA", (-3.4, -3.2, 4.2), 330, "#fff3e2", 2.4, (0, 0, 0.5))
    light("AREA", (4.2, -2.4, 2.4), 80, "#e8f0ff", 3.0, (0, 0, 0.5))
    light("AREA", (1.5, 2.0, 4.4), 110, "#ffffff", 1.6, (0, 0, 0.6))
    frame(turn, tilt, lens, fill)


def glowing(name, code, strength):
    mat = material(name, code, 0.5)
    shader = next(n for n in mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    shader.inputs["Emission Color"].default_value = rgb(code)
    shader.inputs["Emission Strength"].default_value = strength
    return mat


def facade(night):
    """Uzoqdagi binolar: g'isht naqshi derazalar qatoriga aylanadi."""
    mat = material("facade", "#20242e" if night else "#c3cad2", 0.8)
    nodes, links = mat.node_tree.nodes, mat.node_tree.links
    shader = next(n for n in nodes if n.type == "BSDF_PRINCIPLED")
    where, wall, turn = nodes.new("ShaderNodeTexCoord"), nodes.new("ShaderNodeTexBrick"), nodes.new("ShaderNodeMapping")
    turn.inputs["Rotation"].default_value = (math.pi / 2, 0, 0)
    links.new(where.outputs["Object"], turn.inputs["Vector"])
    links.new(turn.outputs["Vector"], wall.inputs["Vector"])
    wall.offset = 0
    for key, value in (("Scale", 1.5), ("Mortar Size", 0.014), ("Brick Width", 0.5), ("Row Height", 0.3), ("Bias", -0.72 if night else 0)):
        wall.inputs[key].default_value = value
    wall.inputs["Color1"].default_value = rgb("#0d1017" if night else "#aeb9c5")
    wall.inputs["Color2"].default_value = rgb("#ffcf94" if night else "#d3dae1")
    wall.inputs["Mortar"].default_value = rgb("#1a1f2a" if night else "#dde1e5")
    links.new(wall.outputs["Color"], shader.inputs["Base Color"])
    links.new(wall.outputs["Color"], shader.inputs["Emission Color"])
    shader.inputs["Emission Strength"].default_value = 0.4 if night else 0.75
    return mat


def sign(place, mat):
    """Devordagi EVEREST MEBEL yozuvi."""
    x, y, z = place
    for points in (
        [(-0.42, 0.2), (-0.16, 0.5), (-0.04, 0.37), (0.1, 0.56), (0.42, 0.2)],
        [(-0.2, 0.2), (-0.03, 0.37), (0.06, 0.28), (0.12, 0.35), (0.22, 0.2)],
    ):
        tube([(x + a, y, z + b) for a, b in points], 0.016, mat)
    for text, size, low in (("EVEREST", 0.24, -0.08), ("MEBEL", 0.135, -0.27)):
        curve = bpy.data.curves.new("sign", "FONT")
        curve.body, curve.size, curve.extrude, curve.bevel_depth = text, size, 0.012, 0.002
        curve.align_x = "CENTER"
        curve.space_character = 1.05 if size > 0.2 else 1.35
        curve.offset = 0.004
        item = bpy.data.objects.new("sign", curve)
        bpy.context.collection.objects.link(item)
        item.location, item.rotation_euler = (x, y, z + low), (math.pi / 2, 0, 0)
        curve.materials.append(mat)


def curtain(left, right, y, mat):
    count = 160
    verts = []
    for i in range(count + 1):
        t = i / count
        wave = 0.05 * math.sin(t * (right - left) * 52) + 0.018 * math.sin(t * 31)
        x = left + (right - left) * t
        verts += [(x, y + wave, 0.01), (x, y + wave, 3.2)]
    mesh = bpy.data.meshes.new("curtain")
    mesh.from_pydata(verts, [], [(2 * i, 2 * i + 2, 2 * i + 3, 2 * i + 1) for i in range(count)])
    add(mesh, "curtain", mat)


def cabinet_room(night):
    """Bosh sahifa surati: rahbar xonasi. Chap tomoni sokin, u yerda matn turadi."""
    back = 2.3
    wall = material("wall", "#2b2a2c" if night else "#e9e4dd", 0.8)
    slat = material("slat", "#4a3527" if night else "#a27b59", 0.5, kind="wood", dark="#2b1d15" if night else "#7f5b3e")
    # pol va shift
    box((16, 12, 0.02), (0, -2, -0.01), material("floor", "#3a3836" if night else "#cfc9c1", 0.28 if night else 0.35), 0)
    box((16, 12, 0.1), (0, -2, 3.15), material("ceiling", "#242427" if night else "#f3f0ec", 0.9), 0)
    # devor: tik reykalar, o'rtasida yoritilgan javon
    box((5.4, 0.1, 3.2), (3.35, back + 0.3, 1.6), wall, 0)
    for i in range(88):
        x = 0.66 + i * 0.06
        if not (0.72 < x < 2.14):
            box((0.034, 0.05, 3.1), (x, back + 0.21, 1.55), upright(slat), 0.003)
    shelf = upright(slat)
    box((1.46, 0.03, 3.1), (1.43, back + 0.23, 1.55), material("niche", "#1f1d1d" if night else "#cdb79e", 0.7), 0)
    led = glowing("led", "#ffc98a", 14 if night else 7)
    for x in (0.71, 2.15):
        box((0.03, 0.4, 3.1), (x, back + 0.04, 1.55), shelf, 0.003)
    for i, z in enumerate((0.72, 1.18, 1.64, 2.1, 2.56)):
        box((1.42, 0.38, 0.03), (1.43, back + 0.04, z), slat, 0.003)
        if i:
            box((1.36, 0.012, 0.01), (1.43, back + 0.17, z - 0.021), led, 0)
    box((1.42, 0.36, 0.68), (1.43, back + 0.04, 0.36), material("base", "#26262a" if night else "#8d6a4c", 0.5), 0.004)
    books(0.78, back + 0.02, 1.195, 0.42, 0.26)
    books(1.62, back + 0.02, 1.655, 0.4, 0.26)
    ball(0.08, (1.0, back, 1.735), material("vaseA", "#d8d3ca" if night else "#3a3b40", 0.4))
    cylinder(0.06, 0.2, (1.95, back, 2.215), material("vaseB", "#b51220", 0.35), top=0.035)
    books(0.8, back + 0.02, 2.115, 0.36, 0.25)
    plant((1.9, back, 0.735), 0.75)
    sign((3.32, back + 0.16, 2.05), material("letters", "#d9a77c" if night else "#f4eee6", 0.3, 0.9 if night else 0.0))
    # deraza
    bar = material("bar", "#17171a" if night else "#55565b", 0.4, 0.6)
    for i in range(8):
        box((0.055, 0.09, 3.2), (0.42 - i * 0.86, back + 0.3, 1.6), bar, 0.003)
    for z in (0.06, 3.08):
        box((7, 0.1, 0.07), (-3, back + 0.3, z), bar, 0.003)
    curtain(0.1, 0.62, back + 0.1, material("drape", "#4b4744" if night else "#b7aea4", 0.9))
    tower = facade(night)
    for i in range(46):
        far = random.uniform(45, 120)
        x = random.uniform(-0.75, 0.12) * far
        box((random.uniform(5, 10), 6, 200), (x, far, random.uniform(-0.05, 0.17) * far - 100 + 2), tower, 0)
    sky = glowing("sky", "#2a3040" if night else "#eaf0f6", 0.8 if night else 1.25)
    box((400, 0.1, 240), (0, 140, 40), sky, 0)
    # mebel
    slab([(-0.45, -1.35), (3.5, -1.35), (3.5, 1.25), (-0.45, 1.25)], 0.012, 0, cloth("#55534f" if night else "#dcd7cf"), 0.004)
    with Group((1.35, -0.1, 0.012), 180):
        manager_desk()
        desk_things()
    with Group((1.35, 0.85, 0.012), -8):
        executive_chair()
    with Group((2.45, -1.2, 0.012), 152):
        visitor_chair()
    with Group((3.95, 1.35, 0)):
        plant((0, 0, 0), 2.9)
    with Group((-0.25, 1.5, 0)):
        plant((0, 0, 0), 2.5)
    ring = glowing("ring", "#fff0dc", 9 if night else 3)
    tube([(1.5 + 0.72 * math.cos(t * math.pi / 32), 0.3 + 0.72 * math.sin(t * math.pi / 32), 2.62) for t in range(64)], 0.022, ring, closed=True)
    for a in (0.5, 2.6, 4.7):
        tube([(1.5 + 0.72 * math.cos(a), 0.3 + 0.72 * math.sin(a), 2.62), (1.5, 0.3, 3.1)], 0.002, black())
    if night:
        world("#4a5878", 0.3)
        light("AREA", (1.4, -0.4, 3.0), 130, "#ffe0bb", 1.6, (1.4, 0, 0))
        light("AREA", (-2.4, -4.6, 2.9), 300, "#e9edff", 2.6, (1.6, 0, 0.5))
        light("AREA", (4.6, -3.0, 2.6), 130, "#ffd9b0", 1.8, (2.4, 0, 0.6))
        light("SPOT", (3.32, 1.2, 3.0), 90, "#ffd3a1", 0.2, (3.32, back + 0.16, 2.0))
    else:
        world("#f4f7fb", 0.55)
        light("SUN", (-7, 6, 7), 3.0, "#fff0dc", 0.04, (0.6, 0.0, 0.2))
        light("AREA", (-2.4, -4.6, 3.0), 330, "#fffaf2", 3.2, (1.6, 0.3, 0.6))
        light("AREA", (4.2, -3.4, 2.8), 170, "#ffffff", 2.2, (2.2, 0.4, 0.8))
    camera((0.1, -6.4, 1.42), (0.1, 1, 1.2), 35)


SHOTS = {
    # nom: (quruvchi, kamera burilishi, balandligi)
    "manager-desk": (lambda: (manager_desk(), desk_things()), 30, 20),
    "manager-desk-2": (manager_desk_front, -28, 14),
    "kreslo-comfort": (executive_chair, 34, 9),
    "kreslo-comfort-2": (lambda: executive_chair("#6d1f2e"), -38, 9),
    "hujjat-shkafi": (cabinet, 28, 6),
    "hujjat-shkafi-2": (cabinet, -30, 8),
    "linea": (linea_desk, 28, 15),
    "linea-2": (lambda: linea_desk(white()), -30, 15),
    "kompakt": (compact_desk, 30, 14),
    "kompakt-2": (compact_desk, -32, 14),
    "nodir": (guest_chair, 34, 11),
    "nodir-2": (lambda: guest_chair("#9c3346"), -36, 11),
    "kengash": (conference, 32, 22),
    "arxiv": (archive_shelf, 30, 7),
    "viza": (reception, 24, 11),
    "viza-2": (reception, -28, 9),
    "osiyo-divan": (sofa, 24, 13),
    "osiyo-divan-2": (lambda: sofa("#a5343f"), -26, 13),
    "osiyo-kreslo": (armchair, 34, 13),
    "osiyo-kreslo-2": (lambda: armchair("#2f6b6b"), -36, 13),
    "doira": (coffee_table, 20, 19),
    "doira-2": (lambda: coffee_table(True), -24, 19),
    "sahifa": (bookcase, 27, 7),
    "orom": (bed, 36, 19),
    "orom-2": (lambda: bed("#7a2438"), -36, 17),
}


def main():
    out = Path(sys.argv[1]).resolve()
    out.mkdir(parents=True, exist_ok=True)
    draft = "--draft" in sys.argv
    wanted = [a for a in sys.argv[2:] if not a.startswith("--")] or [*SHOTS, "kunduz", "oqshom"]
    for name in wanted:
        reset()
        if name in ("kunduz", "oqshom"):
            engine(*((960, 480, 40) if draft else (2400, 1200, 128)))
            cabinet_room(name == "oqshom")
        else:
            build, turn, tilt = SHOTS[name]
            engine(*((480, 360, 16) if draft else (960, 720, 40)))
            studio(build, turn, tilt)
        bpy.context.scene.render.filepath = str(out / f"{name}.png")
        bpy.ops.render.render(write_still=True)
        print("TAYYOR", name, flush=True)


main()
