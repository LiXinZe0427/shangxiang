#!/usr/bin/env node
// 香云柱小程序静态校验：不依赖微信开发者工具，检查原生工程结构、WXML 标签/表达式/事件、WXSS 与配置引用。
// 用法：node scripts/validate-miniprogram.mjs
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const mpRoot = join(root, 'miniprogram');
const errors = [];
const warnings = [];

function rel(path) {
  return relative(root, path).replace(/\\/g, '/');
}

function read(path) {
  return readFileSync(path, 'utf8');
}

function error(file, message) {
  errors.push(`${rel(file)}: ${message}`);
}

function warning(file, message) {
  warnings.push(`${rel(file)}: ${message}`);
}

function parseJson(file) {
  try {
    return JSON.parse(read(file));
  } catch (e) {
    error(file, `JSON 解析失败：${e.message}`);
    return null;
  }
}

// ---------- 1. 工程配置 ----------
const projectConfig = parseJson(join(mpRoot, 'project.config.json'));
const appJson = parseJson(join(mpRoot, 'app.json'));
const appWxss = read(join(mpRoot, 'app.wxss'));
const appJs = read(join(mpRoot, 'app.js'));

if (!appJs.includes('__WORKBUDDY_APPLICATION_ID__')) {
  error(join(mpRoot, 'app.js'), '缺少访问统计注入占位符 __WORKBUDDY_APPLICATION_ID__');
}
if (appJson) {
  if (appJson.lazyCodeLoading !== 'requiredComponents') {
    error(join(mpRoot, 'app.json'), '缺少 lazyCodeLoading: requiredComponents');
  }
  if (!Array.isArray(appJson.pages) || appJson.pages.length === 0) {
    error(join(mpRoot, 'app.json'), 'pages 必须是非空数组');
  }
}
if (projectConfig) {
  if (!projectConfig.miniprogramRoot) error(join(mpRoot, 'project.config.json'), '缺少 miniprogramRoot');
  if ('libVersion' in projectConfig) error(join(mpRoot, 'project.config.json'), '不得写入 libVersion');
}

const pages = appJson && Array.isArray(appJson.pages) ? appJson.pages : [];
if (projectConfig && projectConfig.miniprogramRoot && projectConfig.miniprogramRoot !== './') {
  // 本工程以 miniprogram/ 为小程序根，miniprogramRoot 应为 ./
  error(join(mpRoot, 'project.config.json'), 'miniprogramRoot 应指向包含 app.json 的源码根（./）');
}
if (appJson && appJson.tabBar && Array.isArray(appJson.tabBar.list)) {
  for (const tab of appJson.tabBar.list) {
    if (!pages.includes(tab.pagePath)) {
      error(join(mpRoot, 'app.json'), `tabBar.pagePath 未在 pages 声明：${tab.pagePath}`);
    }
  }
}

// ---------- 2. WXML 解析辅助 ----------
function parseWxml(file) {
  const source = read(file);
  const tags = [];
  let i = 0;
  const len = source.length;
  while (i < len) {
    const lt = source.indexOf('<', i);
    if (lt < 0) break;
    if (source.startsWith('<!--', lt)) {
      const end = source.indexOf('-->', lt + 4);
      if (end < 0) {
        error(file, '注释未闭合');
        break;
      }
      i = end + 3;
      continue;
    }
    let j = lt + 1;
    let quote = '';
    while (j < len) {
      const ch = source[j];
      if (quote) {
        if (ch === quote) quote = '';
      } else if (ch === '"' || ch === "'") {
        quote = ch;
      } else if (ch === '>') {
        break;
      }
      j += 1;
    }
    if (j >= len) {
      error(file, `标签未闭合：${source.slice(lt, lt + 40)}`);
      break;
    }
    const raw = source.slice(lt + 1, j).trim();
    tags.push({ raw, line: source.slice(0, lt).split('\n').length });
    i = j + 1;
  }
  return { source, tags };
}

function attributesOf(tag) {
  const attrs = {};
  const body = tag.raw.replace(/^\/?[a-zA-Z0-9-]+/, '').replace(/\/$/, '');
  const regex = /([:@a-zA-Z0-9_-]+)(?:\s*=\s*("([^"]*)"|'([^']*)'))?/g;
  let match;
  while ((match = regex.exec(body))) {
    attrs[match[1]] = match[3] !== undefined ? match[3] : match[4] !== undefined ? match[4] : true;
  }
  return attrs;
}

function lineOf(source, index) {
  return source.slice(0, index).split('\n').length;
}

const jsCache = new Map();
function readJs(file) {
  if (!jsCache.has(file)) jsCache.set(file, read(file));
  return jsCache.get(file);
}

