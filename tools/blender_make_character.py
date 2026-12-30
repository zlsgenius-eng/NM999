#!/usr/bin/env python3
"""用本机 Blender 生成 3D 动作镜像所需的卡通人物。

运行（项目根目录）：
  /Applications/Blender.app/Contents/MacOS/Blender --background --python tools/blender_make_character.py

只生成其中一款：
  ... --python tools/blender_make_character.py -- --only mint

生成角色：
  boy    蓝上衣深色长裤的卡通男孩
  girl   粉上衣紫色裙子的卡通女孩
  mint   薄荷卡通小人
  cat    橘猫卡通人物
  robot  机器人
  align  经典方块人物

所有角色共用同一套 20 根骨骼。页面按骨骼名称驱动，请勿改名：
  hips spine neck head
  shoulder_l elbow_l wrist_l hand_l   shoulder_r elbow_r wrist_r hand_r
  hip_l knee_l ankle_l foot_l         hip_r knee_r ankle_r foot_r

头部另带 6 个通用表情形态键（Shape Keys）：
  eyeBlinkLeft eyeBlinkRight jawOpen mouthSmileLeft mouthSmileRight browInnerUp
"""
import math
import sys
from pathlib import Path

import bpy
from mathutils import Matrix, Vector

PROJECT_ROOT = Path(__file__).resolve().parents[1]
MODEL_DIR = PROJECT_ROOT / "web" / "vendor" / "models"
BLEND_DIR = PROJECT_ROOT / "docs" / "3D动作镜像" / "characters"

ARMATURE = [
    ("hips", None, (0, -0.24, 0), (0, 0.72, 0)),
    ("spine", "hips", (0, 0.72, 0), (0, 1.36, 0)),
    ("neck", "spine", (0, 1.36, 0), (0, 1.55, 0)),
    ("head", "neck", (0, 1.55, 0), (0, 1.75, 0)),
    ("shoulder_l", "spine", (-0.35, 0.72, 0), (-0.38, 0.32, 0)),
    ("elbow_l", "shoulder_l", (-0.38, 0.32, 0), (-0.38, -0.08, 0)),
    ("wrist_l", "elbow_l", (-0.38, -0.08, 0), (-0.38, -0.2, 0)),
    ("hand_l", "wrist_l", (-0.38, -0.2, 0), (-0.4, -0.3, 0)),
    ("shoulder_r", "spine", (0.35, 0.72, 0), (0.38, 0.32, 0)),
    ("elbow_r", "shoulder_r", (0.38, 0.32, 0), (0.38, -0.08, 0)),
    ("wrist_r", "elbow_r", (0.38, -0.08, 0), (0.38, -0.2, 0)),
    ("hand_r", "wrist_r", (0.38, -0.2, 0), (0.4, -0.3, 0)),
    ("hip_l", "hips", (-0.15, -0.24, 0), (-0.18, -0.88, 0)),
    ("knee_l", "hip_l", (-0.18, -0.88, 0), (-0.18, -1.6, 0)),
    ("ankle_l", "knee_l", (-0.18, -1.6, 0), (-0.18, -1.88, 0)),
    ("foot_l", "ankle_l", (-0.18, -1.88, 0), (-0.18, -1.9, 0.14)),
    ("hip_r", "hips", (0.15, -0.24, 0), (0.18, -0.88, 0)),
    ("knee_r", "hip_r", (0.18, -0.88, 0), (0.18, -1.6, 0)),
    ("ankle_r", "knee_r", (0.18, -1.6, 0), (0.18, -1.88, 0)),
    ("foot_r", "ankle_r", (0.18, -1.88, 0), (0.18, -1.9, 0.14)),
]

