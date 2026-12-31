// 祈福场景特效：Canvas 2D 粒子系统 + 角色专属环境动效。
//
// - ambient：持续环境粒子（光点 / 花瓣 / 火星 / 叶片 / 元宝雨）
// - burst：上香成功瞬间的爆发粒子（财神撒元宝、观音莲光等）
// - backdrop：角色专属静态氛围（观音背光圆相、财神金光柱、妈祖海浪）
//
// 不依赖第三方库；页面隐藏时停止循环，恢复时继续。

const TAU = Math.PI * 2;

function rand(min, max) {
  return min + Math.random() * (max - min);
}

function pick(list) {
  return list[Math.floor(Math.random() * list.length)];
}

// 角色专属配置：ambient 为持续粒子，burst 为上香爆发，backdrop 为环境氛围
const THEMES = {
  caishen: {
    ambient: { kind: 'mote', rate: 0.22, colors: ['#ffd98a', '#f5c15a', '#fff1c7'] },
    burst: { kind: 'ingot', count: 26 },
    backdrop: 'rays',
    rayColor: '255, 205, 120',
  },
  fulushou: {
    ambient: { kind: 'mote', rate: 0.2, colors: ['#ffcf8f', '#ffe9c4', '#ffb86b'] },
    burst: { kind: 'mote', count: 26, colors: ['#ffd27a', '#ffe9c4', '#ff9f5a'] },
    backdrop: 'clouds',
    rayColor: '255, 196, 130',
  },
  guanyin: {
    ambient: { kind: 'petal', rate: 0.2, colors: ['#ffd9e6', '#fff3f6', '#f7c6d6'] },
    burst: {
      kind: 'petal',
      count: 18,
      colors: ['#fff3f6', '#ffd9e6', '#ffe9b8'],
      second: { kind: 'mote', count: 16, colors: ['#fff1c7', '#ffd98a', '#ffe9b8'] },
    },
    backdrop: 'halo',
    rayColor: '255, 232, 190',
  },
  guansheng: {
    ambient: { kind: 'ember', rate: 0.32, colors: ['#ff8a4a', '#ffb36b', '#ff5a2e'] },
    burst: { kind: 'ember', count: 34, colors: ['#ffb36b', '#ff7a3a', '#ffd08a'] },
    backdrop: 'rays',
    rayColor: '255, 140, 80',
  },
  mazu: {
    ambient: { kind: 'mote', rate: 0.16, colors: ['#bfe6ff', '#e6f6ff', '#9fd4f5'] },
    burst: { kind: 'mote', count: 24, colors: ['#e6f6ff', '#bfe6ff', '#ffe9b8'] },
    backdrop: 'waves',
    rayColor: '170, 220, 255',
  },
  tudigong: {
    ambient: { kind: 'leaf', rate: 0.2, colors: ['#e8c877', '#c9a94e', '#f3e2a9'] },
    burst: { kind: 'leaf', count: 22, colors: ['#f3e2a9', '#e8c877', '#c9a94e'] },
    backdrop: 'rays',
    rayColor: '240, 205, 130',
  },
};

const DEFAULT_THEME = {
  ambient: { kind: 'mote', rate: 0.16, colors: ['#ffd98a', '#fff1c7'] },
  burst: { kind: 'mote', count: 20, colors: ['#ffd98a', '#fff1c7'] },
  backdrop: 'none',
  rayColor: '214, 176, 110',
};

function themeFor(slug) {
  return THEMES[slug] || DEFAULT_THEME;
}

// ---------- 粒子绘制 ----------

function drawMote(ctx, p) {
  const r = p.size;
  const g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, r * 2.4);
  g.addColorStop(0, 'rgba(255,255,255,' + p.alpha.toFixed(3) + ')');
  g.addColorStop(0.4, hexToRgba(p.color, p.alpha * 0.7));
  g.addColorStop(1, hexToRgba(p.color, 0));
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(p.x, p.y, r * 2.4, 0, TAU);
  ctx.fill();
}

function drawEmber(ctx, p) {
  const r = p.size;
  const g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, r * 2);
  g.addColorStop(0, 'rgba(255,244,214,' + p.alpha.toFixed(3) + ')');
  g.addColorStop(0.5, hexToRgba(p.color, p.alpha * 0.8));
  g.addColorStop(1, hexToRgba(p.color, 0));
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(p.x, p.y, r * 2, 0, TAU);
  ctx.fill();
}

