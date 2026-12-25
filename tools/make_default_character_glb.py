#!/usr/bin/env python3
"""生成 3D 动作镜像的默认内置人物（GLB，glTF 2.0 + 骨骼蒙皮）。

不依赖 Blender 即可生成；也可用于验证浏览器端“Blender 模型”加载/重定向管线。
Blender 用户请使用 tools/blender_make_character.py 生成可编辑版本。

用法: python3 tools/make_default_character_glb.py [输出路径]
"""
import json
import struct
import sys
from pathlib import Path

# 骨骼层级：(名字, 父骨骼名, 世界坐标头 head, 世界坐标尾 tail)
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
BONE_INDEX = {name: i for i, (name, *_rest) in enumerate(ARMATURE)}
BONE_PARENT = {name: parent for name, parent, *_rest in ARMATURE}

# 网格盒：(名字, 中心, 尺寸, 骨骼索引列表, 权重列表)
SEGMENTS = [
    ("pelvis", (0, -0.33, 0), (0.34, 0.2, 0.18), [0], [1.0]),
    ("torso", (0, 0.52, 0), (0.36, 1.46, 0.18), [0, 1, 2], [0.25, 0.5, 0.25]),
    ("neck", (0, 1.38, 0), (0.12, 0.14, 0.12), [1, 2], [0.5, 0.5]),
    ("head", (0, 1.58, 0), (0.26, 0.28, 0.24), [3], [1.0]),
    ("upperL", (-0.365, 0.52, 0), (0.09, 0.4, 0.09), [4], [1.0]),
    ("foreL", (-0.38, 0.12, 0), (0.08, 0.4, 0.08), [5], [1.0]),
    ("handL", (-0.39, -0.19, 0), (0.07, 0.22, 0.07), [6], [1.0]),
    ("upperR", (0.365, 0.52, 0), (0.09, 0.4, 0.09), [8], [1.0]),
    ("foreR", (0.38, 0.12, 0), (0.08, 0.4, 0.08), [9], [1.0]),
    ("handR", (0.39, -0.19, 0), (0.07, 0.22, 0.07), [10], [1.0]),
    ("thighL", (-0.165, -0.56, 0), (0.13, 0.64, 0.13), [12], [1.0]),
    ("shinL", (-0.18, -1.24, 0), (0.1, 0.72, 0.1), [13], [1.0]),
    ("footL", (-0.18, -1.75, 0.07), (0.1, 0.3, 0.16), [14], [1.0]),
    ("thighR", (0.165, -0.56, 0), (0.13, 0.64, 0.13), [16], [1.0]),
    ("shinR", (0.18, -1.24, 0), (0.1, 0.72, 0.1), [17], [1.0]),
    ("footR", (0.18, -1.75, 0.07), (0.1, 0.3, 0.16), [18], [1.0]),
]


def add_box(positions, normals, joints, weights, indices, cx, cy, cz, sx, sy, sz, joint_ids, joint_ws):
    """往各数组追加一个盒子（6 个面 × 4 个顶点，每个顶点一个法线）。"""
    base = len(positions) // 3
    hx, hy, hz = sx / 2, sy / 2, sz / 2
    faces = [
        ([(hx, hy, hz), (hx, -hy, hz), (hx, -hy, -hz), (hx, hy, -hz)], (1, 0, 0)),
        ([(-hx, hy, -hz), (-hx, -hy, -hz), (-hx, -hy, hz), (-hx, hy, hz)], (-1, 0, 0)),
        ([(hx, hy, hz), (-hx, hy, hz), (-hx, hy, -hz), (hx, hy, -hz)], (0, 1, 0)),
        ([(hx, -hy, -hz), (-hx, -hy, -hz), (-hx, -hy, hz), (hx, -hy, hz)], (0, -1, 0)),
        ([(hx, hy, hz), (hx, -hy, hz), (-hx, -hy, hz), (-hx, hy, hz)], (0, 0, 1)),
        ([(hx, hy, -hz), (-hx, hy, -hz), (-hx, -hy, -hz), (hx, -hy, -hz)], (0, 0, -1)),
    ]
    # 补齐 4 个骨骼权重槽
    ws = list(joint_ws) + [0.0] * (4 - len(joint_ws))
    ids = list(joint_ids) + [joint_ids[0]] * (4 - len(joint_ids))
    for corners, n in faces:
        for (dx, dy, dz) in corners:
            positions += [cx + dx, cy + dy, cz + dz]
            normals += list(n)
            joints += ids
            weights += ws
    for i in range(6):
        a = base + i * 4
        b = base + i * 4 + 1
        c = base + i * 4 + 2
        d = base + i * 4 + 3
        indices += [a, b, c, a, c, d]


def world_heads():
    heads = {}
    for name, parent, head, _tail in ARMATURE:
        if parent is None:
            heads[name] = head
        else:
            px, py, pz = heads[parent]
            hx, hy, hz = head
            heads[name] = (px + hx, py + hy, pz + hz)
    return heads


