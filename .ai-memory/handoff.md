## Handoff Checkpoint

**更新时间**: 2026-12-30（新增彩色男女卡通角色）
**当前目标**: 交付 AI 智能体态识别系统全栈原型
**当前阶段**: 可运行原型已交付；真实移动端模型与真机验证待接入
**完成度**: 原型主线约 90%

### 已完成
- 根据用户要求新增并实际生成 `boy`（正常匀称身材、蓝色短袖、深色长裤、黄色球鞋、短发）与 `girl`（正常匀称身材、粉色上衣、紫色裙摆、长发双马尾、彩色鞋子）两款彩色 Blender 卡通角色；默认选中男孩，原四款角色保留。头部缩小到 0.82，躯干与四肢按比例收窄，不改变骨架长度。两个 GLB 均沿用 20 根映射骨骼和 6 个真实表情 Morph Targets，并导出可编辑 `.blend`
- `tools/blender_make_character.py` 新增服装、裤/裙、鞋、鞋底、虹膜、脸颊、发型等材质与几何；`--only` 支持 `boy`、`girl`。首次男孩导出受用户 Blender 插件环境影响退化为灰模，已用 `--factory-startup` 重新生成并验证材质颜色；新增测试防止两款角色缺少服装材质或导出成灰模
- Web 测试增至 29 项并全部通过；Playwright 实测男孩/女孩加载与切换成功、每个模型 6 个表情通道就绪、零 `pageerror`、390px 移动布局无横向溢出，截图像素检查确认蓝/黄与粉/紫等彩色实际渲染。自动化无法代替用户对最终外观和真人动作效果的主观确认
- 后端质量门禁、五项几何指标、评分、训练规则、PNG 叠加、JSON/multipart API 完成 -> `backend/app/`
- 30 项后端测试通过；`pip check` 与 `pip-audit --local` 通过
- 四页 Web 应用完成：首页、拍摄质控、报告、跟练 -> `index.html`, `web/`
- 浏览器端接入 MediaPipe 33 点、前/后镜头切换、重力/加速度计校准、3 秒倒计时、相册分析和演示路径
- MediaPipe 浏览器运行时、WASM 和 Lite 模型已本地化到 `web/vendor/`，手机无需访问 Google CDN
- 手机拍摄页新增同屏检测总览：手机角度、入框、关键点、稳定时长和五项实时指标
- 新增电脑控制台：手机扫码配对后实时回传角度、入框、关键点、稳定和五项指标；电脑可远程开关相机、切换镜头、校准、演示校验和拍摄
- 控制会话使用内存 TTL 存储，不持久化影像或遥测；电脑轮询状态、手机每 700ms 回传并确认命令
- `Start_Phone_Test.command` 改为生成 HTTPS 通道后自动打开电脑控制台并显示配对二维码
- **新增 3D 动作镜像**：摄像头实时捕捉动作驱动 3D 人物同步运动（跳舞/跳高/蹲下/踢腿），支持简易人偶与 Blender 模型（.glb）双模式；Three.js 0.160（含 GLTFLoader/BufferGeometryUtils）与 MediaPipe 全部本地化到 `web/vendor/`
- Blender 4.5.9 LTS 已安装到 `/Applications/Blender.app`（Intel Mac，x86_64）；`tools/blender_make_character.py` 可一键生成骨架+绑骨+导出 GLB，已实测成功并生成 `web/vendor/models/align_character.glb` 与 `docs/3D动作镜像/blender_source.blend`
- 新增 `Start_3D_Mirror.command` 双击启动器；新增 `docs/3D动作镜像使用说明.md`
- Web 纯函数测试 7→12 项（新增 `web/test/mirror-math.test.mjs`）通过；浏览器自动化（Playwright）验证镜像页零报错、演示动作 120+ FPS、内置 Blender 模型与上传 .glb 均正常渲染
- 示例报告、雷达图、骨骼叠加、关注标签和跟练计时已通过浏览器验证
- 桌面 1440px 与移动 390px 截图与布局检查完成 -> `docs/screenshots/`
- Web 测试通过（7 项 core + 5 项 mirror-math + 4 项 GLB 资产） -> `web/test/`
- 修复镜像页摄像头无法启动：初始化时未绑定 `#mirrorVideo`，导致 `srcObject` 空指针；现已绑定视频元素、补充分辨率降级与权限/占用/非安全上下文的中文错误提示，并用 Playwright 虚拟摄像头验证 1280×720 视频流与模型就绪
- 镜像页新增进入即大画面、右上角全屏按钮、Fullscreen API + WebKit 前缀 + 页面内固定大屏降级；从顶部导航真实点击进入时会尝试自动全屏，Esc 可退出，离开页面时清理全屏状态
- 使用本机 Blender 4.5.9 新增并实际生成三款卡通 GLB：`character_mint.glb`（薄荷小人）、`character_cat.glb`（橘猫）、`character_robot.glb`（机器人），并重做经典 `align_character.glb`；页面下拉框可直接切换，也保留自定义 GLB 上传
- 新增各角色可编辑 `.blend` 源文件到 `docs/3D动作镜像/characters/`；`tools/blender_make_character.py` 支持一次生成全部或 `--only` 指定角色
- 修复 Blender 坐标轴向错误：建模脚本现统一把“X 左右、Y 上下、Z 前后”转换为 Blender Z-up，避免导出后人物躺下；同时加长躯干/颈部并拉远相机，保证全身入镜
- 修复“重置姿势”把 GLB 骨骼局部位置清零导致模型塌缩的问题：现在恢复加载时记录的 rest position/quaternion；未开摄像头时隐藏本地视频黑框
- 新增 4 项 GLB 资产测试，校验 20 根必需骨骼、多材质、单蒙皮及 Y 轴站立朝向；Web 测试总数 16 项通过
- Playwright 已验证四款模型加载、演示动作驱动腕/踝/头、原生全屏、无 Fullscreen API 时的手机大屏降级、390px 移动布局无横向溢出及零页面异常
- 根据用户反馈将 3D 默认相机距离从 6.2 拉近到 5.6（默认人物大小 100%），目标高度调为 0.06，保证薄荷/橘猫/机器人全身仍基本完整入镜；新增“3D 画面远近”滑块（5.0～7.2，112%～78%）、百分比显示、恢复默认和 localStorage 记忆，Playwright 验证调整、刷新持久化与重置
- 3D 镜像新增“上半身 / 全身”识别范围，默认上半身并记忆选择；上半身自动构图到头部与躯干，髋膝踝低置信度时生成稳定虚拟髋部、锁定下肢 rest，不再因缺腿关键点中断；头、肩、双臂继续跟随，单侧手臂遮挡时保留有效点
- 新增本地人脸表情模型 `web/vendor/models/face_landmarker.task` 与 `web/mirror-face.js`，映射 `eyeBlinkLeft/Right`、`jawOpen`、`mouthSmileLeft/Right`、`browInnerUp`，隔帧检测并 EMA 平滑/衰减；人脸影像不上传
- 四款 Blender 角色均重新生成并加入同名 6 个 Shape Keys / glTF Morph Targets；简易人偶也增加可眨眼和缩放的嘴部；自定义 GLB 若含 ARKit 等同名表情目标可直接复用，没有时明确提示
- 新增 `getMirrorRuntimeSnapshot()` 只读诊断接口，用于自动化验证表情权重确实写入 Morph Targets；Playwright 验证演示微笑/眨眼、四款模型各 6 通道、虚拟摄像头下 Pose/Face 模型均就绪、模式与缩放、全屏、390px 移动布局零溢出且无 pageerror
- Web 测试增至 21 项（新增表情归一化/平滑与上半身缺失下肢/单臂遮挡测试，GLB 测试增加 Morph Targets 断言）；后端 30 项和 Uni-app 语法检查保持通过
- 针对用户反馈“动作抓取不流畅”优化检测调度与动画：人体和表情模型不再串行等待；推理期间出现的新视频帧会立即处理，不再额外等待下一次 `requestVideoFrameCallback`，并去掉每轮固定 16ms 等待；无新帧时才等待视频回调
- 新增按帧间隔计算的世界坐标阻尼平滑 `smoothWorldPoints()`，补间识别帧之间的动作并抑制关键点抖动；遮挡点暂时保留旧位置但可见度置 0，恢复时不跳变。表情 EMA 也改为 60Hz 基准的帧率无关平滑
- 新增默认开启的“动作优先”开关并记忆选择：降低表情检测频率、无脸时进一步降频、限制渲染 DPR 为 1.5；关闭后使用更高表情频率与 DPR 2。摄像头在动作优先下以 960×540 理想分辨率启动。画面左上角显示渲染 FPS、人体识别次数/秒，鼠标悬停可见推理耗时和表情频率
- 新增 `poseFps`、`faceFps`、`poseInferenceMs`、`faceInferenceMs`、`performanceMode` 运行诊断字段；Playwright 用测试人物影像验证 33 点真实进入 `latestLandmarks`、上半身肩/头/双臂就绪，且无 pageerror。同一台 Mac 的 headful 虚拟摄像头基准中，修正“推理后误等下一帧”使 Pose 调用从约 17 次/秒提升到约 36 次/秒；不同视频源和真人摄像头的实际帧率仍会变化
- Web 测试增至 25 项（新增坐标平滑、遮挡保持、异常跳变和表情帧率无关测试）；后端 30 项、Uni-app 语法检查、四款 GLB 表情通道、390px 移动布局和浏览器运行时回归均通过
- 针对用户反馈“表情也没抓取”修复表情识别调度：人体推理到点会主动让位于表情，人体/人脸模型并行加载，人体模型未就绪时也可独立跑表情；避免 Pose 连续占用导致 Face 循环饥饿
- 表情识别置信度初筛从 0.5 放宽到 0.35；连续推理错误 3 次后自动从 GPU 重建为 CPU 兼容模式，并提供“重试”按钮。新增 faceStatus、faceDetected、faceFps、lastFaceResultAgeMs、raw latestFaceTargets 等诊断状态
- 表情控制台新增六条实时强度条和明确状态：模型加载中、寻找人脸、暂时没看到人脸、已看到人脸、已捕捉表情、加载失败；全身模式提示切换上半身以提高小脸识别率。卡通 Morph 权重增加温和增益，避免数据已识别但面部变化不明显
- Web 测试增至 27 项（新增表情增益、检测间隔测试；GLB 测试不仅检查表情名称，还检查每个 Shape Key 是否存在真实顶点位移）；后端 30 项通过。Playwright 人脸视频实测 faceStatus=detected、faceFps 约 4、眨眼/微笑强度条与 Morph Influences 同步；无人画面实测 no_face 与重拍提示；390px/1280px 布局无横向溢出且零 pageerror
- 用户最新要求“调用火山或者豆包进行样图创作，然后用 Blender 建模生成”：已打开豆包 AI 创作并提交小白熊角色提示词，但页面跳转 `doubao.com/chat/?from_logout=1`，当前 Chrome 豆包为未登录状态；环境变量中也没有 ARK/VOLC/DOUBAO API Key。AI 样图和对应新模型尚未生成，下一步需用户登录豆包或提供火山方舟授权后继续
- Uni-app 四页源码、API/存储/传感器/姿态提供者接口完成 -> `uniapp/`
- Uni-app JS、JSON、Vue SFC 编译校验通过
- 启动、验证、限制与真机待办已写入 -> `README.md`, `uniapp/README.md`

