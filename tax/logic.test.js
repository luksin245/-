// 실행: node --test tax/logic.test.js
const test = require('node:test'), A = require('node:assert/strict'), T = require('./logic.js');
const all = (c = {}) => T.events('2027-01-01', '2027-12-31', c);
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
test('부가세 공제 선택', () => {
  const j = o => T.judge({ cat: 'supply', ev: 'corp', amt: 110000, memo: 'x', ...o }, {});
  A.deepEqual([j({ claim: false }).vat, j({ claim: false }).deduct, j({ claim: false }).skip], [0, 100000, 10000]); // 포기한 부가세는 비용도 아니다
  A.deepEqual([j({ taxed: false }).vat, j({ taxed: false }).deduct], [0, 110000]);
  A.equal(j({ vatAmt: 9000 }).vat, 9000);
  A.deepEqual([j({ amt: -110000 }).vat, j({ amt: -110000 }).deduct], [-10000, -100000]);
  A.equal(T.judge({ cat: 'ent', ev: 'pcard', amt: -50000 }, {}).deduct, 0); // 원거래가 불인정이면 취소도 0
  A.equal(j({ cat: 'todo' }).deduct, 0); A.equal(j({ cat: 'todo' }).vat, 0);
  A.match(T.vatWhy({ cat: 'car', ev: 'corp' }, {}), /승용차/); A.equal(T.vatWhy({ cat: 'meal', ev: 'corp' }, {}), '');
});
const E = (date, amt, o) => ({ date, amt, cat: 'supply', ev: 'corp', book: 'corp', ...o }), I = (date, amt, kind = 'inv') => ({ date, amt, kind });
test('부가세 납부·환급', () => {
  let r = T.vatReport('vat-2027-1f', [E('2027-05-01', 1100000)], [I('2027-04-01', 5500000), I('2027-03-31', 99e6)], {});
  A.deepEqual([r.out, r.inn, r.result, r.state], [500000, 100000, 400000, 'pay']);
  r = T.vatReport('vat-2027-1p', [E('2027-02-01', 1100000)], [I('2027-02-01', 110000)], {});
  A.deepEqual([r.result, r.state], [-90000, 'carry']);                                   // 예정신고 때는 돌려주지 않는다
  r = T.vatReport('vat-2027-1f', [E('2027-02-01', 1100000)], [I('2027-02-01', 110000), I('2027-04-01', 330000)], {});
  A.deepEqual([r.carry, r.result, r.state, r.due, r.by], [90000, -60000, 'refund', '2027-07-26', '2027-08-25']);
  r = T.vatReport('vat-2027-1p', [E('2027-02-01', 1100000)], [I('2027-02-01', 1e6, 'zero')], {});
  A.deepEqual([r.state, r.early, r.by], ['refund', true, '2027-05-11']);
  r = T.vatReport('vat-2027-1f', [], [I('2027-01-05', 1100000)], { vatSmall: true }, 30000);
  A.deepEqual([r.result, r.from], [70000, '2027-01-01']);
  r = T.vatReport('vat-2027-1f', [], [I('2027-04-05', 1e6, 'exempt'), I('2027-04-05', 1e6, 'out')], {});
  A.deepEqual([r.out, r.sales, r.nIn], [0, 1e6, 1]);
  A.equal(T.vatId('2027-12-31'), 'vat-2027-2f'); A.equal(T.vatId('2027-09-30'), 'vat-2027-2p'); A.equal(T.vatId('2027-03-01', true), 'vat-2027-1f');
});
test('법인세율', () => {
  A.deepEqual(T.corpTax(3e8, false, '2027-01-01'), { nat: 4e7, loc: 4e6, cut: 0 });
  A.equal(T.corpTax(3e8, true, '2027-01-01').nat, 6e7); A.equal(T.corpTax(3e8, false, '2025-01-01').nat, 37e6);
  A.equal(T.corpTax(3e11, false, '2027-01-01').nat, 655.8e8); A.equal(T.corpTax(-1).nat, 0);
});
test('청년창업 감면', () => {
  A.deepEqual(T.corpTax(2612018, false, '2026-01-01', 50), { nat: 182841, loc: 26120, cut: 78361 });
  A.deepEqual(T.corpTax(1e9, false, '2026-01-01', 50), { nat: 9e7, loc: 18e6, cut: 9e7 });
  A.deepEqual(T.corpTax(1e7, false, '2026-01-01', 100), { nat: 0, loc: 1e5, cut: 1e6 });
});
test('값 읽기', () => {
  A.deepEqual(['1,200원', '-3,000', '(500)', '△70', '', 'abc'].map(T.toNum), [1200, -3000, -500, -70, null, null]);
  A.deepEqual(['2027.01.03 12:30', '27/1/3', '20270103', '2027년 1월 3일', 46390, '12.30', '01/02', '2027-13-01'].map(x => T.toDate(x, '2027-01-05')), ['2027-01-03', '2027-01-03', '2027-01-03', '2027-01-03', '2027-01-03', '2026-12-30', '2027-01-02', null]);
});
test('카드내역 읽기', () => {
  const s = [['법인카드 이용내역'], ['조회기간', '2027.01.01~2027.01.31'], ['승인일자', '승인번호', '가맹점명', '승인금액', '부가세', '상태', '업종'],
    ['2027.01.03', '111', '스타벅스 강남점', '11,000', '1,000', '정상', '커피전문점'], ['2027.01.03', '112', '카카오T 택시', '15,000', '0', '정상', ''],
    ['2027.01.04', '113', '알파문구', '22,000', '2,000', '정상', ''], ['2027.01.05', '113', '알파문구', '-22,000', '-2,000', '취소', ''],
    ['2027.01.06', '115', '모르는가게', '33,000', '3,000', '정상', ''], ['2027.01.07', '116', '다이소', '-5,500', '-500', '취소', ''],
    ['', '', '합계', '54,500', '', '', '']];
  const r = T.readSheets([[['표지']], s], 'corp', '2027-01-31', {});
  A.deepEqual(r.rows.map(x => [x.doc.shop, x.doc.cat, x.doc.amt]), [['다이소', 'supply', -5500], ['모르는가게', 'todo', 33000], ['스타벅스 강남점', 'meal', 11000], ['카카오T 택시', 'trip', 15000]]);
  A.deepEqual([r.cut, r.bad], [2, 0]);
  const have = Object.fromEntries(r.rows.map(x => [x.id, x.doc])), again = T.readSheets([s], 'corp', '2027-01-31', have);
  A.ok(again.rows.every(x => x.dup === 2 && !x.on));
  have[r.rows[1].id] = { ...r.rows[1].doc, cat: 'fee' };                                   // 고른 항목을 기억한다
  A.equal(T.readSheets([[['이용일', '이용하신곳', '이용금액'], ['2027-01-09', '모르는가게', 1000]]], 'corp', '2027-01-31', have).rows[0].doc.cat, 'fee');
  A.equal(T.readSheets([[['a', 'b']]], 'corp', '2027-01-31', {}).found, false);
});
test('같은 가게 같은 금액 두 건, 상태만 취소인 줄', () => {
  const h = ['이용일자', '가맹점명', '이용금액', '취소여부'], g = b => T.readSheets([[h, ...b]], 'corp', '2027-01-31', {});
  let r = g([['2027-01-02', 'A식당', 9000, ''], ['2027-01-02', 'A식당', 9000, '']]); A.equal(new Set(r.rows.map(x => x.id)).size, 2);
  r = g([['2027-01-02', 'A식당', 9000, ''], ['2027-01-02', 'A식당', 9000, '취소']]); A.equal(r.rows.length, 1); A.equal(r.rows[0].on, false);
  r = T.readSheets([[['이용일자', '가맹점명', '이용금액', '국내외구분'], ['2027-01-02', 'OPENAI', 30000, '해외']]], 'corp', '2027-01-31', {}); A.equal(r.rows[0].doc.taxed, false);
});
test('홈택스 세금계산서 읽기', () => {
  const h = ['작성일자', '승인번호', '발급일자', '공급자사업자등록번호', '상호', '대표자명', '공급받는자사업자등록번호', '상호', '합계금액', '공급가액', '세액', '전자세금계산서분류', '전자세금계산서종류', '품목명'];
  const s = [['매출'], h, ['2027-01-31', 'x', '2027-02-05', '1', '우리회사', '', '2', '고객사', 1100000, 1000000, 100000, '세금계산서', '일반', '용역'], ['2027-01-31', 'y', '2027-02-05', '1', '우리회사', '', '3', '해외', 500000, 500000, 0, '세금계산서', '영세율', '수출']];
  const r = T.readSheets([s], 'sinv', '2027-02-10', {}); A.deepEqual(r.rows.map(x => [x.doc.date, x.doc.shop, x.doc.kind, T.incVat(x.doc)]), [['2027-01-31', '고객사', 'inv', 100000], ['2027-01-31', '해외', 'zero', 0]]);
  const p = T.readSheets([s], 'inv', '2027-02-10', {}); A.equal(p.rows[0].doc.shop, '우리회사'); A.equal(T.judge(p.rows[0].doc, {}).vat, 0); // 항목 미정이면 아직 공제하지 않는다
});
test('직접 정리한 엑셀: 수입·비용 시트', () => {
  const inn = [['날짜', '거래처', '금액', '종류', '부가세', '메모'], [46390, '고객사', 1100000, '세금계산서 매출', '', ''], ['2027-01-04', '해외', 500000, '영세율 매출 (수출 등)', 0, ''], ['2027-01-05', '은행', 3000, '매출이 아닌 수입 (이자·보조금 등)', '', '']];
  const out = [['날짜', '거래처', '금액', '항목', '증빙', '부가세 공제', '부가세', '메모'], ['2027-01-03', '건물주', 550000, '임차료·관리비', '세금계산서', '', '', '1월'], ['2027-01-04', '문구점', 11000, '사무용품·소모품', '법인카드 / 사업용카드', 'X', '', ''], ['2027-01-05', '김밥천국', 9000, '', '', '', '', ''], ['2027-01-06', '김대리', 3000000, '급여·상여', '', '', '', ''], ['', '합계', 3570000, '', '', '', '', '']];
  const r = T.readMine([[['쓰는 법'], ['날짜 금액']], inn, out], ['안내', '수입', '비용'], '2027-01-31', {}, {}), by = n => r.rows.find(x => x.doc.shop === n);
  A.deepEqual([r.rows.length, r.bad, r.rows.filter(x => x.income).length], [7, 0, 3]);
  A.deepEqual(['고객사', '해외', '은행'].map(n => [by(n).doc.kind, T.incVat(by(n).doc)]), [['inv', 100000], ['zero', 0], ['out', 0]]);
  A.deepEqual([by('건물주').doc.cat, by('건물주').doc.ev, T.judge(by('건물주').doc, {}).vat], ['rent', 'inv', 50000]);
  A.equal(by('문구점').doc.claim, false); A.equal(by('김밥천국').doc.cat, 'meal'); A.equal(by('김밥천국').noEv, true); A.equal(by('김대리').noEv, false);
  const sv = i => Object.fromEntries(r.rows.filter(x => x.income === i).map(x => [x.id, x.doc]));
  A.ok(T.readMine([inn, out], ['수입', '비용'], '2027-01-31', sv(false), sv(true)).rows.every(x => !x.on));
});
test('직접 정리한 엑셀: 쓰던 가계부 모양', () => {
  let r = T.readMine([[['일자', '적요', '수입', '지출', '비고'], ['2027.1.3', '용역비', '1,100,000', '', ''], ['2027.1.4', '택시', '', '12,000', '']]], ['Sheet1'], '2027-01-31', {}, {});
  A.deepEqual(r.rows.map(x => [x.income, x.doc.amt, x.doc.kind || x.doc.cat]), [[true, 1100000, 'etc'], [false, 12000, 'trip']]);
  r = T.readMine([[['날짜', '구분', '내용', '금액', '계정과목', '결제수단'], ['2027-01-03', '매출', 'A', 110000, '', '카드'], ['2027-01-04', '비용', 'B', 22000, '접대비', '개인카드'], ['2027-01-05', '', 'C', 5, '', '']]], ['장부'], '2027-01-31', {}, {});
  A.deepEqual(r.rows.map(x => [x.income, x.doc.kind || x.doc.cat, x.doc.ev]), [[true, 'card', undefined], [false, 'ent', 'pcard']]); A.deepEqual(r.lost, [['장부', 1]]);
});
test('모든 항목·증빙·종류 이름이 자기 자신으로 읽힌다', () => {
  const g = (h, v, n) => T.readMine([[['날짜', '거래처', '금액', h], ['2027-01-03', 'z', 1000, v]]], [n], '2027-01-31', {}, {}).rows[0].doc;
  for (const [k, t] of T.CATS) A.equal(g('항목', t, '비용').cat, k); for (const [k, t] of T.EVS) A.equal(g('증빙', t, '비용').ev, k); for (const [k, t] of T.INCS) A.equal(g('종류', t, '수입').kind, k);
});
