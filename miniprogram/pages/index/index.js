const api = require('../../utils/api');
const { buildAltarUrl } = require('../../utils/route');
const { formatDateTime } = require('../../utils/format');
const { toast } = require('../../utils/ui');

Page({
  data: {
    loadState: 'loading',
    errorMessage: '',
    demoMode: false,
    presets: [],
    stats: {
      offeringCount: 0,
      wishCount: 0,
    },
    latestWish: null,
    steps: [
      { key: 'choose', mark: '壹', title: '择一对象', desc: '预设或自定义' },
      { key: 'offer', mark: '贰', title: '点香上香', desc: '轻点完成敬奉' },
      { key: 'wish', mark: '叁', title: '祈愿留言', desc: '写下心中所念' },
    ],
  },

  onShow() {
    if (!this.ensureLogin()) {
      return;
    }
    this.loadHome();
  },


  // 未登录时回到登录页（离线体验模式除外）
  ensureLogin() {
    if (api.getToken() || api.isOfflineMode()) {
      return true;
    }
    api.redirectToLogin();
    return false;
  },

  onPullDownRefresh() {
    api.resetDemoMode();
    this.loadHome({ fromPull: true });
  },

  async loadHome(options) {
    const opts = options || {};
    const hasData = this.data.presets.length > 0;
    if (!hasData) {
      this.setData({ loadState: 'loading', errorMessage: '' });
    }
    try {
      const [deityData, offeringData] = await Promise.all([
        api.getDeities(),
        api.getOfferings({ page: 1, pageSize: 3 }),
      ]);
      const items = offeringData.items || [];
      const wishItem = items.find(function (item) {
        return Boolean(item.wishContent);
      });
      const latestWish = wishItem
        ? {
            id: wishItem.id,
            content: wishItem.wishContent,
            deityName: wishItem.deityName,
            emblem: wishItem.emblem,
            theme: wishItem.theme,
            timeText: formatDateTime(wishItem.wishedAt || wishItem.offeredAt),
          }
        : null;
      this.setData({
        loadState: 'ready',
        errorMessage: '',
        demoMode: api.isDemoMode(),
        presets: deityData.items || [],
        stats: offeringData.stats || { offeringCount: 0, wishCount: 0 },
        latestWish: latestWish,
      });
    } catch (error) {
      if (hasData) {
        this.setData({ demoMode: api.isDemoMode() });
        toast(error && error.message ? error.message : '刷新失败，请稍后重试');
      } else {
        this.setData({
          loadState: 'error',
          errorMessage: (error && error.message) || '暂时无法加载内容，请稍后重试',
          demoMode: api.isDemoMode(),
        });
      }
    } finally {
      if (opts.fromPull) wx.stopPullDownRefresh();
    }
  },

  onRetry() {
    this.loadHome();
  },

  onBannerRetry() {
    api.resetDemoMode();
    this.setData({ demoMode: false });
    this.loadHome();
  },

  goDeities() {
    wx.switchTab({ url: '/pages/deities/deities' });
  },

  goRecords() {
    wx.switchTab({ url: '/pages/records/records' });
  },

  onPresetTap(event) {
    const index = Number(event.currentTarget.dataset.index);
    const preset = this.data.presets[index];
    if (!preset) return;
    wx.navigateTo({
      url: buildAltarUrl(preset, 'preset'),
      fail: function () {
        toast('页面打开失败，请重试');
      },
    });
  },
});
