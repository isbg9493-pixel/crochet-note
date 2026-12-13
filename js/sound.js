// +1 누를 때 소리(와 되는 기기에선 진동). 아이폰은 첫 터치 뒤에만 소리가 나므로 누를 때 깨운다.
let ctx = null;
let on = (() => { try { return localStorage.getItem("cn:sound") !== "off"; } catch { return true; } })();

export const soundOn = () => on;
export function setSound(v) {
  on = !!v;
  try { localStorage.setItem("cn:sound", on ? "on" : "off"); } catch {}
}

function audio() {
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
  }
  if (ctx.state === "suspended") ctx.resume().catch(() => {});
  return ctx;
}

function tone(freq, start, dur, vol = 0.18, type = "sine") {
  const a = audio();
  if (!a) return;
  const t = a.currentTime + start;
  const o = a.createOscillator();
  const g = a.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + 0.008);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(a.destination);
  o.start(t);
  o.stop(t + dur + 0.02);
}

const buzz = (p) => { try { navigator.vibrate && navigator.vibrate(p); } catch {} };

// kind: "tick"(+1) | "minus" | "hit"(목표 코수 도달) | "row"(단 완료) | "done"(완성)
export function play(kind) {
  if (!on) return;
  try {
    if (kind === "tick") { tone(1400, 0, 0.05, 0.12, "triangle"); buzz(10); }
    else if (kind === "minus") { tone(500, 0, 0.07, 0.12, "triangle"); buzz(20); }
    else if (kind === "hit") { tone(880, 0, 0.12); tone(1320, 0.1, 0.18); buzz([20, 40, 20]); }
    else if (kind === "row") { tone(660, 0, 0.1); tone(990, 0.09, 0.12); tone(1320, 0.18, 0.2); buzz(40); }
    else if (kind === "done") { [523, 659, 784, 1047].forEach((f, i) => tone(f, i * 0.12, 0.25)); buzz([40, 60, 40, 60, 80]); }
  } catch {}
}