### 未完成 / 未验证
- 移动端未内置真实姿态模型权重；通过 `registerPoseDetector` 接入。
- 真实人体照片、iOS/Android 相机、设备姿态与微信小程序上传需真机测试。
- 六项参考范围仍需专业人员逐条核准。
- 训练动作参照图、云端账户、历史同步和 PDF 导出不在本轮范围。
- 3D 镜像尚未用真实摄像头做真人同步演示（自动化环境无摄像头）；建议用户按说明书用 `Start_3D_Mirror.command` 实际体验。
- 真人眨眼、微笑、张嘴的识别效果尚未经本人摄像头确认；自动化只验证了模型加载、视频流、检测循环和 Morph Targets 写入。
- 豆包/火山样图创作被登录或 API 授权阻塞；不要把尚未实际生成的样图或模型说成已完成。
- 侧面六项指标、`posture_rules.json` 等 PRD V1.1 内容仍未实现。

### 关键决策
- 正面图只测头颈侧倾，不伪造矢状面头前引。
- App 使用重力测倾角，陀螺仪用于支持平台的稳定性增强；不调用 App 不支持的 Uni 陀螺仪 API 假装可用。
- Web 与 API 同源部署；旧静态单页保留，但主流程由 FastAPI 根路径提供。
- 未接入移动端模型时明确回退到标注为“演示数据”的报告，不伪造真实识别。