function drawPetal(ctx, p) {
  ctx.save();
  ctx.translate(p.x, p.y);
  ctx.rotate(p.rot);
  ctx.scale(1, p.flip);
  ctx.globalAlpha = p.alpha;
  ctx.fillStyle = p.color;
  ctx.beginPath();
  // 花瓣：两端收尖的椭圆
  ctx.moveTo(0, -p.size);
  ctx.bezierCurveTo(p.size * 0.9, -p.size * 0.4, p.size * 0.7, p.size * 0.7, 0, p.size);
  ctx.bezierCurveTo(-p.size * 0.7, p.size * 0.7, -p.size * 0.9, -p.size * 0.4, 0, -p.size);
  ctx.closePath();
  ctx.fill();
  // 细描边：浅色花瓣在深色场景上更清晰
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.45)';
  ctx.lineWidth = 0.7;
  ctx.stroke();
  ctx.restore();
}

function drawLeaf(ctx, p) {
  ctx.save();
  ctx.translate(p.x, p.y);
  ctx.rotate(p.rot);
  ctx.scale(1, p.flip);
  ctx.globalAlpha = p.alpha;
  ctx.fillStyle = p.color;
  ctx.beginPath();
  ctx.ellipse(0, 0, p.size * 1.5, p.size * 0.55, 0, 0, TAU);
  ctx.fill();
  ctx.restore();
}

// 元宝：船形底座 + 中间凸起的金锭
function drawIngot(ctx, p) {
  const s = p.size;
  ctx.save();
  ctx.translate(p.x, p.y);
  ctx.rotate(p.rot * 0.35);
  ctx.scale(p.flip, 1);
  ctx.globalAlpha = p.alpha;

  // 船形
  const body = ctx.createLinearGradient(0, -s, 0, s);
  body.addColorStop(0, '#fff3c4');
  body.addColorStop(0.45, '#f7c548');
  body.addColorStop(1, '#b7791f');
  ctx.fillStyle = body;
  ctx.beginPath();
  ctx.moveTo(-s * 1.35, -s * 0.15);
  ctx.quadraticCurveTo(-s * 1.5, s * 0.75, 0, s * 0.78);
  ctx.quadraticCurveTo(s * 1.5, s * 0.75, s * 1.35, -s * 0.15);
  ctx.quadraticCurveTo(0, s * 0.35, -s * 1.35, -s * 0.15);
  ctx.closePath();
  ctx.fill();

  // 中央凸起
  const dome = ctx.createLinearGradient(0, -s * 0.8, 0, s * 0.2);
  dome.addColorStop(0, '#fff8dc');
  dome.addColorStop(1, '#eeb63a');
  ctx.fillStyle = dome;
  ctx.beginPath();
  ctx.ellipse(0, -s * 0.12, s * 0.72, s * 0.52, 0, Math.PI, TAU);
  ctx.closePath();
  ctx.fill();

  // 高光
  ctx.globalAlpha = p.alpha * 0.75;
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  ctx.beginPath();
  ctx.ellipse(-s * 0.3, -s * 0.35, s * 0.22, s * 0.1, -0.3, 0, TAU);
  ctx.fill();
  ctx.restore();
}

const DRAWERS = {
  mote: drawMote,
  ember: drawEmber,
  petal: drawPetal,
  leaf: drawLeaf,
  ingot: drawIngot,
};

function hexToRgba(hex, alpha) {
  let value = String(hex || '#ffffff').replace('#', '');
  if (value.length === 3) {
    value = value[0] + value[0] + value[1] + value[1] + value[2] + value[2];
  }
  const num = parseInt(value, 16);
  if (Number.isNaN(num)) {
    return 'rgba(255,255,255,' + alpha.toFixed(3) + ')';
  }
  return 'rgba(' + ((num >> 16) & 255) + ',' + ((num >> 8) & 255) + ',' + (num & 255) + ',' + alpha.toFixed(3) + ')';
}

// ---------- 粒子工厂 ----------

