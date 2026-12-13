// 올리기 전에 실행: node tests/bump.mjs → js/version.js와 version.json의 버전을 같이 올린다
import fs from "fs";
import path from "path";
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const walk = (d) => fs.readdirSync(path.join(root, d), { withFileTypes: true })
  .flatMap((e) => e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]);
const files = [...walk("js"), ...walk("css")].filter((f) => /\.(js|css)$/.test(f)).sort();
const now = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 16).replace("T", ".").replace(":", "");
fs.writeFileSync(path.join(root, "js/version.js"), `// 앱 버전. 올릴 때마다 version.json과 같이 바꾼다 (tests/bump.mjs가 둘 다 바꿈)\nexport const APP_VERSION = "${now}";\n`);
fs.writeFileSync(path.join(root, "version.json"), JSON.stringify({ v: now, files }, null, 1) + "\n");
console.log("version", now, files.length, "files");