### 恢复入口
- **首读文件**: `Plan/1_AI_posture_system_plan.md`
- **启动命令**: `cd backend && .venv/bin/uvicorn app.main:app --reload --port 8000`
- **验证命令**: `./install.sh`；或分别运行 `cd backend && .venv/bin/python -m pytest tests -q`、`cd web && npm test`、`cd uniapp && npm run test:syntax`
- **验证路径**: 后端 pytest（30）→ HTTP TestClient → Web Node 测试（29）→ Vue/JS 语法校验 → 浏览器桌面/移动 DOM、控制台遥测与远程命令确认；镜像页用 Playwright 验证零报错、六款模型表情通道、虚拟摄像头与测试人物影像的 Pose/Face 就绪、33 点动作输入、动作驱动、表情强度条、无人脸状态、模式切换和全屏

### GitHub 同步规则
- 远端：`origin` → `https://github.com/zlsgenius-eng/NM999.git`
- 分支：`main`
- 用户要求：每次项目修改完成验证后都必须提交并推送到 GitHub，不要只保留在本机。
- 标准收尾：更新本交接文件 → 运行相关测试 → `git add` → `git commit` → `git push origin main`。
- 当前工作区已配置为同一仓库，可直接提交和推送。

### 阻塞项
- 外部待授权：豆包网页需用户登录，或配置火山方舟/豆包绘图 API Key 后才能继续 AI 样图创作。其余代码无阻塞；移动端真实姿态模型、审核后的参考范围和真机验证必须由设备与专业人员完成。
