// 后端 API 地址与运行参数。
//
// 按运行环境自动切换接口地址：
//   develop（开发者工具 / 预览 / 真机调试）→ DEV_API_BASE_URL
//   trial / release（体验版 / 正式版）     → PROD_API_BASE_URL
//
// 上线提审前必须完成两件事：
//   1. 把 PROD_API_BASE_URL 换成已备案的 HTTPS 域名（正式版不允许 http，也不允许 IP）；
//   2. 在微信公众平台「开发管理 → 开发设置 → 服务器域名」把该域名加入 request 合法域名。
// develop 环境使用 http://IP 时，需在开发者工具勾选「不校验合法域名、web-view（业务域名）、TLS 版本以及 HTTPS 证书」
// （project.config.json 中 urlCheck=false 已默认关闭该校验）；真机预览需在 vConsole 中打开调试才能请求非合法域名。
module.exports = (function () {
  const DEV_API_BASE_URL = 'http://111.229.194.201/api';

  // 微信云托管（免域名、免备案）：填写环境 ID 与服务名后，小程序改用 callContainer 调用；
  // 留空则继续走 wx.request（需已备案 HTTPS 域名）。
  const CLOUD_ENV_ID = 'shangxiang-api-d3gtzczxw592b96fa';
  const CLOUD_SERVICE_NAME = 'shangxiang-api';
  // 正式 / 体验版接口域名：待替换为已备案的 HTTPS 域名，替换后即可提审。
  const PROD_API_BASE_URL = 'https://api.xiangyunzhu.example.com/api';

  let envVersion = 'develop';
  try {
    const info = typeof wx !== 'undefined' && wx.getAccountInfoSync ? wx.getAccountInfoSync() : null;
    if (info && info.miniProgram && info.miniProgram.envVersion) {
      envVersion = info.miniProgram.envVersion;
    }
  } catch (_) {
    envVersion = 'develop';
  }

  const isProduction = envVersion === 'release' || envVersion === 'trial';

  return {
    API_BASE_URL: isProduction ? PROD_API_BASE_URL : DEV_API_BASE_URL,
    CLOUD_ENV_ID: CLOUD_ENV_ID,
    CLOUD_SERVICE_NAME: CLOUD_SERVICE_NAME,
    ENV_VERSION: envVersion,
    IS_PRODUCTION: isProduction,
    REQUEST_TIMEOUT: 4500,
    // 仅开发环境允许在接口不可达时回退到本机演示数据；体验版 / 正式版必须走真实后端。
    ALLOW_DEMO_FALLBACK: !isProduction,
  };
})();
