// 仅用于「演示模式」的本机数据适配器。
// 线上数据以 server/ 的 MySQL 数据库为准；当后端不可达且 config.ALLOW_DEMO_FALLBACK 为 true 时，
// 页面通过同一套 API 调用进入这里，保证未部署后端时也能完整体验交互流程。
// 预设对象与 server/db/seed.sql 保持一致，仅作离线演示，不参与线上读写。

const woodfish = require('./woodfish');
const { pad } = require('./format');

const KEY_CUSTOM = 'sx_demo_custom_deities_v1';
const KEY_OFFERINGS = 'sx_demo_offerings_v1';
const KEY_SEQ = 'sx_demo_seq_v1';
const KEY_CENSER = 'sx_demo_censer_v1';
const KEY_FORTUNES = 'sx_demo_fortunes_v1';
const DEFAULT_BURN_SECONDS = 1800;
const ASH_MAX = 50;
const ASH_TABLE_THRESHOLD = 10;
let burnSeconds = DEFAULT_BURN_SECONDS;

// 香灰展示视图（与 Java AshService.view 同构）：1-9 炉内、10-49 供桌、50 铺满锁定
function ashView(count) {
  const n = Math.max(0, Math.min(ASH_MAX, Number(count) || 0));
  let censerLevel;
  let tableLevel;
  if (n === 0) {
    censerLevel = 0;
    tableLevel = 0;
  } else if (n < ASH_TABLE_THRESHOLD) {
    censerLevel = n / (ASH_TABLE_THRESHOLD - 1);
    tableLevel = 0;
  } else {
    censerLevel = 1;
    tableLevel = (n - ASH_TABLE_THRESHOLD + 1) / (ASH_MAX - ASH_TABLE_THRESHOLD + 1);
  }
  const round3 = (v) => Math.round(v * 1000) / 1000;
  const full = n >= ASH_MAX;
  return {
    count: n,
    max: ASH_MAX,
    stage: n === 0 ? 'empty' : (n < ASH_TABLE_THRESHOLD ? 'in_censer' : (full ? 'full' : 'on_table')),
    censerLevel: round3(censerLevel),
    tableLevel: round3(tableLevel),
    full: full,
    needClean: full,
  };
}

// 演示规则与香炉页共用 utils/woodfish；对外仍返回 WOODFISH_RULE 结构，保持接口契约不变。
const WOODFISH_RULE = woodfish.RULES;
const multiplierForTaps = woodfish.multiplierFor;
const nextMultiplierAtTaps = woodfish.nextThresholdFor;

// 求签方向与服务端 FortuneService.DIRECTIONS 保持一致。
const FORTUNE_DIRECTIONS = [
  { code: 'love', label: '姻缘' },
  { code: 'career', label: '事业' },
  { code: 'peace', label: '平安' },
  { code: 'wealth', label: '财运' },
  { code: 'study', label: '学业' },
  { code: 'family', label: '家宅' },
];
function normalizeDirection(raw) {
  const code = String(raw || '').trim().toLowerCase();
  return FORTUNE_DIRECTIONS.some(function (item) { return item.code === code; }) ? code : '';
}
function directionLabel(code) {
  const item = FORTUNE_DIRECTIONS.find(function (row) { return row.code === code; });
  return item ? item.label : '';
}

