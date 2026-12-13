// node tests/counter.test.mjs 로 실행
import assert from "node:assert/strict";
import * as C from "../js/counter.js";
import { validate, deltas } from "../js/check.js";

const pat = {
  title: "테스트",
  rows: [
    { r: "1단", do: "6코", n: 6 },
    { r: "2단", do: "늘림", n: 12, calc: true },
    { r: "반복", do: "유지", n: 12, loop: "3단" },
    { r: "마무리", do: "정리", n: null },
  ],
};

let s = C.initState();
for (let i = 0; i < 6; i++) s = C.inc(s);
assert.equal(s.count, 6);
assert.equal(C.completeWarning(s, pat), null);
s = C.completeRow(s, pat);
assert.deepEqual([s.row, s.count, s.totalRows], [1, 0, 1]);

s = C.dec(s);
assert.equal(s.count, 0, "0에서 -1은 무시");

for (let i = 0; i < 11; i++) s = C.inc(s);
assert.match(C.completeWarning(s, pat), /목표 12코인데 지금 11코야/);
s = C.inc(s); s = C.inc(s);
assert.match(C.completeWarning(s, pat), /1코 많아/);
s = C.completeRow(s, pat);
assert.equal(s.row, 2);

s = C.completeRow(C.inc(s), pat);
s = C.completeRow(s, pat);
assert.deepEqual([s.row, s.stepRows, s.totalRows], [2, 2, 4], "반복 줄은 머무름");
s = C.nextRow(s, pat);
assert.deepEqual([s.row, s.stepRows], [3, 0]);
assert.equal(C.target(s, pat), null, "조립 단계는 목표 없음");
s = C.completeRow(s, pat);
assert.equal(s.done, true);
assert.equal(s.totalRows, 4, "조립 단계는 단 수에 안 셈");
assert.equal(C.inc(s).count, 0, "완성 후엔 안 셈");
s = C.prevRow(s);
assert.deepEqual([s.row, s.done], [2, false]);

// 자유 카운터
let f = C.completeRow(C.inc(C.initState()), null);
assert.deepEqual([f.row, f.count, f.totalRows, f.done], [0, 0, 1, false]);

// 되돌리기
let h = [];
for (let i = 0; i < 25; i++) h = C.pushHistory(h, { count: i }, 20);
assert.equal(h.length, 20);
const p = C.popHistory(h);
assert.equal(p.state.count, 24);
assert.equal(p.hist.length, 19);

// 이상한 값 정리
assert.deepEqual(C.normalize({ row: -3, count: "x" }), C.initState());

// 검산
assert.deepEqual(validate(pat), []);
const oval = { title: "o", rows: [34, 40, 46, 53, 58].map((n, i) => ({ r: `${i + 1}단`, do: "x", n, calc: i > 0 })) };
assert.deepEqual(deltas(oval), [null, 6, 6, 7, 5]);
assert.ok(validate(oval).some((m) => m.includes("4단")), "+6 규칙 어긋남 감지");

console.log("all tests passed");

// 기호 도안
const Ch = await import("../js/chart.js");
assert.equal(Ch.parseSeq("sc*3,[sc,inc]x2,hdc@b").length, 8);
assert.equal(Ch.outCount(Ch.parseSeq("[sc,inc]x6")), 18);
assert.equal(Ch.takeCount(Ch.parseSeq("sc*2,dec3")), 5);
assert.throws(() => Ch.parseSeq("zz*2"), /모르는 기호/);
const ring = { title: "원", rows: [{ r: "1단", do: "x", n: 6 }, { r: "2단", do: "x", n: 12 }, { r: "3단", do: "x", n: 19 }],
  chart: { type: "round", center: "mr", rounds: [{ row: 0, seq: "sc*6" }, { row: 1, seq: "inc*6" }, { row: 2, seq: "[sc,inc]x6" }] } };
