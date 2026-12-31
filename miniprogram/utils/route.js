const { firstChar } = require('./format');

const THEMES = ['amber', 'jade', 'lotus', 'crimson', 'ocean', 'earth', 'ink'];
const CUSTOM_BLESSING = '愿思念有寄，岁月长安';
const RECORD_BLESSING = '愿心有所安，念有所寄';

function encodeQuery(params) {
  return Object.keys(params)
    .map(function (key) {
      const value = params[key] === undefined || params[key] === null ? '' : params[key];
      return key + '=' + encodeURIComponent(String(value));
    })
    .join('&');
}

// 从预设对象或自定义对象构造香炉页参数
function buildAltarUrl(target, type) {
  let payload;
  if (type === 'preset') {
    payload = {
      type: 'preset',
      id: target.id,
      name: target.name,
      title: target.title || '',
      emblem: target.emblem || firstChar(target.name),
      theme: target.theme || 'amber',
      blessing: target.blessing || RECORD_BLESSING,
      slug: target.slug || '',
    };
  } else {
    payload = {
      type: 'custom',
      id: target.id,
      name: target.name,
      title: target.relation || target.title || '先人',
      emblem: target.emblem || firstChar(target.name) || '念',
      theme: 'ink',
      blessing: CUSTOM_BLESSING,
      slug: '',
      description: target.note || '',
    };
  }
  return '/pages/altar/altar?' + encodeQuery(payload);
}

// 从祭拜记录快照构造「再敬一炷」入口；对象已删除（targetId 为空）时返回空字符串
function buildRecordAltarUrl(record) {
  if (!record || !record.targetId) return '';
  return buildAltarUrl(
    {
      id: record.targetId,
      name: record.deityName,
      title: record.deityTitle,
      emblem: record.emblem,
      theme: record.theme,
      blessing: record.targetType === 'custom' ? CUSTOM_BLESSING : RECORD_BLESSING,
      slug: record.deitySlug || '',
    },
    record.targetType === 'custom' ? 'custom' : 'preset'
  );
}

function normalizeTheme(theme) {
  return THEMES.indexOf(theme) >= 0 ? theme : 'ink';
}

module.exports = {
  CUSTOM_BLESSING,
  RECORD_BLESSING,
  THEMES,
  buildAltarUrl,
  buildRecordAltarUrl,
  normalizeTheme,
};