STYLES = {
    "boy": {
        "label": "彩色运动装男孩", "body": "#2F80ED", "belly": "#A9E7FF",
        "accent": "#3B2A22", "joint": "#79B8FF", "skin": "#F0C39E",
        "hair": True, "hair_color": "#3B2A22", "iris_color": "#1F9D72",
        "pants": "#243B6B", "shoe": "#FFB703", "sole": "#F8F7F2",
        "square": False, "robot": False, "cat": False,
        "human": True, "outfit": "boy", "bare_arms": True,
        "hairstyle": "short", "head_scale": 0.82,
        "torso_width": 0.230, "pelvis_width": 0.190, "limb_scale": 0.90,
    },
    "girl": {
        "label": "彩色卡通女孩", "body": "#FF6F91", "belly": "#FFD6E4",
        "accent": "#4A2C2A", "joint": "#FFA6BC", "skin": "#F6D0B4",
        "hair": True, "hair_color": "#6A3D2B", "iris_color": "#2C9BB3",
        "skirt": "#7B61FF", "shoe": "#FFD166", "sole": "#FFF8F0",
        "cheek": "#FF9AA8", "hair_tie": "#FFD166",
        "square": False, "robot": False, "cat": False,
        "human": True, "outfit": "girl", "bare_arms": True,
        "hairstyle": "long", "lashes": True, "head_scale": 0.82,
        "torso_width": 0.215, "pelvis_width": 0.205, "limb_scale": 0.88,
        "skirt_bottom": 0.292,
    },
    "mint": {
        "label": "薄荷卡通小人", "body": "#65C9A8", "belly": "#D8F4E7",
        "accent": "#173F35", "joint": "#8FE0C2", "skin": "#F2D2B5",
        "hair_color": "#173F35",
        "square": False, "robot": False, "cat": False, "hair": True,
    },
    "cat": {
        "label": "橘猫卡通人物", "body": "#F2A65A", "belly": "#FFF0D2",
        "accent": "#5B3424", "joint": "#FFC987", "skin": "#FFF0D2",
        "square": False, "robot": False, "cat": True, "hair": False,
    },
    "robot": {
        "label": "机器人", "body": "#8CA6B8", "belly": "#DCEAF0",
        "accent": "#17313D", "joint": "#527184", "skin": "#C8D9E2",
        "glow": "#73F2D0", "square": True, "robot": True, "cat": False, "hair": False,
    },
    "align": {
        "label": "经典方块人物", "body": "#8CDFBE", "belly": "#BFF0DB",
        "accent": "#19483D", "joint": "#65C9A8", "skin": "#F0D9B8",
        "hair_color": "#19483D",
        "square": True, "robot": False, "cat": False, "hair": False,
    },
}


def to_blender(point):
    """页面建模坐标 (左右 X, 上下 Y, 前后 Z) -> Blender (X, -前后, 上下 Z)。"""
    return (point[0], -point[2], point[1])


def scale_to_blender(scale):
    return (scale[0], scale[2], scale[1])


def srgb_to_linear(value):
    value = value / 255.0
    return value / 12.92 if value <= 0.04045 else ((value + 0.055) / 1.055) ** 2.4


def rgba(hex_color):
    hex_color = hex_color.lstrip("#")
    return tuple(srgb_to_linear(int(hex_color[i:i + 2], 16)) for i in (0, 2, 4)) + (1.0,)


def reset_scene():
    if bpy.context.object and bpy.context.object.mode != "OBJECT":
        bpy.ops.object.mode_set(mode="OBJECT")
    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.object.delete(use_global=False)
    for collection in (
        bpy.data.meshes, bpy.data.armatures, bpy.data.curves,
        bpy.data.materials, bpy.data.actions, bpy.data.cameras, bpy.data.lights,
    ):
        for block in list(collection):
            if block.users == 0:
                collection.remove(block)


def select_only(obj):
    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj


def create_armature():
    arm_data = bpy.data.armatures.new("MirrorRig")
    arm_obj = bpy.data.objects.new("MirrorRig", arm_data)
    bpy.context.collection.objects.link(arm_obj)
    select_only(arm_obj)
    bpy.ops.object.mode_set(mode="EDIT")
    edit_bones = {}
    for name, parent, head, tail in ARMATURE:
        bone = arm_data.edit_bones.new(name)
        bone.head = to_blender(head)
        bone.tail = to_blender(tail)
        bone.roll = 0.0
        edit_bones[name] = bone
    for name, parent, _head, _tail in ARMATURE:
        if parent:
            edit_bones[name].parent = edit_bones[parent]
    bpy.ops.object.mode_set(mode="OBJECT")
    return arm_obj


