# Align 体态评估

一个可运行的手机影像体态筛查原型。浏览器端用 MediaPipe 提取 33 个人体关键点，FastAPI 负责质量门禁、五项正面几何指标、评分、骨骼叠加与一般性训练方案匹配；另有可直接导入 HBuilderX 的 Uni-app 移动端源码。

> 结果基于手机二维影像估算，仅用于自测、提示和多次对比，不构成医学诊断或治疗建议。

## 已实现

- 首页、引导拍摄、评估报告、跟练、电脑控制五页产品流程。
- 实时相机预览、MediaPipe 33 点骨骼、手机竖直校准、全身入框与稳定检测。
- 前镜头 / 后镜头切换；MediaPipe 模型与 WASM 随项目本地提供，不依赖 Google CDN。
- 手机拍摄页同屏展示手机角度、入框、关键点、稳定时长及五项实时指标。
- 电脑控制台与手机扫码配对，实时查看手机姿态、入框、关键点、稳定与五项指标，并远程开启相机、切换镜头、校准、拍摄。
- 3 秒倒计时、自动拍摄、相册照片分析、明确标注的演示报告。
- 五项指标：头颈侧倾、高低肩、躯干侧倾、骨盆侧倾、膝线偏移。
- 0–100 分段加权评分、关注标签、原图骨骼叠加、雷达图和训练动作匹配。
- 跟练计时、暂停、上一/下一动作与完成状态。
- **3D 动作镜像**：支持上半身/全身两种识别范围；上半身模式无需拍到脚，可驱动头部、双臂，并通过本地人脸模型同步眨眼、微笑、张嘴和抬眉；全身模式支持跳舞、跳高、蹲下、踢腿。支持一键全屏、多款带表情 Morph Targets 的 Blender 卡通人物与自定义 `.glb` 上传；Three.js 与 MediaPipe 全部本地化，人脸影像不上传。
- FastAPI JSON / multipart 两种分析入口；原始图片不在服务端持久化。
- Uni-app 相机壳、重力测倾、真实姿态提供者注册接口、报告与跟练页面。

## 启动完整 Web 应用

### 全新安装

在项目根目录执行：

```bash
chmod +x install.sh
./install.sh
```

脚本会创建 `backend/.venv`、安装 Python 依赖并运行后端与前端测试。需要 Python 3.11+；运行前端纯函数测试还需要 Node.js 18+。

也可以手动安装：

```bash
python3 -m venv backend/.venv
backend/.venv/bin/python -m pip install --upgrade pip
backend/.venv/bin/pip install -r backend/requirements-dev.txt
```

### 启动

```bash
cd backend
.venv/bin/uvicorn app.main:app --reload --port 8000
```

打开 <http://127.0.0.1:8000/>。页面和 API 由同一个 FastAPI 服务提供。

要体验没有真实相机或姿态传感器的完整流程，点击首页的“查看示例报告”，或拍摄页底部的“使用示例数据预览流程”。演示报告会明确显示“演示数据”。

上一版单页实时检测器仍保留在 <http://127.0.0.1:8000/realtime.html>。

## 3D 动作镜像（新功能）

macOS 双击项目根目录的 `Start_3D_Mirror.command`，自动启动服务并打开 `/#mirror` 页面：

1. 进入页面后使用大画面，或点右上角“全屏”（从顶部导航进入时会尝试自动全屏）；
2. 在“人物模型”中切换彩色男孩、彩色女孩、薄荷小人、橘猫、机器人或经典方块人物；
3. “识别范围”默认是**上半身**：靠近镜头，让脸、肩膀和双手入镜即可，不用拍到脚；想跳舞、蹲跳或踢腿时切换为**全身**；
4. 保持“同步人脸表情”开启，人偶会跟随眨眼、微笑和张嘴；控制台的实时强度条可确认是否看到人脸，表情计算在浏览器本地完成；
5. 默认开启“动作优先”：人体动作检测优先，表情检测适当降频，并对动作做低延迟补间平滑；如果设备性能足够，可取消勾选以提高表情频率和画面细腻度；
6. 用“3D 画面远近”滑块放大或拉远人物，默认 100%，选择会保存在当前浏览器；
7. 点“演示动作”先看 3D 人物自己跳舞和眨眼（不需要摄像头）；
8. 点“用摄像头开始”并允许摄像头，站到画面里做动作，3D 人物实时同步；
9. 想换成自己做的 3D 人物：点“上传 .glb 模型”，或用 `tools/blender_make_character.py` 在 Blender 里一键生成全部角色、6 个表情形态键和可编辑源文件；`boy`、`girl` 也可单独重新生成。

详见 `docs/3D动作镜像使用说明.md`。Blender 4.5.9 LTS 已本地安装于 `/Applications/Blender.app`（Intel Mac）。

## 电脑遥控手机测试

macOS 可直接双击项目根目录的 `Start_Phone_Test.command`。启动器会：

