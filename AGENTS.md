# 给接手智能体的快速说明

1. 先阅读 `README.md`、`Plan/1_AI_posture_system_plan.md` 和 `.ai-memory/handoff.md`。
2. 在项目根目录运行 `./install.sh` 恢复 Python 虚拟环境并执行测试。
3. 核心运行入口是 `backend/app/main.py`，浏览器应用入口是 `index.html` 与 `web/app.js`。
4. 当前实际可用流程为正面单图评估；侧面、视频防抖、数据库、账号、云端同步、PDF 和移动端真实姿态模型尚未完成。
5. MediaPipe 浏览器端模型与 WASM 已放在 `web/vendor/`，不要再改回依赖 Google Storage 或外部 CDN。
6. 任何结果文案都必须保留“手机影像估算、仅供健康管理与运动参考、不作为医学诊断依据”的边界。
7. 修改后端算法或接口后，至少运行：

   ```bash
   cd backend
   .venv/bin/python -m pytest tests -q
   ```

8. 修改 Web 关键点映射或几何纯函数后，运行：

   ```bash
   cd web
   npm test
   ```

9. 修改 Uni-app 后，检查 JS、JSON 与 Vue SFC 模板/脚本。
10. 重要变更完成后更新 `.ai-memory/handoff.md`。
11. 每次代码或文档修改都必须同步到 GitHub：运行相关测试，将预期修改提交到 `main`，并执行 `git push origin main`。
12. 远端仓库为 `https://github.com/zlsgenius-eng/NM999.git`。除非用户当次明确要求不要推送，否则不要把修改只留在本机。