class CharacterBuilder:
    def __init__(self, style_key):
        self.key = style_key
        self.style = STYLES[style_key]
        self.parts = []
        self.materials = {}

    def material(self, role):
        if role in self.materials:
            return self.materials[role]
        color = self.style.get(f"{role}_color", self.style.get(role, self.style["body"]))
        mat = bpy.data.materials.new(f"{self.key}_{role}")
        mat.use_nodes = True
        bsdf = mat.node_tree.nodes.get("Principled BSDF")
        metallic = 0.55 if self.style["robot"] and role in ("body", "joint") else 0.05
        roughness = 0.36 if self.style["robot"] else 0.72
        if bsdf:
            bsdf.inputs["Base Color"].default_value = rgba(color)
            bsdf.inputs["Roughness"].default_value = roughness
            bsdf.inputs["Metallic"].default_value = metallic
            if role == "glow":
                if "Emission Color" in bsdf.inputs:
                    bsdf.inputs["Emission Color"].default_value = rgba(color)
                elif "Emission" in bsdf.inputs:
                    bsdf.inputs["Emission"].default_value = rgba(color)
                if "Emission Strength" in bsdf.inputs:
                    bsdf.inputs["Emission Strength"].default_value = 2.4
        self.materials[role] = mat
        return mat

    def register(self, obj, bone, weights=None):
        if obj.type == "CURVE":
            select_only(obj)
            bpy.ops.object.convert(target="MESH")
            obj = bpy.context.object
        roles = weights or {bone: 1.0}
        if isinstance(roles, str):
            roles = {roles: 1.0}
        for name, weight in roles.items():
            group = obj.vertex_groups.get(name) or obj.vertex_groups.new(name=name)
            group.add(list(range(len(obj.data.vertices))), weight, "REPLACE")
        self.parts.append(obj)
        return obj

    def tag_expression(self, obj, shape_name, predicate=None):
        """把顶点加入与形态键同名的顶点组，合并网格后仍可按组找到它们。"""
        if obj.type != "MESH":
            return obj
        group = obj.vertex_groups.get(shape_name) or obj.vertex_groups.new(name=shape_name)
        indices = []
        for index, vertex in enumerate(obj.data.vertices):
            if predicate is None or predicate(vertex, obj):
                indices.append(index)
        if indices:
            group.add(indices, 1.0, "REPLACE")
        return obj

    def sphere(self, name, location, scale, bone, role="body", segments=24):
        bpy.ops.mesh.primitive_uv_sphere_add(
            segments=segments, ring_count=16, radius=1.0, location=to_blender(location),
        )
        obj = bpy.context.object
        obj.name = name
        obj.scale = scale_to_blender(scale)
        select_only(obj)
        bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
        obj.data.materials.append(self.material(role))
        return self.register(obj, bone)

    def box(self, name, location, dimensions, bone, role="body", bevel=0.06, rotation=None):
        bpy.ops.mesh.primitive_cube_add(size=1.0, location=to_blender(location))
        obj = bpy.context.object
        obj.name = name
        obj.scale = scale_to_blender(dimensions)
        if rotation is not None:
            obj.rotation_mode = "QUATERNION"
            obj.rotation_quaternion = rotation
        select_only(obj)
        bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
        if bevel > 0:
            modifier = obj.modifiers.new("SoftEdges", "BEVEL")
            modifier.width = min(bevel, min(dimensions) * 0.35)
            modifier.segments = 3
            bpy.ops.object.modifier_apply(modifier=modifier.name)
        obj.data.materials.append(self.material(role))
        return self.register(obj, bone)

    def ellipsoid_between(self, name, start, end, radius, bone, role="body"):
        start_v, end_v = Vector(to_blender(start)), Vector(to_blender(end))
        direction = end_v - start_v
        midpoint = (start_v + end_v) * 0.5
        rotation = direction.to_track_quat("Z", "Y")
        bpy.ops.mesh.primitive_uv_sphere_add(
            segments=20, ring_count=12, radius=1.0, location=midpoint,
        )
        obj = bpy.context.object
        obj.name = name
        obj.rotation_mode = "QUATERNION"
        obj.rotation_quaternion = rotation
        obj.scale = (radius, radius, max(direction.length * 0.52, radius))
        select_only(obj)
        bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
        obj.data.materials.append(self.material(role))
        return self.register(obj, bone)

    def cone_between(self, name, start, end, radius, bone, role="body"):
        start_v, end_v = Vector(to_blender(start)), Vector(to_blender(end))
        direction = end_v - start_v
        bpy.ops.mesh.primitive_cone_add(
            vertices=24, radius1=radius, radius2=0.0, depth=direction.length,
            location=(start_v + end_v) * 0.5,
        )
        obj = bpy.context.object
        obj.name = name
        obj.rotation_mode = "QUATERNION"
        obj.rotation_quaternion = direction.to_track_quat("Z", "Y")
        select_only(obj)
        bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
        obj.data.materials.append(self.material(role))
        return self.register(obj, bone)

    def tube(self, name, points, radius, bone, role="accent"):
        curve = bpy.data.curves.new(name, "CURVE")
        curve.dimensions = "3D"
        curve.resolution_u = 12
        curve.bevel_depth = radius
        curve.bevel_resolution = 3
        spline = curve.splines.new("BEZIER")
        spline.bezier_points.add(len(points) - 1)
        for point, coordinate in zip(spline.bezier_points, points):
            point.co = to_blender(coordinate)
            point.handle_left_type = "AUTO"
            point.handle_right_type = "AUTO"
        obj = bpy.data.objects.new(name, curve)
        bpy.context.collection.objects.link(obj)
        obj.data.materials.append(self.material(role))
        return self.register(obj, bone)

    def build(self):
        s = self.style
        torso_weights = {"hips": 0.22, "spine": 0.56, "neck": 0.22}

        # 骨盆、躯干和脖子。
        if s["square"]:
            self.box("Pelvis", (0, -0.31, 0), (0.38, 0.25, 0.23), "hips", bevel=0.055)
            torso = self.box("Torso", (0, 0.52, 0), (0.46, 1.30, 0.26), "spine", bevel=0.08)
            # box() 默认只绑定一块骨骼；补充平滑混合权重。
            group = torso.vertex_groups.get("spine")
            if group:
                group.remove(list(range(len(torso.data.vertices))))
            for bone, weight in torso_weights.items():
                torso.vertex_groups.new(name=bone).add(
                    list(range(len(torso.data.vertices))), weight, "REPLACE",
                )
            self.box("ChestPanel", (0, 0.53, 0.137), (0.28, 0.34, 0.025), "spine",
                     role="belly", bevel=0.025)
        else:
            pelvis_role = "pants" if s.get("outfit") == "boy" else "body"
            self.sphere("Pelvis", (0, -0.31, 0),
                        (s.get("pelvis_width", 0.21), 0.15, 0.14), "hips",
                        role=pelvis_role)
            torso_width = s.get("torso_width", 0.255)
            torso_depth = s.get("torso_depth", 0.175 if "torso_width" not in s else 0.160)
            torso = self.sphere("Torso", (0, 0.48, 0),
                                (torso_width, 0.66, torso_depth), "spine")
            group = torso.vertex_groups.get("spine")
            if group:
                group.remove(list(range(len(torso.data.vertices))))
            for bone, weight in torso_weights.items():
                torso.vertex_groups.new(name=bone).add(
                    list(range(len(torso.data.vertices))), weight, "REPLACE",
                )
            if s.get("outfit"):
                front_scale = torso_width / 0.255
                self.sphere("ShirtFront", (0, 0.49, torso_depth - 0.006),
                            (0.185 * front_scale, 0.46, 0.020),
                            "spine", role="belly")
                self.tube("Collar", [
                    (-0.090, 1.105, torso_depth * 0.60),
                    (0, 1.065, torso_depth * 0.90),
                    (0.090, 1.105, torso_depth * 0.60),
                ], 0.016, "spine", role="belly")
                emblem_y = 0.70
                self.sphere("ShirtEmblem", (0, emblem_y, torso_depth + 0.019),
                            (0.052, 0.064, 0.012), "spine", role="sole", segments=20)
            else:
                self.sphere("Belly", (0, 0.46, 0.158), (0.165, 0.39, 0.027),
                            "spine", role="belly")

        if s.get("outfit") == "girl":
            # 裙摆是独立的彩色锥台，绑定髋部；与上衣、双腿形成清楚的男女外观差异。
            bpy.ops.mesh.primitive_cone_add(
                vertices=32, radius1=s.get("skirt_bottom", 0.315), radius2=0.180, depth=0.38,
                location=to_blender((0, -0.32, 0)),
            )
            skirt = bpy.context.object
            skirt.name = "Skirt"
            skirt.scale = (1.0, 0.74, 1.0)
            select_only(skirt)
            bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
            bevel = skirt.modifiers.new("SoftSkirtEdges", "BEVEL")
            bevel.width = 0.025
            bevel.segments = 3
            bpy.ops.object.modifier_apply(modifier=bevel.name)
            skirt.data.materials.append(self.material("skirt"))
            self.register(skirt, "hips")
        neck_radius = 0.082 if s.get("head_scale") else 0.09
        self.sphere("Neck", (0, 1.30, 0), (neck_radius, 0.23, neck_radius),
                    "neck", role="skin")

        # 手臂：肩、上臂、前臂、手掌，左右共用同一骨骼约定。
        for side, sign in (("l", -1), ("r", 1)):
            limb_scale = s.get("limb_scale", 1.0)
            shoulder = (sign * 0.35, 0.70, 0)
            elbow = (sign * 0.38, 0.31, 0)
            wrist = (sign * 0.38, -0.08, 0)
            hand = (sign * 0.39, -0.23, 0.015)
            bare_arms = bool(s.get("bare_arms"))
            self.sphere(f"Shoulder_{side}", shoulder,
                        (0.105 * limb_scale, 0.11 * limb_scale, 0.105 * limb_scale),
                        f"shoulder_{side}", role="body" if bare_arms else "joint")
            self.ellipsoid_between(
                f"UpperArm_{side}", shoulder, elbow, 0.083 * limb_scale, f"shoulder_{side}",
                role="skin" if bare_arms else "body",
            )
            if bare_arms:
                sleeve_end = (sign * 0.365, 0.53, 0)
                self.ellipsoid_between(
                    f"ShortSleeve_{side}", shoulder, sleeve_end, 0.096 * limb_scale,
                    f"shoulder_{side}", role="body",
                )
            self.ellipsoid_between(
                f"Forearm_{side}", elbow, wrist, 0.073 * limb_scale, f"elbow_{side}",
                role="skin" if bare_arms else "joint",
            )
            self.sphere(f"Hand_{side}", hand,
                        (0.078 * limb_scale, 0.115 * limb_scale, 0.065 * limb_scale),
                        f"hand_{side}", role="skin")

            hip = (sign * 0.15, -0.25, 0)
            knee = (sign * 0.18, -0.88, 0)
            ankle = (sign * 0.18, -1.60, 0)
            leg_role = "pants" if s.get("outfit") == "boy" else "skin"
            knee_role = "pants" if s.get("outfit") == "boy" else "skin"
            self.ellipsoid_between(f"Thigh_{side}", hip, knee, 0.116 * limb_scale, f"hip_{side}",
                                   role=leg_role)
            self.sphere(f"Knee_{side}", knee,
                        (0.095 * limb_scale,) * 3, f"knee_{side}",
                        role=knee_role)
            self.ellipsoid_between(f"Shin_{side}", knee, ankle, 0.092 * limb_scale, f"knee_{side}",
                                   role=leg_role)
            if s.get("outfit") == "girl":
                self.ellipsoid_between(
                    f"Sock_{side}", (sign * 0.18, -1.40, 0),
                    (sign * 0.18, -1.61, 0), 0.096 * limb_scale,
                    f"knee_{side}", role="belly",
                )
            if s["robot"]:
                self.box(f"Foot_{side}", (sign * 0.18, -1.77, 0.09),
                         (0.22, 0.30, 0.40), f"ankle_{side}", role="joint", bevel=0.045)
            elif s.get("outfit"):
                self.sphere(f"Shoe_{side}", (sign * 0.18, -1.76, 0.09),
                            (0.118, 0.17, 0.23), f"ankle_{side}", role="shoe")
                self.sphere(f"Sole_{side}", (sign * 0.18, -1.886, 0.09),
                            (0.121, 0.047, 0.232), f"ankle_{side}", role="sole")
                self.sphere(f"ShoeStripe_{side}", (sign * 0.292, -1.755, 0.095),
                            (0.014, 0.055, 0.115), f"ankle_{side}", role="belly", segments=16)
            else:
                self.sphere(f"Foot_{side}", (sign * 0.18, -1.77, 0.09),
                            (0.115, 0.17, 0.225), f"ankle_{side}", role="skin")

        # 头部。机器人使用方头和屏幕，其余使用圆润卡通头。
        if s["robot"]:
            self.box("RobotHead", (0, 1.60, 0), (0.59, 0.55, 0.50), "head", bevel=0.09)
            self.box("FaceScreen", (0, 1.60, 0.263), (0.45, 0.31, 0.026), "head",
                     role="accent", bevel=0.055)
            for sign in (-1, 1):
                side = "Left" if sign < 0 else "Right"
                eye = self.box(f"RobotEye_{sign}", (sign * 0.115, 1.62, 0.282),
                              (0.075, 0.095, 0.018), "head", role="glow", bevel=0.025)
                self.tag_expression(eye, f"eyeBlink{side}")
                brow = self.box(f"RobotBrow_{sign}", (sign * 0.115, 1.735, 0.284),
                                (0.13, 0.018, 0.018), "head", role="glow", bevel=0.007)
                self.tag_expression(brow, "browInnerUp")
                self.sphere(f"Ear_{sign}", (sign * 0.315, 1.60, 0),
                            (0.045, 0.10, 0.10), "head", role="joint", segments=20)
            for index in range(3):
                grille = self.box(f"MouthGrille_{index}", (0, 1.49 - index * 0.035, 0.283),
                                  (0.19 - index * 0.025, 0.012, 0.012), "head",
                                  role="belly", bevel=0.004)
                self.tag_smile_sides(grille)
            self.cylinder_between("AntennaStem", (0, 1.86, 0), (0, 2.04, 0), 0.022, "head")
            self.sphere("AntennaLight", (0, 2.08, 0), (0.065, 0.065, 0.065),
                        "head", role="glow", segments=20)
            self.sphere("ChestLight", (0, 0.64, 0.166), (0.065, 0.065, 0.025),
                        "spine", role="glow", segments=20)
        else:
            self.sphere("Head", (0, 1.59, 0.01), (0.305, 0.315, 0.275), "head", role="skin")
            for sign in (-1, 1):
                side = "Left" if sign < 0 else "Right"
                eye_white = self.sphere(
                    f"EyeWhite_{sign}", (sign * 0.112, 1.62, 0.251),
                    (0.071, 0.088, 0.026), "head", role="belly", segments=20,
                )
                eye_parts = [eye_white]
                if s.get("iris_color"):
                    eye_parts.append(self.sphere(
                        f"Iris_{sign}", (sign * 0.112, 1.611, 0.269),
                        (0.045, 0.060, 0.016), "head", role="iris", segments=20,
                    ))
                    pupil_z, pupil_scale, glint_z = 0.281, (0.023, 0.034, 0.010), 0.291
                else:
                    pupil_z, pupil_scale, glint_z = 0.275, (0.032, 0.047, 0.014), 0.287
                eye_parts.extend([
                    self.sphere(f"Pupil_{sign}", (sign * 0.112, 1.611, pupil_z),
                                pupil_scale, "head", role="accent", segments=20),
                    self.sphere(f"EyeGlint_{sign}", (sign * 0.101, 1.631, glint_z),
                                (0.010, 0.013, 0.006), "head", role="belly", segments=16),
                ])
                for eye in eye_parts:
                    self.tag_expression(eye, f"eyeBlink{side}")
                if s.get("lashes"):
                    lash = self.tube(f"Eyelash_{sign}", [
                        (sign * 0.158, 1.635, 0.264),
                        (sign * 0.184, 1.650, 0.260),
                        (sign * 0.202, 1.674, 0.249),
                    ], 0.008, "head", role="accent")
                    self.tag_expression(lash, f"eyeBlink{side}")
                brow = self.tube(f"Brow_{sign}", [
                    (sign * 0.055, 1.735, 0.263),
                    (sign * 0.112, 1.752, 0.269),
                    (sign * 0.172, 1.738, 0.258),
                ], 0.009, "head", role="accent")
                self.tag_expression(brow, "browInnerUp")
            self.sphere("Nose", (0, 1.555, 0.286), (0.032, 0.035, 0.027),
                        "head", role="skin" if s.get("outfit") else "body", segments=16)
            smile = self.tube("Smile", [(-0.075, 1.505, 0.273), (-0.035, 1.482, 0.284),
                                        (0, 1.476, 0.287), (0.035, 1.482, 0.284),
                                        (0.075, 1.505, 0.273)], 0.010, "head", role="accent")
            self.tag_smile_sides(smile)
            if s.get("cheek"):
                for sign in (-1, 1):
                    self.sphere(f"Cheek_{sign}", (sign * 0.202, 1.535, 0.253),
                                (0.044, 0.025, 0.009), "head", role="cheek", segments=16)

        # 张嘴时放大的深色口腔。basis 中是一条很扁的缝，不会破坏默认外观。
        if s["robot"]:
            mouth = self.box("MouthOpen", (0, 1.455, 0.292), (0.11, 0.010, 0.010),
                             "head", role="accent", bevel=0.004)
        else:
            mouth = self.sphere("MouthOpen", (0, 1.474, 0.286), (0.052, 0.008, 0.006),
                                "head", role="accent", segments=20)
        self.tag_expression(mouth, "jawOpen")

        if s.get("hair"):
            hair_role = "hair" if s.get("hair_color") else "accent"
            self.sphere("HairTop", (0, 1.79, -0.025), (0.31, 0.16, 0.28),
                        "head", role=hair_role)
            for sign in (-1, 1):
                self.sphere(f"HairSide_{sign}", (sign * 0.282, 1.56, -0.005),
                            (0.065, 0.19, 0.19), "head", role=hair_role)
                self.sphere(f"HairFringe_{sign}", (sign * 0.13, 1.765, 0.205),
                            (0.12, 0.085, 0.075), "head", role=hair_role, segments=20)
            self.sphere("HairFringeCenter", (0, 1.79, 0.22), (0.105, 0.09, 0.07),
                        "head", role=hair_role, segments=20)

            if s.get("hairstyle") == "long":
                self.sphere("HairBack", (0, 1.48, -0.155), (0.315, 0.37, 0.155),
                            "head", role=hair_role)
                for sign in (-1, 1):
                    self.sphere(f"LongSideLock_{sign}", (sign * 0.286, 1.34, -0.015),
                                (0.078, 0.33, 0.13), "head", role=hair_role)
                    self.sphere(f"HairTie_{sign}", (sign * 0.315, 1.575, -0.09),
                                (0.075, 0.065, 0.07), "head", role="hair_tie", segments=16)
                    self.ellipsoid_between(
                        f"TwinTail_{sign}", (sign * 0.32, 1.55, -0.10),
                        (sign * 0.47, 1.13, -0.17), 0.105, "head", role=hair_role,
                    )

        if s.get("cat"):
            for sign in (-1, 1):
                self.cone_between(f"CatEar_{sign}", (sign * 0.14, 1.82, 0.0),
                                  (sign * 0.23, 2.08, 0.015), 0.115, "head", role="body")
                self.cone_between(f"CatEarInner_{sign}", (sign * 0.16, 1.85, 0.055),
                                  (sign * 0.215, 2.025, 0.065), 0.060, "head", role="belly")
                self.sphere(f"Muzzle_{sign}", (sign * 0.062, 1.515, 0.260),
                            (0.092, 0.064, 0.045), "head", role="belly", segments=20)
                for row in range(3):
                    y = 1.55 - row * 0.035
                    self.tube(f"Whisker_{sign}_{row}", [
                        (sign * 0.12, y, 0.282),
                        (sign * 0.23, y + (1 - row) * 0.012, 0.285),
                        (sign * 0.34, y + (1 - row) * 0.025, 0.265),
                    ], 0.0055, "head", role="accent")
            self.sphere("CatNose", (0, 1.545, 0.303), (0.028, 0.021, 0.018),
                        "head", role="accent", segments=16)
            tail_points = [(0.10, -0.34, -0.15), (0.35, -0.22, -0.24),
                           (0.49, 0.06, -0.25), (0.43, 0.30, -0.17),
                           (0.30, 0.36, -0.08)]
            self.tube("CatTail", tail_points, 0.055, "hips", role="body")
            self.sphere("CatTailTip", tail_points[-1], (0.066, 0.066, 0.066),
                        "hips", role="belly", segments=20)

        if s.get("head_scale"):
            # 只缩小头部骨骼上的五官、头发和配饰，保留身体与骨架的实际长度。
            # 这样不会改变 20 根映射骨骼，也不会把正常体型做成大头娃娃。
            scale = s["head_scale"]
            pivot = Vector(to_blender((0, 1.58, 0)))
            head_transform = (
                Matrix.Translation(pivot)
                @ Matrix.Diagonal((scale, scale, scale, 1.0))
                @ Matrix.Translation(-pivot)
            )
            for part in self.parts:
                if part.type != "MESH" or not part.vertex_groups.get("head"):
                    continue
                part.matrix_world = head_transform @ part.matrix_world
                select_only(part)
                bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)

        return self.parts

    def tag_smile_sides(self, obj):
        # Blender 中 X 是左右方向；以对象世界坐标的 X 正负区分两侧嘴角。
        self.tag_expression(
            obj, "mouthSmileLeft",
            lambda vertex, item: (item.matrix_world @ vertex.co).x < 0,
        )
        self.tag_expression(
            obj, "mouthSmileRight",
            lambda vertex, item: (item.matrix_world @ vertex.co).x >= 0,
        )

    def cylinder_between(self, name, start, end, radius, bone, role="joint"):
        start_v, end_v = Vector(to_blender(start)), Vector(to_blender(end))
        direction = end_v - start_v
        bpy.ops.mesh.primitive_cylinder_add(
            vertices=20, radius=1.0, depth=direction.length,
            location=(start_v + end_v) * 0.5,
        )
        obj = bpy.context.object
        obj.name = name
        obj.rotation_mode = "QUATERNION"
        obj.rotation_quaternion = direction.to_track_quat("Z", "Y")
        obj.scale = (radius, radius, 1.0)
        select_only(obj)
        bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
        obj.data.materials.append(self.material(role))
        return self.register(obj, bone)


