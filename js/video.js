// 유튜브 플레이어: -5초, 배속, A-B 구간 반복, 시간 이동
// 초 → "3:05" / "1:02:03"
export function fmtTime(sec) {
  sec = Math.max(0, Math.round(+sec || 0));
  const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = sec % 60;
  const ss = String(s).padStart(2, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${ss}` : `${m}:${ss}`;
}
// "3:05", "1:02:03", "185" → 초. 못 읽으면 null
export function parseTime(str) {
  const t = String(str || "").trim();
  if (!t) return null;
  if (!/^\d+(:\d{1,2}){0,2}$/.test(t)) return null;
  return t.split(":").reduce((a, x) => a * 60 + Number(x), 0);
}
export function youtubeId(url) {
  if (!url) return null;
  try {
    const u = new URL(String(url).trim());
    const host = u.hostname.replace(/^www\.|^m\./, "");
    let id = null;
    if (host === "youtu.be") id = u.pathname.slice(1).split("/")[0];
    else if (host === "youtube.com" || host === "youtube-nocookie.com") {
      if (u.pathname === "/watch") id = u.searchParams.get("v");
      else {
        const m = u.pathname.match(/^\/(?:shorts|embed|live)\/([^/?]+)/);
        id = m && m[1];
      }
    }
    return id && /^[\w-]{11}$/.test(id) ? id : null;
  } catch { return null; }
}

let apiPromise = null;
function loadApi() {
  if (window.YT && window.YT.Player) return Promise.resolve();
  if (apiPromise) return apiPromise;
  apiPromise = new Promise((resolve, reject) => {
    const prev = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => { prev && prev(); resolve(); };
    const s = document.createElement("script");
    s.src = "https://www.youtube.com/iframe_api";
    s.onerror = () => { apiPromise = null; reject(new Error("유튜브를 불러오지 못했어")); };
    document.head.appendChild(s);
  });
  return apiPromise;
}

const SPEEDS = [1, 0.75, 0.5];

// host: 플레이어가 들어갈 요소. 반환: { back5, cycleSpeed, toggleAB, destroy, onChange }
export async function mountPlayer(host, id) {
  await loadApi();
  const el = document.createElement("div");
  host.replaceChildren(el);
  let player;
  await new Promise((resolve) => {
    player = new window.YT.Player(el, {
      videoId: id,
      playerVars: { playsinline: 1, rel: 0, modestbranding: 1 },
      events: { onReady: resolve },
    });
  });
  let speedIdx = 0;
  let a = null;
  let b = null;
  let listener = () => {};
  const timer = setInterval(() => {
    if (a != null && b != null && player.getCurrentTime && player.getCurrentTime() >= b) player.seekTo(a, true);
  }, 300);
  const state = () => ({ speed: SPEEDS[speedIdx], a, b });
  return {
    back5() { player.seekTo(Math.max(0, player.getCurrentTime() - 5), true); },
    // 그 시각으로 가서 재생. A-B 반복 중이면 반복을 끈다
    seek(t) {
      if (a != null) { a = null; b = null; listener(state()); }
      player.seekTo(Math.max(0, t), true);
      try { player.playVideo(); } catch {}
    },
    time() { try { return player.getCurrentTime() || 0; } catch { return 0; } },
    duration() { try { return Math.round(player.getDuration() || 0) || null; } catch { return null; } },
    cycleSpeed() {
      speedIdx = (speedIdx + 1) % SPEEDS.length;
      player.setPlaybackRate(SPEEDS[speedIdx]);
      listener(state());
    },
    toggleAB() {
      const t = player.getCurrentTime();
      if (a == null) a = t;
      else if (b == null) b = t > a ? t : (a = t, null);
      else { a = null; b = null; }
      listener(state());
    },
    onChange(fn) { listener = fn; fn(state()); },
    destroy() { clearInterval(timer); try { player.destroy(); } catch {} },
  };
}

// 영상 길이(초). 화면 밖 숨은 플레이어로 알아낸다. 실패하면 null
export async function getDuration(id, ms = 15000) {
  const host = document.createElement("div");
  host.style.cssText = "position:fixed;left:-9999px;top:0;width:200px;height:120px;opacity:0;pointer-events:none";
  document.body.appendChild(host);
  try {
    await loadApi();
    const el = document.createElement("div");
    host.appendChild(el);
    return await new Promise((resolve) => {
      const t = setTimeout(() => resolve(null), ms);
      const p = new window.YT.Player(el, {
        videoId: id,
        playerVars: { playsinline: 1 },
        events: {
          onReady: () => {
            let tries = 0;
            const poll = () => {
              const d = p.getDuration && p.getDuration();
              if (d > 0 || tries++ > 20) { clearTimeout(t); try { p.destroy(); } catch {} resolve(d > 0 ? Math.round(d) : null); }
              else setTimeout(poll, 250);
            };
            poll();
          },
          onError: () => { clearTimeout(t); resolve(null); },
        },
      });
    });
  } catch { return null; } finally { host.remove(); }
}
