import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import test from "node:test";

const REQUIRED_BONES = [
  "hips", "spine", "neck", "head",
  "shoulder_l", "elbow_l", "wrist_l", "hand_l",
  "shoulder_r", "elbow_r", "wrist_r", "hand_r",
  "hip_l", "knee_l", "ankle_l", "foot_l",
  "hip_r", "knee_r", "ankle_r", "foot_r",
];

const MODELS = [
  "character_boy.glb",
  "character_girl.glb",
  "character_mint.glb",
  "character_cat.glb",
  "character_robot.glb",
  "align_character.glb",
];

const REQUIRED_EXPRESSIONS = [
  "eyeBlinkLeft",
  "eyeBlinkRight",
  "jawOpen",
  "mouthSmileLeft",
  "mouthSmileRight",
  "browInnerUp",
];

function readGlbJson(filename) {
  const path = fileURLToPath(new URL(`../vendor/models/${filename}`, import.meta.url));
  const buffer = readFileSync(path);
  assert.equal(buffer.toString("ascii", 0, 4), "glTF", `${filename} 必须是 GLB`);
  assert.equal(buffer.readUInt32LE(4), 2, `${filename} glTF 版本应为 2`);
  const jsonLength = buffer.readUInt32LE(12);
  assert.equal(buffer.toString("ascii", 16, 20), "JSON");
  return JSON.parse(buffer.toString("utf8", 20, 20 + jsonLength));
}

for (const filename of MODELS) {
test(`${filename} 包含完整骨骼、表情变形、材质和站立朝向`, () => {
    const gltf = readGlbJson(filename);
    assert.ok(gltf.meshes?.length > 0, "至少有一个网格");
    assert.ok(gltf.materials?.length >= 3, "卡通角色应保留多个材质");
    assert.equal(gltf.skins?.length, 1, "应有一套蒙皮骨架");

    if (filename === "character_boy.glb" || filename === "character_girl.glb") {
      const prefix = filename === "character_boy.glb" ? "boy" : "girl";
      const names = new Set(gltf.materials.map((material) => material.name));
      for (const role of ["body", "skin", "hair", "shoe", prefix === "boy" ? "pants" : "skirt"]) {
        assert.ok(names.has(`${prefix}_${role}`), `缺少彩色服装/角色材质 ${prefix}_${role}`);
      }
      const colors = gltf.materials.map((material) =>
        material.pbrMetallicRoughness?.baseColorFactor?.slice(0, 3) || [0, 0, 0]);
      const distinctColors = new Set(colors.map((color) => color.map((value) => value.toFixed(3)).join(",")));
      const hasBrightColor = colors.some((color) => Math.max(...color) - Math.min(...color) > 0.35);
      assert.ok(distinctColors.size >= 6, "男女角色至少应有 6 种不同颜色，不能导出成灰模");
      assert.ok(hasBrightColor, "男女角色应有鲜明的服装颜色");
    }

    const jointNames = gltf.skins[0].joints.map((nodeIndex) => gltf.nodes[nodeIndex].name);
    for (const bone of REQUIRED_BONES) {
      assert.ok(jointNames.includes(bone), `缺少骨骼 ${bone}`);
    }
    assert.equal(jointNames.length, REQUIRED_BONES.length, "不应缺少或多出映射骨骼");

    const targetNames = gltf.meshes.flatMap((mesh) => mesh.extras?.targetNames || []);
    for (const [expressionIndex, expression] of REQUIRED_EXPRESSIONS.entries()) {
      assert.ok(targetNames.includes(expression), `缺少表情形态键 ${expression}`);
      const hasVertexDelta = gltf.meshes.some((mesh) => mesh.primitives.some((primitive) => {
        const target = primitive.targets?.[expressionIndex];
        if (!target || target.POSITION === undefined) return false;
        const accessor = gltf.accessors[target.POSITION];
        const bounds = [...(accessor.min || []), ...(accessor.max || [])];
        return bounds.some((value) => Math.abs(value) > 1e-6);
      }));
      assert.ok(hasVertexDelta, `${expression} 不能只有名称，必须有实际顶点位移`);
    }

    let minY = Infinity;
    let maxY = -Infinity;
    let minZ = Infinity;
    let maxZ = -Infinity;
    for (const mesh of gltf.meshes) {
      for (const primitive of mesh.primitives) {
        const accessor = gltf.accessors[primitive.attributes.POSITION];
        minY = Math.min(minY, accessor.min[1]);
        maxY = Math.max(maxY, accessor.max[1]);
        minZ = Math.min(minZ, accessor.min[2]);
        maxZ = Math.max(maxZ, accessor.max[2]);
      }
    }
    // glTF 中 Y 是上下轴。防止再次把 Blender 的前后轴误当成上下轴。
    assert.ok(maxY - minY > 3.4, "人物身高方向应在 Y 轴");
    assert.ok(maxZ - minZ < 1.0, "人物前后厚度不应被当成身高");
  });
}
