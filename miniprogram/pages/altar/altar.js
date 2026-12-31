const api = require('../../utils/api');
const { charLength, firstChar, formatDateTime, pad, trimText } = require('../../utils/format');
const { normalizeTheme } = require('../../utils/route');
const { toast, vibrateLight } = require('../../utils/ui');
const woodfish = require('../../utils/woodfish');
const sceneFx = require('../../utils/scene-fx');

// 3D 视差：手指在场景上滑动时的最大倾斜角（度）
const TILT_MAX = 7;
const TILT_SENSITIVITY = 0.045;

const STEP_DEFS = [
  { key: 'wish', label: '祈愿' },
  { key: 'light', label: '点香' },
  { key: 'offer', label: '上香' },
];

const BURN_TICK_MS = 500;

// 求签方向默认值；后端返回 directions 后以后端为准（服务端白名单权威）。
const FORTUNE_DIRECTIONS = [
  { code: 'love', label: '姻缘' },
  { code: 'career', label: '事业' },
  { code: 'peace', label: '平安' },
  { code: 'wealth', label: '财运' },
  { code: 'study', label: '学业' },
  { code: 'family', label: '家宅' },
];

function emptyCenser() {
  return {
    id: 0,
    status: 'idle',
    burnDurationSeconds: 1800,
    burningStartedAt: null,
    burningEndsAt: null,
    remainingSeconds: 0,
    remainingMs: 0,
    currentOfferingId: null,
    currentOfferingName: '',
    currentOfferingEmblem: '',
    currentOfferingTheme: 'ink',
  };
}

function buildSteps(phase, wishConfirmed) {
  const doneCount = phase === 'idle'
    ? (wishConfirmed ? 1 : 0)
    : phase === 'lit' ? 2 : 3;
  return STEP_DEFS.map(function (step, index) {
    let state = 'todo';
    if (index < doneCount) state = 'done';
    else if (index === doneCount) state = 'current';
    return { key: step.key, label: step.label, state: state };
  });
}

// 把服务端香灰视图转成动态香炉的视觉参数（0-50，炉内灰 → 供桌灰 → 满灰锁定）
function decorateAsh(raw) {
  const source = raw || {};
  const max = Number(source.max) || 50;
  const count = Math.max(0, Math.min(max, Number(source.count) || 0));
  const censerLevel = Math.max(0, Math.min(1, Number(source.censerLevel) || 0));
  const tableLevel = Math.max(0, Math.min(1, Number(source.tableLevel) || 0));
  const full = count >= max;
  const tableWidth = tableLevel <= 0 ? 0 : Math.round(30 + tableLevel * 64);
  const tableHeight = tableLevel <= 0 ? 0 : Math.round(24 + tableLevel * 70);
  let stageText = '炉净无灰，可敬清香';
  if (full) stageText = '香灰已满，清理后方可上香';
  else if (tableLevel > 0) stageText = '炉内已满，香灰落至供桌';
  else if (count > 0) stageText = '香灰渐积于炉内';
  return Object.assign({}, source, {
    count: count,
    max: max,
    censerLevel: censerLevel,
    tableLevel: tableLevel,
    full: full,
    needClean: full,
    progressPercent: Math.round(count / max * 100),
    censerMoundWidth: count === 0 ? 0 : Math.round(36 + censerLevel * 54),
    censerMoundHeightPct: count === 0 ? 0 : Math.round(22 + censerLevel * 66),
    tableMoundWidth: tableWidth,
    tableMoundHeightPct: tableHeight,
    tableMoundWidthSide: Math.round(tableWidth * 0.62),
    tableMoundHeightSide: Math.round(tableHeight * 0.72),
    tableMoundWidthSide2: Math.round(tableWidth * 0.54),
    tableMoundHeightSide2: Math.round(tableHeight * 0.66),
    tableOpacity: tableLevel === 0 ? 0 : Number((0.45 + tableLevel * 0.5).toFixed(2)),
    speckOpacity: tableLevel === 0 ? 0 : Number((0.35 + tableLevel * 0.6).toFixed(2)),
    stageText: stageText,
  });
}

const EMPTY_ASH = decorateAsh({ count: 0, max: 50, stage: 'empty', censerLevel: 0, tableLevel: 0, full: false, needClean: false });

// 场景由「香炉状态 + 仪式阶段」共同决定：
// - burning：三支香已入炉，香体随燃烧进度缩短、香灰增长、炉烟升起；
// - lit：香已点燃、尚未上香（悬于炉口上方）；
// - is-burned-out：香已燃尽，火星熄灭、炉中只剩余灰。
function getSceneInfo(censerStatus, phase) {
  if (censerStatus === 'burning') {
    return {
      sceneClass: 'is-lit is-offered is-burning',
      sceneCaption: phase === 'idle' ? '炉中清香尚在燃烧，请静候燃尽' : '清香已敬，炉烟袅袅',
    };
  }
  if (phase === 'lit') {
    return { sceneClass: 'is-lit', sceneCaption: '香已点燃，轻点「上香」敬奉' };
  }
  if (phase === 'done') {
    return { sceneClass: 'is-lit is-offered is-burned-out', sceneCaption: '一炷清香，已燃尽归于宁静' };
  }
  return { sceneClass: '', sceneCaption: '炉中清香未燃，静候一念诚心' };
}

// 剩余时间：不足 1 小时显示 MM:SS（如 30:00），超过 1 小时显示 H:MM:SS
function formatRemaining(totalSeconds) {
  const seconds = Math.max(0, Math.ceil(Number(totalSeconds) || 0));
  if (seconds >= 3600) {
    const h = Math.floor(seconds / 3600);
    const m = Math.floor((seconds % 3600) / 60);
    const s = seconds % 60;
    return h + ':' + pad(m) + ':' + pad(s);
  }
  return pad(Math.floor(seconds / 60)) + ':' + pad(seconds % 60);
}

function formatDuration(totalSeconds) {
  const seconds = Math.max(1, Math.round(Number(totalSeconds) || 0));
  if (seconds >= 3600) {
    const h = Math.floor(seconds / 3600);
    const m = Math.floor((seconds % 3600) / 60);
    return m > 0 ? h + ' 小时 ' + m + ' 分钟' : h + ' 小时';
  }
  if (seconds >= 60) {
    const m = Math.floor(seconds / 60);
    const s = seconds % 60;
    return s > 0 ? m + ' 分 ' + s + ' 秒' : m + ' 分钟';
  }
  return seconds + ' 秒';
}

