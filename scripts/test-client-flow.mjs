#!/usr/bin/env node
// 小程序数据层端到端校验：
// 1) 用模拟的 wx.request（底层走 Node fetch）驱动 utils/api.js 访问真实后端 MySQL；
// 2) 断开后端后验证演示模式回退流程。
// 用法：TEST_API_BASE=http://127.0.0.1:3010/api node scripts/test-client-flow.mjs
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join, resolve } from 'node:path';

const require = createRequire(import.meta.url);
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const mpRoot = join(root, 'miniprogram');

const storage = new Map();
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
};
const appStub = { globalData: { demoMode: false } };
globalThis.getApp = () => appStub;

const config = require(join(mpRoot, 'utils/config.js'));
const api = require(join(mpRoot, 'utils/api.js'));
const demo = require(join(mpRoot, 'utils/demo-store.js'));
const route = require(join(mpRoot, 'utils/route.js'));

const base = process.env.TEST_API_BASE || 'http://127.0.0.1:3010/api';
const results = [];
function ok(label) {
  results.push(label);
  console.log(`  ✓ ${label}`);
}

async function expectReject(promise, code) {
  let caught = null;
  try {
    await promise;
  } catch (error) {
    caught = error;
  }
  assert.ok(caught, `期望抛出 ${code}`);
  assert.equal(caught.code, code);
  return caught;
}

async function waitForCenserIdle(timeoutMs) {
  const start = Date.now();
  let last = null;
  while (Date.now() - start < timeoutMs) {
    last = (await api.getCenser()).censer;
    if (last.status === 'idle') return last;
    await new Promise((resolveWait) => setTimeout(resolveWait, 120));
  }
  throw new Error('等待香炉燃尽超时：' + JSON.stringify(last));
}

// ========== 一、真实后端（MySQL）链路 ==========
console.log('【1】小程序 API 层 → Spring Boot (Java 8) → MySQL 8');
config.API_BASE_URL = base;
config.ALLOW_DEMO_FALLBACK = false;
config.REQUEST_TIMEOUT = 5000;
api.resetDemoMode();

// 登录：微信免登（真实后端需开启 WX_MOCK 才能自测）
const loginResult = await api.wxLogin('client-flow-code-' + Date.now(), '测试信士');
assert.ok(loginResult.token, '登录应返回令牌');
api.setToken(loginResult.token);
api.setProfile(loginResult.user);
ok('手机号验证码登录成功并取得令牌');

const deityData = await api.getDeities();
assert.ok(deityData.items.length >= 6);
assert.ok(deityData.items.some((item) => item.name === '财神'));
assert.ok(deityData.items.some((item) => item.name === '福禄寿三星'));
assert.ok(deityData.items.some((item) => item.name === '观音菩萨'));
ok('读取预设对象（财神 / 福禄寿三星 / 观音菩萨等 6 个）');

const emptyList = await api.getCustomDeities();
assert.equal(emptyList.items.length, 0);
ok('新设备标识的自定义对象列表为空（按设备隔离）');

const created = await api.createCustomDeity({
  name: '林知远',
  relation: '祖父',
  birthYear: 1938,
  deathYear: 2020,
  note: '一生温和勤俭，常念于心。',
});
assert.equal(created.item.name, '林知远');
assert.equal(created.item.relation, '祖父');
assert.equal(created.item.offeringCount, 0);
ok('创建自定义对象并写入 MySQL');

const updated = await api.updateCustomDeity(created.item.id, {
  name: '林知远',
  relation: '祖父',
  birthYear: 1938,
  deathYear: 2020,
  note: '温厚持家，风范长存。',
});
assert.equal(updated.item.note, '温厚持家，风范长存。');
const other = await api.getCustomDeities({});
assert.equal(other.items.length, 1);
ok('编辑自定义对象并回读');

// 每位用户首次查询即分配合一尊空闲香炉；同一用户重复查询仍是同一尊
const initialCenserRes = await api.getCenser();
const initialCenser = initialCenserRes.censer;
assert.equal(initialCenser.status, 'idle');
assert.ok(initialCenser.burnDurationSeconds <= 10, '测试服务请以 INCENSE_BURN_SECONDS=2 启动');
assert.equal(initialCenser.currentOfferingId, null);
assert.equal(initialCenser.remainingSeconds, 0);
assert.ok(!Number.isNaN(Date.parse(initialCenserRes.serverTime)));
const repeatCenser = await api.getCenser();
assert.equal(repeatCenser.censer.id, initialCenser.id);
ok('每位用户初始分配合一尊空闲香炉，重复查询不重复创建');