function createAmbientParticle(kind, colors, width, height) {
  const base = {
    kind: kind,
    color: pick(colors),
    life: 0,
    maxLife: rand(5200, 9000),
    rot: rand(0, TAU),
    vr: rand(-0.012, 0.012),
    flip: 1,
    flipSpeed: rand(0.008, 0.02),
  };

  if (kind === 'mote') {
    return Object.assign(base, {
      x: rand(0.06, 0.94) * width,
      y: rand(0.2, 0.98) * height,
      vx: rand(-0.12, 0.12),
      vy: rand(-0.45, -0.16),
      size: rand(1.6, 3.6),
      alpha: 0,
      peak: rand(0.35, 0.85),
      twinkle: rand(0.004, 0.012),
      phase: rand(0, TAU),
    });
  }
  if (kind === 'ember') {
    return Object.assign(base, {
      x: rand(0.2, 0.8) * width,
      y: rand(0.55, 1.0) * height,
      vx: rand(-0.3, 0.3),
      vy: rand(-0.95, -0.4),
      size: rand(1.4, 3.0),
      alpha: 0,
      peak: rand(0.5, 0.95),
      twinkle: rand(0.01, 0.022),
      phase: rand(0, TAU),
    });
  }
  // petal / leaf：自上而下飘落
  return Object.assign(base, {
    x: rand(-0.05, 1.05) * width,
    y: -rand(10, 60),
    vx: rand(-0.35, 0.35),
    vy: rand(0.35, 0.9),
    size: rand(5, 10),
    alpha: 0,
    peak: rand(0.55, 0.9),
    sway: rand(0.4, 1.2),
    swaySpeed: rand(0.002, 0.005),
    phase: rand(0, TAU),
  });
}

function createBurstParticle(kind, colors, width, height, originX, originY) {
  const angle = rand(-Math.PI * 0.92, -Math.PI * 0.08);
  const speed = kind === 'ingot' ? rand(3.2, 8.4) : rand(1.6, 5.2);
  return {
    kind: kind,
    color: pick(colors),
    x: originX + rand(-18, 18),
    y: originY + rand(-8, 8),
    vx: Math.cos(angle) * speed,
    vy: Math.sin(angle) * speed,
    gravity: kind === 'ingot' ? 0.16 : kind === 'ember' ? -0.02 : 0.05,
    drag: kind === 'ember' ? 0.985 : 0.992,
    size: kind === 'ingot' ? rand(7, 13) : kind === 'petal' ? rand(6, 11) : kind === 'leaf' ? rand(5, 9) : rand(3, 6),
    rot: rand(-0.5, 0.5),
    vr: rand(-0.05, 0.05),
    flip: rand(0.5, 1),
    flipSpeed: rand(0.02, 0.05),
    alpha: 1,
    life: 0,
    maxLife: kind === 'ingot' ? rand(2600, 3800) : rand(1800, 3200),
    floor: height * rand(0.78, 0.98),
    sway: rand(0.2, 0.8),
    swaySpeed: rand(0.004, 0.01),
    phase: rand(0, TAU),
  };
}

// ---------- 背景氛围 ----------

