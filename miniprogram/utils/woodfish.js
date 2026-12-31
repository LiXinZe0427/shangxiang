// 敲木鱼加速规则的唯一前端来源：香炉页乐观展示与演示模式共用，避免规则漂移。
// 与服务端 WoodfishRule 保持一致：连击活跃窗口 1 秒；每 10 次 +0.5×，40 次封顶 3.0×。
// 停手超过窗口后连击归零、倍率立即回落 1×，不累积永久加速。
const RULES = {
  activeWindowMs: 1000,
  tapsPerStep: 10,
  multiplierStep: 0.5,
  baseMultiplier: 1.0,
  maxMultiplier: 3.0,
  maxTaps: 40,
};

function normalizeTaps(taps) {
  return Math.min(RULES.maxTaps, Math.max(0, Math.floor(Number(taps) || 0)));
}

function isComboActive(lastKnockAtMs, nowMs) {
  if (!lastKnockAtMs) return false;
  const last = Date.parse(lastKnockAtMs);
  if (Number.isNaN(last)) return false;
  return (nowMs || Date.now()) - last <= RULES.activeWindowMs;
}

function multiplierFor(taps) {
  const steps = Math.floor(normalizeTaps(taps) / RULES.tapsPerStep);
  const maxSteps = Math.round((RULES.maxMultiplier - RULES.baseMultiplier) / RULES.multiplierStep);
  return Number((RULES.baseMultiplier + Math.min(steps, maxSteps) * RULES.multiplierStep).toFixed(1));
}

function nextMultiplierFor(taps) {
  const normalized = normalizeTaps(taps);
  if (normalized >= RULES.maxTaps) return null;
  return Number((multiplierFor(normalized) + RULES.multiplierStep).toFixed(1));
}

// 达到下一倍率所需的累计敲击次数；封顶时返回 null
function nextThresholdFor(taps) {
  const normalized = normalizeTaps(taps);
  if (normalized >= RULES.maxTaps) return null;
  return (Math.floor(normalized / RULES.tapsPerStep) + 1) * RULES.tapsPerStep;
}

module.exports = {
  RULES,
  normalizeTaps,
  isComboActive,
  multiplierFor,
  nextMultiplierFor,
  nextThresholdFor,
};
