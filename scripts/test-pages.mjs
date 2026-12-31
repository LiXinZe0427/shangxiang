#!/usr/bin/env node
// 页面逻辑端到端校验（不依赖微信开发者工具）：
// 用轻量 Page / wx 运行时加载真实页面 JS，按用户操作路径驱动 首页 → 对象选择 → 自定义对象 → 香炉 → 记录。
// 默认验证「后端不可达时的演示模式」；设置 FLOW_MODE=real 且提供 TEST_API_BASE 时验证真实 MySQL 后端。
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join, resolve } from 'node:path';

const require = createRequire(import.meta.url);
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const mpRoot = join(root, 'miniprogram');
const realMode = process.env.FLOW_MODE === 'real';
const base = process.env.TEST_API_BASE || 'http://127.0.0.1:3010/api';

const storage = new Map();
const nav = [];
const toasts = [];
const appStub = { globalData: { demoMode: false, openCustomTab: false } };
let loginSeq = 0;

globalThis.wx = {
  getStorageSync(key) {
    return storage.has(key) ? storage.get(key) : '';
  },
  setStorageSync(key, value) {
    storage.set(key, value);
  },
  removeStorageSync(key) {
    storage.delete(key);
  },
  request(options) {
    const method = String(options.method || 'GET').toUpperCase();
    const init = { method, headers: options.header || {} };
    if (method !== 'GET' && method !== 'HEAD') init.body = JSON.stringify(options.data === undefined ? {} : options.data);
    if (options.timeout) init.signal = AbortSignal.timeout(options.timeout);
    fetch(options.url, init)
      .then(async (res) => {
        const text = await res.text();
        let data = text;
        try {
          data = text ? JSON.parse(text) : null;
        } catch (_) {
          data = text;
        }
        if (options.success) options.success({ statusCode: res.status, data });
      })
      .catch((error) => {
        const isTimeout = error && (error.name === 'TimeoutError' || error.name === 'AbortError');
        if (options.fail) options.fail({ errMsg: `request:fail ${isTimeout ? 'timeout' : error.message}` });
      });
    return { abort() {} };
  },
  navigateTo(options) {
    nav.push({ type: 'navigateTo', url: options.url });
    if (options.success) options.success({});
  },
  redirectTo(options) {
    nav.push({ type: 'redirectTo', url: options.url });
    if (options.success) options.success({});
  },
  reLaunch(options) {
    nav.push({ type: 'reLaunch', url: options.url });
    if (options.success) options.success({});
  },
  login(options) {
    loginSeq += 1;
    const code = 'mock-wx-code-' + loginSeq;
    if (options.success) options.success({ code });
  },
  switchTab(options) {
    nav.push({ type: 'switchTab', url: options.url });
    if (options.success) options.success({});
  },
  navigateBack(options) {
    nav.push({ type: 'navigateBack', delta: (options && options.delta) || 1 });
    if (options && options.success) options.success({});
  },
  showToast(options) {
    toasts.push(options.title);
  },
  showModal(options) {
    nav.push({ type: 'modal', title: options.title });
    if (options.success) options.success({ confirm: true, cancel: false });
  },
  vibrateShort() {},
  pageScrollTo() {},
  stopPullDownRefresh() {},
  setNavigationBarTitle(options) {
    nav.push({ type: 'title', title: options.title });
  },
};
globalThis.getApp = () => appStub;

const config = require(join(mpRoot, 'utils/config.js'));
const api = require(join(mpRoot, 'utils/api.js'));
const demo = require(join(mpRoot, 'utils/demo-store.js'));
config.API_BASE_URL = realMode ? base : 'http://127.0.0.1:1/api';
config.REQUEST_TIMEOUT = realMode ? 5000 : 900;
config.ALLOW_DEMO_FALLBACK = !realMode;
api.resetDemoMode();
// 自动化校验把一炷香的燃烧时长缩短为 4 秒；产品默认仍为 1800 秒（30 分钟）
demo._setBurnSecondsForTest(4);

let captured = null;
globalThis.Page = (definition) => {
  captured = definition;
};