function drawBackdrop(ctx, kind, width, height, tick, rayColor) {
  if (kind === 'halo') {
    // 观音：庄严背光圆相，缓慢呼吸
    const cx = width / 2;
    const cy = height * 0.3;
    const base = Math.min(width, height) * 0.42;
    const pulse = 1 + Math.sin(tick * 0.0016) * 0.035;
    const r = base * pulse;
    const g = ctx.createRadialGradient(cx, cy, r * 0.18, cx, cy, r);
    g.addColorStop(0, 'rgba(255, 244, 214, 0.34)');
    g.addColorStop(0.45, 'rgba(255, 226, 170, 0.16)');
    g.addColorStop(0.78, 'rgba(255, 214, 150, 0.05)');
    g.addColorStop(1, 'rgba(255, 214, 150, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, TAU);
    ctx.fill();

    // 圆相细环
    ctx.strokeStyle = 'rgba(255, 236, 196, 0.22)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(cx, cy, r * 0.72, 0, TAU);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255, 236, 196, 0.12)';
    ctx.beginPath();
    ctx.arc(cx, cy, r * 0.9, 0, TAU);
    ctx.stroke();
    return;
  }

  if (kind === 'rays') {
    // 财神 / 关圣：自上而下的光柱
    const cx = width / 2;
    const alpha = 0.1 + Math.sin(tick * 0.0012) * 0.025;
    const g = ctx.createLinearGradient(cx, 0, cx, height * 0.95);
    g.addColorStop(0, 'rgba(' + rayColor + ',' + (alpha + 0.1).toFixed(3) + ')');
    g.addColorStop(0.6, 'rgba(' + rayColor + ',' + alpha.toFixed(3) + ')');
    g.addColorStop(1, 'rgba(' + rayColor + ',0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(cx - width * 0.1, 0);
    ctx.lineTo(cx + width * 0.1, 0);
    ctx.lineTo(cx + width * 0.36, height * 0.95);
    ctx.lineTo(cx - width * 0.36, height * 0.95);
    ctx.closePath();
    ctx.fill();
    return;
  }

  if (kind === 'clouds') {
    // 福禄寿：缓慢流动的祥云带
    for (let i = 0; i < 3; i += 1) {
      const y = height * (0.2 + i * 0.22);
      const offset = ((tick * (0.012 + i * 0.006)) % (width * 1.6)) - width * 0.8;
      const g = ctx.createRadialGradient(offset, y, 0, offset, y, width * 0.5);
      g.addColorStop(0, 'rgba(255, 236, 204, 0.12)');
      g.addColorStop(1, 'rgba(255, 236, 204, 0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.ellipse(offset, y, width * 0.5, height * 0.09, 0, 0, TAU);
      ctx.fill();
    }
    return;
  }

  if (kind === 'waves') {
    // 妈祖：底部两层海浪
    for (let layer = 0; layer < 2; layer += 1) {
      const baseY = height * (0.86 + layer * 0.05);
      const amp = 6 + layer * 3;
      const speed = 0.0014 + layer * 0.0008;
      ctx.beginPath();
      ctx.moveTo(0, height);
      for (let x = 0; x <= width; x += 6) {
        const y = baseY + Math.sin(x * 0.022 + tick * speed) * amp;
        ctx.lineTo(x, y);
      }
      ctx.lineTo(width, height);
      ctx.closePath();
      ctx.fillStyle = layer === 0 ? 'rgba(120, 190, 235, 0.12)' : 'rgba(70, 140, 200, 0.16)';
      ctx.fill();
    }
  }
}

// ---------- 主体 ----------

function createFx(canvas, options) {
  const opts = options || {};
  const ctx = canvas.getContext('2d');
  const width = opts.width || canvas.width || 300;
  const height = opts.height || canvas.height || 300;
  const dpr = opts.dpr || 1;
  const theme = themeFor(opts.slug);
  const ambientColors = theme.ambient.colors;
  const burstColors = theme.burst.colors || ambientColors;

  // 小程序里 requestAnimationFrame 不是全局函数：优先用 canvas 节点自带的帧回调
  const raf =
    typeof canvas.requestAnimationFrame === 'function'
      ? canvas.requestAnimationFrame.bind(canvas)
      : typeof requestAnimationFrame === 'function'
        ? requestAnimationFrame
        : function (cb) {
            return setTimeout(function () {
              cb(Date.now());
            }, 16);
          };
  const caf =
    typeof canvas.cancelAnimationFrame === 'function'
      ? canvas.cancelAnimationFrame.bind(canvas)
      : typeof cancelAnimationFrame === 'function'
        ? cancelAnimationFrame
        : clearTimeout;

  canvas.width = Math.round(width * dpr);
  canvas.height = Math.round(height * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  const ambient = [];
  const bursts = [];
  const ambientTarget = opts.ambientCount || 22;
  let running = false;
  let rafId = null;
  let tick = 0;
  let lastTs = 0;
  let boosted = 0; // 上香后短时间加密环境粒子

  function step(now) {
    if (!running) return;
    const dt = lastTs ? Math.min(48, now - lastTs) : 16;
    lastTs = now;
    tick += dt;

    ctx.clearRect(0, 0, width, height);
    drawBackdrop(ctx, theme.backdrop, width, height, tick, theme.rayColor);

    // 环境粒子补充
    const want = ambientTarget + Math.round(boosted);
    if (ambient.length < want && Math.random() < theme.ambient.rate * (dt / 16)) {
      ambient.push(createAmbientParticle(theme.ambient.kind, ambientColors, width, height));
    }
    if (boosted > 0) {
      boosted = Math.max(0, boosted - dt * 0.012);
    }

    for (let i = ambient.length - 1; i >= 0; i -= 1) {
      const p = ambient[i];
      p.life += dt;
      const progress = p.life / p.maxLife;
      if (progress >= 1 || p.y < -40 || p.y > height + 40) {
        ambient.splice(i, 1);
        continue;
      }
      p.rot += p.vr * dt;
      if (p.kind === 'mote' || p.kind === 'ember') {
        p.x += p.vx * (dt / 16);
        p.y += p.vy * (dt / 16);
        p.phase += p.twinkle * dt;
        const fade = progress < 0.2 ? progress / 0.2 : progress > 0.75 ? (1 - progress) / 0.25 : 1;
        p.alpha = p.peak * fade * (0.72 + Math.sin(p.phase) * 0.28);
      } else {
        p.phase += p.swaySpeed * dt;
        p.x += (p.vx + Math.sin(p.phase) * p.sway) * (dt / 16);
        p.y += p.vy * (dt / 16);
        p.flip = Math.cos(p.phase * 1.7);
        const fade = progress < 0.15 ? progress / 0.15 : progress > 0.8 ? (1 - progress) / 0.2 : 1;
        p.alpha = p.peak * fade;
      }
      const draw = DRAWERS[p.kind] || drawMote;
      draw(ctx, p);
    }

    // 爆发粒子
    for (let i = bursts.length - 1; i >= 0; i -= 1) {
      const p = bursts[i];
      p.life += dt;
      if (p.life >= p.maxLife) {
        bursts.splice(i, 1);
        continue;
      }
      p.vy += p.gravity * (dt / 16);
      p.vx *= Math.pow(p.drag, dt / 16);
      p.vy *= Math.pow(p.drag, dt / 16);
      p.phase += p.swaySpeed * dt;
      p.x += (p.vx + Math.sin(p.phase) * p.sway) * (dt / 16);
      p.y += p.vy * (dt / 16);
      p.rot += p.vr * (dt / 16);
      p.flip = Math.cos(p.life * p.flipSpeed);

      // 元宝落到台面后弹一次再淡出
      if (p.kind === 'ingot' && p.y > p.floor && p.vy > 0) {
        p.y = p.floor;
        p.vy = -p.vy * 0.32;
        p.vx *= 0.6;
      }

      const remain = 1 - p.life / p.maxLife;
      p.alpha = remain < 0.3 ? remain / 0.3 : 1;
      const draw = DRAWERS[p.kind] || drawMote;
      draw(ctx, p);
    }

    rafId = raf(step);
  }

  function start() {
    if (running) return;
    running = true;
    lastTs = 0;
    rafId = raf(step);
  }

  function stop() {
    running = false;
    if (rafId) {
      caf(rafId);
    }
    rafId = null;
  }

  // 上香成功：按角色触发爆发粒子，并短时间加密环境粒子
  function burst(origin) {
    const originX = origin && origin.x !== undefined ? origin.x : width / 2;
    const originY = origin && origin.y !== undefined ? origin.y : height * 0.62;
    const count = theme.burst.count || 20;
    for (let i = 0; i < count; i += 1) {
      bursts.push(createBurstParticle(theme.burst.kind, burstColors, width, height, originX, originY));
    }
    // 第二种粒子（观音：花瓣 + 金色莲光）
    const second = theme.burst.second;
    if (second) {
      const secondColors = second.colors || ambientColors;
      for (let i = 0; i < (second.count || 10); i += 1) {
        bursts.push(createBurstParticle(second.kind, secondColors, width, height, originX, originY));
      }
    }
    boosted = 14;
  }

  function clear() {
    ambient.length = 0;
    bursts.length = 0;
    ctx.clearRect(0, 0, width, height);
  }

  return {
    start: start,
    stop: stop,
    burst: burst,
    clear: clear,
    theme: theme,
    isRunning: function () {
      return running;
    },
    getStats: function () {
      return {
        running: running,
        ambient: ambient.length,
        bursts: bursts.length,
        width: width,
        height: height,
        dpr: dpr,
        theme: opts.slug || '',
      };
    },
  };
}

module.exports = {
  createFx: createFx,
  themeFor: themeFor,
  THEMES: THEMES,
};