const guanyin = deityData.items.find((item) => item.slug === 'guanyin');
const missingDeity = await expectReject(api.createOffering({ targetType: 'preset', targetId: 999999 }), 'DEITY_NOT_FOUND');
assert.ok(missingDeity);
ok('空闲香炉下上香无效对象返回 DEITY_NOT_FOUND');

const presetOffering = await api.createOffering({ targetType: 'preset', targetId: guanyin.id, incenseCount: 3 });
assert.equal(presetOffering.item.deityName, '观音菩萨');
assert.equal(presetOffering.item.status, 'offered');
assert.equal(presetOffering.item.wishContent, '');
assert.equal(presetOffering.censer.status, 'burning');
assert.equal(presetOffering.censer.id, initialCenser.id);
assert.equal(presetOffering.censer.currentOfferingId, presetOffering.item.id);
assert.equal(presetOffering.censer.currentOfferingName, '观音菩萨');
assert.equal(presetOffering.censer.currentOfferingEmblem, '观');
assert.equal(presetOffering.censer.burnDurationSeconds, initialCenser.burnDurationSeconds);
assert.equal(
  Date.parse(presetOffering.censer.burningEndsAt) - Date.parse(presetOffering.censer.burningStartedAt),
  initialCenser.burnDurationSeconds * 1000
);
assert.ok(presetOffering.censer.remainingSeconds > 0);
ok('预设对象上香：生成记录，香炉进入燃烧中并写入真实起止时间');

// 燃烧期间再次上香必须被服务端拒绝，且不会产生新记录
const blocked = await expectReject(
  api.createOffering({ targetType: 'custom', targetId: created.item.id, incenseCount: 3 }),
  'CENSER_BURNING'
);
assert.equal(blocked.status, 409);
assert.equal(blocked.details.censer.status, 'burning');
assert.equal(blocked.details.censer.id, initialCenser.id);
assert.equal(blocked.details.censer.currentOfferingId, presetOffering.item.id);
assert.ok(blocked.details.censer.remainingMs > 0);
assert.ok(blocked.details.serverTime);
const afterBlocked = await api.getOfferings({ page: 1, pageSize: 10, filter: 'all' });
assert.equal(afterBlocked.stats.offeringCount, 1);
ok('燃烧中再次上香被拒绝（CENSER_BURNING），不产生新记录');

// 等待真实燃烧时长结束：香炉自动恢复空闲
const idleAfterPreset = await waitForCenserIdle(8000);
assert.equal(idleAfterPreset.id, initialCenser.id);
assert.equal(idleAfterPreset.currentOfferingId, null);
assert.equal(idleAfterPreset.remainingSeconds, 0);
assert.equal(idleAfterPreset.burningEndsAt, null);
ok('香完全燃尽后香炉自动恢复可用（currentOfferingId 清空）');

const customOffering = await api.createOffering({ targetType: 'custom', targetId: created.item.id, incenseCount: 3 });
assert.equal(customOffering.item.deityName, '林知远');
assert.equal(customOffering.item.deityTitle, '祖父');
assert.equal(customOffering.item.emblem, '林');
assert.equal(customOffering.censer.status, 'burning');
assert.equal(customOffering.censer.currentOfferingId, customOffering.item.id);
ok('恢复可用后上香成功：自定义对象快照写入，香炉重新进入燃烧中');