function loadPage(relative) {
  const full = join(mpRoot, relative);
  delete require.cache[require.resolve(full)];
  captured = null;
  require(full);
  assert.ok(captured, `页面 ${relative} 未调用 Page()`);
  const definition = captured;
  const instance = {
    data: JSON.parse(JSON.stringify(definition.data)),
    setData(patch) {
      for (const [key, value] of Object.entries(patch)) {
        if (key.indexOf('.') >= 0) {
          const parts = key.split('.');
          let target = instance.data;
          for (let i = 0; i < parts.length - 1; i += 1) {
            if (target[parts[i]] === undefined || target[parts[i]] === null) target[parts[i]] = {};
            target = target[parts[i]];
          }
          target[parts[parts.length - 1]] = value;
        } else {
          instance.data[key] = value;
        }
      }
    },
  };
  for (const key of Object.keys(definition)) {
    if (key === 'data') continue;
    const value = definition[key];
    instance[key] = typeof value === 'function' ? value.bind(instance) : value;
  }
  return instance;
}

function optionsFromUrl(url) {
  const query = url.split('?')[1] || '';
  const result = {};
  for (const part of query.split('&')) {
    if (!part) continue;
    const [key, value] = part.split('=');
    result[key] = value === undefined ? '' : value;
  }
  return result;
}

async function until(check, label, timeout = 4000) {
  const start = Date.now();
  for (;;) {
    if (check()) return;
    if (Date.now() - start > timeout) throw new Error(`等待超时：${label}`);
    await new Promise((resolveWait) => setTimeout(resolveWait, 10));
  }
}

let passed = 0;
function pass(label) {
  passed += 1;
  console.log(`  ✓ ${label}`);
}

console.log(`【页面流程校验 · ${realMode ? '真实 MySQL 后端' : '演示模式回退'}】`);

// ---------- 1. 首页加载 ----------
// ---------- 0. 登录页：微信一键登录 ----------
const loginPage = loadPage('pages/login/login.js');
await loginPage.onNicknameInput({ detail: { value: '测试信士' } });
await loginPage.onWxLogin();
await until(() => nav.some((item) => item.type === 'switchTab' && item.url === '/pages/index/index'), '登录后进入首页');
assert.ok(api.getToken(), '登录后应保存令牌');
assert.equal(loginPage.data.errorMessage, '');
pass('微信一键登录成功并进入首页');

// 真实后端模式下使用后端签发的令牌（演示模式使用本地令牌即可）
if (realMode) {
  const headers = { 'content-type': 'application/json', 'X-Client-Id': 'flow-client-0001' };
  const loginRes = await fetch(base + '/auth/wx-login', {
    method: 'POST',
    headers,
    body: JSON.stringify({ code: 'flow-test-code-' + Date.now(), nickname: '测试信士' }),
  }).then((res) => res.json());
  assert.ok(loginRes.data && loginRes.data.token, '真实模式登录应返回令牌');
  api.setToken(loginRes.data.token);
  api.setProfile(loginRes.data.user);
} else {
  api.setToken('flow-demo-token');
}

const indexPage = loadPage('pages/index/index.js');
indexPage.onShow();
await until(() => indexPage.data.loadState === 'ready', '首页加载完成');
assert.equal(indexPage.data.presets.length, 6);
assert.equal(indexPage.data.stats.offeringCount, 0);
assert.equal(indexPage.data.latestWish, null);
assert.equal(indexPage.data.demoMode, !realMode);
pass('首页加载预设对象、统计与演示模式标记');

// ---------- 2. 对象选择页 ----------
const deitiesPage = loadPage('pages/deities/deities.js');
deitiesPage.onShow();
await until(() => deitiesPage.data.loadState === 'ready', '对象选择页加载完成');
assert.equal(deitiesPage.data.filteredPresets.length, 6);
assert.equal(deitiesPage.data.customs.length, 0);
deitiesPage.onSearchInput({ detail: { value: '观音' } });
assert.equal(deitiesPage.data.filteredPresets.length, 1);
assert.equal(deitiesPage.data.filteredPresets[0].name, '观音菩萨');
deitiesPage.onClearSearch();
assert.equal(deitiesPage.data.filteredPresets.length, 6);
deitiesPage.onTabTap({ currentTarget: { dataset: { tab: 'custom' } } });
assert.equal(deitiesPage.data.activeTab, 'custom');
pass('预设对象搜索、清空与预设/我的对象切换');

