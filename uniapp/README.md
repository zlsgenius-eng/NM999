# Align Uni-app 移动端

此目录是 HBuilderX 可直接导入的 Vue 3 / Uni-app 源码，页面覆盖首页、相机拍摄、评估报告和跟练。

## 运行

1. 先在项目根目录启动后端：

   ```bash
   cd backend
   .venv/bin/uvicorn app.main:app --host 0.0.0.0 --port 8000
   ```

2. 在 HBuilderX 中导入 `uniapp` 目录。
3. H5 调试可直接运行；App 或微信小程序真机调试时，把 `common/api.js` 的 `API_BASE_URL` 改成手机可访问的 HTTPS 域名。

## 姿态模型接入

移动端没有内置模型权重。`common/pose.js` 提供真实提供者的注册接口：

```js
import { registerPoseDetector } from "@/common/pose";

registerPoseDetector(async ({ imagePath, width, height }) => {
  // 在 App / 小程序中运行已审核的姿态模型。
  // 返回 MediaPipe 顺序的 33 个归一化点：{ x, y, visibility }。
  return { landmarks };
});
```

未注册提供者时，拍摄页不会伪造识别结果，只提供明确标注为演示的报告入口。

## 真机边界

- H5 使用 `deviceorientation`，iOS 可能要求用户点击后才授权。
- App / 小程序使用加速度计估算相对竖直偏差；具体平台需真机复核。
- 微信小程序上传和请求域名必须为 HTTPS 并完成平台备案配置。
- 手机平面照片不能替代专业测量或医学诊断。