def build_glb():
    positions, normals, joints, weights, indices = [], [], [], [], []
    for _name, (cx, cy, cz), (sx, sy, sz), jids, ws in SEGMENTS:
        add_box(positions, normals, joints, weights, indices, cx, cy, cz, sx, sy, sz, jids, ws)

    vcount = len(positions) // 3
    icount = len(indices)
    heads = world_heads()

    # ---- 节点（骨骼 + 网格） ----
    nodes = []
    for name, parent, head, _tail in ARMATURE:
        if parent is None:
            translation = list(head)
        else:
            px, py, pz = heads[parent]
            hx, hy, hz = head
            translation = [hx - px, hy - py, hz - pz]
        nodes.append({"name": name, "translation": translation})
    children_map = {name: [] for name, *_rest in ARMATURE}
    for name, parent, _head, _tail in ARMATURE:
        if parent is not None:
            children_map[parent].append(BONE_INDEX[name])
    for i, (name, *_rest) in enumerate(ARMATURE):
        if children_map[name]:
            nodes[i]["children"] = children_map[name]
    body_node_index = len(nodes)
    nodes.append({"name": "AlignBody", "mesh": 0, "skin": 0})

    # ---- 二进制缓冲 ----
    def pad4(n):
        return (n + 3) & ~3

    pos_bytes = struct.pack(f"<{len(positions)}f", *positions)
    nor_bytes = struct.pack(f"<{len(normals)}f", *normals)
    joint_bytes = bytes(joints)
    wgt_bytes = struct.pack(f"<{len(weights)}f", *weights)
    idx_bytes = struct.pack(f"<{len(indices)}H", *indices)

    ibm = []
    for _name, _parent, head, _tail in ARMATURE:
        wx, wy, wz = heads[_name]
        # 4x4 列主序，平移为 -head
        ibm += [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, -wx, -wy, -wz, 1]
    ibm_bytes = struct.pack(f"<{len(ibm)}f", *ibm)

    bin_parts = [pos_bytes, nor_bytes, joint_bytes, wgt_bytes, idx_bytes, ibm_bytes]
    offsets = []
    offset = 0
    for part in bin_parts:
        offset = pad4(offset)
        offsets.append(offset)
        offset += len(part)
    bin_length = pad4(offset)

    buffer_views = []
    accessors = []
    # positions (float32 vec3)
    buffer_views.append({"buffer": 0, "byteOffset": offsets[0], "byteLength": len(pos_bytes)})
    accessors.append({"bufferView": 0, "componentType": 5126, "count": vcount, "type": "VEC3", "min": [-0.5, -2, -0.5], "max": [0.5, 1.9, 0.5]})
    # normals
    buffer_views.append({"buffer": 0, "byteOffset": offsets[1], "byteLength": len(nor_bytes)})
    accessors.append({"bufferView": 1, "componentType": 5126, "count": vcount, "type": "VEC3"})
    # joints (uint8 vec4)
    buffer_views.append({"buffer": 0, "byteOffset": offsets[2], "byteLength": len(joint_bytes)})
    accessors.append({"bufferView": 2, "componentType": 5121, "count": vcount, "type": "VEC4"})
    # weights (float32 vec4)
    buffer_views.append({"buffer": 0, "byteOffset": offsets[3], "byteLength": len(wgt_bytes)})
    accessors.append({"bufferView": 3, "componentType": 5126, "count": vcount, "type": "VEC4"})
    # indices (uint16)
    buffer_views.append({"buffer": 0, "byteOffset": offsets[4], "byteLength": len(idx_bytes)})
    accessors.append({"bufferView": 4, "componentType": 5123, "count": icount, "type": "SCALAR"})
    # inverse bind matrices (float32 mat4 * jointCount)
    buffer_views.append({"buffer": 0, "byteOffset": offsets[5], "byteLength": len(ibm_bytes)})
    accessors.append({"bufferView": 5, "componentType": 5126, "count": len(ARMATURE), "type": "MAT4"})

    gltf = {
        "asset": {"version": "2.0", "generator": "align-mirror-tools"},
        "scene": 0,
        "scenes": [{"nodes": [0, body_node_index]}],
        "nodes": nodes,
        "meshes": [{
            "name": "AlignBody",
            "primitives": [{
                "attributes": {
                    "POSITION": 0,
                    "NORMAL": 1,
                    "JOINTS_0": 2,
                    "WEIGHTS_0": 3,
                },
                "indices": 4,
                "material": 0,
                "mode": 4,
            }],
        }],
        "materials": [{
            "name": "AlignBodyMat",
            "pbrMetallicRoughness": {
                "baseColorFactor": [0.55, 0.88, 0.78, 1.0],
                "metallicFactor": 0.0,
                "roughnessFactor": 0.7,
            },
            "doubleSided": True,
        }],
        "skins": [{
            "name": "AlignArmature",
            "inverseBindMatrices": 5,
            "joints": list(range(len(ARMATURE))),
            "skeleton": 0,
        }],
        "buffers": [{"byteLength": bin_length}],
        "bufferViews": buffer_views,
        "accessors": accessors,
    }

    json_bytes = json.dumps(gltf, separators=(",", ":")).encode("utf-8")
    json_len = pad4(len(json_bytes))
    json_bytes = json_bytes + b" " * (json_len - len(json_bytes))

    bin_bytes = b"".join(bin_parts)
    bin_bytes = bin_bytes + b"\x00" * (bin_length - len(bin_bytes))

    total = 12 + 8 + json_len + 8 + bin_length
    header = b"glTF" + struct.pack("<II", 2, total)
    chunk0 = struct.pack("<I", json_len) + b"JSON" + json_bytes
    chunk1 = struct.pack("<I", bin_length) + b"BIN\x00" + bin_bytes
    return header + chunk0 + chunk1


def main():
    out = Path(sys.argv[1]) if len(sys.argv) > 1 else Path(__file__).resolve().parents[1] / "web/vendor/models/align_character.glb"
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_bytes(build_glb())
    print(f"已生成: {out} ({out.stat().st_size} 字节)")


if __name__ == "__main__":
    main()