def export_character(key, arm_obj, mesh_obj):
    MODEL_DIR.mkdir(parents=True, exist_ok=True)
    BLEND_DIR.mkdir(parents=True, exist_ok=True)
    if key == "align":
        glb_path = MODEL_DIR / "align_character.glb"
        blend_path = PROJECT_ROOT / "docs" / "3D动作镜像" / "blender_source.blend"
    else:
        glb_path = MODEL_DIR / f"character_{key}.glb"
        blend_path = BLEND_DIR / f"{key}.blend"

    bpy.ops.object.select_all(action="DESELECT")
    arm_obj.select_set(True)
    mesh_obj.select_set(True)
    bpy.context.view_layer.objects.active = mesh_obj
    bpy.ops.export_scene.gltf(
        filepath=str(glb_path),
        export_format="GLB",
        use_selection=True,
        export_apply=False,
        export_animations=False,
        export_morph=True,
        export_morph_normal=False,
    )
    print(f"[align-mirror] GLB: {glb_path}")
    bpy.ops.wm.save_as_mainfile(filepath=str(blend_path))
    print(f"[align-mirror] BLEND: {blend_path}")


EXPRESSION_SHAPES = [
    "eyeBlinkLeft",
    "eyeBlinkRight",
    "jawOpen",
    "mouthSmileLeft",
    "mouthSmileRight",
    "browInnerUp",
]


