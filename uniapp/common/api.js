// 手机真机与小程序必须把这里替换为已备案的 HTTPS 域名，并在平台后台配置 request/uploadFile 合法域名。
export const API_BASE_URL = "http://127.0.0.1:8000";

function request({ path, method = "GET", data, timeout = 45000 }) {
  return new Promise((resolve, reject) => {
    uni.request({
      url: `${API_BASE_URL}${path}`,
      method,
      data,
      timeout,
      header: {
        Accept: "application/json",
        ...(data ? { "Content-Type": "application/json" } : {}),
      },
      success(response) {
        if (response.statusCode >= 200 && response.statusCode < 300) {
          resolve(response.data);
          return;
        }
        reject(createApiError(response.data, response.statusCode));
      },
      fail(error) {
        reject(new Error(error.errMsg || "无法连接分析服务"));
      },
    });
  });
}

function createApiError(body, statusCode) {
  const error = new Error(body?.message || `分析服务返回 HTTP ${statusCode}`);
  error.statusCode = statusCode;
  error.code = body?.code || "REQUEST_FAILED";
  error.details = body?.details || [];
  return error;
}

export function getHealth() {
  return request({ path: "/api/v1/health", timeout: 6000 });
}

export function getTrainingCatalog() {
  return request({ path: "/api/v1/training-plans" });
}

export function analyzeJson(payload) {
  return request({
    path: "/api/v1/analyses",
    method: "POST",
    data: payload,
  });
}

export function analyzeUpload({ filePath, payload }) {
  return new Promise((resolve, reject) => {
    uni.uploadFile({
      url: `${API_BASE_URL}/api/v1/analyses/upload`,
      filePath,
      name: "image",
      formData: {
        payload: JSON.stringify(payload),
      },
      timeout: 60000,
      success(response) {
        let body;
        try {
          body = typeof response.data === "string" ? JSON.parse(response.data) : response.data;
        } catch {
          reject(new Error("分析服务返回了无法读取的数据。"));
          return;
        }
        if (response.statusCode >= 200 && response.statusCode < 300) {
          resolve(body);
          return;
        }
        reject(createApiError(body, response.statusCode));
      },
      fail(error) {
        reject(new Error(error.errMsg || "照片上传失败"));
      },
    });
  });
}

export function explainApiError(error) {
  if (error?.code === "QUALITY_FAILED") {
    const details = (error.details || []).map((item) => item.message).filter(Boolean);
    return details.length ? `照片未通过质控：${details.join(" ")}` : error.message;
  }
  if (error?.code === "IMAGE_TOO_LARGE" || error?.code === "INVALID_IMAGE") {
    return "图片无法处理，请选择小于 10 MiB 的 JPEG、PNG 或 WebP 原图。";
  }
  return error?.message || "分析失败，请稍后重试。";
}