// 木鱼瞬时加速：持续敲击时 10 次 → 1.5×；停手 1 秒后回落 1×，不累积永久加速
assert.equal(customOffering.censer.woodfishTaps, 0);
assert.equal(customOffering.censer.burnSpeedMultiplier, 1);
assert.equal(customOffering.censer.woodfishMaxTaps, 40);
assert.equal(customOffering.censer.woodfishTapsToNext, 0);
assert.equal(customOffering.censer.nextBurnSpeedMultiplier, null);
assert.deepEqual(customOffering.woodfishRule, {
  activeWindowMs: 1000,
  tapsPerStep: 10,
  multiplierStep: 0.5,
  baseMultiplier: 1,
  maxMultiplier: 3,
  maxTaps: 40,
});
const endsBeforeKnock = Date.parse(customOffering.censer.burningEndsAt);
const knock10 = await api.knockWoodfish(10);
assert.equal(knock10.appliedCount, 10);
assert.equal(knock10.capped, false);
assert.equal(knock10.burnSpeedBefore, 1);
assert.equal(knock10.burnSpeedAfter, 1.5);
assert.equal(knock10.nextMultiplierAtTaps, 20);
assert.equal(knock10.censer.woodfishTaps, 10);
assert.equal(knock10.censer.burnSpeedMultiplier, 1.5);
assert.equal(knock10.censer.woodfishTapsToNext, 10);
assert.equal(knock10.censer.nextBurnSpeedMultiplier, 2);
assert.equal(knock10.censer.knockActive, true);
assert.ok(Date.parse(knock10.censer.burningEndsAt) < endsBeforeKnock);
ok('持续敲木鱼 10 次：活跃窗口内倍率 1.0×→1.5×，预计结束时间提前');

const wishText = '愿家人平安顺遂，\n所念之人皆安康。';
const wished = await api.submitWish(customOffering.item.id, wishText);
assert.equal(wished.item.status, 'wished');
assert.equal(wished.item.wishContent, wishText);
assert.ok(wished.item.wishedAt);
const censerDuringWish = await api.getCenser();
assert.equal(censerDuringWish.censer.status, 'burning');
assert.equal(censerDuringWish.censer.currentOfferingId, customOffering.item.id);

// 停手超过 1 秒：连击归零、倍率立即回落 1×，此前加速不会永久保留
await new Promise((resolveWait) => setTimeout(resolveWait, 1200));
const decayed = await api.getCenser();
assert.equal(decayed.censer.status, 'burning');
assert.equal(decayed.censer.woodfishTaps, 0);
assert.equal(decayed.censer.burnSpeedMultiplier, 1);
assert.equal(decayed.censer.knockActive, false);
assert.equal(decayed.censer.knockActiveUntil, null);
const projectedMs = Date.parse(decayed.censer.burningEndsAt) - Date.parse(decayed.serverTime);
assert.ok(Math.abs(projectedMs - decayed.censer.remainingMs) < 500);
ok('停手 1 秒后连击归零、倍率回落 1×，预计结束时间按 1× 重新计算');

// 重新连续敲击到 40 次封顶：1.0×→3.0×；此后额外敲击幂等忽略
const endsBeforeCap = Date.parse(decayed.censer.burningEndsAt);
const knock30 = await api.knockWoodfish(40);
assert.equal(knock30.appliedCount, 40);
assert.equal(knock30.capped, false);
assert.equal(knock30.burnSpeedBefore, 1);
assert.equal(knock30.burnSpeedAfter, 3);
assert.equal(knock30.nextMultiplierAtTaps, null);
assert.equal(knock30.censer.woodfishTaps, 40);
assert.equal(knock30.censer.burnSpeedMultiplier, 3);
assert.equal(knock30.censer.woodfishTapsToNext, 0);
assert.equal(knock30.censer.nextBurnSpeedMultiplier, null);
assert.equal(knock30.censer.woodfishCapped, true);
assert.ok(Date.parse(knock30.censer.burningEndsAt) < endsBeforeCap);
const knockOver = await api.knockWoodfish(8);
assert.equal(knockOver.appliedCount, 0);
assert.equal(knockOver.capped, true);
assert.equal(knockOver.censer.woodfishTaps, 40);
assert.equal(knockOver.censer.burnSpeedMultiplier, 3);
assert.ok(Math.abs(Date.parse(knockOver.censer.burningEndsAt) - Date.parse(knock30.censer.burningEndsAt)) < 500);
const knockBad = await expectReject(api.knockWoodfish(0), 'VALIDATION_ERROR');
assert.equal(knockBad.details.field, 'count');
ok('重新连续敲击 40 次封顶 3.0×，超出次数与非法次数被安全处理');

const duplicate = await expectReject(api.submitWish(customOffering.item.id, '再写一次'), 'WISH_ALREADY_SET');
assert.equal(duplicate.message, '这一炷香已完成祈愿，可再敬一炷香留下新的心愿');
const invalidWish = await expectReject(api.submitWish(presetOffering.item.id, '   '), 'VALIDATION_ERROR');
assert.equal(invalidWish.details.field, 'content');
ok('重复祈愿、空留言均返回明确业务错误');

