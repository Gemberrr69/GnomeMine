// Повтор партии (как в оригинале): шаги «рисование раунда» и «событие», скорость рисования 1×/4×/8×/16×.
// Общий для сервера (когда закончится повтор) и клиента (что показывать сейчас).
export const DRAW_SPEED = 8, SPEEDS = [1, 4, 8, 16], DEFAULT_SPEED = 4, PROMPT_HOLD = 3, FINAL_HOLD = 1, EVENT_S = 5;
const STARTING = [4, 8, 16], BUDGET = 90;

export function buildStory(history) {
  const steps = []; let t = 0;
  (history || []).forEach((h, i) => {
    const d = PROMPT_HOLD + (h.drawSeconds || 45) / DRAW_SPEED + FINAL_HOLD;
    steps.push({ kind: 'draw', round: i, start: t, dur: d }); t += d;
    for (const e of h.events || []) { steps.push({ kind: e.kind, round: i, start: t, dur: EVENT_S, event: e }); t += EVENT_S; }
  });
  return { steps, duration: t };
}
export function locate(story, pos) {
  for (let i = 0; i < story.steps.length; i++) if (pos < story.steps[i].start + story.steps[i].dur) return i;
  return story.steps.length - 1;
}
export function roundStart(story, r) { const s = story.steps.find((x) => x.round === r); return s ? s.start : 0; }
const fast = (speed) => (speed >= SPEEDS[SPEEDS.length - 1] ? 2 : 1);
// скорость продвижения позиции и где она меняется
function segment(story, pos, speed) {
  const st = story.steps[locate(story, pos)];
  if (!st) return { rate: 1, end: story.duration };
  if (st.kind === 'draw') {
    const a = st.start + PROMPT_HOLD, b = st.start + st.dur - FINAL_HOLD;
    if (pos < a) return { rate: fast(speed), end: a };
    if (pos < b) return { rate: speed / DRAW_SPEED, end: b };
  }
  return { rate: fast(speed), end: st.start + st.dur };
}
// позиция через dt секунд реального времени
export function advance(story, pos, dt, speed) {
  let guard = 0;
  while (dt > 1e-9 && pos < story.duration && guard++ < 10000) {
    const { rate, end } = segment(story, pos, speed);
    const need = (end - pos) / rate;
    if (dt < need) return pos + dt * rate;
    pos = end; dt -= need;
  }
  return Math.min(pos, story.duration);
}
// сколько реальных секунд от pos до конца
export function realLeft(story, pos, speed) {
  let t = 0, guard = 0;
  while (pos < story.duration - 1e-9 && guard++ < 10000) { const { rate, end } = segment(story, pos, speed); t += (end - pos) / rate; pos = end; }
  return t;
}
export function startingSpeed(story) {
  for (const s of STARTING) if (realLeft(story, 0, s) <= BUDGET) return s;
  return STARTING[STARTING.length - 1];
}
// позиция сейчас по состоянию повтора с сервера {pos, at, speed, paused}
export function replayPos(story, r, now) { return r.paused ? r.pos : advance(story, r.pos, Math.max(0, (now - r.at) / 1000), r.speed); }