// 与 server/db/seed.sql 的 fortune_slips 保持一致（仅演示模式使用；线上从 MySQL 读取）
const FORTUNE_SLIPS = [
  { code: 'yunkai', level: '上上签', title: '云开月明', poem: '云开月现照前程|守得初心福自生|莫问花开迟与早|春风有信到门庭', interpretation: '困顿将散，光明显现。所求之事稳中有进，宜守正笃行，静候佳音。', advice: '宜：诚心所愿，稳步行事；忌：急躁冒进，轻信捷径。', luckyColor: '朱砂红', luckyColorHex: '#b84a3c', luckyNumber: 8, luckyDirection: '东南', weight: 8 },
  { code: 'fuxing', level: '上上签', title: '福星盈门', poem: '松风入户送清香|喜气盈庭福自长|贵人指路开新局|所求皆遂保安康', interpretation: '福气渐聚，人和事顺。近期易得他人相助，适合推进重要计划。', advice: '宜：登门致谢，成人之美；忌：独断专行，得意忘形。', luckyColor: '流云白', luckyColorHex: '#e9dfcf', luckyNumber: 6, luckyDirection: '正南', weight: 9 },
  { code: 'shuidao', level: '上上签', title: '水到渠成', poem: '涓涓细流汇成川|勤耕不辍自有年|水到渠成花自开|心安处处是桃源', interpretation: '积累已久，时机渐熟。不必催逼结果，按部就班自有回响。', advice: '宜：收尾复盘，耐心推进；忌：半途改弦，急于求成。', luckyColor: '松石绿', luckyColorHex: '#3f7d6e', luckyNumber: 3, luckyDirection: '正东', weight: 8 },
  { code: 'bubu', level: '上签', title: '步步生莲', poem: '一步一莲心自明|清风伴我赴前程|但行好事莫问远|自有祥云护此身', interpretation: '心念端正，脚下有路。专注当下每一小步，好运自然相随。', advice: '宜：日行一善，专注当下；忌：好高骛远，心神不宁。', luckyColor: '藕荷粉', luckyColorHex: '#c98ba5', luckyNumber: 5, luckyDirection: '东南', weight: 14 },
  { code: 'guiying', level: '上签', title: '桂影传香', poem: '桂影摇风送远香|佳音可待到身旁|沉心静气多筹策|好景徐徐入画廊', interpretation: '佳音在途，好事需稍候。沉住气做好准备，惊喜会在不经意间抵达。', advice: '宜：整理计划，静心等待；忌：频繁催促，自乱阵脚。', luckyColor: '月桂金', luckyColorHex: '#c79a4a', luckyNumber: 9, luckyDirection: '西南', weight: 14 },
  { code: 'shunshui', level: '上签', title: '顺水行舟', poem: '轻舟已过万重山|前路平明水自宽|顺势而为心不躁|一帆风送到云端', interpretation: '旧难已过，前路渐宽。顺着大势与长处去做，事半功倍。', advice: '宜：顺势而为，轻装前行；忌：逆势硬撑，眷恋旧局。', luckyColor: '天水碧', luckyColorHex: '#4e8fa8', luckyNumber: 1, luckyDirection: '正北', weight: 14 },
  { code: 'shoujing', level: '中吉签', title: '守静待时', poem: '月隐云间未失光|静看花开自有香|且把闲心收一室|好风终会到轩窗', interpretation: '眼下略显安静，并非停滞。守住节奏、养好精神，时机到了自会明朗。', advice: '宜：读书静心，蓄养精神；忌：四处试探，自我怀疑。', luckyColor: '黛青色', luckyColorHex: '#3c5c66', luckyNumber: 4, luckyDirection: '正北', weight: 16 },
  { code: 'houji', level: '中吉签', title: '厚积薄发', poem: '竹笋埋根未露尖|一朝春雨便参天|眼前且把功夫下|来日方长福自绵', interpretation: '根基正在扎稳，短期不显山露水。把功夫下在平时，后劲会很足。', advice: '宜：夯实基础，坚持练习；忌：只看回报，浅尝辄止。', luckyColor: '竹青色', luckyColorHex: '#5f8a5a', luckyNumber: 2, luckyDirection: '东北', weight: 16 },
  { code: 'hehe', level: '中吉签', title: '和合为贵', poem: '家和万事自兴隆|退步三分天地宽|莫争一时长短处|心平气和福自安', interpretation: '人际与家宅是近期福气来源。多一点体谅与退让，事情反而更顺。', advice: '宜：倾听家人，和气沟通；忌：争一时之气，翻旧账。', luckyColor: '暖杏色', luckyColorHex: '#e0a86a', luckyNumber: 6, luckyDirection: '西南', weight: 16 },
  { code: 'weifeng', level: '小吉签', title: '微风有信', poem: '微风有信过庭前|小事逢吉亦欣然|惜取眼前人与景|寻常日子胜神仙', interpretation: '小确幸正在发生。无需强求大事，珍惜眼前的安稳与陪伴就是福气。', advice: '宜：陪伴家人，记录美好；忌：忽略日常，羡慕他人。', luckyColor: '芦花白', luckyColorHex: '#e7dfd2', luckyNumber: 3, luckyDirection: '正东', weight: 14 },
  { code: 'jingshui', level: '小吉签', title: '静水深流', poem: '静水深流不见波|心中有定少蹉跎|且将俗虑轻轻放|一枕清风好梦多', interpretation: '表面平静，内里有力量。放下无谓焦虑，睡个好觉，答案会更清楚。', advice: '宜：早睡安神，少思少虑；忌：深夜纠结，反复内耗。', luckyColor: '远山蓝', luckyColorHex: '#5b7d9a', luckyNumber: 7, luckyDirection: '西北', weight: 14 },
  { code: 'xinya', level: '小吉签', title: '新芽初绽', poem: '新芽初绽向阳生|微雨如酥润物轻|万事开头皆不易|耐心浇灌自峥嵘', interpretation: '新开始需要一点耐心。方向是对的，给它一点时间发芽长大。', advice: '宜：从小处做起，持续浇灌；忌：三分钟热度，急着下结论。', luckyColor: '嫩芽绿', luckyColorHex: '#8aaa62', luckyNumber: 5, luckyDirection: '西北', weight: 14 },
];

