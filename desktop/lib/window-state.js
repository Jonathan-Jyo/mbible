"use strict";
// ─────────────────────────────────────────────────────────────────────
// 주 창의 크기·자리 (v5.37.1, 대표 요청)
//   · 처음에는 휴대폰처럼 세로로 긴 창 — 화면들이 세로 폰에 맞춰 짜여 있다
//   · 사람이 바꾼 크기·자리를 기억했다가 다음에 그대로 연다
//   · 기억한 자리가 지금 화면 밖이면(모니터를 뺐다) 기본 세로 창으로, 화면보다 크면 화면 안으로 줄인다
// workAreas: 화면마다 { x, y, width, height } (Electron screen 의 workArea)
// ─────────────────────────────────────────────────────────────────────
const DEFAULT_W = 520, DEFAULT_H = 960;   // 폭:높이 ≈ 1:1.85 — 세로 폰 비율
const MIN_W = 380, MIN_H = 600;

const num = (v) => typeof v === "number" && isFinite(v);
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

function defaultBounds(area) {
  const width = Math.min(DEFAULT_W, area.width);
  const height = Math.min(DEFAULT_H, area.height);
  return { x: area.x + Math.round((area.width - width) / 2), y: area.y + Math.round((area.height - height) / 2), width, height };
}

/** 기억한 창이 어느 화면과 충분히(가로·세로 100점 넘게) 겹치는가 — 그 화면을 돌려준다 */
function areaOf(b, areas) {
  return areas.find(a => {
    const w = Math.min(b.x + b.width, a.x + a.width) - Math.max(b.x, a.x);
    const h = Math.min(b.y + b.height, a.y + a.height) - Math.max(b.y, a.y);
    return w >= 100 && h >= 100;
  }) || null;
}

function initialBounds(saved, workAreas) {
  const primary = workAreas[0];
  const ok = saved && ["x", "y", "width", "height"].every(k => num(saved[k]));
  if (!ok) return defaultBounds(primary);
  const area = areaOf({ x: saved.x, y: saved.y, width: Math.max(saved.width, MIN_W), height: Math.max(saved.height, MIN_H) }, workAreas);
  if (!area) return defaultBounds(primary);
  const width = clamp(Math.round(saved.width), MIN_W, area.width);
  const height = clamp(Math.round(saved.height), MIN_H, area.height);
  const x = clamp(Math.round(saved.x), area.x, area.x + area.width - width);
  const y = clamp(Math.round(saved.y), area.y, area.y + area.height - height);
  return { x, y, width, height };
}

module.exports = { initialBounds, DEFAULT_W, DEFAULT_H, MIN_W, MIN_H };
