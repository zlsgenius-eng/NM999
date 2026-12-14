## Handoff Checkpoint

**更新时间**: 2026-12-14 21:15
**当前目标**: 交付 AI 智能体态识别系统全栈原型
**当前阶段**: 可运行原型已交付；真实移动端模型与真机验证待接入
**完成度**: 原型主线约 90%

### 已完成
- 后端质量门禁、五项几何指标、评分、训练规则、PNG 叠加、JSON/multipart API 完成 -> `backend/app/`
- 30 项后端测试通过；`pip check` 与 `pip-audit --local` 通过
- 四页 Web 应用完成：首页、拍摄质控、报告、跟练 -> `index.html`, `web/`
- 浏览器端接入 MediaPipe 33 点、前/后镜头切换、重力/加速度计校准、3 秒倒计时、相册分析和演示路径
- MediaPipe 浏览器运行时、WASM 和 Lite 模型已本地化到 `web/vendor/`，手机无需访问 Google CDN
- 手机拍摄页新增同屏检测总览：手机角度、入框、关键点、稳定时长和五项实时指标
- 新增电脑控制台：手机扫码配对后实时回传角度、入框、关键点、稳定和五项指标；电脑可远程开关相机、切换镜头、校准、演示校验和拍摄
- 控制会话使用内存 TTL 存储，不持久化影像或遥测；电脑轮询状态、手机每 700ms 回传并确认命令
- `Start_Phone_Test.command` 改为生成 HTTPS 通道后自动打开电脑控制台并显示配对二维码
- 示例报告、雷达图、骨骼叠加、关注标签和跟练计时已通过浏览器验证
- 桌面 1440px 与移动 390px 截图与布局检查完成 -> `docs/screenshots/`
- Web 纯函数 7 项测试通过 -> `web/test/core.test.mjs`
- Uni-app 四页源码、API/存储/传感器/姿态提供者接口完成 -> `uniapp/`
- Uni-app JS、JSON、Vue SFC 编译校验通过
- 启动、验证、限制与真机待办已写入 -> `README.md`, `uniapp/README.md`

### 未完成 / 未验证
- 移动端未内置真实姿态模型权重；通过 `registerPoseDetector` 接入。
- 真实人体照片、iOS/Android 相机、设备姿态与微信小程序上传需真机测试。
- 六项参考范围仍需专业人员逐条核准。
- 训练动作参照图、云端账户、历史同步和 PDF 导出不在本轮范围。

### 关键决策
- 正面图只测头颈侧倾，不伪造矢状面头前引。
- App 使用重力测倾角，陀螺仪用于支持平台的稳定性增强；不调用 App 不支持的 Uni 陀螺仪 API 假装可用。
- Web 与 API 同源部署；旧静态单页保留，但主流程由 FastAPI 根路径提供。
- 未接入移动端模型时明确回退到标注为“演示数据”的报告，不伪造真实识别。

### 恢复入口
- **首读文件**: `Plan/1_AI_posture_system_plan.md`
- **启动命令**: `cd backend && .venv/bin/uvicorn app.main:app --reload --port 8000`
- **验证命令**: `./install.sh`；或分别运行 `cd backend && .venv/bin/python -m pytest tests -q`、`cd web && npm test`、`cd uniapp && npm run test:syntax`
- **验证路径**: 后端 pytest（30）→ HTTP TestClient → Web Node 测试（7）→ Vue SFC 校验 → 浏览器桌面/移动 DOM、控制台遥测与远程命令确认

### GitHub 同步规则
- 远端：`origin` → `https://github.com/zlsgenius-eng/NM999.git`
- 分支：`main`
- 用户要求：每次项目修改完成验证后都必须提交并推送到 GitHub，不要只保留在本机。
- 标准收尾：更新本交接文件 → 运行相关测试 → `git add` → `git commit` → `git push origin main`。
- 当前工作区已配置为同一仓库，可直接提交和推送。

### 阻塞项
- 无代码级外部阻塞；移动端真实姿态模型、审核后的参考范围和真机验证必须由设备与专业人员完成。
