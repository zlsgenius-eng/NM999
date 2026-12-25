#!/usr/bin/env python3
"""Blender 一键生成 3D 动作镜像人物。

在 Blender 里运行本脚本（或命令行运行），会自动：
  1. 创建一套 20 根骨骼的骨架（骨骼名与页面映射表一致）；
  2. 生成一个方块风格的人形身体并自动绑骨；
  3. 导出 web/vendor/models/align_character.glb，供页面“Blender 3D 人物”模式加载；
  4. 保存一份可编辑的 .blend 源文件到 docs/3D动作镜像/。

用法一（命令行，自动导出）：
  /Applications/Blender.app/Contents/MacOS/Blender --background --python tools/blender_make_character.py

用法二（Blender 界面内）：
  打开 Blender → 顶部菜单 Scripting 工作区 → 新建文本 → 粘贴本文件内容 → 点运行 ▶
  （脚本会直接在当前场景创建人物并导出 GLB）

骨骼命名（页面按这些名字映射，不要改）：
  hips spine neck head
  shoulder_l elbow_l wrist_l hand_l   shoulder_r elbow_r wrist_r hand_r
  hip_l knee_l ankle_l foot_l         hip_r knee_r ankle_r foot_r
"""
import os
import sys
from pathlib import Path

import bpy  # noqa

PROJECT_ROOT = Path(__file__).resolve().parents[1]
DEFAULT_GLB_OUT = PROJECT_ROOT / "web" / "vendor" / "models" / "align_character.glb"
DEFAULT_BLEND_OUT = PROJECT_ROOT / "docs" / "3D动作镜像" / "blender_source.blend"

# 骨骼：(名字, 父骨骼名, 世界坐标 head, 世界坐标 tail)，单位米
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
BONE_NAMES = [item[0] for item in ARMATURE]

# 身体方块：(名字, 中心, 尺寸, 骨骼名列表, 权重列表)
SEGMENTS = [
    ("pelvis", (0, -0.33, 0), (0.34, 0.2, 0.18), ["hips"], [1.0]),
    ("torso", (0, 0.52, 0), (0.36, 1.46, 0.18), ["hips", "spine", "neck"], [0.25, 0.5, 0.25]),
    ("neck", (0, 1.38, 0), (0.12, 0.14, 0.12), ["spine", "neck"], [0.5, 0.5]),
    ("head", (0, 1.58, 0), (0.26, 0.28, 0.24), ["head"], [1.0]),
    ("upperL", (-0.365, 0.52, 0), (0.09, 0.4, 0.09), ["shoulder_l"], [1.0]),
    ("foreL", (-0.38, 0.12, 0), (0.08, 0.4, 0.08), ["elbow_l"], [1.0]),
    ("handL", (-0.39, -0.19, 0), (0.07, 0.22, 0.07), ["wrist_l"], [1.0]),
    ("upperR", (0.365, 0.52, 0), (0.09, 0.4, 0.09), ["shoulder_r"], [1.0]),
    ("foreR", (0.38, 0.12, 0), (0.08, 0.4, 0.08), ["elbow_r"], [1.0]),
    ("handR", (0.39, -0.19, 0), (0.07, 0.22, 0.07), ["wrist_r"], [1.0]),
    ("thighL", (-0.165, -0.56, 0), (0.13, 0.64, 0.13), ["hip_l"], [1.0]),
    ("shinL", (-0.18, -1.24, 0), (0.1, 0.72, 0.1), ["knee_l"], [1.0]),
    ("footL", (-0.18, -1.75, 0.07), (0.1, 0.3, 0.16), ["ankle_l"], [1.0]),
    ("thighR", (0.165, -0.56, 0), (0.13, 0.64, 0.13), ["hip_r"], [1.0]),
    ("shinR", (0.18, -1.24, 0), (0.1, 0.72, 0.1), ["knee_r"], [1.0]),
    ("footR", (0.18, -1.75, 0.07), (0.1, 0.3, 0.16), ["ankle_r"], [1.0]),
]