// 木鱼展示用的乐观进度（规则来自 utils/woodfish，与服务端、演示模式共用同一份）。
// 停手或活跃窗口过期后，连击次数归零、倍率立即回落 1×，不展示历史累计次数。
function woodfishPatchFor(taps, active) {
  const normalized = active ? woodfish.normalizeTaps(taps) : 0;
  const multiplier = active ? woodfish.multiplierFor(normalized) : woodfish.RULES.baseMultiplier;
  return {
    woodfishActive: Boolean(active),
    woodfishShownTaps: normalized,
    woodfishShownMultiplier: multiplier,
    woodfishTapsToNextShown: active && normalized < woodfish.RULES.maxTaps
      ? woodfish.RULES.tapsPerStep - (normalized % woodfish.RULES.tapsPerStep)
      : 0,
    woodfishNextMultiplier: active ? woodfish.nextMultiplierFor(normalized) : null,
  };
}

function safeDecode(value) {
  if (value === undefined || value === null) return '';
  try {
    return decodeURIComponent(String(value));
  } catch (_) {
    return String(value);
  }
}

function parseTarget(options) {
  const opts = options || {};
  const type = opts.type === 'preset' || opts.type === 'custom' ? opts.type : '';
  const idText = safeDecode(opts.id);
  const id = /^[1-9]\d{0,15}$/.test(idText) ? Number(idText) : 0;
  const name = trimText(safeDecode(opts.name));
  if (!type || !id || !name) return null;
  const emblem = firstChar(safeDecode(opts.emblem)) || firstChar(name) || '念';
  const title = trimText(safeDecode(opts.title)) || (type === 'custom' ? '先人' : '诚心敬奉');
  const blessing =
    trimText(safeDecode(opts.blessing)) ||
    (type === 'custom' ? '愿思念有寄，岁月长安' : '愿心有所安，念有所寄');
  const rawSlug = safeDecode(opts.slug).toLowerCase();
  return {
    type: type,
    id: id,
    name: name,
    title: title,
    emblem: emblem,
    theme: normalizeTheme(safeDecode(opts.theme)),
    blessing: blessing,
    slug: type === 'preset' && /^[a-z0-9-]{1,30}$/.test(rawSlug) ? rawSlug : '',
    description: trimText(safeDecode(opts.description || '')),
    tags: [],
  };
}

function decorateFortune(fortune) {
  if (!fortune) return null;
  return Object.assign({}, fortune, {
    drawnAtText: formatDateTime(fortune.drawnAt),
    claimedAtText: formatDateTime(fortune.claimedAt),
  });
}