const PRESETS = [
  {
    id: 1,
    slug: 'caishen',
    name: '财神',
    title: '玄坛赵公明 · 招财进宝',
    description: '民间信仰中的财富守护者，寄寓勤劳致富、取财有道的朴素愿望。',
    blessing: '愿勤有所得，财源安稳',
    category: '民俗信仰',
    emblem: '财',
    theme: 'amber',
    tags: ['招财', '守财', '事业'],
  },
  {
    id: 2,
    slug: 'fulushou',
    name: '福禄寿三星',
    title: '福星 · 禄星 · 寿星',
    description: '分别象征幸福、禄位与长寿，是民间最常供奉的吉祥神祇组合。',
    blessing: '愿福泽绵长，康宁顺遂',
    category: '民俗信仰',
    emblem: '福',
    theme: 'jade',
    tags: ['纳福', '安康', '长寿'],
  },
  {
    id: 3,
    slug: 'guanyin',
    name: '观音菩萨',
    title: '大慈大悲观世音',
    description: '以慈悲与闻声救苦著称，寄托平安、宽容与内心澄明的愿望。',
    blessing: '愿心念澄明，平安自在',
    category: '佛教',
    emblem: '观',
    theme: 'lotus',
    tags: ['平安', '慈悲', '静心'],
  },
  {
    id: 4,
    slug: 'guansheng',
    name: '关圣帝君',
    title: '忠义仁勇 · 武财神',
    description: '三国名将关羽，后世尊为忠义与诚信的化身，亦被民间视为武财神。',
    blessing: '愿守信笃行，诸事坦荡',
    category: '民俗信仰',
    emblem: '义',
    theme: 'crimson',
    tags: ['忠义', '守信', '正气'],
  },
  {
    id: 5,
    slug: 'mazu',
    name: '妈祖',
    title: '天上圣母 · 护海佑民',
    description: '源于福建湄洲的林默娘，是沿海百姓心中护佑出行平安的守护神。',
    blessing: '愿出入平安，归途顺遂',
    category: '民俗信仰',
    emblem: '安',
    theme: 'ocean',
    tags: ['出行', '平安', '顺遂'],
  },
  {
    id: 6,
    slug: 'tudigong',
    name: '土地公',
    title: '福德正神 · 护佑乡土',
    description: '守护一方水土与家宅的福德正神，承载着对安宁与丰足的期盼。',
    blessing: '愿家宅安宁，四时和顺',
    category: '民俗信仰',
    emblem: '德',
    theme: 'earth',
    tags: ['家宅', '丰收', '安宁'],
  },
];

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

function makeError(code, message, status, details) {
  const error = new Error(message);
  error.code = code;
  error.status = status || 400;
  error.details = details;
  return error;
}

function read(key, fallback) {
  try {
    const value = wx.getStorageSync(key);
    return value === '' || value === undefined || value === null ? fallback : value;
  } catch (_) {
    return fallback;
  }
}

function write(key, value) {
  try {
    wx.setStorageSync(key, value);
  } catch (_) {
    throw makeError('STORAGE_ERROR', '本机缓存写入失败，请清理小程序缓存后重试', 500);
  }
}

function nextSeq(name) {
  const seq = read(KEY_SEQ, { custom: 0, offering: 0 });
  seq[name] = (Number(seq[name]) || 0) + 1;
  write(KEY_SEQ, seq);
  return seq[name];
}

function decorateCustom(item, offerings) {
  const count = offerings.filter(function (row) {
    return row.targetType === 'custom' && row.targetId === item.id;
  }).length;
  return Object.assign({}, item, { offeringCount: count });
}

function listCustoms() {
  return read(KEY_CUSTOM, []);
}

function listOfferings() {
  return read(KEY_OFFERINGS, []);
}

// ---------- 演示模式下的香炉（与 Java CenserService 同构：剩余工作量 + 活跃窗口） ----------
function idleCenserRaw() {
  return {
    id: 1,
    status: 'idle',
    burnDurationSeconds: burnSeconds,
    burningStartedAt: null,
    burningEndsAt: null,
    remainingMs: 0,
    lastSettledAt: null,
    lastKnockAt: null,
    woodfishTaps: 0,
    ashCount: 0,
    ashCleanedAt: null,
    currentOfferingId: null,
    currentOfferingName: '',
    currentOfferingEmblem: '',
    currentOfferingTheme: '',
  };
}

function markOfferingBurned(offeringId, nowIso) {
  if (!offeringId) return;
  const offerings = listOfferings();
  const index = offerings.findIndex(function (row) { return row.id === offeringId; });
  if (index < 0 || offerings[index].burnFinishedAt) return;
  offerings[index] = Object.assign({}, offerings[index], { burnFinishedAt: nowIso });
  write(KEY_OFFERINGS, offerings);
}

