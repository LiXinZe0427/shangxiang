try {
  // 发布时由 WorkBuddy 上传副本自动注入应用 ID，请保留占位符原样。
  require('@tencent-ai/workbuddy-analytics').init({ applicationId: '__WORKBUDDY_APPLICATION_ID__' });
} catch (_) {}

App({
  globalData: {
    appName: '香云柱',
    demoMode: false,
    openCustomTab: false,
    token: '',
    user: null,
  },

  onLaunch() {
    const config = require('./utils/config');
    // 使用 wx.cloud.callContainer 前必须初始化云能力（全局执行一次）
    if (config.CLOUD_ENV_ID && typeof wx !== 'undefined' && wx.cloud && typeof wx.cloud.init === 'function') {
      try {
        wx.cloud.init({ env: config.CLOUD_ENV_ID, traceUser: true });
      } catch (_) {
        // 初始化失败时请求层会走 wx.request 或给出网络错误提示
      }
    }
    // 读取本机登录态，供页面判断是否需要回到登录页
    const api = require('./utils/api');
    this.globalData.token = api.getToken();
    this.globalData.user = api.getProfile();
  },
});