function normalizeWish(value) {
  return String(value || '')
    .replace(/\r\n?/g, '\n')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

Page({
  data: {
    valid: true,
    ready: false,
    target: {
      type: '',
      id: 0,
      name: '',
      title: '',
      emblem: '',
      theme: 'ink',
      blessing: '',
      slug: '',
      description: '',
      tags: [],
    },
    phase: 'idle',
    censerStatus: 'loading',
    censerError: '',
    censer: emptyCenser(),
    // 香灰累积（自上次清理以来燃尽的香数，0-50；50 铺满锁定上香）
    ash: EMPTY_ASH,
    ashCleaning: false,
    ashCleanAnim: false,
    censerPolish: false,
    ashError: '',
    burnDurationText: '30 分钟',
    burnRemainingText: '30:00',
    burnPercent: '0.0',
    burnPercentText: 0,
    stickAshPercent: '0.00',
    stickRemainPercent: '100.00',
    sceneClass: '',
    sceneCaption: '炉中清香未燃，静候一念诚心',
    steps: buildSteps('idle', false),
    busy: false,
    busyLabel: '',
    offeringId: null,
    offeredAtText: '',
    wishDraft: '',
    wishLength: 0,
    wishConfirmed: false,
    wishModalOpen: false,
    wishModalDraft: '',
    wishModalLength: 0,
    wishModalError: '',
    wishSaved: false,
    wishContent: '',
    wishAtText: '',
    errorMessage: '',
    demoMode: false,
    // 敲木鱼（当前这次燃烧）
    woodfishActive: false,
    woodfishShownTaps: 0,
    woodfishShownMultiplier: 1,
    woodfishTapsToNextShown: 10,
    woodfishNextMultiplier: 1.5,
    knocking: false,
    knockAnim: false,
    woodfishError: '',
    // 今日幸运签（仅预设角色；香燃尽后开放，按账号×角色×北京时间自然日）
    fortuneState: 'loading',
    fortuneRawState: 'loading',
    fortuneError: '',
    fortune: null,
    fortuneDate: '',
    fortuneDirections: FORTUNE_DIRECTIONS,
    fortuneDirection: '',
    fortuneDirectionLabel: '',
    fortuneBusy: false,
    fortuneBusyLabel: '',
    // 左右滑动互动面板：woodfish（左） / fortune（右）
    activeTab: 'woodfish',
    sideHeight: 760,
    // 3D 视差倾角
    sceneRx: 0,
    sceneRy: 0,
    sceneDragging: false,
  },

  onLoad(options) {
    this.serverOffsetMs = 0;
    this.burnCtx = null;
    this.burnTimer = null;
    this.burnCompleting = false;
    this.censerLoading = false;
    this.censerLoadedOnce = false;
    this.censerSeq = 0;
    this.roleSeq = 0;
    this.fortuneLoading = false;
    this.fortuneSeq = 0;
    this.fortuneLoadedOnce = false;
    this.knockPending = 0;
    this.knockFlushTimer = null;
    this.knockFlushing = false;
    this.knockAnimOnTimer = null;
    this.knockAnimOffTimer = null;
    this.woodfishDecayTimer = null;
    this.woodfishActiveUntilMs = 0;
    this.pageActive = true;

    const target = parseTarget(options || {});
    if (!target) {
      this.setData({ valid: false, ready: false });
      return;
    }
    this.setData({
      valid: true,
      ready: true,
      target: target,
      phase: 'idle',
      censerStatus: 'loading',
      censerError: '',
      censer: emptyCenser(),
      burnDurationText: formatDuration(1800),
      burnRemainingText: '30:00',
      burnPercent: '0.0',
      burnPercentText: 0,
      stickAshPercent: '0.00',
      stickRemainPercent: '100.00',
      sceneClass: '',
      sceneCaption: '炉中清香未燃，静候一念诚心',
      steps: buildSteps('idle', false),
      ash: EMPTY_ASH,
      ashCleaning: false,
      ashCleanAnim: false,
      censerPolish: false,
      busy: false,
      busyLabel: '',
      offeringId: null,
      offeredAtText: '',
      wishDraft: '',
      wishLength: 0,
      wishConfirmed: false,
      wishModalOpen: false,
      wishModalDraft: '',
      wishModalLength: 0,
      wishModalError: '',
      wishSaved: false,
      wishContent: '',
      wishAtText: '',
      errorMessage: '',
      demoMode: api.isDemoMode(),
      woodfishActive: false,
      woodfishShownTaps: 0,
      knocking: false,
      knockAnim: false,
      woodfishError: '',
      fortuneState: target.type === 'preset' ? 'loading' : 'hidden',
      fortuneRawState: target.type === 'preset' ? 'loading' : 'hidden',
      fortuneError: '',
      fortune: null,
      fortuneDate: '',
      fortuneDirections: FORTUNE_DIRECTIONS,
      fortuneDirection: '',
      fortuneDirectionLabel: '',
      fortuneBusy: false,
      fortuneBusyLabel: '',
      activeTab: 'woodfish',
      sceneRx: 0,
      sceneRy: 0,
      sceneDragging: false,
    });
    // 香炉状态：可能空闲，也可能上一炷香仍在燃烧；角色资料与幸运签并行加载，互不阻塞
    this.loadCenser();
    this.loadRoleProfile();
    if (target.type === 'preset') this.loadFortune();
  },

  onReady() {
    this.initSceneFx();
  },

  // ========== 角色专属粒子与环境光效 ==========
  initSceneFx() {
    if (this.fx || !this.data.ready) return;
    if (typeof wx === 'undefined' || typeof wx.createSelectorQuery !== 'function') return;
    const query = wx.createSelectorQuery().in(this);
    query
      .select('#fx-canvas')
      .fields({ node: true, size: true, rect: true })
      .exec((res) => {
        const item = res && res[0];
        if (!item || !item.node || !item.width || !item.height) return;
        let dpr = 2;
        try {
          const info = wx.getWindowInfo ? wx.getWindowInfo() : wx.getSystemInfoSync();
          dpr = Math.min(3, Math.max(1, info.pixelRatio || 2));
        } catch (_) {
          dpr = 2;
        }
        try {
          this.fx = sceneFx.createFx(item.node, {
            width: item.width,
            height: item.height,
            dpr: dpr,
            slug: this.data.target.slug || '',
          });
          this.fxRect = { width: item.width, height: item.height };
          if (this.pageActive !== false) {
            this.fx.start();
          }
        } catch (error) {
          this.fx = null;
          this.fxError = String((error && error.message) || error);
        }
      });
  },

  destroySceneFx() {
    if (this.fx) {
      this.fx.stop();
      this.fx.clear();
      this.fx = null;
    }
  },

  // 上香成功：触发角色专属爆发粒子（财神撒元宝、观音莲光、关圣火星……）
  triggerSceneBurst() {
    if (!this.fx) return;
    const rect = this.fxRect || { width: 300, height: 400 };
    this.fx.burst({ x: rect.width / 2, y: rect.height * 0.66 });
  },

  // ========== 3D 视差：手指在场景上滑动时倾斜 ==========
  onSceneTouchStart(event) {
    const touch = event.touches && event.touches[0];
    if (!touch) return;
    this.sceneTouch = { x: touch.clientX, y: touch.clientY, rx: this.data.sceneRx, ry: this.data.sceneRy };
    this.setData({ sceneDragging: true });
  },

  onSceneTouchMove(event) {
    const touch = event.touches && event.touches[0];
    const start = this.sceneTouch;
    if (!touch || !start) return;
    const dx = touch.clientX - start.x;
    const dy = touch.clientY - start.y;
    const clamp = function (value) {
      return Math.max(-TILT_MAX, Math.min(TILT_MAX, value));
    };
    this.setData({
      sceneRy: clamp(start.ry + dx * TILT_SENSITIVITY),
      sceneRx: clamp(start.rx - dy * TILT_SENSITIVITY),
    });
  },

  onSceneTouchEnd() {
    this.sceneTouch = null;
    this.setData({ sceneRx: 0, sceneRy: 0, sceneDragging: false });
  },

  // ========== 左右滑动互动面板 ==========
  // 面板高度按两侧内容自适应：取木鱼 / 求签两块内容中较高者，切换时不跳动
  measureSidePanel() {
    if (!this.data.ready) return;
    if (typeof wx === 'undefined' || typeof wx.createSelectorQuery !== 'function') return;
    if (this.sideMeasureTimer) {
      clearTimeout(this.sideMeasureTimer);
      this.sideMeasureTimer = null;
    }
    this.sideMeasureTimer = setTimeout(() => {
      this.sideMeasureTimer = null;
      let windowWidth = 375;
      try {
        const info = wx.getWindowInfo ? wx.getWindowInfo() : wx.getSystemInfoSync();
        if (info && info.windowWidth) windowWidth = info.windowWidth;
      } catch (_) {
        windowWidth = 375;
      }
      const query = wx.createSelectorQuery().in(this);
      query.selectAll('.side-content').boundingClientRect((rects) => {
        if (!rects || !rects.length) return;
        let maxPx = 0;
        for (let i = 0; i < rects.length; i += 1) {
          if (rects[i] && rects[i].height > maxPx) maxPx = rects[i].height;
        }
        if (!maxPx) return;
        const rpx = Math.ceil((maxPx * 750) / windowWidth);
        const height = Math.max(360, Math.min(1400, rpx));
        if (Math.abs(height - this.data.sideHeight) > 8) {
          this.setData({ sideHeight: height });
        }
      }).exec();
    }, 80);
  },

  onSwitchTab(event) {
    const tab = event.currentTarget && event.currentTarget.dataset ? event.currentTarget.dataset.tab : '';
    if (tab !== 'woodfish' && tab !== 'fortune') return;
    if (this.data.activeTab === tab) return;
    this.setData({ activeTab: tab });
  },

  onSideSwiperChange(event) {
    const index = event && event.detail ? event.detail.current : 0;
    const tab = index === 1 ? 'fortune' : 'woodfish';
    if (this.data.activeTab !== tab) {
      this.setData({ activeTab: tab });
    }
  },

  onShow() {
    this.pageActive = true;
    if (this.fx) this.fx.start();
    if (!this.data.ready || !this.censerLoadedOnce) return;
    // 从后台或其他页面返回：静默向服务端校准香炉状态、幸运签状态与时间
    this.loadCenser({ silent: true });
    if (this.data.target.type === 'preset') this.loadFortune({ silent: true });
  },

  onHide() {
    this.pageActive = false;
    if (this.fx) this.fx.stop();
    this.stopBurnTimer();
    this.clearKnockTimers();
    this.knockPending = 0;
  },

  onUnload() {
    this.pageActive = false;
    this.censerSeq += 1;
    this.roleSeq += 1;
    this.fortuneSeq += 1;
    if (this.sideMeasureTimer) {
      clearTimeout(this.sideMeasureTimer);
      this.sideMeasureTimer = null;
    }
    if (this.polishTimer) {
      clearTimeout(this.polishTimer);
      this.polishTimer = null;
    }
    this.destroySceneFx();
    this.stopBurnTimer();
    this.clearKnockTimers();
    this.knockPending = 0;
  },

  // 角色介绍与 slug：列表快照可能缺少说明（例如从旧记录进入），进入页面后按各角色实时数据补全。
  async loadRoleProfile() {
    const target = this.data.target;
    if (!this.data.ready || !target.id) return;
    const seq = (this.roleSeq += 1);
    try {
      if (target.type === 'preset') {
        const data = await api.getDeities();
        if (seq !== this.roleSeq || !this.data.ready) return;
        const deity = (data.items || []).find(function (item) {
          return item.id === target.id;
        });
        if (!deity) return;
        this.setData({
          target: Object.assign({}, this.data.target, {
            slug: deity.slug || this.data.target.slug,
            name: deity.name || this.data.target.name,
            title: deity.title || this.data.target.title,
            emblem: deity.emblem || this.data.target.emblem,
            theme: normalizeTheme(deity.theme || this.data.target.theme),
            blessing: deity.blessing || this.data.target.blessing,
            description: deity.description || this.data.target.description,
            tags: deity.tags || [],
          }),
        });
      } else {
        const data = await api.getCustomDeities();
        if (seq !== this.roleSeq || !this.data.ready) return;
        const custom = (data.items || []).find(function (item) {
          return String(item.id) === String(target.id);
        });
        if (!custom) return;
        this.setData({
          target: Object.assign({}, this.data.target, {
            name: custom.name || this.data.target.name,
            title: custom.relation || this.data.target.title,
            emblem: firstChar(custom.name) || this.data.target.emblem,
            description: custom.note || this.data.target.description,
          }),
        });
      }
    } catch (_) {
      // 角色资料加载失败不阻塞上香；保留路由带入的名称、称号与祝祷语
    }
  },

  // ========== 今日幸运签 ==========

  async loadFortune(options) {
    const opts = options || {};
    const target = this.data.target;
    if (!this.data.ready || target.type !== 'preset') return;
    if (this.fortuneLoading) return;
    const prevState = this.data.fortuneState;
    if (!opts.silent) this.setData({ fortuneState: 'loading', fortuneError: '' });
    this.fortuneLoading = true;
    const seq = (this.fortuneSeq += 1);
    try {
      const result = await api.getFortune(target.id);
      if (seq !== this.fortuneSeq || !this.data.ready) return;
      this.fortuneLoadedOnce = true;
      this.applyFortune(result);
    } catch (error) {
      if (seq !== this.fortuneSeq || !this.data.ready) return;
      const message = (error && error.message) || '签筒暂时无法打开，请稍后再试';
      if (prevState === 'loading' || prevState === 'hidden' || prevState === 'error' || !this.fortuneLoadedOnce) {
        this.setData({ fortuneState: 'error', fortuneError: message, demoMode: api.isDemoMode() });
      } else {
        toast(message);
      }
    } finally {
      if (seq === this.fortuneSeq) this.fortuneLoading = false;
    }
  },

  applyFortune(result, extra) {
    const rawState = result.state || 'not_eligible';
    const directions = Array.isArray(result.directions) && result.directions.length
      ? result.directions : this.data.fortuneDirections;
    const patch = Object.assign(
      {
        fortuneRawState: rawState,
        // 香还在燃烧时不展示任何求签入口；燃尽后再显示。
        fortuneState: this.data.censerStatus === 'burning' ? 'burning_locked' : rawState,
        fortune: decorateFortune(result.fortune || null),
        fortuneDate: result.fortuneDate || this.data.fortuneDate,
        fortuneDirections: directions,
        fortuneError: '',
        fortuneBusy: false,
        fortuneBusyLabel: '',
        demoMode: api.isDemoMode(),
      },
      extra || {}
    );
    this.setData(patch);
    this.measureSidePanel();
  },

  // 香炉状态改变后，只调整展示态；资格与签文仍以服务端结果为准。
  syncFortuneWithCenser() {
    if (this.data.target.type !== 'preset') return;
    const expected = this.data.censerStatus === 'burning'
      ? 'burning_locked' : (this.data.fortuneRawState || 'not_eligible');
    if (this.data.fortuneState !== expected) {
      this.setData({ fortuneState: expected });
    }
  },

  onRetryFortune() {
    this.loadFortune();
  },

  onSelectFortuneDirection(event) {
    const code = String((event.currentTarget && event.currentTarget.dataset.code) || '');
    const item = (this.data.fortuneDirections || []).find(function (row) {
      return row.code === code;
    });
    if (!item) return;
    this.setData({ fortuneDirection: item.code, fortuneDirectionLabel: item.label, fortuneError: '' });
  },

  async onDrawFortune() {
    if (this.data.fortuneBusy || this.data.fortuneState !== 'available') return;
    const direction = this.data.fortuneDirection;
    if (!direction) {
      this.setData({ fortuneError: '请先选择一个求签方向' });
      toast('请先选择求签方向');
      return;
    }
    this.setData({ fortuneBusy: true, fortuneBusyLabel: '正在摇签…', fortuneError: '' });
    try {
      const result = await api.drawFortune(this.data.target.id, direction);
      vibrateLight();
      this.applyFortune(
        {
          state: 'unclaimed',
          fortune: result.fortune,
          fortuneDate: result.fortuneDate,
          directions: this.data.fortuneDirections,
        },
        { fortuneBusy: false, fortuneBusyLabel: '' }
      );
    } catch (error) {
      const details = (error && error.details) || {};
      if (error && error.code === 'FORTUNE_ALREADY_DRAWN' && details.fortune) {
        this.applyFortune(
          { state: details.state || 'unclaimed', fortune: details.fortune, fortuneDate: details.fortuneDate },
          { fortuneBusy: false, fortuneBusyLabel: '' }
        );
        toast('今日已抽过，已为你展示抽到的签文');
      } else if (error && error.code === 'FORTUNE_NOT_ELIGIBLE') {
        this.setData({ fortuneBusy: false, fortuneBusyLabel: '' });
        await this.loadFortune({ silent: true });
        toast((error && error.message) || '香燃尽后才可抽签');
      } else if (error && error.code === 'INVALID_DIRECTION') {
        this.setData({ fortuneBusy: false, fortuneBusyLabel: '', fortuneError: '请先选择求签方向' });
        toast('请先选择求签方向');
      } else {
        const message = (error && error.message) || '抽签未成功，请稍后再试';
        this.setData({ fortuneBusy: false, fortuneBusyLabel: '', fortuneError: message, demoMode: api.isDemoMode() });
        toast(message);
      }
    }
  },

  async onClaimFortune() {
    if (this.data.fortuneBusy || this.data.fortuneState !== 'unclaimed') return;
    this.setData({ fortuneBusy: true, fortuneBusyLabel: '正在领取…', fortuneError: '' });
    try {
      const result = await api.claimFortune(this.data.target.id);
      vibrateLight();
      this.applyFortune(
        {
          state: 'claimed',
          fortune: result.fortune,
          fortuneDate: result.fortuneDate,
        },
        { fortuneBusy: false, fortuneBusyLabel: '' }
      );
      wx.showToast({ title: '今日福签已领取', icon: 'none' });
    } catch (error) {
      const message = (error && error.message) || '领取未成功，请稍后再试';
      this.setData({ fortuneBusy: false, fortuneBusyLabel: '', fortuneError: message, demoMode: api.isDemoMode() });
      if (error && error.code === 'FORTUNE_NOT_DRAWN') {
        await this.loadFortune({ silent: true });
      }
      toast(message);
    }
  },

  // ========== 香炉状态与倒计时 ==========

  async loadCenser(options) {
    const opts = options || {};
    if (!this.data.ready) return;
    if (this.censerLoading) return;
    const prevStatus = this.data.censerStatus;
    if (!opts.silent) {
      this.setData({ censerStatus: 'loading', censerError: '' });
    }
    this.censerLoading = true;
    const seq = (this.censerSeq += 1);
    try {
      const result = await api.getCenser();
      if (seq !== this.censerSeq || !this.data.ready) return;
      this.censerLoadedOnce = true;
      this.applyCenser(result.censer, result.serverTime, {
        prevStatus: prevStatus,
        notify: Boolean(opts.silent && prevStatus === 'burning'),
        ash: result.ash,
      });
    } catch (error) {
      if (seq !== this.censerSeq || !this.data.ready) return;
      const message = (error && error.message) || '香炉状态加载失败，请稍后重试';
      this.setData({ demoMode: api.isDemoMode() });
      if (!this.censerLoadedOnce) {
        this.setData({ censerStatus: 'error', censerError: message });
      } else {
        toast(message);
        if (this.data.censerStatus === 'burning' && this.burnCtx) this.startBurnLoop();
      }
    } finally {
      if (seq === this.censerSeq) this.censerLoading = false;
    }
  },

  onRetryCenser() {
    this.loadCenser();
  },

  // 应用服务端返回的香炉视图。prevStatus 用于判断「燃烧中 → 已燃尽」的边界。
  applyCenser(censer, serverTime, options) {
    const opts = options || {};
    const prevStatus = opts.prevStatus !== undefined ? opts.prevStatus : this.data.censerStatus;
    const hasPhaseOverride = opts.phase !== undefined;
    const nowMs = Date.now();
    const serverMs = Date.parse(serverTime);
    this.serverOffsetMs = Number.isNaN(serverMs) ? 0 : serverMs - nowMs;
    const ashPatch = opts.ash ? { ash: decorateAsh(opts.ash) } : {};

    const durationText = formatDuration(censer.burnDurationSeconds);
    const canBurn =
      censer.status === 'burning' &&
      censer.burningStartedAt &&
      censer.burningEndsAt &&
      !Number.isNaN(Date.parse(censer.burningStartedAt)) &&
      !Number.isNaN(Date.parse(censer.burningEndsAt)) &&
      Date.parse(censer.burningEndsAt) > Date.parse(censer.burningStartedAt);

    if (canBurn) {
      const startedMs = Date.parse(censer.burningStartedAt);
      const endsMs = Date.parse(censer.burningEndsAt);
      this.burnCtx = { startedMs: startedMs, endsMs: endsMs, durationMs: endsMs - startedMs };
      this.burnCompleting = false;
      this.stopBurnTimer();

      let nextPhase = hasPhaseOverride ? opts.phase : this.data.phase;
      let conflict = false;
      // 仅在未显式指定新阶段时处理「页面停在已点香状态，但香炉已在别处进入燃烧中」的冲突
      if (!hasPhaseOverride && prevStatus !== 'burning' && nextPhase === 'lit') {
        nextPhase = 'idle';
        conflict = true;
      }
      const scene = getSceneInfo('burning', nextPhase);
      const maxTaps = Number(censer.woodfishMaxTaps) || 40;
      const active = censer.knockActive !== undefined
        ? Boolean(censer.knockActive)
        : woodfish.isComboActive(censer.lastKnockAt, nowMs);
      const shownTaps = active
        ? Math.min(maxTaps, Math.max(0, Number(censer.woodfishTaps) || 0) + Math.max(0, this.knockPending || 0))
        : 0;
      const patch = {
        censerStatus: 'burning',
        censer: censer,
        censerError: '',
        demoMode: api.isDemoMode(),
        burnDurationText: durationText,
        knocking: false,
        phase: nextPhase,
        steps: buildSteps(nextPhase, this.data.wishConfirmed),
        sceneClass: scene.sceneClass,
        sceneCaption: scene.sceneCaption,
      };
      Object.assign(patch, woodfishPatchFor(shownTaps, active));
      Object.assign(patch, ashPatch);
      if (opts.extra) Object.assign(patch, opts.extra);
      if (conflict) {
        patch.busy = false;
        patch.busyLabel = '';
        patch.errorMessage = '香炉已进入燃烧中，请等清香燃尽后再敬香';
      }
      this.setData(patch);
      this.syncFortuneWithCenser();
      this.scheduleWoodfishDecay(censer.knockActiveUntil);
      this.startBurnLoop();
      this.measureSidePanel();
      return;
    }

    // 空闲 / 已燃尽
    this.stopBurnTimer();
    this.burnCtx = null;
    this.burnCompleting = false;
    this.knockPending = 0;
    if (this.knockFlushTimer) {
      clearTimeout(this.knockFlushTimer);
      this.knockFlushTimer = null;
    }

    let nextPhase = hasPhaseOverride ? opts.phase : this.data.phase;
    let resetToStepOne = false;
    if (!hasPhaseOverride && prevStatus === 'burning') {
      // 上一炷已燃尽：回到第一步，允许重新写祈愿并点香
      resetToStepOne = true;
      nextPhase = 'idle';
    }
    const scene = getSceneInfo('idle', nextPhase);
    const patch = {
      censerStatus: 'idle',
      censer: censer,
      censerError: '',
      demoMode: api.isDemoMode(),
      burnDurationText: durationText,
      phase: nextPhase,
      steps: buildSteps(nextPhase, this.data.wishConfirmed),
      sceneClass: scene.sceneClass,
      sceneCaption: scene.sceneCaption,
      burnRemainingText: '00:00',
      burnPercent: '0.0',
      burnPercentText: 0,
      stickAshPercent: '0.00',
      stickRemainPercent: '100.00',
      knocking: false,
      knockAnim: false,
      woodfishError: '',
    };
    Object.assign(patch, woodfishPatchFor(0, false));
    Object.assign(patch, ashPatch);
    if (resetToStepOne) {
      Object.assign(patch, {
        busy: false,
        busyLabel: '',
        offeringId: null,
        offeredAtText: '',
        wishDraft: '',
        wishLength: 0,
        wishConfirmed: false,
        wishModalOpen: false,
        wishModalDraft: '',
        wishModalLength: 0,
        wishModalError: '',
        wishSaved: false,
        wishContent: '',
        wishAtText: '',
        errorMessage: '',
      });
      patch.steps = buildSteps('idle', false);
    }
    if (opts.extra) Object.assign(patch, opts.extra);
    this.setData(patch);
    this.clearWoodfishDecay();
    this.syncFortuneWithCenser();
    this.measureSidePanel();
    if (resetToStepOne && opts.notify) {
      wx.showToast({ title: '清香已燃尽，香炉已恢复可用', icon: 'none', duration: 2200 });
    }
  },

  startBurnLoop() {
    if (this.burnTimer) {
      clearInterval(this.burnTimer);
      this.burnTimer = null;
    }
    if (!this.burnCtx) return;
    this.burnTimer = setInterval(() => {
      this.updateBurnTick();
    }, BURN_TICK_MS);
    this.updateBurnTick();
  },

  stopBurnTimer() {
    if (this.burnTimer) {
      clearInterval(this.burnTimer);
      this.burnTimer = null;
    }
  },

  // 每 500ms 根据「服务端校准后的当前时间」重新计算进度与剩余时间，
  // 不依赖本地累加，切后台/重进页面后依然准确。
  updateBurnTick() {
    if (!this.burnCtx || this.data.censerStatus !== 'burning') return;
    const now = Date.now() + (this.serverOffsetMs || 0);
    if (this.woodfishActiveUntilMs && now > this.woodfishActiveUntilMs && this.data.woodfishActive) {
      this.woodfishActiveUntilMs = 0;
      this.setData(Object.assign({}, woodfishPatchFor(0, false), { woodfishError: '' }));
    }
    const remainMs = Math.max(0, this.burnCtx.endsMs - now);
    const totalMs = Math.max(1, this.burnCtx.durationMs);
    const progress = Math.min(1, Math.max(0, (totalMs - remainMs) / totalMs));
    const remainingSeconds = Math.ceil(remainMs / 1000);
    this.setData({
      burnRemainingText: formatRemaining(remainingSeconds),
      burnPercent: (progress * 100).toFixed(1),
      burnPercentText: Math.min(100, Math.floor(progress * 100)),
      stickAshPercent: (progress * 90).toFixed(2),
      stickRemainPercent: (100 - progress * 90).toFixed(2),
    });
    if (remainMs <= 0) {
      this.setData({
        burnRemainingText: '00:00',
        burnPercent: '100.0',
        burnPercentText: 100,
        stickAshPercent: '90.00',
        stickRemainPercent: '10.00',
      });
      this.completeBurn();
    }
  },

  // 倒计时归零：立即停表，向服务端确认香炉是否已恢复空闲；以服务端结果为准，避免客户端时钟误差。
  completeBurn() {
    if (this.burnCompleting) return;
    this.burnCompleting = true;
    this.stopBurnTimer();
    api
      .getCenser()
      .then(async (result) => {
        this.burnCompleting = false;
        if (!this.pageActive || this.data.censerStatus !== 'burning' || !this.data.ready) return;
        const stillBurning = result.censer && result.censer.status === 'burning';
        this.applyCenser(result.censer, result.serverTime, {
          prevStatus: 'burning',
          notify: !stillBurning,
          ash: result.ash,
        });
        if (!stillBurning && this.data.target.type === 'preset') {
          await this.loadFortune({ silent: true });
        }
      })
      .catch(() => {
        this.burnCompleting = false;
        if (!this.pageActive || this.data.censerStatus !== 'burning' || !this.data.ready) return;
        // 服务端校验失败时按已到燃烧结束时刻恢复本地界面；下一次上香仍由服务端最终判定
        const idleCenser = Object.assign({}, this.data.censer, {
          status: 'idle',
          burningStartedAt: null,
          burningEndsAt: null,
          remainingSeconds: 0,
          remainingMs: 0,
          currentOfferingId: null,
          currentOfferingName: '',
          currentOfferingEmblem: '',
          currentOfferingTheme: '',
        });
        const serverNowIso = new Date(Date.now() + (this.serverOffsetMs || 0)).toISOString();
        this.applyCenser(idleCenser, serverNowIso, { prevStatus: 'burning', notify: true });
      });
  },

  // 统一的仪式阶段切换：同步 steps 与场景类名（场景仍取决于当前香炉状态）
  applyPhase(phase, extra, censerStatus) {
    const status = censerStatus || this.data.censerStatus;
    const scene = getSceneInfo(status, phase);
    const patch = Object.assign(
      {
        phase: phase,
        censerStatus: status,
        steps: buildSteps(phase, this.data.wishConfirmed),
        sceneClass: scene.sceneClass,
        sceneCaption: scene.sceneCaption,
      },
      extra || {}
    );
    if (phase === 'idle' && status === 'idle') {
      Object.assign(patch, {
        burnRemainingText: '00:00',
        burnPercent: '0.0',
        burnPercentText: 0,
        stickAshPercent: '0.00',
        stickRemainPercent: '100.00',
      });
    }
    this.setData(patch);
  },

  // ========== 祈愿弹窗 → 点香 → 上香 ==========

  onWishModalPrevent() {},

  // 第一步：打开祈愿弹窗（必须先写祈愿或选择暂不留言，才能点香）
  onOpenWishModal() {
    if (!this.data.ready || this.data.busy || this.data.censerStatus !== 'idle' || this.data.phase !== 'idle') return;
    if (this.data.ash.needClean) {
      toast('香灰已满，请先清理香灰后再写祈愿点香');
      return;
    }
    this.setData({
      wishModalOpen: true,
      wishModalDraft: this.data.wishDraft,
      wishModalLength: charLength(this.data.wishDraft),
      wishModalError: '',
    });
  },

  onCloseWishModal() {
    this.setData({ wishModalOpen: false, wishModalError: '' });
  },

  onWishModalInput(event) {
    let value = String(event.detail.value || '');
    if (charLength(value) > 200) value = Array.from(value).slice(0, 200).join('');
    this.setData({
      wishModalDraft: value,
      wishModalLength: charLength(value),
      wishModalError: '',
    });
  },

  onWishInput(event) {
    this.onWishModalInput(event);
  },

  // 存下心愿，关闭弹窗，进入「点香」步骤
  onConfirmWishModal() {
    if (!this.data.wishModalOpen) return;
    const content = normalizeWish(this.data.wishModalDraft);
    if (!content) {
      this.setData({ wishModalError: '写下一句心愿，再存下吧' });
      return;
    }
    if (charLength(content) > 200) {
      this.setData({ wishModalError: '祈愿留言不能超过 200 个字' });
      return;
    }
    this.setData({
      wishDraft: content,
      wishLength: charLength(content),
      wishConfirmed: true,
      wishModalOpen: false,
      wishModalError: '',
      errorMessage: '',
      steps: buildSteps('idle', true),
      sceneCaption: '心愿已记下，轻点「点香」点燃清香',
    });
  },

  onSkipWishModal() {
    if (!this.data.wishModalOpen) return;
    this.setData({
      wishDraft: '',
      wishLength: 0,
      wishConfirmed: true,
      wishModalOpen: false,
      wishModalError: '',
      errorMessage: '',
      steps: buildSteps('idle', true),
      sceneCaption: '心愿已记下，轻点「点香」点燃清香',
    });
  },

  // 第二步：点香（本地交互，不写库；必须香炉空闲、香灰未满且已完成祈愿弹窗）
  onPointIncense() {
    if (!this.data.ready || this.data.busy || this.data.censerStatus !== 'idle' || this.data.phase !== 'idle') return;
    if (this.data.ash.needClean) {
      toast('香灰已满，请先清理香灰后再点香');
      return;
    }
    if (!this.data.wishConfirmed) {
      this.onOpenWishModal();
      return;
    }
    vibrateLight();
    this.applyPhase('lit', { errorMessage: '' });
  },

  // 第三步：上香（服务端事务校验香炉并把祈愿随本次上香一并写入记录）
  async onOfferIncense() {
    if (!this.data.ready || this.data.busy || this.data.phase !== 'lit') return;
    if (this.data.censerStatus !== 'idle') {
      this.setData({ errorMessage: '香炉正在燃烧中，请等清香燃尽后再敬香' });
      return;
    }
    if (this.data.ash.needClean) {
      this.setData({ errorMessage: '香灰已满，请先清理香灰后再敬香' });
      toast('香灰已满，请先清理香灰后再敬香');
      return;
    }
    const target = this.data.target;
    const payload = {
      targetType: target.type,
      targetId: target.id,
      incenseCount: 3,
    };
    if (this.data.wishDraft) payload.wishContent = this.data.wishDraft;
    this.setData({ busy: true, busyLabel: '正在敬香…', errorMessage: '' });
    try {
      const result = await api.createOffering(payload);
      const item = result.item;
      const savedWish = item.wishContent || '';
      vibrateLight();
      this.applyCenser(result.censer, result.serverTime, {
        prevStatus: 'idle',
        phase: 'done',
        ash: result.ash,
        extra: {
          busy: false,
          busyLabel: '',
          offeringId: item.id,
          offeredAtText: formatDateTime(item.offeredAt),
          wishSaved: Boolean(savedWish),
          wishContent: savedWish,
          wishDraft: savedWish || this.data.wishDraft,
          wishLength: charLength(savedWish || this.data.wishDraft),
          wishAtText: formatDateTime(item.wishedAt),
          demoMode: api.isDemoMode(),
          errorMessage: '',
        },
      });
      // 上香成功：触发角色专属爆发粒子（财神撒元宝、观音莲光等）
      this.triggerSceneBurst();
      // 上香后香炉进入燃烧中：求签区暂时锁定，等燃尽后再由服务端开放。
      if (target.type === 'preset') {
        await this.loadFortune({ silent: true });
      }
    } catch (error) {
      if (error && error.code === 'CENSER_BURNING') {
        const details = error.details || {};
        if (details.censer) {
          this.applyCenser(details.censer, details.serverTime || new Date().toISOString(), {
            prevStatus: 'idle',
            phase: 'idle',
            ash: details.ash,
            extra: {
              busy: false,
              busyLabel: '',
              offeringId: null,
              offeredAtText: '',
              errorMessage: '',
              demoMode: api.isDemoMode(),
            },
          });
        } else {
          this.applyPhase('idle', { busy: false, busyLabel: '', errorMessage: '' });
          await this.loadCenser({ silent: true });
        }
        toast('香炉中的清香尚未燃尽，请等香烧完后再敬香');
        return;
      }
      if (error && error.code === 'ASH_FULL') {
        const details = error.details || {};
        if (details.ash) this.setData({ ash: decorateAsh(details.ash) });
        this.setData({ busy: false, busyLabel: '', errorMessage: '' });
        toast('香灰已满，请先清理香灰后再敬香');
        return;
      }
      this.setData({
        busy: false,
        busyLabel: '',
        demoMode: api.isDemoMode(),
        errorMessage: (error && error.message) || '敬香未能保存，请检查网络后重试',
      });
    }
  },

  // 清理香灰：任意次数（含 50 次锁定）均可随时清理，先播放清扫动画再归零
  async onCleanAsh() {
    if (this.data.ashCleaning || !this.data.ready) return;
    if (this.data.ash.count === 0) {
      toast('香炉已是干净的，无需清理');
      return;
    }
    this.setData({ ashCleaning: true, ashCleanAnim: true, censerPolish: false, ashError: '' });
    try {
      const result = await api.cleanAsh();
      // 等清扫动画播放完再落定数据，避免香灰"瞬间消失"
      await new Promise((resolve) => setTimeout(resolve, 900));
      if (!this.data.ready) return;
      this.setData({
        ash: decorateAsh(result.ash || EMPTY_ASH),
        ashCleanAnim: false,
        ashCleaning: false,
        censerPolish: true,
        ashError: '',
      });
      if (this.polishTimer) clearTimeout(this.polishTimer);
      this.polishTimer = setTimeout(() => {
        this.polishTimer = null;
        if (this.data.ready) this.setData({ censerPolish: false });
      }, 900);
      toast('香灰已清理，可再次敬香');
    } catch (error) {
      this.setData({ ashCleanAnim: false, ashCleaning: false, ashError: (error && error.message) || '清理失败，请重试' });
      toast('清理香灰失败，请重试');
    }
  },

  // ========== 敲木鱼瞬时加速 ==========
  // 规则：连续敲击（间隔不超过 1 秒）每 10 次 +0.5×，最多 40 次 / 3.0×；
  // 停手超过 1 秒，连击归零、倍率立即回落 1×，不累积永久加速。
  // 交互：连续点击先合并为 pending，再提交 POST /api/censer/knock { count }；
  // 服务端在行锁内按活跃窗口结算剩余工作量，客户端以服务端返回状态为准。

  clearKnockTimers() {
    if (this.knockFlushTimer) {
      clearTimeout(this.knockFlushTimer);
      this.knockFlushTimer = null;
    }
    if (this.knockAnimOnTimer) {
      clearTimeout(this.knockAnimOnTimer);
      this.knockAnimOnTimer = null;
    }
    if (this.knockAnimOffTimer) {
      clearTimeout(this.knockAnimOffTimer);
      this.knockAnimOffTimer = null;
    }
    this.clearWoodfishDecay();
  },

  clearWoodfishDecay() {
    if (this.woodfishDecayTimer) {
      clearTimeout(this.woodfishDecayTimer);
      this.woodfishDecayTimer = null;
    }
    this.woodfishActiveUntilMs = 0;
  },

  // 活跃窗口到期后立即在本地回落 1×，不等待下一次服务端轮询。
  scheduleWoodfishDecay(activeUntil) {
    this.clearWoodfishDecay();
    if (!activeUntil || this.data.censerStatus !== 'burning') return;
    const until = Date.parse(activeUntil);
    if (Number.isNaN(until)) return;
    this.woodfishActiveUntilMs = until;
    const delay = Math.max(0, until - (Date.now() + (this.serverOffsetMs || 0)) + 20);
    this.woodfishDecayTimer = setTimeout(() => {
      this.woodfishDecayTimer = null;
      if (!this.data.ready || this.data.censerStatus !== 'burning') return;
      this.setData(Object.assign({}, woodfishPatchFor(0, false), { woodfishError: '' }));
    }, delay);
  },

  playKnockAnimation() {
    if (this.knockAnimOnTimer) clearTimeout(this.knockAnimOnTimer);
    if (this.knockAnimOffTimer) clearTimeout(this.knockAnimOffTimer);
    this.setData({ knockAnim: false });
    this.knockAnimOnTimer = setTimeout(() => {
      this.knockAnimOnTimer = null;
      if (this.data.ready) this.setData({ knockAnim: true });
    }, 16);
    this.knockAnimOffTimer = setTimeout(() => {
      this.knockAnimOffTimer = null;
      if (this.data.ready) this.setData({ knockAnim: false });
    }, 240);
  },

  onWoodfishTap(event) {
    const step = Number(event.currentTarget.dataset.count) || 1;
    this.queueWoodfish(step);
  },

  queueWoodfish(count) {
    if (!this.data.ready) return;
    if (this.data.censerStatus !== 'burning') {
      this.setData({ woodfishError: '这一炷香已经燃尽，无需再敲木鱼' });
      return;
    }
    const censer = this.data.censer;
    const maxTaps = Number(censer.woodfishMaxTaps) || 40;
    const already = Math.min(maxTaps, (Number(censer.woodfishTaps) || 0) + (this.knockPending || 0));
    const allowed = Math.max(0, maxTaps - already);
    if (allowed <= 0) {
      this.setData({ woodfishError: '连续敲击已达 40 次；停手 1 秒后倍率会回落，再敲可重新累积' });
      return;
    }
    const add = Math.min(count, allowed);
    this.knockPending = (this.knockPending || 0) + add;
    this.setData(
      Object.assign(
        {
          woodfishError: '',
          demoMode: api.isDemoMode(),
        },
        woodfishPatchFor(already + add, true)
      )
    );
    this.scheduleWoodfishDecay(
      new Date(Date.now() + (this.serverOffsetMs || 0) + woodfish.RULES.activeWindowMs).toISOString()
    );
    vibrateLight();
    this.playKnockAnimation();
    if (this.knockFlushTimer) clearTimeout(this.knockFlushTimer);
    this.knockFlushTimer = setTimeout(() => {
      this.knockFlushTimer = null;
      this.flushWoodfish();
    }, 160);
  },

  async flushWoodfish() {
    if (this.knockFlushing || !this.knockPending) return;
    if (!this.data.ready || !this.pageActive) {
      this.knockPending = 0;
      return;
    }
    const censer = this.data.censer;
    const maxTaps = Number(censer.woodfishMaxTaps) || 40;
    const remaining = Math.max(0, maxTaps - (Number(censer.woodfishTaps) || 0));
    const count = Math.min(this.knockPending, remaining);
    if (count <= 0) {
      this.knockPending = 0;
      return;
    }
    this.knockFlushing = true;
    this.setData({ knocking: true, woodfishError: '' });
    try {
      const result = await api.knockWoodfish(count);
      this.knockFlushing = false;
      this.knockPending = Math.max(0, (this.knockPending || 0) - count);
      if (!this.pageActive || !this.data.ready) return;
      this.applyCenser(result.censer, result.serverTime, {
        prevStatus: 'burning',
        notify: result.censer.status !== 'burning',
        ash: result.ash,
        extra: { knocking: false },
      });
      if (result.censer.status !== 'burning') {
        this.knockPending = 0;
      } else if (this.knockPending > 0) {
        if (this.knockFlushTimer) clearTimeout(this.knockFlushTimer);
        this.knockFlushTimer = setTimeout(() => {
          this.knockFlushTimer = null;
          this.flushWoodfish();
        }, 60);
      }
    } catch (error) {
      this.knockFlushing = false;
      this.knockPending = 0;
      if (!this.pageActive || !this.data.ready) return;
      const message = (error && error.message) || '木鱼声未送达，请稍后再试';
      this.setData({
        knocking: false,
        woodfishError: message,
        demoMode: api.isDemoMode(),
      });
      if (error && error.code === 'CENSER_NOT_BURNING') {
        await this.loadCenser({ silent: true });
      } else {
        toast(message);
      }
    }
  },

  // 只有香炉已恢复空闲才允许「再敬一炷香」；燃烧中按钮为禁用态并由倒计时自动回到第一步
  onRestart() {
    if (this.data.busy || this.data.censerStatus !== 'idle' || this.data.phase !== 'done') return;
    this.applyPhase('idle', {
      busy: false,
      busyLabel: '',
      offeringId: null,
      offeredAtText: '',
      wishDraft: '',
      wishLength: 0,
      wishConfirmed: false,
      wishModalOpen: false,
      wishModalDraft: '',
      wishModalLength: 0,
      wishModalError: '',
      wishSaved: false,
      wishContent: '',
      wishAtText: '',
      errorMessage: '',
      steps: buildSteps('idle', false),
    });
    wx.pageScrollTo({ scrollTop: 0, duration: 280 });
  },

  onGoRecords() {
    wx.switchTab({ url: '/pages/records/records' });
  },

  onGoHome() {
    wx.switchTab({ url: '/pages/index/index' });
  },

  onGoBack() {
    wx.navigateBack({
      delta: 1,
      fail: function () {
        wx.switchTab({ url: '/pages/deities/deities' });
      },
    });
  },
});
