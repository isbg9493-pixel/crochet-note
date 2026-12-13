// 공통 UI 도우미
export const $ = (sel, root = document) => root.querySelector(sel);

export const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) =>
  ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

let toastTimer;
export function toast(msg, ms = 2200) {
  let el = $("#toast");
  if (!el) {
    el = document.createElement("div");
    el.id = "toast";
    el.setAttribute("role", "status");
    document.body.appendChild(el);
  }
  el.textContent = msg;
  el.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove("show"), ms);
}

// 확인 대화상자 (alert/confirm 대신 페이지 안에서)
export function ask(message, okLabel = "계속", cancelLabel = "취소") {
  return new Promise((resolve) => {
    const d = document.createElement("dialog");
    d.className = "ask";
    d.innerHTML = `<p></p><div class="row"><button class="ghost" value="no"></button><button class="primary" value="yes"></button></div>`;
    d.querySelector("p").textContent = message;
    const [no, yes] = d.querySelectorAll("button");
    no.textContent = cancelLabel;
    yes.textContent = okLabel;
    const done = (v) => { d.close(); d.remove(); resolve(v); };
    no.onclick = () => done(false);
    yes.onclick = () => done(true);
    d.addEventListener("cancel", (e) => { e.preventDefault(); done(false); });
    document.body.appendChild(d);
    d.showModal();
    yes.focus();
  });
}

// 설명 대화상자 (확인 버튼 하나). bodyHtml은 신뢰할 수 있는(앱이 만든) HTML만
export function explain(title, body, bodyHtml = null) {
  const d = document.createElement("dialog");
  d.className = "ask explain";
  d.innerHTML = `<h3></h3><div class="ex-body"></div><div class="row"><button class="primary" value="ok">알겠어</button></div>`;
  d.querySelector("h3").textContent = title;
  if (bodyHtml != null) d.querySelector(".ex-body").innerHTML = bodyHtml;
  else d.querySelector(".ex-body").textContent = body;
  const close = () => { d.close(); d.remove(); };
  d.querySelector("button").onclick = close;
  d.addEventListener("cancel", (e) => { e.preventDefault(); close(); });
  d.addEventListener("click", (e) => { if (e.target === d) close(); });
  document.body.appendChild(d);
  d.showModal();
}

// 텍스트 입력 대화상자
export function promptText(label, value = "", placeholder = "") {
  return new Promise((resolve) => {
    const d = document.createElement("dialog");
    d.className = "ask";
    d.innerHTML = `<form method="dialog"><label><span></span><input></label><div class="row"><button type="button" class="ghost">취소</button><button class="primary">확인</button></div></form>`;
    d.querySelector("span").textContent = label;
    const inp = d.querySelector("input");
    inp.value = value;
    inp.placeholder = placeholder;
    const done = (v) => { d.close(); d.remove(); resolve(v); };
    d.querySelector("button.ghost").onclick = () => done(null);
    d.querySelector("form").onsubmit = (e) => { e.preventDefault(); done(inp.value.trim()); };
    d.addEventListener("cancel", (e) => { e.preventDefault(); done(null); });
    document.body.appendChild(d);
    d.showModal();
    inp.focus();
  });
}

// 화면 켜짐 유지. 탭이 다시 보이면 재요청
let lock = null;
let wanted = false;
export async function keepAwake(on) {
  wanted = on;
  try {
    if (on && !lock && "wakeLock" in navigator) {
      lock = await navigator.wakeLock.request("screen");
      lock.addEventListener("release", () => { lock = null; });
    } else if (!on && lock) {
      await lock.release();
      lock = null;
    }
  } catch { lock = null; }
}
document.addEventListener("visibilitychange", () => {
  if (wanted && document.visibilityState === "visible") keepAwake(true);
});