function collectCssClasses() {
  const classes = new Set();
  const files = [join(mpRoot, 'app.wxss'), ...pages.map((p) => join(mpRoot, `${p}.wxss`))];
  for (const css of files) {
    if (!existsSync(css)) continue;
    const text = read(css).replace(/\/\*[\s\S]*?\*\//g, '');
    for (const match of text.matchAll(/\.([a-zA-Z_][a-zA-Z0-9_-]*)/g)) classes.add(match[1]);
  }
  return classes;
}
const cssClasses = collectCssClasses();

const EVENT_ATTR = /^(bind|catch|capture-bind|capture-catch)[:]?([a-z]+)$/i;
const BANNED_EXPR = [
  { re: /=>/, label: '箭头函数' },
  { re: /\?\./, label: '可选链 ?.' },
  { re: /\?\?/, label: '空值合并 ??' },
  { re: /`/, label: '模板字符串' },
  { re: /\bnew\s+/, label: 'new 表达式' },
  { re: /\bfunction\b/, label: 'function 关键字' },
  { re: /\b(?:Math|Date|Array|Object|JSON)\./, label: 'JS 内置对象调用' },
  { re: /\.[a-zA-Z_$][\w$]*\s*\(/, label: '方法调用' },
];

function checkExpression(expr, file, line, context) {
  for (const rule of BANNED_EXPR) {
    if (rule.re.test(expr)) error(file, `第 ${line} 行 ${context} 使用了 WXML 不支持的${rule.label}：{{${expr.trim()}}}`);
  }
}

function validatePageFiles(page) {
  for (const ext of ['js', 'json', 'wxml', 'wxss']) {
    const file = join(mpRoot, `${page}.${ext}`);
    if (!existsSync(file)) error(join(mpRoot, 'app.json'), `页面 ${page} 缺少 .${ext} 文件`);
  }
}

function validatePage(page) {
  const wxmlFile = join(mpRoot, `${page}.wxml`);
  const jsFile = join(mpRoot, `${page}.js`);
  const wxssFile = join(mpRoot, `${page}.wxss`);
  if (!existsSync(wxmlFile) || !existsSync(jsFile)) return;
  const { source, tags } = parseWxml(wxmlFile);
  const js = readJs(jsFile);
  const stack = [];
  const classTokens = new Set();

  for (const tag of tags) {
    const raw = tag.raw;
    if (raw.startsWith('!')) continue;
    const closing = raw.startsWith('/');
    const selfClosing = /\/\s*$/.test(raw);
    const nameMatch = raw.replace(/^\//, '').match(/^([a-zA-Z][a-zA-Z0-9-]*)/);
    if (!nameMatch) {
      error(wxmlFile, `第 ${tag.line} 行无法解析标签：<${raw.slice(0, 30)}>`);
      continue;
    }
    const name = nameMatch[1];
    if (closing) {
      const top = stack.pop();
      if (!top || top.name !== name) {
        error(wxmlFile, `第 ${tag.line} 行闭合标签 </${name}> 与 ${top ? '第 ' + top.line + ' 行 <' + top.name + '>' : '空栈'} 不匹配`);
      }
      if (raw.replace(/^\//, '').trim() !== name) {
        error(wxmlFile, `第 ${tag.line} 行闭合标签含多余内容：</${raw}>`);
      }
      continue;
    }
    if (!selfClosing) stack.push({ name, line: tag.line });

    const attrs = attributesOf(tag);
    // 事件处理函数
    for (const [key, value] of Object.entries(attrs)) {
      const eventMatch = key.match(EVENT_ATTR);
      if (eventMatch) {
        if (typeof value !== 'string' || !/^[A-Za-z_$][\w$]*$/.test(value)) {
          error(wxmlFile, `第 ${tag.line} 行事件 ${key} 的处理函数不合法：${value}`);
        } else if (!new RegExp(`(^|[^\\w$])${value}\\s*\\(`).test(js)) {
          error(wxmlFile, `第 ${tag.line} 行事件 ${key}="${value}" 在 ${page}.js 中找不到对应方法`);
        }
      }
      if (typeof value !== 'string') continue;
      // 表达式检查
      for (const exprMatch of value.matchAll(/\{\{([\s\S]*?)\}\}/g)) {
        checkExpression(exprMatch[1], wxmlFile, tag.line, `属性 ${key}`);
      }
      // class 静态 token 收集
      if (key === 'class') {
        const stripped = value.replace(/\{\{[\s\S]*?\}\}/g, ' ');
        for (const token of stripped.split(/\s+/)) {
          if (token && !token.endsWith('-')) classTokens.add(token);
        }
        for (const literal of value.matchAll(/'([^']*-[^']*)'/g)) {
          for (const token of literal[1].split(/\s+/)) {
            if (token && /^[a-zA-Z][\w-]*$/.test(token) && !token.endsWith('-')) classTokens.add(token);
          }
        }
      }
    }
  }
  while (stack.length) {
    const top = stack.pop();
    error(wxmlFile, `第 ${top.line} 行 <${top.name}> 未闭合`);
  }

  // 文本节点中的插值表达式
  const withoutTags = source.replace(/<!--[\s\S]*?-->/g, '').replace(/<[^>]*>/g, ' ');
  // 逐字符扫描文本节点，避免属性内表达式被重复处理
  let textIndex = 0;
  const openTagRegex = /<[^>]*>/g;
  let lastEnd = 0;
  let m;
  while ((m = openTagRegex.exec(withoutTags))) {
    const text = withoutTags.slice(lastEnd, m.index);
    for (const exprMatch of text.matchAll(/\{\{([\s\S]*?)\}\}/g)) {
      const exprStart = withoutTags.slice(0, lastEnd + exprMatch.index).split('\n').length;
      checkExpression(exprMatch[1], wxmlFile, exprStart, '文本插值');
    }
    lastEnd = m.index + m[0].length;
  }
  const tail = withoutTags.slice(lastEnd);
  for (const exprMatch of tail.matchAll(/\{\{([\s\S]*?)\}\}/g)) checkExpression(exprMatch[1], wxmlFile, 0, '文本插值');

  // class token 是否在样式中有定义
  if (existsSync(wxssFile)) {
    for (const token of classTokens) {
      if (!cssClasses.has(token)) warning(wxmlFile, `类名 .${token} 在 WXSS 中未找到定义`);
    }
  }

  // 不得使用浏览器 API / 原生标签
  for (const banned of ['document.', 'window.', 'localStorage', 'fetch(', 'React', 'ReactDOM']) {
    if (js.includes(banned)) error(jsFile, `发现不应在原生小程序中使用的写法：${banned}`);
  }
  for (const tag of ['div', 'span', 'img', 'a ', 'ul', 'li', 'p>', 'h1', 'h2', 'button>']) {
    if (new RegExp(`<${tag}`).test(source) && !['button>'].includes(tag)) {
      // 仅提示，避免误报（wxml 合法标签不含这些）
      error(wxmlFile, `发现非小程序标签 <${tag.replace(/[ >]/, '')}>`);
    }
  }

  // WXSS 检查
  if (existsSync(wxssFile)) validateWxss(wxssFile);
}

function validateWxss(file) {
  const text = read(file).replace(/\/\*[\s\S]*?\*\//g, '');
  let depth = 0;
  for (let i = 0; i < text.length; i += 1) {
    if (text[i] === '{') depth += 1;
    if (text[i] === '}') {
      depth -= 1;
      if (depth < 0) {
        error(file, 'WXSS 花括号不匹配（多余的 }）');
        break;
      }
    }
  }
  if (depth !== 0) error(file, `WXSS 花括号不匹配（剩余 ${depth} 层未闭合）`);
  if (/background(?:-image)?\s*:[^;]*url\(/i.test(text)) {
    error(file, 'WXSS 中不要使用 background-image: url(...) 引用本地图片');
  }
  for (const match of text.matchAll(/@import\s+["']([^"']+)["']/g)) {
    const target = resolve(dirname(file), match[1]);
    if (!existsSync(target)) error(file, `@import 文件不存在：${match[1]}`);
  }
}

// ---------- 3. 执行校验 ----------
for (const page of pages) {
  validatePageFiles(page);
  validatePage(page);
}
validateWxss(join(mpRoot, 'app.wxss'));

// 校验 JSON 页面配置引用的组件（当前均为空）
for (const page of pages) {
  const jsonFile = join(mpRoot, `${page}.json`);
  if (!existsSync(jsonFile)) continue;
  const config = parseJson(jsonFile);
  if (config && config.usingComponents) {
    for (const [name, compPath] of Object.entries(config.usingComponents)) {
      const base = join(mpRoot, compPath);
      if (!existsSync(`${base}.json`)) error(jsonFile, `组件 ${name} 路径不存在：${compPath}`);
    }
  }
}

// 路由/工具文件检查
for (const util of ['api', 'config', 'demo-store', 'format', 'route', 'ui']) {
  const file = join(mpRoot, 'utils', `${util}.js`);
  if (!existsSync(file)) error(file, '缺少工具模块');
}
// 检查是否存在多余的旧页面文件
const pageDirs = readdirSync(join(mpRoot, 'pages')).filter((name) => statSync(join(mpRoot, 'pages', name)).isDirectory());
for (const dir of pageDirs) {
  if (!pages.some((page) => page.startsWith(`pages/${dir}/`))) {
    warning(join(mpRoot, 'pages', dir), '存在未在 app.json 注册的页面目录');
  }
}

console.log(`校验页面：${pages.length} 个；错误：${errors.length}；警告：${warnings.length}`);
for (const item of warnings) console.log(`  [warn] ${item}`);
for (const item of errors) console.log(`  [error] ${item}`);
if (errors.length) process.exit(1);
console.log('小程序静态校验通过');