const records = await api.getOfferings({ page: 1, pageSize: 10, filter: 'all' });
assert.equal(records.stats.offeringCount, 2);
assert.equal(records.stats.wishCount, 1);
assert.equal(records.items.length, 2);
assert.equal(records.items[0].deityName, '林知远');
assert.equal(records.pagination.hasMore, false);
const wishedOnly = await api.getOfferings({ page: 1, pageSize: 10, filter: 'wish' });
assert.equal(wishedOnly.items.length, 1);
assert.equal(wishedOnly.items[0].wishContent, wishText);
const nowishOnly = await api.getOfferings({ page: 1, pageSize: 10, filter: 'nowish' });
assert.equal(nowishOnly.items.length, 1);
assert.equal(nowishOnly.items[0].deityName, '观音菩萨');
ok('记录列表按时间倒序，支持全部 / 有祈愿 / 未留言筛选与统计');

const recordsBeforeDelete = await api.getOfferings({ page: 1, pageSize: 10, filter: 'all' });
await api.deleteCustomDeity(created.item.id);
const recordsAfterDelete = await api.getOfferings({ page: 1, pageSize: 10, filter: 'all' });
assert.equal(recordsAfterDelete.stats.offeringCount, 2);
const kept = recordsAfterDelete.items.find((item) => item.deityName === '林知远');
assert.ok(kept, '删除对象后记录应保留');
assert.equal(kept.targetId, null);
assert.equal(kept.wishContent, wishText);
assert.equal(recordsBeforeDelete.items[0].targetId, created.item.id);
assert.equal(route.buildRecordAltarUrl(kept), '');
assert.ok(route.buildRecordAltarUrl(recordsAfterDelete.items[1]).includes('/pages/altar/altar?'));
ok('删除自定义对象后历史记录依靠快照保留，并正确生成 / 隐藏「再敬一炷」入口');

// 幸运签：本账号今日已为观音上香 → 可抽；财神今日未上香 → 锁定
const caishenDeity = deityData.items.find((item) => item.slug === 'caishen');
const guanyinFortuneBefore = await api.getFortune(guanyin.id);
assert.equal(guanyinFortuneBefore.state, 'available');
assert.equal(guanyinFortuneBefore.hasOfferedToday, true);
assert.equal(guanyinFortuneBefore.canDraw, true);
assert.equal(guanyinFortuneBefore.canClaim, false);
assert.equal(guanyinFortuneBefore.fortune, null);
assert.match(guanyinFortuneBefore.fortuneDate, /^\d{4}-\d{2}-\d{2}$/);
const caishenFortuneBefore = await api.getFortune(caishenDeity.id);
assert.equal(caishenFortuneBefore.state, 'not_eligible');
assert.equal(caishenFortuneBefore.canDraw, false);
assert.equal(caishenFortuneBefore.fortune, null);
const earlyFortune = await expectReject(api.drawFortune(caishenDeity.id, 'love'), 'FORTUNE_NOT_ELIGIBLE');
assert.equal(earlyFortune.status, 409);
const missingDirection = await expectReject(api.drawFortune(guanyin.id), 'INVALID_DIRECTION');
assert.equal(missingDirection.details.field, 'direction');
const earlyClaim = await expectReject(api.claimFortune(guanyin.id), 'FORTUNE_NOT_DRAWN');
assert.equal(earlyClaim.status, 409);
ok('幸运签资格按账号×角色且必须香燃尽：未燃尽角色锁定，抽签必须选择方向');