const probs = Ch.checkChart(ring);
assert.ok(probs.some((m) => m.includes("3단") && m.includes("18코")), "도안 코수와 기호 코수 불일치 감지");
assert.equal(Ch.tokensDone(Ch.parseSeq("[sc,inc]x6"), 4), 3);
assert.equal(Ch.activeRound(ring.chart, { row: 1, stepRows: 0 }), 1);
assert.match(Ch.renderChart(ring, { row: 1, count: 3 }), /class="st next now"/);
console.log("chart tests passed");

// 자동 고치기
const K = await import("../js/check.js");
const chainFirst = { title: "t", rows: [{ r: "기초", do: "사슬", n: 21 }, { r: "바닥 1단", do: "x", n: 34, calc: true }, { r: "2단", do: "x", n: 40, calc: true }, { r: "3단", do: "x", n: 46, calc: true }] };
assert.deepEqual(K.validate(chainFirst), [], "사슬→1단은 비교 안 함");
const typo = { title: "t", rows: [6, 12, 18, 25, 30, 36].map((n, i) => ({ r: `${i + 1}단`, do: "x", n, calc: i > 0 })).concat([{ r: "7~9단", do: "유지", n: 36 }]) };
assert.ok(K.validate(typo).some((m) => m.startsWith("4단")));
const fx = K.autoFix(typo);
assert.equal(fx.pattern.rows[3].n, 24);
assert.equal(fx.pattern.rows[6].loop, "3단");
assert.deepEqual(K.validate(fx.pattern), []);
const chartFix = { title: "t", rows: [{ r: "1단", do: "x", n: 6 }, { r: "2단", do: "x", n: 13 }],
  chart: { type: "round", center: "mr", rounds: [{ row: 0, seq: "sc*6" }, { row: 1, seq: "inc*6" }] } };
const cf = K.autoFix(chartFix);
assert.equal(cf.pattern.rows[1].n, 12);
const san = K.sanitizePattern(chartFix);
assert.ok(san.chart, "자동 수정 후 기호 도안 유지");
assert.ok(san.unsure[0].startsWith("자동으로 고침"));
console.log("autofix tests passed");

// 용어 풀어 쓰기
const Tm = await import("../js/terms.js");
assert.equal(Tm.expand("빼3, 짧5"), "빼뜨기 3코, 짧은뜨기 5코");
assert.equal(Tm.expand("짧 3단"), "짧은뜨기 3단");
assert.equal(Tm.expand("[짧1, 늘] × 6"), "(짧은뜨기 1코 → 늘려뜨기)를 6번 반복");
assert.equal(Tm.expand("짧은뜨기 17코"), "짧은뜨기 17코", "이미 풀어 쓴 말은 그대로");
assert.ok(!Tm.linkify("<img src=x>").includes("<img"), "HTML 이스케이프");
assert.ok(!Tm.linkify("단단하게 3단").includes("term"), "'단'은 버튼 안 만듦");
console.log("terms tests passed");

// ---- 영상 시각 ----
{
  const { fmtTime, parseTime } = await import("../js/video.js");
  const { sanitizePattern } = await import("../js/check.js");
  const { buildTimesPrompt } = await import("../js/prompt.js");
  const eq = (a, b, m) => { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(m + ": " + JSON.stringify(a) + " != " + JSON.stringify(b)); };
  eq(fmtTime(185), "3:05", "fmt"); eq(fmtTime(3723), "1:02:03", "fmt h");
  eq(parseTime("3:05"), 185, "parse"); eq(parseTime("1:02:03"), 3723, "parse h"); eq(parseTime("90"), 90, "parse s"); eq(parseTime("3분"), null, "parse bad");
  const p = sanitizePattern({ rows: [{ r: "1단", do: "a", n: 6, t: 95.4 }, { r: "2단", do: "b", n: 12, t: -3 }, { r: "3단", do: "c", n: 18, t: null }] });
  eq(p.rows.map((r) => r.t), [95, undefined, undefined], "sanitize t");
  if (!buildTimesPrompt(p.rows, 480, 960).includes("0. 1단")) throw new Error("times prompt");
  console.log("time tests passed");
}
