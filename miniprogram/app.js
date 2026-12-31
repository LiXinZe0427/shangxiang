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
    // 读取本机登录态，供页面判断是否需要回到登录页
    const api = require('./utils/api');
    this.globalData.token = api.getToken();
    this.globalData.user = api.getProfile();
  },
});
