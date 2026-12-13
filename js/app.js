// 진입점: 로그인 확인 → 라우팅(#list, #work-<id>)
import { watchUser, login, logout, isAllowed } from "./fb.js";
import { mountList } from "./views/list.js";
import { mountWork } from "./views/work.js";
import { esc, toast } from "./ui.js";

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
  const m = h.match(/^work-([\w-]+)$/);
  document.body.dataset.view = m ? "work" : "list";
  unmount = m ? mountWork(root, m[1], { go }) : mountList(root, { go });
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

document.getElementById("signout").onclick = () => logout();