// 结算 [lastSettledAt, now] 的剩余工作量：敲击活跃窗口内按倍率扣减，窗口外按 1× 扣减。
function settleCenser(raw, nowMs) {
  if (raw.status !== 'burning') return false;
  const settledMs = raw.lastSettledAt ? Date.parse(raw.lastSettledAt) : nowMs;
  const elapsed = Math.max(0, nowMs - (Number.isNaN(settledMs) ? nowMs : settledMs));
  if (elapsed === 0 && raw.remainingMs) return false;

  let remaining = Math.max(0, Number(raw.remainingMs) || 0);
  if (!raw.remainingMs) {
    // 兼容旧缓存：以旧的结束时刻作为剩余工作量起点
    const endsMs = raw.burningEndsAt ? Date.parse(raw.burningEndsAt) : nowMs;
    remaining = Math.max(0, endsMs - nowMs);
  }
  const knockMs = raw.lastKnockAt ? Date.parse(raw.lastKnockAt) : null;
  const taps = woodfish.normalizeTaps(raw.woodfishTaps);
  const multiplier = multiplierForTaps(taps);
  const windowEnd = Number.isNaN(knockMs) ? -Infinity : knockMs + WOODFISH_RULE.activeWindowMs;
  let activeMs = 0;
  if (windowEnd > settledMs) {
    activeMs = Math.max(0, Math.min(nowMs, windowEnd) - settledMs);
    activeMs = Math.max(0, Math.min(activeMs, elapsed));
  }
  const normalMs = elapsed - activeMs;
  remaining -= Math.round(activeMs * multiplier) + normalMs;

  const nowIso = new Date(nowMs).toISOString();
  if (remaining <= 0) {
    markOfferingBurned(raw.currentOfferingId, nowIso);
    const ashCount = Math.min(ASH_MAX, (Number(raw.ashCount) || 0) + 1);
    const fresh = idleCenserRaw();
    fresh.id = raw.id || 1;
    Object.assign(raw, fresh);
    raw.ashCount = ashCount;
    return true;
  }

  const active = woodfish.isComboActive(raw.lastKnockAt, nowMs);
  const nextTaps = active ? taps : 0;
  const nextKnock = active ? raw.lastKnockAt : null;
  const effective = active ? multiplier : WOODFISH_RULE.baseMultiplier;
  raw.remainingMs = remaining;
  raw.lastSettledAt = nowIso;
  raw.lastKnockAt = nextKnock;
  raw.woodfishTaps = nextTaps;
  raw.burningEndsAt = new Date(nowMs + Math.round(remaining / effective)).toISOString();
  return true;
}

function presentCenser(raw, nowMs) {
  const isBurning = raw.status === 'burning' && (Number(raw.remainingMs) || 0) > 0;
  const active = isBurning && woodfish.isComboActive(raw.lastKnockAt, nowMs);
  const taps = active ? woodfish.normalizeTaps(raw.woodfishTaps) : 0;
  const multiplier = active ? multiplierForTaps(taps) : WOODFISH_RULE.baseMultiplier;
  const nextAt = nextMultiplierAtTaps(taps);
  const knockMs = raw.lastKnockAt ? Date.parse(raw.lastKnockAt) : NaN;
  return {
    id: raw.id || 1,
    status: isBurning ? 'burning' : 'idle',
    burnDurationSeconds: isBurning ? Number(raw.burnDurationSeconds) || burnSeconds : burnSeconds,
    burningStartedAt: isBurning ? raw.burningStartedAt : null,
    burningEndsAt: isBurning ? raw.burningEndsAt : null,
    remainingSeconds: isBurning ? Math.ceil((Number(raw.remainingMs) || 0) / 1000) : 0,
    remainingMs: isBurning ? Math.max(0, Number(raw.remainingMs) || 0) : 0,
    currentOfferingId: isBurning ? raw.currentOfferingId : null,
    currentOfferingName: isBurning ? raw.currentOfferingName || '' : '',
    currentOfferingEmblem: isBurning ? raw.currentOfferingEmblem || '' : '',
    currentOfferingTheme: isBurning ? raw.currentOfferingTheme || 'ink' : '',
    woodfishTaps: taps,
    burnSpeedMultiplier: multiplier,
    knockActive: active,
    knockActiveUntil: active && !Number.isNaN(knockMs)
      ? new Date(knockMs + WOODFISH_RULE.activeWindowMs).toISOString() : null,
    woodfishMaxTaps: WOODFISH_RULE.maxTaps,
    woodfishTapsToNext: isBurning && active && nextAt !== null ? nextAt - taps : 0,
    nextBurnSpeedMultiplier: isBurning && active && nextAt !== null ? multiplierForTaps(nextAt) : null,
    woodfishCapped: !isBurning || !active || nextAt === null,
    ash: ashView(raw.ashCount || 0),
  };
}

function loadCenser(nowMs) {
  const stored = read(KEY_CENSER, null);
  let raw = stored && typeof stored === 'object' ? stored : idleCenserRaw();
  if (!stored || typeof stored !== 'object') {
    write(KEY_CENSER, raw);
    return { raw: raw, censer: presentCenser(raw, nowMs), recovered: false };
  }
  const wasBurning = raw.status === 'burning';
  const changed = settleCenser(raw, nowMs);
  // 空闲时同步最新的燃烧时长配置
  if (raw.status !== 'burning' && Number(raw.burnDurationSeconds) !== burnSeconds) {
    raw.burnDurationSeconds = burnSeconds;
    write(KEY_CENSER, raw);
  } else if (changed) {
    write(KEY_CENSER, raw);
  }
  return { raw: raw, censer: presentCenser(raw, nowMs), recovered: wasBurning && raw.status === 'idle' };
}

// ---------- 演示模式下的幸运签（与 server/src/fortune.js 同构） ----------
function shanghaiDayInfo(nowMs) {
  const offset = 8 * 60 * 60 * 1000;
  const dayMs = 24 * 60 * 60 * 1000;
  const shifted = new Date(nowMs + offset);
  const startMs = Date.UTC(shifted.getUTCFullYear(), shifted.getUTCMonth(), shifted.getUTCDate()) - offset;
  return {
    day: shifted.getUTCFullYear() + '-' + pad(shifted.getUTCMonth() + 1) + '-' + pad(shifted.getUTCDate()),
    startMs: startMs,
    endMs: startMs + dayMs,
  };
}

function listFortuneRecords() {
  return read(KEY_FORTUNES, []);
}