// ---------- 3. 自定义对象：校验、保存并去敬香 ----------
const blankCustom = loadPage('pages/custom/custom.js');
blankCustom.onLoad({});
const navCountBefore = nav.length;
await blankCustom.onSave({ currentTarget: { dataset: { action: 'altar' } } });
assert.equal(blankCustom.data.errors.name, '请填写姓名或称呼');
assert.equal(blankCustom.data.errors.relation, '请选择与您的关系');
assert.equal(nav.length, navCountBefore);
assert.ok(toasts.includes('请填写姓名或称呼'));
pass('自定义对象必填校验拦截并提示');

const customPage = loadPage('pages/custom/custom.js');
customPage.onLoad({});
assert.equal(customPage.data.previewEmblem, '念');
customPage.onNameInput({ detail: { value: ' 陈静仪 ' } });
customPage.onRelationTap({ currentTarget: { dataset: { value: '外祖母' } } });
customPage.onBirthInput({ detail: { value: '1941' } });
customPage.onDeathInput({ detail: { value: '2022' } });
customPage.onNoteInput({ detail: { value: '爱笑，爱做饭，把日子过得有声有色。' } });
assert.equal(customPage.data.previewEmblem, '陈');
assert.equal(customPage.data.previewName, '陈静仪');
assert.equal(customPage.data.previewTitle, '外祖母');
assert.equal(customPage.data.previewYears, '1941 — 2022');
assert.equal(customPage.data.previewNameFilled, true);
assert.ok(customPage.data.noteLength > 0);
// 年份先后校验
customPage.onBirthInput({ detail: { value: '1960' } });
customPage.onDeathInput({ detail: { value: '1950' } });
await customPage.onSave({ currentTarget: { dataset: { action: 'save' } } });
assert.equal(customPage.data.errors.deathYear, '逝世年份不能早于出生年份');
customPage.onBirthInput({ detail: { value: '1941' } });
customPage.onDeathInput({ detail: { value: '2022' } });
pass('纪念牌实时预览与生卒年份校验');

nav.length = 0;
await customPage.onSave({ currentTarget: { dataset: { action: 'altar' } } });
assert.ok(nav.some((item) => item.type === 'redirectTo' && item.url.startsWith('/pages/altar/altar?')));
const customAltarUrl = nav.find((item) => item.type === 'redirectTo').url;
const customOptions = optionsFromUrl(customAltarUrl);
assert.equal(customOptions.type, 'custom');
assert.equal(decodeURIComponent(customOptions.name), '陈静仪');
const customList = await api.getCustomDeities();
assert.equal(customList.items.length, 1);
const createdCustom = customList.items[0];
assert.equal(createdCustom.name, '陈静仪');
assert.equal(createdCustom.birthYear, 1941);
assert.equal(createdCustom.deathYear, 2022);
pass('保存自定义对象（MySQL/演示存储）并跳转香炉页');

// ---------- 4. 编辑自定义对象（仅保存） ----------
const editPage = loadPage('pages/custom/custom.js');
editPage.onLoad({ id: String(createdCustom.id) });
await until(() => editPage.data.pageState === 'ready', '编辑页回填');
assert.equal(editPage.data.mode, 'edit');
assert.equal(editPage.data.name, '陈静仪');
assert.equal(editPage.data.relation, '外祖母');
assert.equal(editPage.data.previewYears, '1941 — 2022');
editPage.onNoteInput({ detail: { value: '一生温厚，福泽绵长。' } });
nav.length = 0;
await editPage.onSave({ currentTarget: { dataset: { action: 'save' } } });
await until(() => nav.some((item) => item.type === 'navigateBack'), '编辑保存后返回');
assert.ok(toasts.includes('修改已保存'));
const afterEdit = await api.getCustomDeities();
assert.equal(afterEdit.items[0].note, '一生温厚，福泽绵长。');
pass('编辑页回填信息、修改并仅保存返回');