1. 检查或启动本地后端；
2. 创建临时 HTTPS 测试地址；
3. 在电脑浏览器打开“电脑控制台”；
4. 在控制台显示手机配对二维码。

手机用相机或微信扫描电脑控制台上的二维码，保持采集页打开。电脑控制台会实时显示：

- 手机俯仰、横滚与竖直状态
- 全身入框高度
- 有效关键点数量
- 站立稳定时长
- 头颈、高低肩、躯干、骨盆、膝线五项实时指标

电脑上还可以远程点击“开启手机相机、切换前后镜头、校准手机竖直、演示校验继续、立即拍摄并分析”。首次使用相机和运动传感器时，手机系统仍可能要求本人在手机上点一次“允许”，并保持屏幕常亮。

如果电脑直接打开 localhost 页面，可手动进入 `/?pc=1#control`，在“手机可访问的网址”中填写手机可访问的 HTTPS 公网地址后生成二维码。

## 验证

后端：

```bash
cd backend
.venv/bin/python -m pytest tests -q
.venv/bin/pip check
.venv/bin/pip-audit --local
```

前端纯函数：

```bash
cd web
npm test
```

Uni-app 脚本与 JSON：

```bash
cd uniapp
npm run test:syntax
```

当前验证结果：

- 后端 `30 passed`。
- Web 纯函数 `7 passed`。
- `pip check` 无依赖冲突，`pip-audit --local` 无已知漏洞。
- 桌面 1440px 与移动 390px 已在真实浏览器渲染；相机在虚拟设备上启动成功，控制台无脚本错误。
- 示例报告、指标列表、雷达图、跟练计时和页面切换已完成浏览器验证。
- 手机拍摄页在 390×844 视口内可同屏看到四项质控与五项实时指标。
- 电脑控制台已完成手机遥测实时显示、在线状态切换与远程命令送达/确认验证。

## Uni-app

`uniapp/` 可直接导入 HBuilderX。详细说明见 [uniapp/README.md](uniapp/README.md)。

移动端没有内置姿态模型权重。模型接入前不会伪造识别结果；`common/pose.js` 提供真实提供者注册接口，页面另有明确标注的演示路径。

真机或微信小程序上线前必须完成：

- 在 iOS / Android / 微信小程序分别实测相机权限、加速度计与屏幕方向。
- 将 API 域名改为已备案的 HTTPS 域名，并配置平台合法域名。
- 接入并审核本机姿态模型，验证模型输出与 COCO-17 映射。
- 完成隐私告知、数据删除与公网鉴权、限流、TLS。

## 页面预览

### 首页

![首页](docs/screenshots/home-desktop.png)

### 评估报告

![评估报告](docs/screenshots/report-desktop.png)

### 跟练

![跟练](docs/screenshots/training-desktop.png)

## 项目结构

```text
.
├── index.html                 # 五页 Web 应用
├── realtime.html              # 独立实时检测页
├── web/                       # 前端样式、关键点映射与浏览器逻辑
├── backend/
│   ├── app/                   # FastAPI、几何、质控、评分、叠加与训练规则
│   └── tests/                 # 30 项后端测试
├── uniapp/                    # Vue 3 / Uni-app 移动端源码
├── Plan/                      # 实施计划
└── docs/screenshots/          # 桌面与移动端验收截图
```

## 接口

- `GET /api/v1/health`
- `GET /api/v1/training-plans`
- `POST /api/v1/control/sessions`：创建电脑控制配对
- `GET /api/v1/control/sessions/{id}`：读取手机实时状态
- `POST /api/v1/control/sessions/{id}/telemetry`：手机上报遥测并领取控制命令
- `POST /api/v1/control/sessions/{id}/commands`：电脑发送远程控制命令
- `POST /api/v1/analyses`：JSON 图片与关键点
- `POST /api/v1/analyses/upload`：multipart 图片与 JSON payload

接口文档：<http://127.0.0.1:8000/docs>

## 已知边界

- 当前只计算正面五项指标，不伪造侧面头前引等矢状面指标。
- 需求稿中的参考范围尚未由康复或骨科专业人员逐条核准。
- 手机照片的角度与厘米换算仍会受站位、距离、镜头畸变和遮挡影响。
- 真实人体照片、真机传感器、iOS/Android 原生相机和微信小程序上传仍需实机验证。
- 训练动作是一般性低负荷建议，不针对个人疼痛或疾病。

## 分享给其他智能体

分享压缩包时不需要附带 `backend/.venv`、缓存或本机临时文件。压缩包内已经包含：

- 全部前后端与 Uni-app 源码
- 自带本地 HTTPS 媒体模型与 WASM
- Python 依赖版本、测试与安装脚本
- 启动器 `Start_Phone_Test.command` 与 `Start_3D_Mirror.command`
- 实施计划、交接说明与验收截图

其他智能体解压后先读 `README.md`，再读 `Plan/1_AI_posture_system_plan.md` 和 `.ai-memory/handoff.md`，执行 `./install.sh` 即可恢复开发环境。