const fortuneDrawn = await api.drawFortune(guanyin.id, 'career');
assert.equal(fortuneDrawn.direction, 'career');
assert.equal(fortuneDrawn.directionLabel, '事业');
assert.equal(fortuneDrawn.state, 'unclaimed');
assert.equal(fortuneDrawn.alreadyDrawn, false);
assert.equal(fortuneDrawn.canClaim, true);
assert.equal(fortuneDrawn.fortuneDate, guanyinFortuneBefore.fortuneDate);
const drawnFortune = fortuneDrawn.fortune;
assert.equal(drawnFortune.deityId, guanyin.id);
assert.equal(drawnFortune.deityName, '观音菩萨');
assert.equal(drawnFortune.claimStatus, 'unclaimed');
assert.equal(drawnFortune.claimedAt, null);
assert.ok(drawnFortune.drawnAt && !Number.isNaN(Date.parse(drawnFortune.drawnAt)));
assert.ok(['上上签', '上签', '中吉签', '小吉签'].includes(drawnFortune.slip.level));
assert.equal(drawnFortune.slip.poem.length, 4);
assert.ok(drawnFortune.slip.title.length >= 2);
assert.ok(drawnFortune.slip.interpretation.length > 10);
assert.ok(drawnFortune.slip.advice.includes('宜：') && drawnFortune.slip.advice.includes('忌：'));
assert.match(drawnFortune.slip.luckyColorHex, /^#[0-9A-Fa-f]{6}$/);
assert.ok(drawnFortune.slip.luckyNumber >= 1 && drawnFortune.slip.luckyNumber <= 9);
assert.ok(drawnFortune.slip.luckyDirection.length >= 2);
ok('完成上香后抽签成功：签级、签题、四句签诗、解签、幸运色/数字/方位完整返回');

const fortuneUnclaimed = await api.getFortune(guanyin.id);
assert.equal(fortuneUnclaimed.state, 'unclaimed');
assert.equal(fortuneUnclaimed.canDraw, false);
assert.equal(fortuneUnclaimed.canClaim, true);
assert.equal(fortuneUnclaimed.fortune.id, drawnFortune.id);
const fortuneRepeat = await expectReject(api.drawFortune(guanyin.id, 'peace'), 'FORTUNE_ALREADY_DRAWN');
assert.equal(fortuneRepeat.details.state, 'unclaimed');
assert.equal(fortuneRepeat.details.fortune.id, drawnFortune.id);
assert.equal(fortuneRepeat.details.fortune.slip.code, drawnFortune.slip.code);
ok('同角色当日重复抽签被拒绝，并返回已抽到的原签（不覆盖）');

const fortuneClaimed = await api.claimFortune(guanyin.id);
assert.equal(fortuneClaimed.state, 'claimed');
assert.equal(fortuneClaimed.alreadyClaimed, false);
assert.equal(fortuneClaimed.fortune.claimStatus, 'claimed');
assert.ok(fortuneClaimed.fortune.claimedAt);
const claimedAt = fortuneClaimed.fortune.claimedAt;
const fortuneClaimAgain = await api.claimFortune(guanyin.id);
assert.equal(fortuneClaimAgain.state, 'claimed');
assert.equal(fortuneClaimAgain.alreadyClaimed, true);
assert.equal(fortuneClaimAgain.fortune.claimedAt, claimedAt);
const fortuneAfterClaim = await api.getFortune(guanyin.id);
assert.equal(fortuneAfterClaim.state, 'claimed');
assert.equal(fortuneAfterClaim.canClaim, false);
assert.equal(fortuneAfterClaim.canDraw, false);
assert.equal(fortuneAfterClaim.fortune.id, drawnFortune.id);
ok('领取今日福签：待领取→已领取，重复领取幂等且保留首次领取时间');

// ========== 二、离线演示模式回退 ==========
console.log('【2】后端不可达 → 演示模式回退（仅 ALLOW_DEMO_FALLBACK=true 时）');
api.resetDemoMode();
storage.clear();
config.API_BASE_URL = 'http://127.0.0.1:1/api';
config.REQUEST_TIMEOUT = 1200;
config.ALLOW_DEMO_FALLBACK = true;
demo._setBurnSecondsForTest(2);

const demoDeities = await api.getDeities();
assert.equal(demoDeities.items.length, 6);
assert.equal(api.isDemoMode(), true);
assert.equal(appStub.globalData.demoMode, true);
ok('连不上后端时自动切换演示模式，首页仍可展示 6 个预设对象');

const demoInitialCenser = (await api.getCenser()).censer;
assert.equal(demoInitialCenser.status, 'idle');
assert.equal(demoInitialCenser.burnDurationSeconds, 2);
const demoCustom = await api.createCustomDeity({ name: '周静兰', relation: '祖母', note: '爱笑，爱做饭。' });
assert.equal(demoCustom.item.name, '周静兰');
const demoOffering = await api.createOffering({ targetType: 'custom', targetId: demoCustom.item.id });
assert.equal(demoOffering.item.deityName, '周静兰');
assert.equal(demoOffering.censer.status, 'burning');
assert.equal(demoOffering.censer.currentOfferingName, '周静兰');
assert.equal(demoOffering.censer.woodfishTaps, 0);
assert.equal(demoOffering.censer.burnSpeedMultiplier, 1);
const demoEndsBefore = Date.parse(demoOffering.censer.burningEndsAt);
const demoKnock = await api.knockWoodfish(10);
assert.equal(demoKnock.appliedCount, 10);
assert.equal(demoKnock.burnSpeedAfter, 1.5);
assert.equal(demoKnock.censer.woodfishTaps, 10);
assert.equal(demoKnock.censer.burnSpeedMultiplier, 1.5);
assert.equal(demoKnock.censer.woodfishTapsToNext, 10);
assert.ok(Date.parse(demoKnock.censer.burningEndsAt) < demoEndsBefore);
const demoFortuneLocked = await api.getFortune(demoDeities.items[0].id);
assert.equal(demoFortuneLocked.state, 'not_eligible');
const demoFortuneEarly = await expectReject(api.drawFortune(demoDeities.items[0].id, 'love'), 'FORTUNE_NOT_ELIGIBLE');
assert.equal(demoFortuneEarly.status, 409);
const demoBlocked = await expectReject(
  api.createOffering({ targetType: 'preset', targetId: demoDeities.items[0].id }),
  'CENSER_BURNING'
);
assert.equal(demoBlocked.details.censer.status, 'burning');
const demoWish = await api.submitWish(demoOffering.item.id, '想念您做的饭菜。');
assert.equal(demoWish.item.status, 'wished');
const demoIdle = await waitForCenserIdle(6000);
assert.equal(demoIdle.status, 'idle');
assert.equal(demoIdle.id, demoInitialCenser.id);
const demoPresetOffering = await api.createOffering({ targetType: 'preset', targetId: demoDeities.items[0].id });
assert.equal(demoPresetOffering.item.deityName, '财神');
assert.equal(demoPresetOffering.censer.status, 'burning');
assert.equal(demoPresetOffering.censer.currentOfferingId, demoPresetOffering.item.id);
assert.equal(demoPresetOffering.censer.woodfishTaps, 0);
const demoFortuneBurning = await api.getFortune(demoDeities.items[0].id);
assert.equal(demoFortuneBurning.state, 'not_eligible');
assert.equal(demoFortuneBurning.censerStatus, 'burning');
await waitForCenserIdle(6000);
const demoFortuneReady = await api.getFortune(demoDeities.items[0].id);
assert.equal(demoFortuneReady.state, 'available');
assert.equal(demoFortuneReady.canDraw, true);
const demoFortuneDraw = await api.drawFortune(demoDeities.items[0].id, 'study');
assert.equal(demoFortuneDraw.state, 'unclaimed');
assert.equal(demoFortuneDraw.direction, 'study');
assert.equal(demoFortuneDraw.fortune.directionLabel, '学业');
assert.equal(demoFortuneDraw.fortune.claimStatus, 'unclaimed');
assert.equal(demoFortuneDraw.fortune.slip.poem.length, 4);
const demoFortuneDup = await expectReject(api.drawFortune(demoDeities.items[0].id, 'peace'), 'FORTUNE_ALREADY_DRAWN');
assert.equal(demoFortuneDup.details.fortune.id, demoFortuneDraw.fortune.id);
const demoFortuneClaim = await api.claimFortune(demoDeities.items[0].id);
assert.equal(demoFortuneClaim.state, 'claimed');
assert.equal(demoFortuneClaim.fortune.claimStatus, 'claimed');
const demoFortuneAgain = await api.claimFortune(demoDeities.items[0].id);
assert.equal(demoFortuneAgain.alreadyClaimed, true);
const demoRecords = await api.getOfferings({ page: 1, pageSize: 10, filter: 'all' });
assert.equal(demoRecords.stats.offeringCount, 2);
assert.equal(demoRecords.stats.wishCount, 1);
assert.equal(demoRecords.items[0].deityName, '财神');
await api.deleteCustomDeity(demoCustom.item.id);
const demoAfterDelete = await api.getOfferings({ page: 1, pageSize: 10, filter: 'all' });
const demoKept = demoAfterDelete.items.find((item) => item.deityName === '周静兰');
assert.ok(demoKept);
assert.equal(demoKept.targetId, null);
ok('演示模式同样执行香炉＋木鱼加速、幸运签抽签/领取与删除保留快照全流程');

demo._setBurnSecondsForTest(1800);
config.API_BASE_URL = base;
config.ALLOW_DEMO_FALLBACK = false;
api.resetDemoMode();
console.log(`\n客户端数据层校验通过：${results.length} 项`);
