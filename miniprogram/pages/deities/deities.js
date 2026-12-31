const api = require('../../utils/api');
const { firstChar, formatYearRange } = require('../../utils/format');
const { buildAltarUrl } = require('../../utils/route');
const { confirmModal, toast } = require('../../utils/ui');

function decorateCustom(item) {
  return Object.assign({}, item, {
    emblem: firstChar(item.name) || '念',
    yearsText: formatYearRange(item.birthYear, item.deathYear),
    offeringCount: Number(item.offeringCount) || 0,
  });
}

function buildFiltered(allPresets, customs, keyword) {
  const key = String(keyword || '').trim().toLowerCase();
  const filteredPresets = !key
    ? allPresets
    : allPresets.filter(function (item) {
        const haystack = [item.name, item.title, item.category, item.blessing, item.description]
          .concat(item.tags || [])
          .join(' ')
          .toLowerCase();
        return haystack.indexOf(key) >= 0;
      });
  const filteredCustoms = !key
    ? customs
    : customs.filter(function (item) {
        const haystack = [item.name, item.relation, item.note, item.yearsText].join(' ').toLowerCase();
        return haystack.indexOf(key) >= 0;
      });
  return { filteredPresets: filteredPresets, filteredCustoms: filteredCustoms };
}

Page({
  data: {
    activeTab: 'preset',
    keyword: '',
    allPresets: [],
    customs: [],
    filteredPresets: [],
    filteredCustoms: [],
    loadState: 'loading',
    errorMessage: '',
    loaded: false,
    demoMode: false,
    deletingId: null,
    skeletonItems: [1, 2, 3, 4],
    tabs: [
      { key: 'preset', label: '预设对象' },
      { key: 'custom', label: '我的对象' },
    ],
  },

  // 未登录时回到登录页（离线体验模式除外）
  ensureLogin() {
    if (api.getToken() || api.isOfflineMode()) {
      return true;
    }
    api.redirectToLogin();
    return false;
  },

  onShow() {
    if (!this.ensureLogin()) {
      return;
    }
    const app = getApp();
    let preferCustom = false;
    if (app.globalData.openCustomTab) {
      app.globalData.openCustomTab = false;
      preferCustom = true;
    }
    if (!this.data.loaded) {
      this.setData({ loadState: 'loading', activeTab: preferCustom ? 'custom' : this.data.activeTab });
    } else if (preferCustom) {
      this.setData({ activeTab: 'custom' });
    }
    this.loadTargets();
  },

  onPullDownRefresh() {
    api.resetDemoMode();
    this.loadTargets({ fromPull: true });
  },

  async loadTargets(options) {
    const opts = options || {};
    try {
      const [deityData, customData] = await Promise.all([api.getDeities(), api.getCustomDeities()]);
      const allPresets = deityData.items || [];
      const customs = (customData.items || []).map(decorateCustom);
      const filtered = buildFiltered(allPresets, customs, this.data.keyword);
      this.setData(
        Object.assign(
          {
            allPresets: allPresets,
            customs: customs,
            loadState: 'ready',
            errorMessage: '',
            loaded: true,
            demoMode: api.isDemoMode(),
          },
          filtered
        )
      );
    } catch (error) {
      if (this.data.loaded) {
        this.setData({ demoMode: api.isDemoMode() });
        toast((error && error.message) || '刷新失败，请稍后重试');
      } else {
        this.setData({
          loadState: 'error',
          errorMessage: (error && error.message) || '暂时无法加载祭拜对象，请稍后重试',
          demoMode: api.isDemoMode(),
        });
      }
    } finally {
      if (opts.fromPull) wx.stopPullDownRefresh();
    }
  },

  onRetry() {
    this.setData({ loadState: 'loading', errorMessage: '' });
    this.loadTargets();
  },

  onBannerRetry() {
    api.resetDemoMode();
    this.setData({ demoMode: false });
    this.loadTargets();
  },

  onTabTap(event) {
    const tab = event.currentTarget.dataset.tab;
    if (!tab || tab === this.data.activeTab) return;
    const filtered = buildFiltered(this.data.allPresets, this.data.customs, this.data.keyword);
    this.setData(Object.assign({ activeTab: tab }, filtered));
  },

  onSearchInput(event) {
    const keyword = event.detail.value || '';
    const filtered = buildFiltered(this.data.allPresets, this.data.customs, keyword);
    this.setData(Object.assign({ keyword: keyword }, filtered));
  },

  onClearSearch() {
    const filtered = buildFiltered(this.data.allPresets, this.data.customs, '');
    this.setData(Object.assign({ keyword: '' }, filtered));
  },

  onAddCustom() {
    wx.navigateTo({
      url: '/pages/custom/custom',
      fail: function () {
        toast('页面打开失败，请重试');
      },
    });
  },

  onPresetTap(event) {
    const index = Number(event.currentTarget.dataset.index);
    const preset = this.data.filteredPresets[index];
    if (!preset) return;
    wx.navigateTo({
      url: buildAltarUrl(preset, 'preset'),
      fail: function () {
        toast('页面打开失败，请重试');
      },
    });
  },

  onCustomTap(event) {
    const index = Number(event.currentTarget.dataset.index);
    const custom = this.data.filteredCustoms[index];
    if (!custom) return;
    wx.navigateTo({
      url: buildAltarUrl(custom, 'custom'),
      fail: function () {
        toast('页面打开失败，请重试');
      },
    });
  },

  onEditCustom(event) {
    if (this.data.deletingId) return;
    const index = Number(event.currentTarget.dataset.index);
    const custom = this.data.filteredCustoms[index];
    if (!custom) return;
    wx.navigateTo({ url: '/pages/custom/custom?id=' + custom.id });
  },

  async onDeleteCustom(event) {
    if (this.data.deletingId) return;
    const index = Number(event.currentTarget.dataset.index);
    const custom = this.data.filteredCustoms[index];
    if (!custom) return;
    const confirmed = await confirmModal({
      title: '删除祭拜对象',
      content: '删除「' + custom.name + '」后，已保存的祭拜记录仍会保留。',
      confirmText: '删除',
      confirmColor: '#a44533',
    });
    if (!confirmed) return;
    this.setData({ deletingId: custom.id });
    try {
      await api.deleteCustomDeity(custom.id);
      toast('已删除，历史记录已保留');
      this.setData({ deletingId: null });
      await this.loadTargets();
    } catch (error) {
      this.setData({ deletingId: null });
      toast((error && error.message) || '删除失败，请稍后重试');
      if (error && error.code === 'CUSTOM_DEITY_NOT_FOUND') {
        await this.loadTargets();
      }
    }
  },
});
