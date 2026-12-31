const api = require('../../utils/api');
const { formatDateTime } = require('../../utils/format');
const { buildRecordAltarUrl } = require('../../utils/route');
const { toast } = require('../../utils/ui');

const PAGE_SIZE = 10;
const FILTERS = [
  { key: 'all', label: '全部' },
  { key: 'wish', label: '有祈愿' },
  { key: 'nowish', label: '未留言' },
];

function decorateRecord(item) {
  return Object.assign({}, item, {
    timeText: formatDateTime(item.offeredAt),
    wishTimeText: formatDateTime(item.wishedAt),
    altarUrl: buildRecordAltarUrl(item),
    hasWish: Boolean(item.wishContent),
  });
}

Page({
  data: {
    filters: FILTERS,
    filter: 'all',
    items: [],
    stats: {
      offeringCount: 0,
      wishCount: 0,
    },
    pagination: {
      page: 1,
      pageSize: PAGE_SIZE,
      total: 0,
      totalPages: 0,
      hasMore: false,
    },
    loadState: 'loading',
    loaded: false,
    loadingMore: false,
    errorMessage: '',
    demoMode: false,
    skeletonItems: [1, 2, 3],
  },

  onLoad() {
    this.requestSeq = 0;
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
    this.loadFirst();
  },

  onPullDownRefresh() {
    api.resetDemoMode();
    this.loadFirst({ fromPull: true });
  },

  onReachBottom() {
    this.loadMore();
  },

  async loadFirst(options) {
    const opts = options || {};
    const seq = (this.requestSeq = (this.requestSeq || 0) + 1);
    const filter = this.data.filter;
    if (opts.showLoading || !this.data.loaded) {
      this.setData({ loadState: 'loading', errorMessage: '' });
    }
    try {
      const data = await api.getOfferings({ page: 1, pageSize: PAGE_SIZE, filter: filter });
      if (seq !== this.requestSeq) return;
      this.applyPage(data, false);
    } catch (error) {
      if (seq !== this.requestSeq) return;
      if (this.data.loaded && !opts.showLoading && !opts.fromPull) {
        this.setData({ demoMode: api.isDemoMode(), loadingMore: false });
        toast((error && error.message) || '刷新失败，请稍后重试');
      } else if (this.data.loaded && opts.fromPull) {
        this.setData({ demoMode: api.isDemoMode() });
        toast((error && error.message) || '刷新失败，请稍后重试');
      } else {
        this.setData({
          loadState: 'error',
          errorMessage: (error && error.message) || '暂时无法加载祭拜记录，请稍后重试',
          demoMode: api.isDemoMode(),
        });
      }
    } finally {
      if (opts.fromPull) wx.stopPullDownRefresh();
    }
  },

  applyPage(data, append) {
    const incoming = (data.items || []).map(decorateRecord);
    const items = append ? this.data.items.concat(incoming) : incoming;
    const pagination = data.pagination || {
      page: 1,
      pageSize: PAGE_SIZE,
      total: items.length,
      totalPages: 1,
      hasMore: false,
    };
    this.setData({
      items: items,
      stats: data.stats || { offeringCount: 0, wishCount: 0 },
      pagination: pagination,
      loadState: 'ready',
      loaded: true,
      loadingMore: false,
      errorMessage: '',
      demoMode: api.isDemoMode(),
    });
  },

  async loadMore() {
    if (this.data.loadingMore || this.data.loadState !== 'ready' || !this.data.pagination.hasMore) {
      return;
    }
    const seq = this.requestSeq;
    const filter = this.data.filter;
    const nextPage = this.data.pagination.page + 1;
    this.setData({ loadingMore: true });
    try {
      const data = await api.getOfferings({ page: nextPage, pageSize: PAGE_SIZE, filter: filter });
      if (seq !== this.requestSeq || filter !== this.data.filter) return;
      this.applyPage(data, true);
    } catch (error) {
      if (seq !== this.requestSeq) return;
      this.setData({ loadingMore: false, demoMode: api.isDemoMode() });
      toast((error && error.message) || '加载更多失败，请稍后重试');
    }
  },

  onLoadMoreTap() {
    this.loadMore();
  },

  onRetry() {
    this.loadFirst({ showLoading: true });
  },

  onBannerRetry() {
    api.resetDemoMode();
    this.setData({ demoMode: false });
    this.loadFirst({ showLoading: true });
  },

  onFilterTap(event) {
    const key = event.currentTarget.dataset.key;
    if (!key || key === this.data.filter) return;
    this.requestSeq = (this.requestSeq || 0) + 1;
    this.setData({
      filter: key,
      items: [],
      loadState: 'loading',
      loadingMore: false,
      errorMessage: '',
      pagination: Object.assign({}, this.data.pagination, { page: 1, hasMore: false }),
    });
    this.loadFirst({ showLoading: true });
  },

  onClearFilter() {
    this.requestSeq = (this.requestSeq || 0) + 1;
    this.setData({
      filter: 'all',
      items: [],
      loadState: 'loading',
      loadingMore: false,
      errorMessage: '',
      pagination: Object.assign({}, this.data.pagination, { page: 1, hasMore: false }),
    });
    this.loadFirst({ showLoading: true });
  },

  onGoDeities() {
    wx.switchTab({ url: '/pages/deities/deities' });
  },

  onAltarFromRecord(event) {
    const index = Number(event.currentTarget.dataset.index);
    const item = this.data.items[index];
    if (!item || !item.altarUrl) return;
    wx.navigateTo({
      url: item.altarUrl,
      fail: function () {
        toast('页面打开失败，请重试');
      },
    });
  },
});
