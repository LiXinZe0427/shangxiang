const config = require('./config');
const demo = require('./demo-store');

const CLIENT_KEY = 'sx_client_id';
const TOKEN_KEY = 'sx_auth_token';
const PROFILE_KEY = 'sx_auth_profile';
const OFFLINE_KEY = 'sx_offline_mode';
const LOGIN_PAGE = '/pages/login/login';
let demoMode = false;
let cachedClientId = '';

function makeError(code, message, status, details) {
  const error = new Error(message);
  error.code = code;
  error.status = status || 0;
  error.details = details;
  return error;
}

function randomToken(length) {
  const chars = 'abcdefghijklmnopqrstuvwxyz0123456789';
  let text = '';
  for (let i = 0; i < length; i += 1) {
    text += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return text;
}

// 匿名设备标识：保存在本机缓存，用于在 MySQL 中隔离不同用户的数据。
// 生产环境如需跨设备同步，可在网关层替换为 wx.login 得到的 openid / 业务用户 ID。
function getClientId() {
  if (cachedClientId) return cachedClientId;
  let id = '';
  try {
    id = wx.getStorageSync(CLIENT_KEY) || '';
  } catch (_) {
    id = '';
  }
  if (!/^[A-Za-z0-9_-]{12,64}$/.test(id)) {
    id = 'sx_' + Date.now().toString(36) + '_' + randomToken(14);
    try {
      wx.setStorageSync(CLIENT_KEY, id);
    } catch (_) {
      // 缓存不可用时仍使用本次会话内的临时标识
    }
  }
  cachedClientId = id;
  return id;
}

// 登录令牌：登录后由后端签发，随每个请求带上
function getToken() {
  try {
    return wx.getStorageSync(TOKEN_KEY) || '';
  } catch (_) {
    return '';
  }
}

function setToken(token) {
  try {
    if (token) {
      wx.setStorageSync(TOKEN_KEY, token);
    } else {
      wx.removeStorageSync(TOKEN_KEY);
    }
  } catch (_) {
    // 缓存不可用时仅影响本次会话
  }
}

function getProfile() {
  try {
    return wx.getStorageSync(PROFILE_KEY) || null;
  } catch (_) {
    return null;
  }
}

function setProfile(profile) {
  try {
    if (profile) {
      wx.setStorageSync(PROFILE_KEY, profile);
    } else {
      wx.removeStorageSync(PROFILE_KEY);
    }
  } catch (_) {
    // 忽略缓存异常
  }
}

function isOfflineMode() {
  try {
    return wx.getStorageSync(OFFLINE_KEY) === '1';
  } catch (_) {
    return false;
  }
}

function setOfflineMode(enabled) {
  try {
    if (enabled) {
      wx.setStorageSync(OFFLINE_KEY, '1');
    } else {
      wx.removeStorageSync(OFFLINE_KEY);
    }
  } catch (_) {
    // 忽略缓存异常
  }
}

// 未登录时统一回到登录页
function redirectToLogin() {
  setToken('');
  setProfile(null);
  try {
    wx.reLaunch({ url: LOGIN_PAGE });
  } catch (_) {
    // 已在登录页时忽略
  }
}

function buildRoute(action, payload) {
  const body = payload || {};
  switch (action) {
    case 'sendSmsCode':
      return { method: 'POST', path: '/auth/sms-code', data: { phone: body.phone } };
    case 'login':
      return { method: 'POST', path: '/auth/login', data: { phone: body.phone, code: body.code } };
    case 'wxLogin':
      return { method: 'POST', path: '/auth/wx-login', data: { code: body.code, nickname: body.nickname } };
    case 'getProfile':
      return { method: 'GET', path: '/auth/profile' };
    case 'logout':
      return { method: 'POST', path: '/auth/logout', data: {} };
    case 'getCenser':
      return { method: 'GET', path: '/censer' };
    case 'knockWoodfish':
      return { method: 'POST', path: '/censer/knock', data: { count: body.count } };
    case 'cleanAsh':
      return { method: 'POST', path: '/censer/clean-ash', data: {} };
    case 'getDeities':
      return { method: 'GET', path: '/deities' };
    case 'getFortune':
      return { method: 'GET', path: '/fortune?deityId=' + encodeURIComponent(body.deityId) };
    case 'drawFortune':
      return { method: 'POST', path: '/fortune/draw', data: { deityId: body.deityId, direction: body.direction } };
    case 'claimFortune':
      return { method: 'POST', path: '/fortune/claim', data: { deityId: body.deityId } };
    case 'getCustomDeities':
      return { method: 'GET', path: '/custom-deities' };
    case 'createCustomDeity':
      return { method: 'POST', path: '/custom-deities', data: body };
    case 'updateCustomDeity':
      return { method: 'PUT', path: '/custom-deities/' + body.id, data: body };
    case 'deleteCustomDeity':
      return { method: 'DELETE', path: '/custom-deities/' + body.id };
    case 'createOffering':
      return { method: 'POST', path: '/offerings', data: body };
    case 'submitWish':
      return { method: 'POST', path: '/offerings/' + body.id + '/wish', data: { content: body.content } };
    case 'getOfferings': {
      const query = [];
      if (body.page) query.push('page=' + encodeURIComponent(body.page));
      if (body.pageSize) query.push('pageSize=' + encodeURIComponent(body.pageSize));
      if (body.filter) query.push('filter=' + encodeURIComponent(body.filter));
      return { method: 'GET', path: '/offerings' + (query.length ? '?' + query.join('&') : '') };
    }
    default:
      throw makeError('UNKNOWN_ACTION', '未知操作');
  }
}

// 是否走微信云托管（callContainer）：配置了云环境且运行时支持时启用，
// 这样无需 request 合法域名、无需域名备案。
function isCloudEnabled() {
  if (!config.CLOUD_ENV_ID) {
    return false;
  }
  try {
    return typeof wx !== 'undefined' && wx.cloud && typeof wx.cloud.callContainer === 'function';
  } catch (_) {
    return false;
  }
}

function buildCloudPath(route) {
  let path = '/api' + route.path;
  if (route.method === 'GET' && route.data && typeof route.data === 'object') {
    const query = Object.keys(route.data)
      .filter(function (key) {
        return route.data[key] !== undefined && route.data[key] !== null && route.data[key] !== '';
      })
      .map(function (key) {
        return key + '=' + encodeURIComponent(String(route.data[key]));
      })
      .join('&');
    if (query) {
      path += '?' + query;
    }
  }
  return path;
}

function rawRequest(route) {
  return new Promise(function (resolve, reject) {
    const header = { 'content-type': 'application/json', 'X-Client-Id': getClientId() };
    const token = getToken();
    if (token) {
      header.Authorization = 'Bearer ' + token;
    }
    if (isCloudEnabled()) {
      // 云托管要求通过 X-WX-SERVICE 指定目标服务名，平台随后注入 X-WX-OPENID 等请求头
      header['X-WX-SERVICE'] = config.CLOUD_SERVICE_NAME;
      wx.cloud.callContainer({
        config: { env: config.CLOUD_ENV_ID },
        path: buildCloudPath(route),
        header: header,
        method: route.method,
        data: route.data,
        success: function (res) {
          handleResponse(res.statusCode, res.data, resolve, reject);
        },
        fail: function () {
          reject(makeError('NETWORK_ERROR', '无法连接服务，请检查网络后重试', 0));
        },
      });
      return;
    }
    wx.request({
      url: config.API_BASE_URL + route.path,
      method: route.method,
      data: route.data,
      header: header,
      timeout: config.REQUEST_TIMEOUT,
      success: function (res) {
        handleResponse(res.statusCode, res.data, resolve, reject);
      },
      fail: function (err) {
        const message = err && err.errMsg ? String(err.errMsg) : '';
        if (message.indexOf('timeout') >= 0) {
          reject(makeError('TIMEOUT', '连接服务超时，请稍后重试', 0));
        } else {
          reject(makeError('NETWORK_ERROR', '无法连接服务，请检查网络后重试', 0));
        }
      },
    });
  });
}

// 统一处理两种通道的响应（云托管返回对象，wx.request 可能返回字符串）
function handleResponse(statusCode, raw, resolve, reject) {
  let body = raw;
  if (typeof body === 'string') {
    try {
      body = JSON.parse(body);
    } catch (_) {
      body = null;
    }
  }
  if (statusCode >= 200 && statusCode < 300 && body && body.ok) {
    resolve(body.data);
    return;
  }
  const info = body && body.error ? body.error : {};
  const error = makeError(
    info.code || 'HTTP_' + statusCode,
    info.message || '请求未成功，请稍后重试',
    statusCode,
    info.details
  );
  if (error.code === 'AUTH_REQUIRED' || error.status === 401) {
    // 登录态失效：清理令牌并回到登录页
    redirectToLogin();
  }
  reject(error);
}

function isConnectivityError(error) {
  if (!error) return false;
  if (error.code === 'NETWORK_ERROR' || error.code === 'TIMEOUT') return true;
  return typeof error.status === 'number' && error.status >= 500;
}

function syncDemoFlag() {
  try {
    const app = getApp();
    if (app && app.globalData) app.globalData.demoMode = demoMode;
  } catch (_) {
    // App 尚未初始化时忽略
  }
}

function enterDemoMode() {
  demoMode = true;
  syncDemoFlag();
}

function resetDemoMode() {
  demoMode = false;
  syncDemoFlag();
}

async function call(action, payload) {
  const body = payload || {};
  if (demoMode) return demo.run(action, body);
  const route = buildRoute(action, body);
  try {
    return await rawRequest(route);
  } catch (error) {
    // 仅在完全连不上服务（网络错误 / 5xx）时回退演示模式；
    // 业务校验错误（4xx）保持原样抛给页面，便于展示真实提示。
    if (config.ALLOW_DEMO_FALLBACK && isConnectivityError(error)) {
      enterDemoMode();
      return demo.run(action, body);
    }
    throw error;
  }
}

module.exports = {
  createCustomDeity: function (body) {
    return call('createCustomDeity', body);
  },
  createOffering: function (body) {
    return call('createOffering', body);
  },
  deleteCustomDeity: function (id) {
    return call('deleteCustomDeity', { id: id });
  },
  getCenser: function () {
    return call('getCenser', {});
  },
  cleanAsh: function () {
    return call('cleanAsh', {});
  },
  getFortune: function (deityId) {
    return call('getFortune', { deityId: deityId });
  },
  getClientId: getClientId,
  getToken: getToken,
  setToken: setToken,
  getProfile: getProfile,
  setProfile: setProfile,
  isOfflineMode: isOfflineMode,
  setOfflineMode: setOfflineMode,
  redirectToLogin: redirectToLogin,
  sendSmsCode: function (phone) {
    return call('sendSmsCode', { phone: phone });
  },
  login: function (phone, code) {
    return call('login', { phone: phone, code: code });
  },
  wxLogin: function (code, nickname) {
    return call('wxLogin', { code: code, nickname: nickname });
  },
  // 微信一键登录：云托管环境由微信在请求头注入 openid（无需 code）；
  // 普通环境先用 wx.login 取 code，再由后端换取 openid。
  loginByWeixin: function (nickname) {
    if (isCloudEnabled()) {
      return call('wxLogin', { code: '', nickname: nickname });
    }
    return new Promise(function (resolve, reject) {
      if (typeof wx.login !== 'function') {
        reject(makeError('WX_LOGIN_UNSUPPORTED', '当前环境不支持微信登录', 0));
        return;
      }
      wx.login({
        success: function (res) {
          if (!res || !res.code) {
            reject(makeError('WX_LOGIN_FAILED', '微信登录凭证获取失败，请重试', 0));
            return;
          }
          call('wxLogin', { code: res.code, nickname: nickname }).then(resolve, reject);
        },
        fail: function () {
          reject(makeError('WX_LOGIN_FAILED', '微信登录凭证获取失败，请重试', 0));
        },
      });
    });
  },
  isCloudEnabled: isCloudEnabled,
  fetchProfile: function () {
    return call('getProfile', {});
  },
  logout: function () {
    return call('logout', {});
  },
  getCustomDeities: function () {
    return call('getCustomDeities', {});
  },
  getDeities: function () {
    return call('getDeities', {});
  },
  getOfferings: function (params) {
    return call('getOfferings', params || {});
  },
  isDemoMode: function () {
    return demoMode;
  },
  knockWoodfish: function (count) {
    return call('knockWoodfish', { count: count });
  },
  drawFortune: function (deityId, direction) {
    return call('drawFortune', { deityId: deityId, direction: direction });
  },
  claimFortune: function (deityId) {
    return call('claimFortune', { deityId: deityId });
  },
  resetDemoMode: resetDemoMode,
  submitWish: function (id, content) {
    return call('submitWish', { id: id, content: content });
  },
  updateCustomDeity: function (id, body) {
    return call('updateCustomDeity', Object.assign({}, body, { id: id }));
  },
};