// ---------- 5. 香炉页：香炉分配、点香 → 上香（进入燃烧）→ 祈愿 → 燃尽恢复 → 再敬 ----------
const altarPage = loadPage('pages/altar/altar.js');
altarPage.onLoad(customOptions);
assert.equal(altarPage.data.ready, true);
assert.equal(altarPage.data.censerStatus, 'loading');
await until(() => altarPage.data.censerStatus === 'idle', '香炉首次分配并加载为空闲');
const censerId = altarPage.data.censer.id;
assert.ok(censerId > 0);
assert.equal(altarPage.data.censer.status, 'idle');
assert.equal(altarPage.data.censer.burnDurationSeconds, 4);
assert.equal(altarPage.data.burnDurationText, '4 秒');
assert.equal(altarPage.data.censer.currentOfferingId, null);
assert.equal(altarPage.data.fortuneState, 'hidden');
assert.equal(altarPage.data.target.name, '陈静仪');
assert.equal(altarPage.data.target.title, '外祖母');
assert.equal(altarPage.data.target.emblem, '陈');
assert.equal(altarPage.data.target.theme, 'ink');
await until(() => altarPage.data.target.description.includes('温厚'), '自定义纪念对象简介回填');
assert.deepEqual(altarPage.data.steps.map((s) => s.state), ['current', 'todo', 'todo']);
pass('每位用户首次进入分配合一尊空闲香炉，自定义纪念对象展示关系与生平简介（不参与抽签）');

// 先弹窗写祈愿，再点香
altarPage.onPointIncense();
assert.equal(altarPage.data.phase, 'idle');
assert.equal(altarPage.data.wishModalOpen, true);
altarPage.onConfirmWishModal();
assert.equal(altarPage.data.wishModalError, '写下一句心愿，再存下吧');
const wishText = '愿您在那一边，\n安然喜乐，常来看看我们。';
altarPage.onWishModalInput({ detail: { value: wishText } });
assert.equal(altarPage.data.wishModalLength, wishText.length);
altarPage.onConfirmWishModal();
assert.equal(altarPage.data.wishModalOpen, false);
assert.equal(altarPage.data.wishConfirmed, true);
assert.equal(altarPage.data.wishDraft, wishText);
assert.deepEqual(altarPage.data.steps.map((s) => s.state), ['done', 'current', 'todo']);

altarPage.onPointIncense();
assert.equal(altarPage.data.phase, 'lit');
assert.equal(altarPage.data.sceneClass, 'is-lit');
assert.deepEqual(altarPage.data.steps.map((s) => s.state), ['done', 'done', 'current']);
assert.ok(altarPage.data.sceneCaption.includes('上香'));

await altarPage.onOfferIncense();
assert.equal(altarPage.data.phase, 'done');
assert.equal(altarPage.data.busy, false);
assert.ok(altarPage.data.offeringId);
assert.equal(altarPage.data.censerStatus, 'burning');
assert.equal(altarPage.data.sceneClass, 'is-lit is-offered is-burning');
assert.deepEqual(altarPage.data.steps.map((s) => s.state), ['done', 'done', 'done']);
assert.equal(altarPage.data.wishSaved, true);
assert.equal(altarPage.data.wishContent, wishText);
assert.ok(altarPage.data.offeredAtText.length > 0);
assert.equal(altarPage.data.censer.id, censerId);
assert.equal(altarPage.data.censer.currentOfferingId, altarPage.data.offeringId);
assert.equal(altarPage.data.censer.currentOfferingName, '陈静仪');
assert.equal(altarPage.data.fortuneState, 'hidden');
assert.equal(altarPage.data.censer.woodfishTaps, 0);
assert.equal(altarPage.data.censer.burnSpeedMultiplier, 1);
assert.equal(altarPage.data.censer.woodfishMaxTaps, 40);
assert.equal(altarPage.data.woodfishShownTaps, 0);
assert.equal(altarPage.data.woodfishShownMultiplier, 1);
assert.equal(altarPage.data.woodfishTapsToNextShown, 0);
assert.equal(altarPage.data.woodfishNextMultiplier, null);
assert.ok(['00:04', '00:03'].includes(altarPage.data.burnRemainingText));
assert.ok(Number(altarPage.data.burnPercent) >= 0 && Number(altarPage.data.burnPercent) <= 100);
pass('点香后上香：写库成功香炉进入燃烧中，清香入炉并开始真实时长倒计时');

