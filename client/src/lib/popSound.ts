// 버블 터지는 소리 (2026-12-24 해이: "뽕뽕 비눗방울 터지는 소리"). 소리 파일 없이 휴대폰이 직접 낸다. 소리가 안 되는 기기에서는 조용히 넘어간다
let ctx: AudioContext | null = null;
function audio(): AudioContext | null {
  try {
    const AC = window.AudioContext ?? (window as any).webkitAudioContext;
    if (!AC) return null;
    ctx ??= new AC() as AudioContext;
    if (ctx.state !== "running") void ctx.resume().catch(() => {});
    return ctx;
  } catch { return null; }
}
/** 뽕 한 번: 음이 아래에서 위로 휙 올라가며 짧게 사라지고, 맨 앞에 막이 톡 터지는 소리를 살짝 얹는다 */
function pong(c: AudioContext, at: number, pitch: number, vol: number) {
  const o = c.createOscillator(), g = c.createGain();
  o.type = "sine";
  o.frequency.setValueAtTime(330 * pitch, at);
  o.frequency.exponentialRampToValueAtTime(980 * pitch, at + 0.075);
  g.gain.setValueAtTime(0.0001, at);
  g.gain.exponentialRampToValueAtTime(vol, at + 0.008);
  g.gain.exponentialRampToValueAtTime(0.0001, at + 0.17);
  o.connect(g).connect(c.destination);
  o.start(at); o.stop(at + 0.18);
  const len = Math.floor(c.sampleRate * 0.014), buf = c.createBuffer(1, len, c.sampleRate), d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len) ** 2;
  const n = c.createBufferSource(), f = c.createBiquadFilter(), ng = c.createGain();
  n.buffer = buf; f.type = "highpass"; f.frequency.value = 1800; ng.gain.value = vol * 0.35;
  n.connect(f).connect(ng).connect(c.destination);
  n.start(at);
}
const wobble = () => 0.85 + Math.random() * 0.45; // 버블마다 높낮이가 조금씩 다르게
/** 버블 하나 */
export function popSound() {
  const c = audio(); if (!c) return;
  try { pong(c, c.currentTime + 0.01, wobble(), 0.5); } catch {}
}
/** 한 번에 다 터뜨리기: 뽕뽕뽕뽕 */
export function popManySound(count: number) {
  const c = audio(); if (!c) return;
  try {
    let at = c.currentTime + 0.01;
    for (let i = 0; i < Math.min(count, 12); i++) { pong(c, at, wobble(), 0.32); at += 0.06 + Math.random() * 0.05; }
  } catch {}
}
/** 크루 이름이 한 명씩 통통통 나올 때: 이름 하나에 한 번 */
export function popEachSound(count: number, gapMs: number, delayMs: number) {
  const c = audio(); if (!c) return;
  try { for (let i = 0; i < Math.min(count, 60); i++) pong(c, c.currentTime + (delayMs + i * gapMs) / 1000, 0.9 + (i % 5) * 0.09, 0.28); } catch {}
}
/** 마지막 큰 버블: 낮고 큰 뽕 + 반짝 */
export function popLastSound() {
  const c = audio(); if (!c) return;
  try {
    const t = c.currentTime + 0.01;
    pong(c, t, 0.62, 0.6);
    [1047, 1319, 1568, 2093].forEach((hz, i) => {
      const at = t + 0.16 + i * 0.09, o = c.createOscillator(), g = c.createGain();
      o.type = "sine"; o.frequency.value = hz;
      g.gain.setValueAtTime(0.0001, at);
      g.gain.exponentialRampToValueAtTime(0.16, at + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, at + 0.55);
      o.connect(g).connect(c.destination); o.start(at); o.stop(at + 0.56);
    });
  } catch {}
}
