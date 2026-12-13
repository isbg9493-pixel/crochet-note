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