// 敲木鱼十连：乐观显示 10 次 / 1.5×，随后以服务端返回的香炉状态为准（结束时间提前）
const endsBeforeKnock = altarPage.data.censer.burningEndsAt;
altarPage.onWoodfishTap({ currentTarget: { dataset: { count: 10 } } });
assert.equal(altarPage.data.woodfishShownTaps, 10);
assert.equal(altarPage.data.woodfishShownMultiplier, 1.5);
assert.equal(altarPage.data.woodfishTapsToNextShown, 10);
assert.equal(altarPage.data.woodfishNextMultiplier, 2);
await until(
  () => altarPage.data.knocking === false && altarPage.data.censer.woodfishTaps === 10,
  '木鱼十连同步到服务端',
  3000
);
assert.equal(altarPage.data.censer.woodfishTaps, 10);
assert.equal(altarPage.data.censer.burnSpeedMultiplier, 1.5);
assert.equal(altarPage.data.censer.woodfishTapsToNext, 10);
assert.equal(altarPage.data.censer.nextBurnSpeedMultiplier, 2);
assert.equal(altarPage.data.woodfishShownTaps, 10);
assert.equal(altarPage.data.woodfishShownMultiplier, 1.5);
assert.ok(Date.parse(altarPage.data.censer.burningEndsAt) < Date.parse(endsBeforeKnock));
pass('持续敲木鱼十连：活跃窗口内倍率 1.0×→1.5×，预计结束时间提前；停手即回落 1×');

const percentBefore = Number(altarPage.data.burnPercent);
await new Promise((resolveWait) => setTimeout(resolveWait, 600));
assert.ok(Number(altarPage.data.burnPercent) > percentBefore, '燃烧进度应随真实时间增加');
assert.ok(Number(altarPage.data.stickAshPercent) > 0, '香灰应随燃烧进度增长');
assert.ok(Number(altarPage.data.stickRemainPercent) < 100, '香体应随燃烧进度缩短');
assert.ok(['00:04', '00:03', '00:02', '00:01'].includes(altarPage.data.burnRemainingText));
await until(() => altarPage.data.woodfishActive === false, '停手后木鱼倍率本地回落');
assert.equal(altarPage.data.woodfishShownTaps, 0);
assert.equal(altarPage.data.woodfishShownMultiplier, 1);
pass('燃烧进度按真实时间同步；停手超过 1 秒后木鱼连击归零、倍率立即回落 1×');

assert.equal(altarPage.data.censerStatus, 'burning');
assert.equal(altarPage.data.sceneClass, 'is-lit is-offered is-burning');
assert.equal(altarPage.data.busy, false);
pass('祈愿弹窗留空拦截，写下心愿后随上香一并保存并直接进入完成态，香炉保持燃烧中');

// 燃烧中「再敬一炷香」必须无效，等完全燃尽后自动恢复空闲并回到第一步
altarPage.onRestart();
assert.equal(altarPage.data.phase, 'done');
assert.equal(altarPage.data.censerStatus, 'burning');
await until(
  () => altarPage.data.phase === 'idle' && altarPage.data.censerStatus === 'idle',
  '第一炷香燃尽后自动恢复',
  11000
);
assert.equal(altarPage.data.censer.id, censerId);
assert.equal(altarPage.data.censer.currentOfferingId, null);
assert.equal(altarPage.data.offeringId, null);
assert.equal(altarPage.data.wishSaved, false);
assert.equal(altarPage.data.wishContent, '');
assert.equal(altarPage.data.sceneClass, '');
assert.equal(altarPage.data.stickAshPercent, '0.00');
assert.equal(altarPage.data.stickRemainPercent, '100.00');
assert.equal(altarPage.data.woodfishShownTaps, 0);
assert.equal(altarPage.data.woodfishShownMultiplier, 1);
assert.equal(altarPage.data.woodfishTapsToNextShown, 0);
assert.equal(altarPage.data.censer.woodfishTaps, 0);
assert.equal(altarPage.data.censer.burnSpeedMultiplier, 1);
assert.deepEqual(altarPage.data.steps.map((s) => s.state), ['current', 'todo', 'todo']);
assert.equal(altarPage.data.ash.count, 1);
assert.equal(altarPage.data.ash.needClean, false);
assert.ok(altarPage.data.ash.censerMoundWidth > 0, '燃尽 1 次后炉内香灰应出现');
assert.equal(altarPage.data.ash.tableLevel, 0);
assert.ok(toasts.includes('清香已燃尽，香炉已恢复可用'));
pass('燃烧中禁止再次上香；香燃尽后木鱼计数归零、香炉恢复可用、炉内香灰 +1 并回到祈愿步骤');