function findPreset(value) {
  const id = Number(value);
  return PRESETS.find(function (item) {
    return item.id === id;
  });
}

function countTodayOfferings(offerings, deityId, dayInfo) {
  return offerings.filter(function (row) {
    if (row.targetType !== 'preset' || row.targetId !== deityId) return false;
    const time = new Date(row.offeredAt).getTime();
    return time >= dayInfo.startMs && time < dayInfo.endMs;
  }).length;
}

function countTodayBurnedOfferings(offerings, deityId, dayInfo) {
  return offerings.filter(function (row) {
    if (row.targetType !== 'preset' || row.targetId !== deityId || !row.burnFinishedAt) return false;
    const time = new Date(row.burnFinishedAt).getTime();
    return time >= dayInfo.startMs && time < dayInfo.endMs;
  }).length;
}

function findFortuneRecord(records, deityId, day) {
  return records.find(function (row) {
    return row.deityId === deityId && row.fortuneDate === day;
  });
}

function buildFortuneOverview(deity, dayInfo, nowIso) {
  const offerings = listOfferings();
  const censerState = loadCenser(Date.parse(nowIso));
  const offeringCountToday = countTodayOfferings(offerings, deity.id, dayInfo);
  const burnedTodayCount = countTodayBurnedOfferings(offerings, deity.id, dayInfo);
  const record = findFortuneRecord(listFortuneRecords(), deity.id, dayInfo.day);
  let state = 'not_eligible';
  if (record) state = record.claimStatus === 'claimed' ? 'claimed' : 'unclaimed';
  else if (burnedTodayCount > 0) state = 'available';
  return {
    deityId: deity.id,
    deitySlug: deity.slug,
    deityName: deity.name,
    fortuneDate: dayInfo.day,
    serverTime: nowIso,
    hasOfferedToday: offeringCountToday > 0,
    offeringCountToday: offeringCountToday,
    hasBurnedToday: burnedTodayCount > 0,
    burnedTodayCount: burnedTodayCount,
    censerStatus: censerState.censer.status,
    directions: clone(FORTUNE_DIRECTIONS),
    state: state,
    eligible: state === 'available',
    canDraw: state === 'available',
    canClaim: state === 'unclaimed',
    fortune: record ? clone(record) : null,
  };
}

function pullFortuneSlip() {
  const totalWeight = FORTUNE_SLIPS.reduce(function (sum, slip) {
    return sum + Math.max(1, Number(slip.weight) || 1);
  }, 0);
  let roll = Math.floor(Math.random() * totalWeight);
  for (let i = 0; i < FORTUNE_SLIPS.length; i += 1) {
    roll -= Math.max(1, Number(FORTUNE_SLIPS[i].weight) || 1);
    if (roll < 0) return FORTUNE_SLIPS[i];
  }
  return FORTUNE_SLIPS[FORTUNE_SLIPS.length - 1];
}