def add_expression_shape_keys(mesh_obj):
    """按标记顶点生成轻量表情形态键，导出为 glTF Morph Targets。"""
    select_only(mesh_obj)
    mesh = mesh_obj.data
    base = [vertex.co.copy() for vertex in mesh.vertices]
    mesh_obj.shape_key_add(name="Basis", from_mix=False)

    for shape_name in EXPRESSION_SHAPES:
        group = mesh_obj.vertex_groups.get(shape_name)
        entries = []
        if group:
            for index, vertex in enumerate(mesh.vertices):
                for vertex_group in vertex.groups:
                    if vertex_group.group == group.index and vertex_group.weight > 0:
                        entries.append((index, vertex_group.weight))
                        break

        key = mesh_obj.shape_key_add(name=shape_name, from_mix=False)
        for index, coordinate in enumerate(base):
            key.data[index].co = coordinate.copy()
        if not entries:
            print(f"[align-mirror] warning: {shape_name} has no tagged vertices")
            continue

        total_weight = sum(weight for _index, weight in entries)
        center = sum((base[index] * weight for index, weight in entries), Vector()) / total_weight
        for index, weight in entries:
            coordinate = base[index].copy()
            if shape_name.startswith("eyeBlink"):
                # Blender 的 Z 是上下方向；把眼睛向中心压扁，形成闭眼。
                coordinate.z = center.z + (coordinate.z - center.z) * (1.0 - 0.9 * weight)
                coordinate.y -= 0.004 * weight
            elif shape_name == "jawOpen":
                coordinate.z = center.z + (coordinate.z - center.z) * (1.0 + 5.0 * weight)
                coordinate.x = center.x + (coordinate.x - center.x) * (1.0 + 0.18 * weight)
                coordinate.y -= 0.006 * weight
            elif shape_name.startswith("mouthSmile"):
                corner = min(1.0, abs(coordinate.x) / 0.075)
                coordinate.z += 0.038 * corner * weight
                coordinate.y -= 0.007 * corner * weight
                coordinate.x += (1.0 if coordinate.x >= 0 else -1.0) * 0.006 * corner * weight
            elif shape_name == "browInnerUp":
                coordinate.z += 0.038 * weight
                coordinate.y -= 0.003 * weight
            key.data[index].co = coordinate
        key.value = 0.0

    mesh_obj.active_shape_key_index = 0
    mesh.update()