// 从首页点预设对象：携带 slug；进入后回填角色介绍，幸运签初始未解锁
nav.length = 0;
indexPage.onPresetTap({ currentTarget: { dataset: { index: 1 } } });
const presetNav = nav.find((item) => item.type === 'navigateTo' && item.url.startsWith('/pages/altar/altar?'));
assert.ok(presetNav);
const presetOptions = optionsFromUrl(presetNav.url);
assert.equal(presetOptions.type, 'preset');
assert.equal(decodeURIComponent(presetOptions.name), '福禄寿三星');
assert.equal(presetOptions.slug, 'fulushou');
const altar2 = loadPage('pages/altar/altar.js');
altar2.onLoad(presetOptions);
assert.equal(altar2.data.target.name, '福禄寿三星');
assert.equal(altar2.data.target.slug, 'fulushou');
assert.equal(altar2.data.fortuneState, 'loading');
await until(() => altar2.data.censerStatus === 'idle', '复用空闲香炉');
await until(() => altar2.data.fortuneState === 'not_eligible', '未上香时幸运签锁定');
assert.equal(altar2.data.censer.id, censerId);
assert.ok(altar2.data.target.description.includes('吉祥神祇'));
assert.ok(altar2.data.target.tags.length >= 3);
assert.match(altar2.data.fortuneDate, /^\d{4}-\d{2}-\d{2}$/);
assert.equal(altar2.data.fortune, null);
assert.equal(altar2.data.censer.woodfishTaps, 0);
pass('首页预设对象携带角色 slug 直达：插画、称号、简介与标签回填，未上香时幸运签锁定');

altar2.onOpenWishModal();
altar2.onSkipWishModal();
assert.equal(altar2.data.wishConfirmed, true);
assert.equal(altar2.data.wishDraft, '');
altar2.onPointIncense();
assert.equal(altar2.data.phase, 'lit');
await altar2.onOfferIncense();
assert.equal(altar2.data.phase, 'done');
assert.equal(altar2.data.wishSaved, false);
assert.equal(altar2.data.wishContent, '');
assert.equal(altar2.data.censerStatus, 'burning');
// 上香后香仍在燃烧：求签入口锁定，不显示任何抽签按钮
assert.equal(altar2.data.fortuneState, 'burning_locked');
assert.equal(altar2.data.fortune, null);
await altar2.onDrawFortune();
assert.equal(altar2.data.fortuneState, 'burning_locked', '燃烧中点击抽签应为无效操作');

// 香燃尽后服务端开放求签入口；先选择方向，再抽签
await until(
  () => altar2.data.censerStatus === 'idle' && altar2.data.fortuneState === 'available',
  '清香燃尽后求签入口开放',
  11000
);
await altar2.onDrawFortune();
assert.equal(altar2.data.fortuneState, 'available', '未选择方向时不应抽签');
altar2.onSelectFortuneDirection({ currentTarget: { dataset: { code: 'career' } } });
assert.equal(altar2.data.fortuneDirection, 'career');
assert.equal(altar2.data.fortuneDirectionLabel, '事业');

await altar2.onDrawFortune();
assert.equal(altar2.data.fortuneState, 'unclaimed');
assert.equal(altar2.data.fortuneBusy, false);
assert.equal(altar2.data.fortune.claimStatus, 'unclaimed');
assert.equal(altar2.data.fortune.deityName, '福禄寿三星');
assert.equal(altar2.data.fortune.deityId, altar2.data.target.id);
assert.equal(altar2.data.fortune.direction, 'career');
assert.equal(altar2.data.fortune.directionLabel, '事业');
assert.equal(altar2.data.fortune.slip.poem.length, 4);
assert.equal(altar2.data.fortune.claimedAtText, '');
assert.ok(altar2.data.fortune.drawnAtText.length > 0);
assert.ok(['上上签', '上签', '中吉签', '小吉签'].includes(altar2.data.fortune.slip.level));
const luckySlipCode = altar2.data.fortune.slip.code;
// 待领取时再次点击抽签是空操作（不会覆盖签文）
await altar2.onDrawFortune();
assert.equal(altar2.data.fortuneState, 'unclaimed');
assert.equal(altar2.data.fortune.slip.code, luckySlipCode);