function run(action, payload) {
  const body = payload || {};

  // 离线演示模式下的登录流程：验证码固定 123456，令牌为本地占位值
  if (action === 'sendSmsCode') {
    if (!/^1[3-9]\d{9}$/.test(String(body.phone || ''))) {
      throw makeError('VALIDATION_ERROR', '请填写 11 位手机号', 422, { field: 'phone', reason: 'format' });
    }
    return { sent: true, expiresIn: 300, cooldown: 60, devCode: '123456' };
  }

  if (action === 'login') {
    if (String(body.code || '') !== '123456') {
      throw makeError('SMS_CODE_INVALID', '验证码不正确', 400, null);
    }
    const phone = String(body.phone || '');
    const masked = phone.slice(0, 3) + '****' + phone.slice(7);
    return {
      token: 'demo-token-' + phone,
      expiresAt: new Date(Date.now() + 30 * 24 * 3600 * 1000).toISOString(),
      user: { id: 0, phoneMasked: masked },
    };
  }

  if (action === 'wxLogin') {
    const code = String(body.code || '');
    if (!code) {
      throw makeError('VALIDATION_ERROR', '缺少登录凭证，请重新登录', 422, { field: 'code', reason: 'required' });
    }
    return {
      token: 'demo-wx-token-' + code,
      expiresAt: new Date(Date.now() + 30 * 24 * 3600 * 1000).toISOString(),
      user: {
        id: 0,
        nickname: String(body.nickname || '').trim() || '微信用户',
        openidMasked: 'mock****0000',
      },
    };
  }

  if (action === 'getProfile') {
    return { id: 0, phoneMasked: '138****0000' };
  }

  if (action === 'logout') {
    return { loggedOut: true };
  }

  if (action === 'getCenser') {
    const nowMs = Date.now();
    const state = loadCenser(nowMs);
    return {
      censer: clone(state.censer),
      ash: ashView(state.raw.ashCount),
      serverTime: new Date(nowMs).toISOString(),
      woodfishRule: clone(WOODFISH_RULE),
    };
  }

  if (action === 'cleanAsh') {
    const nowMs = Date.now();
    const state = loadCenser(nowMs);
    state.raw.ashCount = 0;
    state.raw.ashCleanedAt = new Date(nowMs).toISOString();
    write(KEY_CENSER, state.raw);
    return {
      ash: ashView(0),
      cleanedAt: state.raw.ashCleanedAt,
      censer: clone(presentCenser(state.raw, nowMs)),
      serverTime: new Date(nowMs).toISOString(),
    };
  }

  if (action === 'knockWoodfish') {
    const count = body.count === undefined || body.count === null ? 1 : body.count;
    if (!Number.isInteger(count) || count < 1 || count > WOODFISH_RULE.maxTaps) {
      throw makeError(
        'VALIDATION_ERROR',
        '单次敲击次数需为 1 至 ' + WOODFISH_RULE.maxTaps + ' 之间的整数',
        422,
        { field: 'count', reason: 'range' }
      );
    }
    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();
    const state = loadCenser(nowMs);
    if (state.raw.status !== 'burning' || state.censer.status !== 'burning') {
      throw makeError('CENSER_NOT_BURNING', '这一炷香已经燃尽，无需再敲木鱼', 409, {
        censer: clone(state.censer),
        serverTime: nowIso,
        woodfishRule: clone(WOODFISH_RULE),
      });
    }
    const oldTaps = state.censer.woodfishTaps;
    const allowed = Math.max(0, WOODFISH_RULE.maxTaps - oldTaps);
    const applied = Math.min(count, allowed);
    const newTaps = oldTaps + applied;
    const oldMultiplier = multiplierForTaps(oldTaps);
    const newMultiplier = multiplierForTaps(newTaps);
    if (applied > 0) {
      const remaining = Math.max(0, Number(state.raw.remainingMs) || 0);
      state.raw.woodfishTaps = newTaps;
      state.raw.lastKnockAt = nowIso;
      state.raw.lastSettledAt = nowIso;
      state.raw.burningEndsAt = new Date(nowMs + Math.round(remaining / newMultiplier)).toISOString();
      write(KEY_CENSER, state.raw);
    }
    return {
      censer: clone(presentCenser(state.raw, nowMs)),
      ash: ashView(state.raw.ashCount),
      serverTime: nowIso,
      woodfishRule: clone(WOODFISH_RULE),
      appliedCount: applied,
      requestedCount: count,
      capped: applied < count,
      burnSpeedBefore: oldMultiplier,
      burnSpeedAfter: newMultiplier,
      nextMultiplierAtTaps: nextMultiplierAtTaps(newTaps),
    };
  }

  if (action === 'getFortune') {
    const deity = findPreset(body.deityId);
    if (!deity) throw makeError('DEITY_NOT_FOUND', '未找到这位祈福角色，请返回列表重新选择', 404);
    const nowMs = Date.now();
    return clone(buildFortuneOverview(deity, shanghaiDayInfo(nowMs), new Date(nowMs).toISOString()));
  }

  if (action === 'drawFortune') {
    const deity = findPreset(body.deityId);
    if (!deity) throw makeError('DEITY_NOT_FOUND', '未找到这位祈福角色，请返回列表重新选择', 404);
    const direction = normalizeDirection(body.direction);
    if (!direction) {
      throw makeError('INVALID_DIRECTION', '请先选择求签方向', 422, {
        field: 'direction', reason: 'required', directions: clone(FORTUNE_DIRECTIONS),
      });
    }
    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();
    const dayInfo = shanghaiDayInfo(nowMs);
    const burnedTodayCount = countTodayBurnedOfferings(listOfferings(), deity.id, dayInfo);
    if (burnedTodayCount <= 0) {
      throw makeError('FORTUNE_NOT_ELIGIBLE', '这一炷香燃尽后才可求签，请静候清香燃尽', 409, {
        deityId: deity.id,
        fortuneDate: dayInfo.day,
        hasBurnedToday: false,
        state: 'not_eligible',
      });
    }
    const records = listFortuneRecords();
    const existing = findFortuneRecord(records, deity.id, dayInfo.day);
    if (existing) {
      throw makeError('FORTUNE_ALREADY_DRAWN', '今日已为这位角色抽过幸运签，明日再来', 409, {
        state: existing.claimStatus === 'claimed' ? 'claimed' : 'unclaimed',
        fortune: clone(existing),
        fortuneDate: dayInfo.day,
      });
    }
    const slip = pullFortuneSlip();
    const record = {
      id: nextSeq('fortune'),
      deityId: deity.id,
      deityName: deity.name,
      fortuneDate: dayInfo.day,
      direction: direction,
      directionLabel: directionLabel(direction),
      claimStatus: 'unclaimed',
      drawnAt: nowIso,
      claimedAt: null,
      slip: {
        code: slip.code,
        level: slip.level,
        title: slip.title,
        poem: slip.poem.split('|'),
        interpretation: slip.interpretation,
        advice: slip.advice,
        luckyColor: slip.luckyColor,
        luckyColorHex: slip.luckyColorHex,
        luckyNumber: slip.luckyNumber,
        luckyDirection: slip.luckyDirection,
      },
    };
    records.push(record);
    write(KEY_FORTUNES, records);
    return {
      state: 'unclaimed',
      fortuneDate: dayInfo.day,
      serverTime: nowIso,
      direction: direction,
      directionLabel: directionLabel(direction),
      canClaim: true,
      alreadyDrawn: false,
      fortune: clone(record),
    };
  }

  if (action === 'claimFortune') {
    const deity = findPreset(body.deityId);
    if (!deity) throw makeError('DEITY_NOT_FOUND', '未找到这位祈福角色，请返回列表重新选择', 404);
    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();
    const dayInfo = shanghaiDayInfo(nowMs);
    const records = listFortuneRecords();
    const index = records.findIndex(function (row) {
      return row.deityId === deity.id && row.fortuneDate === dayInfo.day;
    });
    if (index < 0) {
      throw makeError('FORTUNE_NOT_DRAWN', '今日尚未抽取幸运签，请先完成上香并抽签', 409);
    }
    const alreadyClaimed = records[index].claimStatus === 'claimed';
    if (!alreadyClaimed) {
      records[index] = Object.assign({}, records[index], {
        claimStatus: 'claimed',
        claimedAt: nowIso,
      });
      write(KEY_FORTUNES, records);
    }
    return {
      state: 'claimed',
      fortuneDate: dayInfo.day,
      serverTime: nowIso,
      canClaim: false,
      alreadyClaimed: alreadyClaimed,
      fortune: clone(records[index]),
    };
  }

  if (action === 'getDeities') {
    return { items: clone(PRESETS) };
  }

  if (action === 'getCustomDeities') {
    const offerings = listOfferings();
    const items = listCustoms()
      .slice()
      .sort(function (a, b) {
        const diff = new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
        return diff !== 0 ? diff : b.id - a.id;
      })
      .map(function (item) {
        return decorateCustom(item, offerings);
      });
    return { items: clone(items) };
  }

  if (action === 'createCustomDeity') {
    const now = new Date().toISOString();
    const item = {
      id: nextSeq('custom'),
      name: String(body.name || '').trim(),
      relation: String(body.relation || '').trim(),
      birthYear: body.birthYear || null,
      deathYear: body.deathYear || null,
      note: body.note ? String(body.note).trim() : '',
      createdAt: now,
      updatedAt: now,
    };
    if (!item.name || !item.relation) {
      throw makeError('VALIDATION_ERROR', '请填写姓名和关系', 422);
    }
    const customs = listCustoms();
    customs.push(item);
    write(KEY_CUSTOM, customs);
    return { item: clone(decorateCustom(item, listOfferings())) };
  }

  if (action === 'updateCustomDeity') {
    const customs = listCustoms();
    const index = customs.findIndex(function (item) {
      return item.id === Number(body.id);
    });
    if (index < 0) throw makeError('CUSTOM_DEITY_NOT_FOUND', '未找到这个祭拜对象，可能已被删除', 404);
    const updated = Object.assign({}, customs[index], {
      name: String(body.name || '').trim(),
      relation: String(body.relation || '').trim(),
      birthYear: body.birthYear || null,
      deathYear: body.deathYear || null,
      note: body.note ? String(body.note).trim() : '',
      updatedAt: new Date().toISOString(),
    });
    if (!updated.name || !updated.relation) {
      throw makeError('VALIDATION_ERROR', '请填写姓名和关系', 422);
    }
    customs[index] = updated;
    write(KEY_CUSTOM, customs);
    return { item: clone(decorateCustom(updated, listOfferings())) };
  }

  if (action === 'deleteCustomDeity') {
    const id = Number(body.id);
    const customs = listCustoms();
    if (!customs.some(function (item) { return item.id === id; })) {
      throw makeError('CUSTOM_DEITY_NOT_FOUND', '未找到这个祭拜对象，可能已被删除', 404);
    }
    write(KEY_CUSTOM, customs.filter(function (item) { return item.id !== id; }));
    // 与数据库外键 ON DELETE SET NULL 一致：保留记录快照，仅解除对象关联
    const offerings = listOfferings().map(function (row) {
      if (row.targetType === 'custom' && row.targetId === id) {
        return Object.assign({}, row, { targetId: null });
      }
      return row;
    });
    write(KEY_OFFERINGS, offerings);
    return { id: id };
  }

  if (action === 'createOffering') {
    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();
    const censerState = loadCenser(nowMs);
    if (censerState.raw.status === 'burning') {
      throw makeError(
        'CENSER_BURNING',
        '香炉中的清香尚未燃尽，请等香完全烧完后再敬下一炷',
        409,
        { censer: clone(censerState.censer), serverTime: nowIso }
      );
    }
    if ((Number(censerState.raw.ashCount) || 0) >= ASH_MAX) {
      throw makeError(
        'ASH_FULL',
        '供桌香灰已满，请先清理香灰后再敬香',
        409,
        { censer: clone(censerState.censer), ash: ashView(censerState.raw.ashCount), serverTime: nowIso }
      );
    }

    const targetId = Number(body.targetId);
    let snapshot;
    if (body.targetType === 'preset') {
      const preset = PRESETS.find(function (item) { return item.id === targetId; });
      if (!preset) throw makeError('DEITY_NOT_FOUND', '未找到这个祭拜对象，请返回列表重新选择', 404);
      snapshot = {
        targetType: 'preset',
        targetId: preset.id,
        deityName: preset.name,
        deityTitle: preset.title,
        emblem: preset.emblem,
        theme: preset.theme,
      };
    } else if (body.targetType === 'custom') {
      const custom = listCustoms().find(function (item) { return item.id === targetId; });
      if (!custom) throw makeError('CUSTOM_DEITY_NOT_FOUND', '未找到这个祭拜对象，可能已被删除', 404);
      snapshot = {
        targetType: 'custom',
        targetId: custom.id,
        deityName: custom.name,
        deityTitle: custom.relation,
        emblem: Array.from(custom.name)[0] || '念',
        theme: 'ink',
      };
    } else {
      throw makeError('VALIDATION_ERROR', '祭拜对象类型不正确', 422);
    }

    let wishContent = '';
    if (body.wishContent !== undefined && body.wishContent !== null) {
      wishContent = String(body.wishContent).replace(/\r\n?/g, '\n').trim();
      if (!wishContent || Array.from(wishContent).length > 200) {
        throw makeError('VALIDATION_ERROR', '祈愿留言需为 1 至 200 个字', 422, {
          field: 'wishContent', reason: 'range',
        });
      }
    }
    const item = Object.assign({}, snapshot, {
      id: nextSeq('offering'),
      incenseCount: Number(body.incenseCount) || 3,
      status: wishContent ? 'wished' : 'offered',
      wishContent: wishContent,
      wishedAt: wishContent ? nowIso : null,
      burnFinishedAt: null,
      offeredAt: nowIso,
    });
    const offerings = listOfferings();
    offerings.push(item);
    write(KEY_OFFERINGS, offerings);

    // 上香成功后香炉进入燃烧中：燃烧起止时间由本次上香时间 + 真实燃烧时长计算
    const burningRaw = {
      id: censerState.raw.id || 1,
      ashCount: Number(censerState.raw.ashCount) || 0,
      ashCleanedAt: censerState.raw.ashCleanedAt || null,
      status: 'burning',
      burnDurationSeconds: burnSeconds,
      burningStartedAt: nowIso,
      burningEndsAt: new Date(nowMs + burnSeconds * 1000).toISOString(),
      remainingMs: burnSeconds * 1000,
      lastSettledAt: nowIso,
      lastKnockAt: null,
      woodfishTaps: 0,
      currentOfferingId: item.id,
      currentOfferingName: item.deityName,
      currentOfferingEmblem: item.emblem,
      currentOfferingTheme: item.theme,
    };
    write(KEY_CENSER, burningRaw);
    return {
      item: clone(item),
      censer: clone(presentCenser(burningRaw, nowMs)),
      ash: ashView(censerState.raw.ashCount),
      serverTime: nowIso,
      woodfishRule: clone(WOODFISH_RULE),
    };
  }

  if (action === 'submitWish') {
    const id = Number(body.id);
    const content = String(body.content || '').trim();
    if (!content) throw makeError('VALIDATION_ERROR', '请填写祈愿留言', 422);
    const offerings = listOfferings();
    const index = offerings.findIndex(function (row) { return row.id === id; });
    if (index < 0) throw makeError('OFFERING_NOT_FOUND', '未找到这条祭拜记录', 404);
    if (offerings[index].wishContent) {
      throw makeError('WISH_ALREADY_SET', '这一炷香已完成祈愿，可再敬一炷香留下新的心愿', 409);
    }
    offerings[index] = Object.assign({}, offerings[index], {
      wishContent: content,
      status: 'wished',
      wishedAt: new Date().toISOString(),
    });
    write(KEY_OFFERINGS, offerings);
    return { item: clone(offerings[index]) };
  }

  if (action === 'getOfferings') {
    const page = Math.max(1, Number(body.page) || 1);
    const pageSize = Math.min(50, Math.max(1, Number(body.pageSize) || 20));
    const filter = body.filter || 'all';
    const all = listOfferings();
    const offeringCount = all.length;
    const wishCount = all.filter(function (row) { return Boolean(row.wishContent); }).length;
    const filtered = all
      .filter(function (row) {
        if (filter === 'wish') return Boolean(row.wishContent);
        if (filter === 'nowish') return !row.wishContent;
        return true;
      })
      .sort(function (a, b) {
        const diff = new Date(b.offeredAt).getTime() - new Date(a.offeredAt).getTime();
        return diff !== 0 ? diff : b.id - a.id;
      });
    const total = filtered.length;
    const offset = (page - 1) * pageSize;
    const items = filtered.slice(offset, offset + pageSize);
    return {
      items: clone(items),
      pagination: {
        page: page,
        pageSize: pageSize,
        total: total,
        totalPages: total === 0 ? 0 : Math.ceil(total / pageSize),
        hasMore: offset + items.length < total,
      },
      stats: { offeringCount: offeringCount, wishCount: wishCount },
    };
  }

  throw makeError('UNKNOWN_ACTION', '未知操作', 500);
}

module.exports = {
  PRESETS,
  FORTUNE_DIRECTIONS,
  run,
  // 仅供自动化测试缩短模拟燃烧时长，避免等待真实 30 分钟；正式运行保持 1800 秒
  _setBurnSecondsForTest: function (seconds) {
    const value = Number(seconds);
    burnSeconds = value > 0 ? value : DEFAULT_BURN_SECONDS;
  },
};
