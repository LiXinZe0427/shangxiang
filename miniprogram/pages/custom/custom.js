const api = require('../../utils/api');
const { charLength, firstChar, formatYearRange, trimText } = require('../../utils/format');
const { buildAltarUrl } = require('../../utils/route');
const { toast } = require('../../utils/ui');

const RELATIONS = ['父亲', '母亲', '祖父', '祖母', '外祖父', '外祖母', '伴侣', '恩师', '其他亲友'];
const FIELD_ORDER = ['name', 'relation', 'birthYear', 'deathYear', 'note'];

Page({
  data: {
    mode: 'create',
    editId: '',
    pageState: 'ready',
    loadError: '',
    submitting: false,
    submitAction: '',
    name: '',
    relation: '',
    birthYear: '',
    deathYear: '',
    note: '',
    noteLength: 0,
    relations: RELATIONS,
    errors: {},
    formError: '',
    previewEmblem: '念',
    previewName: '姓名或称呼',
    previewTitle: '与您的关系',
    previewYears: '生卒年份（选填）',
    previewNameFilled: false,
    previewTitleFilled: false,
    previewYearsFilled: false,
  },

  onLoad(options) {
    const id = options && options.id ? String(options.id) : '';
    if (id) {
      this.setData({ mode: 'edit', editId: id, pageState: 'loading' });
      wx.setNavigationBarTitle({ title: '编辑祭拜对象' });
      this.loadEditing();
    } else {
      wx.setNavigationBarTitle({ title: '添加祭拜对象' });
      this.refreshPreview();
    }
  },

  onUnload() {
    if (this.backTimer) clearTimeout(this.backTimer);
  },

  refreshPreview(patch) {
    const next = Object.assign({}, this.data, patch || {});
    const name = String(next.name || '').trim();
    const birth = String(next.birthYear || '').trim();
    const death = String(next.deathYear || '').trim();
    const years = formatYearRange(birth ? Number(birth) : null, death ? Number(death) : null);
    const preview = {
      previewEmblem: firstChar(name) || '念',
      previewName: name || '姓名或称呼',
      previewTitle: next.relation || '与您的关系',
      previewYears: years || '生卒年份（选填）',
      previewNameFilled: Boolean(name),
      previewTitleFilled: Boolean(next.relation),
      previewYearsFilled: Boolean(years),
      noteLength: charLength(next.note || ''),
    };
    this.setData(Object.assign({}, patch || {}, preview));
  },

  async loadEditing() {
    this.setData({ pageState: 'loading', loadError: '' });
    try {
      const data = await api.getCustomDeities();
      const items = data.items || [];
      const item = items.find(
        function (row) {
          return String(row.id) === String(this.data.editId);
        }.bind(this)
      );
      if (!item) {
        this.setData({ pageState: 'error', loadError: '未找到这个祭拜对象，可能已被删除。' });
        return;
      }
      const relations =
        RELATIONS.indexOf(item.relation) >= 0 ? RELATIONS : RELATIONS.concat([item.relation]);
      this.setData({ relations: relations });
      this.refreshPreview({
        name: item.name || '',
        relation: item.relation || '',
        birthYear: item.birthYear ? String(item.birthYear) : '',
        deathYear: item.deathYear ? String(item.deathYear) : '',
        note: item.note || '',
        errors: {},
        formError: '',
        pageState: 'ready',
      });
    } catch (error) {
      this.setData({
        pageState: 'error',
        loadError: (error && error.message) || '加载失败，请稍后重试',
      });
    }
  },

  onRetryLoad() {
    this.loadEditing();
  },

  onBackToList() {
    wx.navigateBack({
      delta: 1,
      fail: function () {
        wx.switchTab({ url: '/pages/deities/deities' });
      },
    });
  },

  onNameInput(event) {
    const errors = Object.assign({}, this.data.errors, { name: '' });
    this.refreshPreview({ name: event.detail.value || '', errors: errors, formError: '' });
  },

  onRelationTap(event) {
    if (this.data.submitting) return;
    const relation = event.currentTarget.dataset.value || '';
    const errors = Object.assign({}, this.data.errors, { relation: '' });
    this.refreshPreview({ relation: relation, errors: errors, formError: '' });
  },

  onBirthInput(event) {
    const value = String(event.detail.value || '').replace(/[^\d]/g, '').slice(0, 4);
    const errors = Object.assign({}, this.data.errors, { birthYear: '', deathYear: '' });
    this.refreshPreview({ birthYear: value, errors: errors, formError: '' });
  },

  onDeathInput(event) {
    const value = String(event.detail.value || '').replace(/[^\d]/g, '').slice(0, 4);
    const errors = Object.assign({}, this.data.errors, { deathYear: '' });
    this.refreshPreview({ deathYear: value, errors: errors, formError: '' });
  },

  onNoteInput(event) {
    let value = String(event.detail.value || '');
    if (charLength(value) > 120) value = Array.from(value).slice(0, 120).join('');
    const errors = Object.assign({}, this.data.errors, { note: '' });
    this.refreshPreview({ note: value, errors: errors, formError: '' });
  },

  validate() {
    const errors = {};
    const name = trimText(this.data.name);
    const relation = trimText(this.data.relation);
    const birthText = String(this.data.birthYear || '').trim();
    const deathText = String(this.data.deathYear || '').trim();
    const note = String(this.data.note || '').trim();
    const currentYear = new Date().getFullYear();
    let birthYear = null;
    let deathYear = null;

    if (!name) {
      errors.name = '请填写姓名或称呼';
    } else if (charLength(name) > 20) {
      errors.name = '姓名或称呼不能超过 20 个字';
    }
    if (!relation) {
      errors.relation = '请选择与您的关系';
    }

    if (birthText) {
      if (!/^\d{4}$/.test(birthText)) {
        errors.birthYear = '请填写四位年份，例如 1932';
      } else {
        birthYear = Number(birthText);
        if (birthYear < 1800 || birthYear > currentYear) {
          errors.birthYear = '出生年份需在 1800 至 ' + currentYear + ' 年之间';
        }
      }
    }
    if (deathText) {
      if (!/^\d{4}$/.test(deathText)) {
        errors.deathYear = '请填写四位年份，例如 2010';
      } else {
        deathYear = Number(deathText);
        if (deathYear < 1800 || deathYear > currentYear) {
          errors.deathYear = '逝世年份需在 1800 至 ' + currentYear + ' 年之间';
        }
      }
    }
    if (!errors.birthYear && !errors.deathYear && birthYear && deathYear && deathYear < birthYear) {
      errors.deathYear = '逝世年份不能早于出生年份';
    }
    if (charLength(note) > 120) {
      errors.note = '生平短句不能超过 120 个字';
    }

    this.setData({ errors: errors });
    let firstError = '';
    for (let i = 0; i < FIELD_ORDER.length; i += 1) {
      if (errors[FIELD_ORDER[i]]) {
        firstError = errors[FIELD_ORDER[i]];
        break;
      }
    }
    if (firstError) {
      toast(firstError);
      return null;
    }
    return {
      name: name,
      relation: relation,
      birthYear: birthYear,
      deathYear: deathYear,
      note: note || null,
    };
  },

  async onSave(event) {
    if (this.data.submitting) return;
    const action = event.currentTarget.dataset.action === 'altar' ? 'altar' : 'save';
    const payload = this.validate();
    if (!payload) return;

    this.setData({ submitting: true, submitAction: action, formError: '' });
    try {
      const result =
        this.data.mode === 'edit'
          ? await api.updateCustomDeity(this.data.editId, payload)
          : await api.createCustomDeity(payload);
      const item = result.item;
      if (action === 'altar') {
        this.setData({ submitting: false, submitAction: '' });
        wx.redirectTo({
          url: buildAltarUrl(item, 'custom'),
          fail: function () {
            toast('页面打开失败，请重试');
          },
        });
        return;
      }
      this.setData({ submitting: false, submitAction: '' });
      const app = getApp();
      if (app && app.globalData) app.globalData.openCustomTab = true;
      wx.showToast({ title: this.data.mode === 'edit' ? '修改已保存' : '已保存', icon: 'success', duration: 900 });
      const self = this;
      this.backTimer = setTimeout(function () {
        wx.navigateBack({
          delta: 1,
          fail: function () {
            wx.switchTab({ url: '/pages/deities/deities' });
          },
        });
      }, 520);
    } catch (error) {
      const message = (error && error.message) || '保存失败，请稍后重试';
      this.setData({ submitting: false, submitAction: '', formError: message });
      if (error && error.code === 'CUSTOM_DEITY_NOT_FOUND') {
        toast('这个对象可能已被删除');
      }
    }
  },
});
