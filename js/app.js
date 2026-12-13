// 진입점: 로그인 확인 → 라우팅(#list, #work-<id>)
import { watchUser, login, logout, isAllowed } from "./fb.js";
import { mountList } from "./views/list.js";
import { mountWork } from "./views/work.js";
import { mountLibrary } from "./views/library.js";
import { mountEditor } from "./views/editor.js";
import { esc, toast } from "./ui.js";
import { APP_VERSION } from "./version.js";

const root = document.getElementById("app");
let unmount = null;
let user = null;

function go(name) {
  if (location.hash.slice(1) === name) route();
  else location.hash = name;
}

function clear() {
  if (unmount) { try { unmount(); } catch (e) { console.error(e); } }
  unmount = null;
}

function route() {
  clear();
  if (!user) return showLogin();
  if (!isAllowed(user)) return showDenied();
  const h = location.hash.slice(1);
  const w = h.match(/^work-([\w-]+)$/);
  const ed = h.match(/^edit-([\w-]+)$/);
  if (w) { document.body.dataset.view = "work"; unmount = mountWork(root, w[1], { go }); }
  else if (ed) { document.body.dataset.view = "edit"; unmount = mountEditor(root, ed[1], { go }); }
  else if (h === "patterns") { document.body.dataset.view = "list"; unmount = mountLibrary(root, { go }); }
  else { document.body.dataset.view = "list"; unmount = mountList(root, { go }); }
}

function showLogin() {
  document.body.dataset.view = "gate";
  root.innerHTML = `<section class="gate">
    <h1>코바늘 노트</h1>
    <p>코와 단을 세고, 도안과 영상을 한 화면에서 봐요.</p>
    <button class="primary big" id="loginBtn">Google로 로그인</button>
  </section>`;
  root.querySelector("#loginBtn").onclick = () =>
    login().catch((e) => { console.error(e); toast("로그인하지 못했어. 다시 눌러줘"); });
}

function showDenied() {
  document.body.dataset.view = "gate";
  root.innerHTML = `<section class="gate">
    <h1>접근 권한이 없어요</h1>
    <p><b>${esc(user.email)}</b> 계정은 이 앱을 쓸 수 없어요. 허용된 계정으로 다시 로그인해줘.</p>
    <button class="primary big" id="outBtn">다른 계정으로 로그인</button>
  </section>`;
  root.querySelector("#outBtn").onclick = () => logout();
}

watchUser((u) => { user = u; route(); });
addEventListener("hashchange", route);

// ---- 새 버전 확인 ----
// 사파리는 파일을 한동안 기억해서, 새 파일과 옛 파일이 섞이면 기능이 안 보이거나 고장 난다.
// version.json이 다르면 모든 파일을 새로 받아둔 뒤 한 번 새로고침한다.
async function checkUpdate() {
  try {
    const r = await fetch("version.json", { cache: "no-store" });
    if (!r.ok) return;
    const { v, files } = await r.json();
    if (!v || v === APP_VERSION || globalThis.__cnBusy > 0) return;
    if (sessionStorage.getItem("cn:upd") === v) return; // 같은 버전으로 두 번 새로고침하지 않기
    sessionStorage.setItem("cn:upd", v);
    if (document.body.dataset.view === "work" && !confirm("새 버전이 있어. 지금 새로고침할까? (센 코는 그대로야)")) return;
    await Promise.all(["index.html", ...(files || [])].map((f) => fetch(f, { cache: "reload" }).catch(() => {})));
    location.reload();
  } catch {}
}
checkUpdate();
document.addEventListener("visibilitychange", () => { if (!document.hidden) checkUpdate(); });

document.getElementById("signout").onclick = () => logout();