// 领取 → 已领取；重复点击领取保持幂等
await altar2.onClaimFortune();
assert.equal(altar2.data.fortuneState, 'claimed');
assert.equal(altar2.data.fortune.claimStatus, 'claimed');
assert.equal(altar2.data.fortune.slip.code, luckySlipCode);
assert.ok(altar2.data.fortune.claimedAtText.length > 0);
assert.ok(toasts.includes('今日福签已领取'));
const claimedAtText = altar2.data.fortune.claimedAtText;
await altar2.onClaimFortune();
assert.equal(altar2.data.fortune.claimedAtText, claimedAtText);
pass('香燃尽后开放求签：选择方向→抽签→待领取→领取→已领取，签文与方向记录完整');

assert.equal(altar2.data.phase, 'idle');
assert.equal(altar2.data.wishSaved, false);
assert.equal(altar2.data.wishContent, '');
assert.equal(altar2.data.censerStatus, 'idle');
assert.equal(altar2.data.sceneClass, '');

// 中途随时清理香灰：燃尽 2 次后直接清理归零
assert.equal(altar2.data.ash.count, 2);
await altar2.onCleanAsh();
assert.equal(altar2.data.ash.count, 0);
assert.equal(altar2.data.ash.censerMoundWidth, 0);
assert.equal(altar2.data.censerPolish, true);
pass('香灰随燃尽次数累积；中途任意次数均可随时清理归零，动态炉灰同步消失');

if (!realMode) {
  const raw = storage.get('sx_demo_censer_v1');
  raw.ashCount = 50;
  storage.set('sx_demo_censer_v1', raw);
  await altar2.loadCenser({ silent: true });
  assert.equal(altar2.data.ash.count, 50);
  assert.equal(altar2.data.ash.needClean, true);
  assert.equal(altar2.data.ash.progressPercent, 100);
  altar2.onOpenWishModal();
  assert.equal(altar2.data.wishModalOpen, false, '香灰满时禁止打开祈愿弹窗');
  altar2.onPointIncense();
  assert.equal(altar2.data.phase, 'idle', '香灰满时点香应被拦截');
  await altar2.onCleanAsh();
  assert.equal(altar2.data.ash.count, 0);
  altar2.onOpenWishModal();
  assert.equal(altar2.data.wishModalOpen, true, '清理后可继续祈愿点香');
  altar2.onCloseWishModal();
  pass('香灰满 50 次锁定上香，清理香灰后恢复祈愿与点香');
}

assert.equal(altar2.data.phase, 'idle');
assert.equal(altar2.data.censerStatus, 'idle');
assert.equal(altar2.data.censer.id, censerId);
assert.equal(altar2.data.fortuneState, 'claimed');
assert.equal(altar2.data.fortune.slip.code, luckySlipCode);
assert.deepEqual(altar2.data.steps.map((s) => s.state), ['current', 'todo', 'todo']);
altar2.onOpenWishModal();
altar2.onSkipWishModal();
altar2.onPointIncense();
assert.equal(altar2.data.phase, 'lit');
altar2.onUnload();
pass('首页预设对象直达香炉；「暂不留言」完成祭拜，燃尽恢复后可再次点香，幸运签已领取状态保留');

// ---------- 6. 记录页 ----------
const recordsPage = loadPage('pages/records/records.js');
recordsPage.onLoad();
recordsPage.onShow();
await until(() => recordsPage.data.loadState === 'ready', '记录页加载完成');
assert.equal(recordsPage.data.items.length, 2);
assert.deepEqual(recordsPage.data.stats, { offeringCount: 2, wishCount: 1 });
assert.equal(recordsPage.data.items[0].deityName, '福禄寿三星');
assert.equal(recordsPage.data.items[0].hasWish, false);
assert.ok(recordsPage.data.items[0].altarUrl.includes('type=preset'));
const wishedRecord = recordsPage.data.items[1];
assert.equal(wishedRecord.deityName, '陈静仪');
assert.equal(wishedRecord.hasWish, true);
assert.equal(wishedRecord.wishContent, wishText);
assert.ok(wishedRecord.timeText.length > 0);
assert.ok(wishedRecord.altarUrl.includes('type=custom'));
pass('祭拜记录倒序展示对象快照、祈愿内容与统计');

