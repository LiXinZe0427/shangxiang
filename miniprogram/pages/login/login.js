const api = require('../../utils/api');
const config = require('../../utils/config');

const NICKNAME_KEY = 'sx_login_nickname';

Page({
  data: {
    nickname: '',
    submitting: false,
    errorMessage: '',
    agreed: true,
    showOffline: false,
  },

  onLoad() {
    // 已有登录态直接回首页
    if (api.getToken()) {
      wx.switchTab({ url: '/pages/index/index' });
      return;
    }
    this.setData({ showOffline: config.ENV_VERSION === 'develop' });
    let saved = '';
    try {
      saved = wx.getStorageSync(NICKNAME_KEY) || '';
    } catch (_) {
      saved = '';
    }
    if (saved) {
      this.setData({ nickname: saved });
    }
  },

  onNicknameInput(event) {
    this.setData({ nickname: event.detail.value, errorMessage: '' });
  },

  onToggleAgreement() {
    this.setData({ agreed: !this.data.agreed, errorMessage: '' });
  },

  onOpenPrivacy() {
    wx.navigateTo({ url: '/pages/agreement/agreement?type=privacy' });
  },

  onOpenTerms() {
    wx.navigateTo({ url: '/pages/agreement/agreement?type=terms' });
  },

  // 微信免登：wx.login 拿 code，后端用 code 换 openid 并签发登录令牌
  async onWxLogin() {
    if (this.data.submitting) {
      return;
    }
    if (!this.data.agreed) {
      this.setData({ errorMessage: '请先阅读并同意《隐私政策》与《用户协议》' });
      return;
    }
    this.setData({ submitting: true, errorMessage: '' });
    try {
      const nickname = String(this.data.nickname || '').trim();
      const result = await api.loginByWeixin(nickname);
      api.setToken(result && result.token);
      api.setProfile((result && result.user) || null);
      api.setOfflineMode(false);
      try {
        if (nickname) {
          wx.setStorageSync(NICKNAME_KEY, nickname);
        }
      } catch (_) {
        // 缓存异常忽略
      }
      wx.showToast({ title: '登录成功', icon: 'success' });
      setTimeout(() => {
        wx.switchTab({ url: '/pages/index/index' });
      }, 600);
    } catch (error) {
      this.setData({ errorMessage: (error && error.message) || '登录失败，请稍后重试' });
    } finally {
      this.setData({ submitting: false });
    }
  },

  onOfflineTry() {
    api.setOfflineMode(true);
    wx.showToast({ title: '进入离线体验', icon: 'none' });
    setTimeout(() => {
      wx.switchTab({ url: '/pages/index/index' });
    }, 400);
  },
});
