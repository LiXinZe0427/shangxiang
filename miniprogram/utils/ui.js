function toast(title) {
  if (!title) return;
  wx.showToast({
    title: String(title).slice(0, 36),
    icon: 'none',
    duration: 2200,
  });
}

function confirmModal(options) {
  const opts = options || {};
  return new Promise(function (resolve) {
    wx.showModal({
      title: opts.title || '请确认',
      content: opts.content || '',
      confirmText: opts.confirmText || '确定',
      cancelText: opts.cancelText || '取消',
      confirmColor: opts.confirmColor || '#244942',
      cancelColor: '#7d776c',
      success: function (res) {
        resolve(Boolean(res.confirm));
      },
      fail: function () {
        resolve(false);
      },
    });
  });
}

function vibrateLight() {
  if (typeof wx.vibrateShort === 'function') {
    wx.vibrateShort({
      type: 'light',
      fail: function () {},
    });
  }
}

module.exports = {
  confirmModal,
  toast,
  vibrateLight,
};