recordsPage.onFilterTap({ currentTarget: { dataset: { key: 'wish' } } });
await until(() => recordsPage.data.loadState === 'ready' && recordsPage.data.items.length === 1, '筛选有祈愿');
assert.equal(recordsPage.data.items[0].deityName, '陈静仪');
recordsPage.onFilterTap({ currentTarget: { dataset: { key: 'nowish' } } });
await until(() => recordsPage.data.loadState === 'ready' && recordsPage.data.items.length === 1, '筛选未留言');
assert.equal(recordsPage.data.items[0].deityName, '福禄寿三星');
recordsPage.onFilterTap({ currentTarget: { dataset: { key: 'all' } } });
await until(() => recordsPage.data.loadState === 'ready' && recordsPage.data.items.length === 2, '全部记录');
nav.length = 0;
recordsPage.onAltarFromRecord({ currentTarget: { dataset: { index: 0 } } });
assert.ok(nav.some((item) => item.type === 'navigateTo' && item.url.includes('type=preset')));
pass('记录筛选（全部/有祈愿/未留言）与「再敬一炷」入口');

// ---------- 7. 首页统计刷新 ----------
await indexPage.loadHome();
assert.deepEqual(indexPage.data.stats, { offeringCount: 2, wishCount: 1 });
assert.equal(indexPage.data.latestWish.content, wishText);
assert.equal(indexPage.data.latestWish.deityName, '陈静仪');
assert.ok(indexPage.data.latestWish.timeText.length > 0);
pass('返回首页后香火统计与近日心愿同步更新');

// ---------- 8. 删除自定义对象，历史记录保留 ----------
await deitiesPage.loadTargets();
deitiesPage.onTabTap({ currentTarget: { dataset: { tab: 'custom' } } });
assert.equal(deitiesPage.data.filteredCustoms.length, 1);
const deleteIndex = deitiesPage.data.filteredCustoms.findIndex((item) => item.id === createdCustom.id);
assert.ok(deleteIndex >= 0);
await deitiesPage.onDeleteCustom({ currentTarget: { dataset: { index: deleteIndex } } });
assert.equal(deitiesPage.data.deletingId, null);
assert.equal(deitiesPage.data.customs.length, 0);
assert.equal(deitiesPage.data.filteredCustoms.length, 0);
assert.ok(toasts.includes('已删除，历史记录已保留'));
pass('删除自定义对象后列表更新，并提示历史记录保留');

recordsPage.onShow();
await until(() => {
  const keptItem = recordsPage.data.items.find((item) => item.deityName === '陈静仪');
  return recordsPage.data.loadState === 'ready' && Boolean(keptItem) && keptItem.targetId === null;
}, '删除后记录刷新');
const kept = recordsPage.data.items.find((item) => item.deityName === '陈静仪');
assert.ok(kept);
assert.equal(kept.targetId, null);
assert.equal(kept.altarUrl, '');
assert.equal(kept.wishContent, wishText);
assert.deepEqual(recordsPage.data.stats, { offeringCount: 2, wishCount: 1 });
pass('对象删除后记录仍靠快照展示，且不再显示「再敬一炷」');

// ---------- 9. 异常入口 ----------
const badAltar = loadPage('pages/altar/altar.js');
badAltar.onLoad({ type: 'preset' });
assert.equal(badAltar.data.valid, false);
assert.equal(badAltar.data.ready, false);
nav.length = 0;
badAltar.onGoBack();
assert.ok(nav.some((item) => item.type === 'navigateBack'));
pass('香炉页缺少对象参数时展示异常入口并可返回');

console.log(`\n页面逻辑校验通过：${passed} 项（${realMode ? '真实 MySQL 后端' : '演示模式'}）`);