def generate(key):
    print(f"[align-mirror] generating {key}: {STYLES[key]['label']}")
    reset_scene()
    scene = bpy.context.scene
    scene.unit_settings.system = "METRIC"
    scene.unit_settings.scale_length = 1.0
    arm_obj = create_armature()
    builder = CharacterBuilder(key)
    builder.build()

    bpy.ops.object.select_all(action="DESELECT")
    for part in builder.parts:
        if part and part.name in bpy.data.objects:
            part.select_set(True)
    mesh_obj = builder.parts[0]
    bpy.context.view_layer.objects.active = mesh_obj
    bpy.ops.object.join()
    mesh_obj = bpy.context.object
    mesh_obj.name = f"{key}_CartoonBody"
    add_expression_shape_keys(mesh_obj)

    modifier = mesh_obj.modifiers.new("Armature", "ARMATURE")
    modifier.object = arm_obj
    mesh_obj.parent = arm_obj
    export_character(key, arm_obj, mesh_obj)


def main():
    args = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    selected = None
    if "--only" in args:
        index = args.index("--only")
        if index + 1 >= len(args) or args[index + 1] not in STYLES:
            raise SystemExit("--only 需要是 boy、girl、mint、cat、robot 或 align")
        selected = args[index + 1]
    keys = [selected] if selected else ["boy", "girl", "mint", "cat", "robot", "align"]
    for key in keys:
        generate(key)
    print("[align-mirror] all done")


main()
