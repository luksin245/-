// 실행: node --test tax/logic.test.js
const test = require('node:test'), A = require('node:assert/strict'), T = require('./logic.js');
const all = (c = {}, me = {}) => T.events('2027-01-01', '2027-12-31', c, me);
const due = (l, id) => l.find(e => e.id === id)?.due;

test('기한이 주말·공휴일이면 다음 평일', () => {
  A.equal(T.shift('2027-10-10'), '2027-10-12'); // 일요일 → 한글날 대체공휴일 → 화
  A.equal(T.shift('2027-02-28'), '2027-03-02');
  A.equal(T.shift('2027-01-10'), '2027-01-11');
  A.equal(T.shift('2027-03-31', ['2027-03-31']), '2027-04-01');
});
test('12월 결산 법인 2027년', () => {
  const l = all();
  A.equal(due(l, 'cit-2026'), '2027-03-31');
  A.equal(due(l, 'lit-2026'), '2027-04-30');
  A.equal(due(l, 'cim-2026'), '2027-08-31');
  A.equal(due(l, 'citp-2026'), '2027-05-31');
  A.equal(due(l, 'vat-2026-2f'), '2027-01-25');
  A.equal(due(l, 'vat-2027-1p'), '2027-04-26');
  A.equal(due(l, 'vat-2027-1f'), '2027-07-26');
  A.equal(due(l, 'ps3-2026'), '2027-03-10');
  A.equal(new Set(l.map(e => e.id)).size, l.length);
});
test('3월 결산·성실신고·외국법인', () => {
  A.equal(due(all({ fye: 3 }), 'cit-2027'), '2027-06-30');
  A.equal(due(all({ fye: 3 }), 'cim-2027'), '2027-11-30');
  A.equal(due(all({ type: 'hq', faithful: true }), 'cit-2026'), '2027-04-30');
  A.equal(due(all({ type: 'hq', faithful: true }), 'lit-2026'), '2027-05-31');
  A.equal(due(all({ type: 'foreign' }), 'citx-2026'), '2027-03-02');
});
test('간이지급명세서: 근로소득은 2027년 지급분부터 매월', () => {
  const l = all({ free: false }).filter(e => e.id.startsWith('slip'));
  A.equal(l.length, 12); A.match(l[0].sub, /7~12월분/); A.match(l[1].sub, /2027년 1월/);
  A.equal(all({ half: true }).filter(e => e.id.startsWith('wht')).length, 2);
});
test('종합소득세 대상과 기한', () => {
  A.equal(T.needIncome({ salary: true }).need, false);
  A.equal(due(all(), 'pit-2026'), undefined);
  A.equal(due(all({}, { abroad: true }), 'pit-2026'), '2027-05-31');
  A.equal(due(all({}, { biz: true, faithful: true }), 'pit-2026'), '2027-06-30');
});
test('비용 판정', () => {
  const j = o => T.judge({ book: 'corp', memo: 'x', ...o }, {});
  A.equal(j({ cat: 'ent', ev: 'pcard', amt: 30001 }).deduct, 0);
  A.equal(j({ cat: 'ent', ev: 'simple', amt: 30000 }).deduct, 30000);
  A.equal(j({ cat: 'ent', ev: 'corp', amt: 110000 }).vat, 0);
  A.equal(j({ cat: 'gift', ev: 'wire', amt: 200000 }).deduct, 200000);
  A.equal(j({ cat: 'gift', ev: 'wire', amt: 200001 }).deduct, 0);
  A.deepEqual([j({ cat: 'supply', ev: 'corp', amt: 110000 }).vat, j({ cat: 'supply', ev: 'corp', amt: 110000 }).deduct], [10000, 100000]);
  A.equal(j({ cat: 'supply', ev: 'simple', amt: 50000 }).pen, 1000);
  A.equal(j({ cat: 'supply', ev: 'simple', amt: 30000 }).pen, 0);
  A.equal(j({ cat: 'fine', ev: 'corp', amt: 1 }).deduct, 0);
  A.equal(j({ cat: 'trip', ev: 'corp', amt: 55000 }).vat, 0);
});
test('접대비 한도·승용차', () => {
  A.equal(T.entLimit(1e9, true), 39e6);
  A.equal(T.entLimit(200e8, false), 12e6 + 5e7);
  A.equal(T.car({ total: 12e6, dep: 9e6, ins: true }).ok, 11e6);                 // 기존 차량 800만
  A.equal(T.car({ total: 12e6, dep: 9e6, ins: true, after: true }).ok, 10e6);    // 2027년 취득 700만
  A.equal(T.car({ total: 12e6, dep: 9e6, ins: true, after: true, ev: true }).ok, 12e6);
  A.equal(T.car({ total: 12e6, dep: 9e6 }).ok, 0);
  A.equal(T.car({ total: 30e6, dep: 10e6, ins: true }).ok, 15e6);
});
test('사업연도·캘린더 파일', () => {
  A.deepEqual(T.fiscal('2027-04-01', 3), ['2027-04-01', '2028-03-31']);
  A.deepEqual(T.fiscal('2027-04-01', 12), ['2027-01-01', '2027-12-31']);
  const s = T.ics(all(), '20270101T000000Z');
  A.ok(s.split('\r\n').every(l => Buffer.byteLength(l) <= 75));
  A.equal(s.match(/BEGIN:VEVENT/g).length, all().length);
});