def build_box(verts, faces, cx, cy, cz, sx, sy, sz):
    base = len(verts)
    hx, hy, hz = sx / 2, sy / 2, sz / 2
    faces_data = [
        ([(hx, hy, hz), (hx, -hy, hz), (hx, -hy, -hz), (hx, hy, -hz)]),
        ([(-hx, hy, -hz), (-hx, -hy, -hz), (-hx, -hy, hz), (-hx, hy, hz)]),
        ([(hx, hy, hz), (-hx, hy, hz), (-hx, hy, -hz), (hx, hy, -hz)]),
        ([(hx, -hy, -hz), (-hx, -hy, -hz), (-hx, -hy, hz), (hx, -hy, hz)]),
        ([(hx, hy, hz), (hx, -hy, hz), (-hx, -hy, hz), (-hx, hy, hz)]),
        ([(hx, hy, -hz), (-hx, hy, -hz), (-hx, -hy, -hz), (hx, -hy, -hz)]),
    ]
    for corners in faces_data:
        face = []
        for (dx, dy, dz) in corners:
            verts.append((cx + dx, cy + dy, cz + dz))
            face.append(base)
            base += 1
        faces.append(face)


def create_armature():
    arm_data = bpy.data.armatures.new("AlignArmature")
    arm_obj = bpy.data.objects.new("AlignArmature", arm_data)
    bpy.context.collection.objects.link(arm_obj)
    bpy.context.view_layer.objects.active = arm_obj
    bpy.ops.object.mode_set(mode="EDIT")
    edit_bones = {}
    for name, _parent, head, tail in ARMATURE:
        bone = arm_data.edit_bones.new(name)
        bone.head = head
        bone.tail = tail
        bone.roll = 0.0
        edit_bones[name] = bone
    for name, parent, _head, _tail in ARMATURE:
        if parent:
            edit_bones[name].parent = edit_bones[parent]
    bpy.ops.object.mode_set(mode="OBJECT")
    return arm_obj


def create_mesh(arm_obj):
    verts = []
    faces = []
    for _name, (cx, cy, cz), (sx, sy, sz), _jids, _ws in SEGMENTS:
        build_box(verts, faces, cx, cy, cz, sx, sy, sz)

    mesh_data = bpy.data.meshes.new("AlignBody")
    mesh_obj = bpy.data.objects.new("AlignBody", mesh_data)
    bpy.context.collection.objects.link(mesh_obj)
    mesh_data.from_pydata(verts, [], faces)
    mesh_data.update()

    # 顶点组（按骨骼名 + 权重）
    offset = 0
    for _name, (_cx, _cy, _cz), (_sx, _sy, _sz), bone_names, weights in SEGMENTS:
        seg_vertex_count = 24
        for bone_name, weight in zip(bone_names, weights):
            group = mesh_obj.vertex_groups.new(name=bone_name)
            group.add(list(range(offset, offset + seg_vertex_count)), weight, "ADD")
        offset += seg_vertex_count

    # 材质
    mat = bpy.data.materials.new("AlignBodyMat")
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    if bsdf:
        bsdf.inputs["Base Color"].default_value = (0.55, 0.88, 0.78, 1.0)
        bsdf.inputs["Roughness"].default_value = 0.7
    mesh_obj.data.materials.append(mat)

    # 骨架修改器 + 父子关系（glTF 规范要求骨架是蒙皮网格的父级）
    modifier = mesh_obj.modifiers.new("Armature", "ARMATURE")
    modifier.object = arm_obj
    mesh_obj.parent = arm_obj
    return mesh_obj


def export(glb_out, blend_out):
    glb_out.parent.mkdir(parents=True, exist_ok=True)
    blend_out.parent.mkdir(parents=True, exist_ok=True)

    bpy.ops.object.select_all(action="DESELECT")
    arm_obj = bpy.data.objects.get("AlignArmature")
    mesh_obj = bpy.data.objects.get("AlignBody")
    arm_obj.select_set(True)
    mesh_obj.select_set(True)
    bpy.context.view_layer.objects.active = mesh_obj

    bpy.ops.export_scene.gltf(
        filepath=str(glb_out),
        export_format="GLB",
        use_selection=True,
    )
    print(f"[align-mirror] 已导出 3D 人物: {glb_out}")

    bpy.ops.wm.save_as_mainfile(filepath=str(blend_out))
    print(f"[align-mirror] 已保存可编辑源文件: {blend_out}")


def main():
    args = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    glb_out = Path(args[0]) if args and args[0] else DEFAULT_GLB_OUT
    blend_out = Path(args[1]) if len(args) > 1 and args[1] else DEFAULT_BLEND_OUT

    arm_obj = create_armature()
    create_mesh(arm_obj)
    export(glb_out, blend_out)


main()
