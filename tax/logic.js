/* 세금 일정·비용 판정 계산. 화면 없이 동작하므로 node로 테스트할 수 있다 (logic.test.js). */
(function (root) {
  const pad = n => String(n).padStart(2, '0');
  const ymd = (y, m, d) => { const t = new Date(Date.UTC(y, m - 1, d)); return `${t.getUTCFullYear()}-${pad(t.getUTCMonth() + 1)}-${pad(t.getUTCDate())}`; };
  const parts = s => s.split('-').map(Number);
  const eom = (y, m) => ymd(y, m + 1, 0);           // m은 12를 넘어도 된다
  const add = (s, n) => { const [y, m, d] = parts(s); return ymd(y, m, d + n); };
  const dow = s => { const [y, m, d] = parts(s); return new Date(Date.UTC(y, m - 1, d)).getUTCDay(); };
  const diff = (a, b) => { const f = s => { const [y, m, d] = parts(s); return Date.UTC(y, m - 1, d); }; return Math.round((f(b) - f(a)) / 864e5); };

  // 공휴일·대체공휴일·노동절. 2028년은 월력요항 발표 전 예상치.
  const HOL = new Set(`2026-01-01 2026-02-16 2026-02-17 2026-02-18 2026-03-01 2026-03-02 2026-05-01 2026-05-05 2026-05-24 2026-05-25 2026-06-03 2026-06-06 2026-07-17 2026-08-15 2026-08-17 2026-09-24 2026-09-25 2026-09-26 2026-10-03 2026-10-05 2026-10-09 2026-12-25
2027-01-01 2027-02-06 2027-02-07 2027-02-08 2027-02-09 2027-03-01 2027-05-01 2027-05-03 2027-05-05 2027-05-13 2027-06-06 2027-07-17 2027-07-19 2027-08-15 2027-08-16 2027-09-14 2027-09-15 2027-09-16 2027-10-03 2027-10-04 2027-10-09 2027-10-11 2027-12-25 2027-12-27
2028-01-01 2028-01-26 2028-01-27 2028-01-28 2028-03-01 2028-04-12 2028-05-01 2028-05-02 2028-05-05 2028-06-06 2028-07-17 2028-08-15 2028-10-02 2028-10-03 2028-10-04 2028-10-05 2028-10-09 2028-12-25`.split(/\s+/));
  const LAST_HOL = 2027; // 공식 발표가 확인된 마지막 해

  const shift = (s, extra = []) => { while (dow(s) % 6 === 0 || HOL.has(s) || extra.includes(s)) s = add(s, 1); return s; };

  const DEF = {
    type: 'branch', fye: 12, sme: true, audit: false, faithful: false, vat: true, vatMode: 'each', vatSmall: false,
    emp: true, half: false, free: true, daily: false, other: false, payroll: false, inv: false,
    revenue: 0, rental: false, cut: 0, cutTo: 2027, extra: ''
  };

  const L = (law, art) => ({ t: `${law} ${art}`, u: `https://www.law.go.kr/법령/${law.replace(/ /g, '%20')}/${art.split(' ')[0]}` });

  const bookName = c => c.type === 'branch' ? '본점' : '법인';

  // 법정기한이 from~to 안에 드는 일정을 만든다. id는 귀속기간 기준이라 설정을 바꿔도 유지된다.
  function events(from, to, cfg) {
    const c = { ...DEF, ...cfg }, out = [];
    const extra = (c.extra || '').match(/\d{4}-\d{2}-\d{2}/g) || [];
    const ev = (id, nominal, o) => {
      const due = o.fixed ? nominal : shift(nominal, extra);
      if (due < from || due > to) return;
      out.push({ id, nominal, due, site: '홈택스', guess: +due.slice(0, 4) > LAST_HOL, checks: [], ...o });
    };
    const y0 = +from.slice(0, 4) - 1, y1 = +to.slice(0, 4);
    const isBr = c.type === 'branch', isFo = c.type === 'foreign';
    for (let y = y0; y <= y1; y++) {
      // 법인세: y년 fye월에 끝나는 사업연도
      const end = eom(y, c.fye), fy = `${y}년 ${c.fye}월 결산`, ext = c.faithful && !isFo ? 1 : 0;
      const role = isBr ? '법인세는 본점이 법인 전체를 합쳐 신고합니다. 지사는 결산 자료를 늦지 않게 넘기는 것이 할 일입니다.' : isFo ? '국내 지점에 귀속되는 소득을 신고합니다. 본점 결산이 늦으면 연장을 미리 신청하세요.' : '적자여도 신고해야 합니다. 재무제표나 세무조정계산서를 빼면 무신고로 봅니다.';
      ev(`cit-${y}`, eom(y, c.fye + 3 + ext), {
        t: '법인세 신고·납부', sub: fy, key: 1, note: role, law: L('법인세법', '제60조'),
        checks: ['통장·카드·세금계산서 내역과 장부 대조', '기업업무추진비 한도와 증빙 확인', '업무용승용차 보험·운행기록부·관련비용 명세서', '가지급금·대표자 차입금 정리', '재무상태표·손익계산서 확정', ...(isBr ? ['지사 결산 자료를 본점에 전달'] : ['세무조정계산서 작성', '주주가 바뀌었다면 주식등변동상황명세서'].slice(0, isFo ? 1 : 2)), ...(isFo ? ['본점 경비 배분 근거 자료', '조세조약에 따른 지점세 해당 여부'] : [])]
      });
      if (isFo) ev(`citx-${y}`, add(end, 60), { t: '법인세 신고기한 연장 신청', sub: fy, note: '본점 결산이 확정되지 않는 등 제때 신고하기 어려울 때만 신청합니다. 사업연도 종료일부터 60일 이내이고, 연장 기간의 이자가 붙습니다.', law: L('법인세법 시행령', '제136조'), checks: ['본점 결산 일정 확인', '사유서 제출'], opt: 1 });
      ev(`citp-${y}`, eom(y, c.fye + 3 + ext + (c.sme ? 2 : 1)), { t: '법인세 분납', sub: fy, note: `납부할 세액이 1천만원을 넘어 나눠 낸 경우만 해당합니다. ${c.sme ? '중소기업은 2개월' : '일반기업은 1개월'} 이내입니다.`, law: L('법인세법', '제64조'), opt: 1 });
      ev(`lit-${y}`, eom(y, c.fye + 4 + ext), {
        t: '법인지방소득세 신고·납부', sub: fy, site: '위택스', key: 1, note: '사업장이 있는 시·군·구마다 나눠서 신고합니다. 한 곳에만 내면 나머지 지역은 무신고가 됩니다.', law: L('지방세법', '제103조의23'),
        checks: ['사업장별 종업원 수와 건물 연면적 집계', '안분명세서 작성', `${bookName(c)}과 지사 관할 지자체 모두 신고했는지 확인`]
      });
      ev(`cim-${y}`, eom(y, c.fye + 8), {
        t: '법인세 중간예납', sub: `${ymd(y, c.fye + 1, 1).slice(0, 7).replace('-', '년 ').replace(/ 0/, ' ')}월부터 6개월분`, key: 1, note: (isBr ? '본점이 납부합니다. ' : '') + '직전 사업연도 세액 기준과 상반기 가결산 중 고릅니다. 직전연도 기준 금액이 50만원 미만인 중소기업은 내지 않습니다. 신설 첫 사업연도도 제외됩니다.', law: L('법인세법', '제63조'),
        checks: ['직전연도 방식과 가결산 방식 금액 비교', '1천만원 초과 시 분납 여부 결정']
      });
      // 부가가치세
      if (c.vat) {
        const how = c.vatMode === 'each' ? '사업장마다 따로 신고·납부합니다. 지사 몫을 빠뜨리지 마세요.' : c.vatMode === 'total' ? '주사업장 총괄납부: 납부는 주된 사업장에서 하지만 신고는 사업장마다 합니다.' : '사업자단위과세: 본점이 전체를 한 번에 신고·납부합니다.';
        const vc = ['매출 세금계산서·카드·현금 매출 합계 확인', '매입 세금계산서 누락 확인', '사업용 카드 공제·불공제 구분', '접대비·승용차 매입세액 제외'];
        const V = (id, d, t, sub, prov) => ev(id, d, prov && c.vatSmall
          ? { t: '부가세 예정고지 납부', sub, key: 1, note: '직전 과세기간 공급가액이 1억5천만원 미만이면 신고 대신 고지서 금액(직전 납부세액의 절반)을 냅니다. 50만원 미만이면 고지되지 않습니다.', law: L('부가가치세법', '제48조'), checks: ['고지서 금액 확인 후 납부'] }
          : { t, sub, key: 1, note: how, law: L('부가가치세법', prov ? '제48조' : '제49조'), checks: vc });
        V(`vat-${y}-1p`, ymd(y, 4, 25), '부가세 예정신고·납부', `${y}년 1~3월분`, 1);
        V(`vat-${y}-1f`, ymd(y, 7, 25), '부가세 확정신고·납부', `${y}년 1기(${c.vatSmall ? '1' : '4'}~6월분)`);
        V(`vat-${y}-2p`, ymd(y, 10, 25), '부가세 예정신고·납부', `${y}년 7~9월분`, 1);
        V(`vat-${y}-2f`, ymd(y + 1, 1, 25), '부가세 확정신고·납부', `${y}년 2기(${c.vatSmall ? '7' : '10'}~12월분)`);
      }
      // 매월
      for (let m = 1; m <= 12; m++) {
        const nx = ymd(y, m + 1, 10), end2 = eom(y, m + 1), mm = `${y}년 ${m}월`;
        if (c.emp || c.free || c.daily || c.other) {
          if (!c.half) ev(`wht-${y}-${pad(m)}`, nx, { t: '원천세·지방소득세 납부', sub: `${mm} 지급분`, note: '급여·사업소득에서 뗀 소득세는 홈택스, 그 10%인 지방소득세는 위택스로 냅니다.', site: '홈택스·위택스', law: L('소득세법', '제128조'), checks: ['급여대장과 원천징수 금액 대조', '원천징수이행상황신고서 제출', '지방소득세 납부'] });
          else if (m % 6 === 0) ev(`wht-${y}-h${m / 6}`, nx, { t: '원천세·지방소득세 반기 납부', sub: `${y}년 ${m === 6 ? '1~6' : '7~12'}월 지급분`, note: '반기별 납부 승인을 받은 경우입니다.', site: '홈택스·위택스', law: L('소득세법', '제128조'), checks: ['6개월 급여·사업소득 합계 대조', '원천징수이행상황신고서 제출', '지방소득세 납부'] });
        }
        const slips = [];
        if (c.emp) { if (y >= 2027) slips.push('근로소득'); else if (m % 6 === 0) slips.push(`근로소득(${m === 6 ? '1~6' : '7~12'}월분)`); }
        if (c.free) slips.push('사업소득(3.3%)');
        if (c.daily) slips.push('일용근로');
        if (slips.length) ev(`slip-${y}-${pad(m)}`, end2, { t: '간이지급명세서 제출', sub: `${mm} 지급분 · ${slips.join(', ')}`, note: (c.emp && y >= 2027 ? '근로소득도 2027년 지급분부터 매월 제출합니다. ' + (y === 2027 || (y === 2028 && c.half) ? '이 기간 지급분은 종전 반기 기한까지 내면 미제출 가산세를 물리지 않습니다. ' : '') : '') + '늦으면 지급액의 0.25%(1개월 안에 내면 0.125%)가 가산세입니다.', law: L('소득세법', '제164조의3'), checks: slips.map(s => s + ' 제출') });
        if (c.payroll) ev(`lpt-${y}-${pad(m)}`, nx, { t: '주민세 종업원분 신고·납부', sub: `${mm} 급여분`, site: '위택스', note: '최근 1년 월평균 급여총액이 사업소 기준 1억8천만원을 넘을 때만 해당합니다.', law: L('지방세법', '제84조의6'), checks: ['사업소별 급여총액 확인'] });
        if (c.inv && c.vat) ev(`inv-${y}-${pad(m)}`, nx, { t: '월합계 전자세금계산서 발급', sub: `${mm} 거래분`, note: '한 달 거래를 모아 발급할 수 있는 마지막 날입니다.', law: L('부가가치세법', '제34조'), checks: ['거래처별 합계 확인 후 발급'] });
      }
      // 연 1회 (y = 귀속연도)
      if (c.emp) ev(`yea-${y}`, eom(y + 1, 2), { fixed: 1, t: '연말정산', sub: `${y}년 귀속`, note: '2월분 급여를 줄 때 정산합니다. 2월 급여일이 실제 마감입니다. 대표 본인 급여도 함께 정산합니다.', law: L('소득세법', '제137조'), checks: ['직원 공제자료 받기', '중도 입사자 전 직장 원천징수영수증', '대표 본인 공제자료 제출'] });
      if (c.other) ev(`ps2-${y}`, eom(y + 1, 2), { t: '지급명세서 제출 (이자·배당·기타소득)', sub: `${y}년 지급분`, law: L('소득세법', '제164조'), checks: ['지급 내역 대조'], note: '늦으면 지급액의 1%(3개월 안에 내면 0.5%)가 가산세입니다.' });
      if (c.emp || c.free) ev(`ps3-${y}`, ymd(y + 1, 3, 10), { t: '지급명세서 제출 (근로·퇴직·사업소득)', sub: `${y}년 지급분`, key: 1, law: L('소득세법', '제164조'), checks: ['근로소득 지급명세서', '퇴직자 지급명세서', '사업소득은 매월 간이지급명세서를 냈다면 생략 가능'], note: '늦으면 지급액의 1%(3개월 안에 내면 0.5%)가 가산세입니다.' });
      ev(`rt-${y}`, ymd(y, 8, 31), { t: '주민세 사업소분 신고·납부', sub: `${y}년분`, site: '위택스', note: '7월 1일 현재 사업소마다 냅니다. 지사 관할 지자체를 확인하세요. 납부서를 받아 기한 안에 내면 신고한 것으로 봅니다.', law: L('지방세법', '제83조'), checks: ['지사 사업소 연면적 확인'] });
    }
    return out.sort((a, b) => a.due < b.due ? -1 : a.due > b.due ? 1 : a.id < b.id ? -1 : 1);
  }

  /* ── 비용 ── */
  const CATS = [
    ['meal', '직원 식대·복리후생'], ['ent', '접대비 (기업업무추진비)'], ['gift', '거래처 경조금'], ['supply', '사무용품·소모품'], ['asset', '비품·장비·가구'],
    ['rent', '임차료·관리비'], ['fee', '수수료·외주비'], ['ad', '광고선전비'], ['trip', '항공·철도·택시·버스'], ['hotel', '출장 숙박·기타 여비'],
    ['car', '승용차 (유류·리스·수리)'], ['truck', '경차·화물차·9인승 이상'], ['comm', '통신·공공요금'], ['pay', '급여·상여'], ['free', '프리랜서 (3.3%)'],
    ['fin', '이자·보험료·금융수수료'], ['tax', '세금·공과금'], ['fine', '벌금·과태료·가산세'], ['self', '개인적 사용'], ['todo', '아직 못 정함']
  ];
  const EVS = [['inv', '세금계산서'], ['bill', '계산서 (면세)'], ['corp', '법인카드 / 사업용카드'], ['pcard', '임직원 개인카드'], ['cash', '현금영수증 (지출증빙용)'], ['wh', '원천징수영수증'], ['simple', '간이영수증'], ['wire', '계좌이체 내역만'], ['none', '증빙 없음']];
  const GOOD = ['inv', 'bill', 'corp', 'pcard', 'cash'];
  const NOVAT = ['ent', 'gift', 'car', 'trip', 'pay', 'free', 'fin', 'tax', 'fine', 'self', 'todo'];
  const NOPEN = ['pay', 'free', 'fin', 'tax', 'trip', 'gift', 'fine', 'self'];

  // 한 건의 판정. deduct = 비용 인정 예상액, vat = 공제 예상 매입세액, pen = 증빙불비 가산세
  // 부가세를 공제받을 수 없는 이유. 받을 수 있으면 ''
  function vatWhy(e, cfg) {
    const c = { ...DEF, ...cfg };
    if (!c.vat) return '면세사업만 하면 매입 부가세를 공제받지 못합니다.';
    if (NOVAT.includes(e.cat)) return { ent: '접대비의 부가세는 공제되지 않습니다.', gift: '경조금에는 공제받을 부가세가 없습니다.', car: '승용차 관련 부가세는 공제되지 않습니다.', trip: '항공·철도·택시·버스 요금은 공제 대상이 아닙니다.', self: '개인적으로 쓴 돈은 공제되지 않습니다.', todo: '항목을 먼저 골라 주세요.' }[e.cat] || '이 항목에는 공제받을 부가세가 없습니다.';
    if (!['inv', 'corp', 'pcard', 'cash'].includes(e.ev)) return '세금계산서, 카드 전표, 지출증빙용 현금영수증이 있어야 공제됩니다.';
    if (e.taxed === false) return '영수증에 부가세가 따로 없으면 공제되지 않습니다.';
    return '';
  }

  // 취소·수정(음수) 금액은 원래 거래와 같은 규칙으로 판정해 부호만 뒤집는다
  function judge(e, cfg) {
    if (!(+e.amt < 0)) return judge1(e, cfg);
    const r = judge1({ ...e, amt: -e.amt, vatAmt: e.vatAmt == null ? undefined : Math.abs(e.vatAmt) }, cfg);
    for (const k of ['deduct', 'vat', 'pen', 'skip']) r[k] = -r[k] || 0;
    r.notes.unshift('취소되거나 줄어든 금액이라 합계에서 뺍니다.');
    return r;
  }
  function judge1(e, cfg) {
    const a = +e.amt || 0, c = { ...DEF, ...cfg }, corp = e.book !== 'me', n = [];
    const has = GOOD.includes(e.ev), canVat = !vatWhy(e, cfg);
    const r = { deduct: a, vat: 0, pen: 0, skip: 0, level: 'ok', notes: n };
    const bad = m => { r.deduct = 0; r.level = 'bad'; n.push(m); }, warn = m => { if (r.level === 'ok') r.level = 'warn'; n.push(m); };
    if (e.cat === 'todo') { r.deduct = 0; warn('어디에 쓴 돈인지 고르면 계산됩니다. 그전까지는 비용 0원으로 봅니다.'); return r; }
    if (e.cat === 'fine') { bad('벌금·과태료·가산세는 업무 중 발생해도 비용이 아닙니다.'); return r; }
    if (e.cat === 'self') { bad(corp ? '회사 비용이 아닙니다. 법인카드로 썼다면 회사에 돌려주세요. 그대로 두면 대표 상여로 보아 소득세까지 붙을 수 있습니다.' : '사업과 무관한 가사 비용은 필요경비가 아닙니다.'); return r; }
    if (e.cat === 'ent') {
      const ok = ['inv', 'bill', 'corp', 'cash', 'wh'].includes(e.ev);
      if (a > 30000 && !ok) { bad(e.ev === 'pcard' ? `3만원 초과 접대비는 ${corp ? '법인 명의' : '사업자 본인 명의'} 카드여야 합니다. 직원 개인카드는 전액 불인정입니다.` : '3만원 초과 접대비인데 적격증빙이 없어 전액 불인정입니다.'); return r; }
      if (e.ev === 'none') { bad('증빙이 없으면 지출 사실을 설명할 수 없습니다.'); return r; }
      n.push('연간 한도 안에서만 인정됩니다. 만난 사람과 목적을 메모하세요.', '접대비의 부가세는 공제되지 않습니다.');
      if (!e.memo) warn('메모가 비어 있습니다. 누구와 왜 썼는지 남기세요.');
      return r;
    }
    if (e.cat === 'gift') {
      if (a > 200000 && !['inv', 'bill', 'corp', 'cash'].includes(e.ev)) { bad('20만원 초과 경조금은 적격증빙이 없으면 20만원까지가 아니라 전액 불인정입니다.'); return r; }
      n.push('청첩장·부고 문자를 보관하세요. 접대비 한도에 포함됩니다.');
      return r;
    }
    if (e.ev === 'none' && !['pay', 'free', 'tax', 'fin'].includes(e.cat)) { bad('증빙이 없어 0원으로 계산했습니다. 카드 전표나 이체 내역부터 찾으세요.'); return r; }
    if (e.ev === 'none') warn('이체확인증·고지서·급여대장 중 하나는 보관하세요.');
    if (canVat) {
      const v = e.vatAmt == null ? Math.round(a / 11) : Math.min(+e.vatAmt, a);
      r.deduct = a - v; // 공제받을 수 있는 부가세는 공제를 포기해도 비용이 아니다 (법인세법 21조 1호, 시행령 22조, 시행규칙 11조)
      if (e.claim === false) { r.skip = v; warn(`부가세 ${v.toLocaleString('ko-KR')}원을 공제받지 않습니다. 공제받을 수 있는 부가세는 포기해도 비용으로 넣을 수 없는 것이 원칙이라 그만큼 손해입니다. 간이·면세 가게라서 안 받는 것이면 ‘부가세가 따로 찍혀 있음’을 꺼 주세요.`); }
      else { r.vat = v; n.push('부가세는 공제받고, 나머지가 비용입니다.'); }
    }
    if (a > 30000 && !has && !NOPEN.includes(e.cat) && !(e.ev === 'wh')) { r.pen = Math.round(a * 0.02); warn(`비용은 인정될 수 있지만 적격증빙이 아니어서 가산세 2%가 붙습니다.${corp ? '' : ' 소규모사업자는 제외됩니다.'}`); }
    if (e.cat === 'car') warn('승용차 부가세는 불공제입니다. 임직원전용보험이 없으면 비용이 0원이 됩니다. 아래 차량 계산기로 확인하세요.');
    if (e.cat === 'trip') n.push('여객운송 요금은 카드로 내도 부가세 공제 대상이 아닙니다.');
    if (e.cat === 'asset' && a > 1000000) n.push('거래 단위로 100만원을 넘으면 자산으로 올려 여러 해에 나눠 비용 처리하는 것이 원칙입니다. PC와 사무용 가구는 산 해에 전액 처리할 수 있습니다.');
    if (e.cat === 'pay') n.push(corp ? '원천세 신고와 간이지급명세서가 함께 맞아야 합니다. 임원 상여는 정관이나 주주총회·이사회가 정한 기준을 넘으면 비용이 아닙니다.' : '사업자 본인 급여는 비용이 아닙니다. 직원 급여만 넣으세요.');
    if (e.cat === 'free' && e.ev !== 'wh') warn('3.3% 원천징수를 했는지 확인하고 원천징수영수증을 보관하세요.');
    if (e.cat === 'tax') n.push('법인세·소득세와 그 지방소득세는 비용이 아닙니다.');
    if (e.ev === 'pcard') n.push('회사가 직원에게 정산해 준 기록을 남기고, 직원 연말정산 카드공제에서는 빼야 합니다.');
    return r;
  }

  // 기업업무추진비 한도
  function entLimit(rev, sme, special) {
    const eok = 1e8, base = sme ? 36e6 : 12e6;
    const v = rev <= 100 * eok ? rev * 0.003 : rev <= 500 * eok ? 3e7 + (rev - 100 * eok) * 0.002 : 1.1e8 + (rev - 500 * eok) * 0.0003;
    return Math.floor((base + v) * (special ? 0.5 : 1));
  }

  // 업무용승용차 1대, 12개월 기준
  function car(v, special) {
    const total = +v.total || 0, dep = Math.min(+v.dep || 0, total), free = special ? 5e6 : 15e6;
    const cap = special ? 4e6 : v.after ? (v.ev ? 1e7 : 7e6) : 8e6;
    if (!v.ins) return { ok: 0, out: total, over: 0, ratio: 0, cap };
    const ratio = v.log ? Math.min(100, Math.max(0, +v.ratio || 0)) / 100 : total <= free ? 1 : free / total;
    const used = total * ratio, over = Math.max(0, dep * ratio - cap);
    return { ok: Math.round(used - over), out: Math.round(total - used), over: Math.round(over), ratio, cap };
  }

  // 날짜가 속한 사업연도 [시작, 끝]
  function fiscal(d, fye, book) {
    const [y, m] = parts(d), f = book === 'me' ? 12 : fye, ey = m > f ? y + 1 : y;
    return [ymd(ey - 1, f + 1, 1), eom(ey, f)];
  }

  function ics(list, stamp) {
    const enc = s => s.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\n/g, '\\n');
    const fold = s => { let o = '', n = 0; for (const ch of s) { const b = ch.codePointAt(0) > 0xffff ? 4 : ch.charCodeAt(0) > 0x7ff ? 3 : ch.charCodeAt(0) > 0x7f ? 2 : 1; if (n + b > 73) { o += '\r\n '; n = 1; } o += ch; n += b; } return o; };
    const d = s => s.replace(/-/g, ''), al = (t, x) => ['BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:' + enc(x), 'TRIGGER:' + t, 'END:VALARM'];
    const o = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//tax-desk//KR', 'CALSCALE:GREGORIAN', 'X-WR-CALNAME:세금 신고 일정'];
    for (const e of list) o.push('BEGIN:VEVENT', `UID:${e.id}@tax-desk`, 'DTSTAMP:' + stamp, 'DTSTART;VALUE=DATE:' + d(e.due), 'DTEND;VALUE=DATE:' + d(add(e.due, 1)), 'SUMMARY:' + enc(`[세금] ${e.t}`), 'DESCRIPTION:' + enc(`${e.sub}\n${e.site}\n${e.note || ''}`), 'TRANSP:TRANSPARENT', ...al('-P6DT15H', `7일 전: ${e.t}`), ...al('-PT15H', `내일 마감: ${e.t}`), 'END:VEVENT');
    return [...o, 'END:VCALENDAR'].map(fold).join('\r\n') + '\r\n';
  }

  /* ── 수입과 부가세 ── */
  const INCS = [['inv', '세금계산서 매출'], ['card', '카드·현금영수증 매출'], ['etc', '그 밖의 과세 매출'], ['zero', '영세율 매출 (수출 등)'], ['exempt', '면세 매출 (계산서)'], ['out', '매출이 아닌 수입 (이자·보조금 등)']];
  const incVat = e => !['inv', 'card', 'etc'].includes(e.kind) ? 0 : e.vatAmt == null ? Math.round(e.amt / 11) : +e.vatAmt;

  // 신고 단위. id는 일정(events)의 부가세 id와 같다
  function vatPeriod(id) {
    const [, y, k] = id.match(/^vat-(\d{4})-(1p|1f|2p|2f)$/), s = { '1p': 1, '1f': 4, '2p': 7, '2f': 10 }[k];
    return { y: +y, k, s, final: k[1] === 'f' };
  }
  const vatId = (d, small) => { const [y, m] = parts(d), h = m > 6 ? 2 : 1; return `vat-${y}-${h}${!small && (m - 1) % 6 < 3 ? 'p' : 'f'}`; };

  // 한 신고분의 예상 부가세. result > 0 납부, < 0 환급. notice = 예정고지로 이미 낸 세액
  function vatReport(id, ex, inc, cfg, notice) {
    const c = { ...DEF, ...cfg }, p = vatPeriod(id), small = c.vatSmall, extra = (c.extra || '').match(/\d{4}-\d{2}-\d{2}/g) || [];
    const sum = pid => {
      const q = vatPeriod(pid), from = ymd(q.y, small && q.final ? q.s - 3 : q.s, 1), to = eom(q.y, q.s + 2), on = e => e.date >= from && e.date <= to;
      const o = { from, to, out: 0, inn: 0, skip: 0, sales: 0, zero: 0, exempt: 0, asset: 0, nIn: 0, nEx: 0, todo: 0 };
      for (const e of inc) if (on(e) && e.kind !== 'out') { const v = incVat(e); o.nIn++; o.out += v; o.sales += e.amt - v; if (e.kind === 'zero') o.zero += e.amt; if (e.kind === 'exempt') o.exempt += e.amt; }
      for (const e of ex) if (on(e) && e.book !== 'me') { const r = judge(e, c); o.nEx++; o.inn += r.vat; o.skip += r.skip; if (e.cat === 'todo') o.todo++; if (e.cat === 'asset') o.asset += r.vat; }
      o.net = o.out - o.inn; o.early = o.net < 0 && (o.zero > 0 || o.asset > 0);
      return o;
    };
    const o = sum(id); let carry = 0;
    if (p.final && !small) { const q = sum(`vat-${p.y}-${p.k[0]}p`); if (q.net < 0 && !q.early) carry = -q.net; }
    const paid = p.final && small ? +notice || 0 : 0, result = o.net - carry - paid;
    const nominal = ymd(p.y, p.s + 3, 25), due = shift(nominal, extra);
    const state = result > 0 ? 'pay' : result === 0 ? 'zero' : p.final || o.early ? 'refund' : 'carry';
    return { ...o, id, final: p.final, carry, paid, result, due, state, by: state === 'refund' ? add(due, o.early ? 15 : 30) : '' };
  }

  // 법인세 + 법인지방소득세 예상 (공제·감면·이월결손금 반영 전)
  // cut는 창업중소기업 감면율(%). 100% 감면이 아니면 이익의 7%(중소기업 최저한세)는 남고, 지방세에는 감면이 없다(조특법 6·132)
  function corpTax(p, special, start, cut) {
    if (!(p > 0)) return { nat: 0, loc: 0, cut: 0 };
    const d = start && start < '2026-01-01' ? 0.01 : 0; // 2026년 전에 시작한 사업연도는 1%p 낮다
    const st = special ? [[0, 0.20], [2e10, 0.22], [3e11, 0.25]] : [[0, 0.10], [2e8, 0.20], [2e10, 0.22], [3e11, 0.25]];
    const nat = st.reduce((s, [lo, r], i) => s + Math.max(0, Math.min(p, st[i + 1]?.[0] ?? Infinity) - lo) * (r - d), 0);
    const off = cut >= 100 ? nat : cut > 0 ? Math.max(0, Math.min(nat * cut / 100, nat - p * 0.07)) : 0;
    return { nat: Math.round(nat - off), loc: Math.round(nat / 10), cut: Math.round(off) };
  }

  /* ── 카드내역·세금계산서 파일 읽기 ── */
  const RULES = [ // [항목, 확실한가, 규칙] 위에서부터 먼저 맞는 것
    ['fine', 1, /과태료|범칙금/], ['meal', 1, /배달의민족|우아한형제들|쿠팡이츠|요기요/],
    ['trip', 1, /택시|카카오\s*T|카카오모빌리티|코레일|철도|SRT|에스알|고속버스|시외버스|티머니|항공|에어부산|에어서울|진에어|공항철도|교통카드/i],
    ['hotel', 1, /호텔|모텔|숙박|야놀자|여기어때|리조트|펜션|게스트하우스|아고다|부킹닷컴|에어비앤비|agoda|booking\.com|airbnb/i],
    ['car', 1, /주유|SK에너지|GS칼텍스|S-?OIL|에쓰오일|오일뱅크|충전소|주차|하이패스|도로공사|톨게이트|카센터|자동차|정비|세차|타이어|렌터카|렌트카|쏘카|그린카/i],
    ['ad', 1, /광고|구글애즈|google\s*\*?\s*ads|facebk|meta\s*platforms|현수막/i],
    ['fee', 1, /세무|회계|법무|노무|특허|변호사|AWS|amazon web|microsoft|마이크로소프트|adobe|어도비|google|구글|openai|anthropic|claude|notion|slack|zoom\b|github|figma|호스팅|카페24|가비아|택배|퀵서비스|우체국|우편/i],
    ['comm', 1, /케이티|\bKT\b|SK텔레콤|SKT|유플러스|U\+|SK브로드밴드|한국전력|한전|도시가스|상수도|수도사업/i],
    ['fin', 1, /보험|화재해상|생명|은행|캐피탈|연회비|이자|수수료\(카드\)/], ['tax', 1, /국세|지방세|위택스|세무서|구청|시청|군청|주민센터|등기소|인지세|4대보험|국민연금|건강보험공단/],
    ['self', 0, /병원|의원|치과|한의원|약국|미용|헤어|네일|피부|성형|골프|스크린|노래|유흥|단란|주점|나이트|마사지|스파|사우나|PC방|피씨방|영화|CGV|씨지브이|메가박스|학원|유치원|면세점|백화점|안경|명품|복권|카지노/i],
    ['asset', 0, /하이마트|전자랜드|애플|apple|삼성전자|LG전자|엘지전자|컴퓨터|컴퓨존|다나와|이케아|가구|퍼시스|시디즈/i],
    ['supply', 1, /문구|오피스디포|오피스넥스|알파|다이소|인쇄|복사|토너|사무용품/],
    ['meal', 1, /식당|음식|한식|중식|일식|양식|분식|뷔페|카페|커피|스타벅스|이디야|투썸|메가엠지씨|컴포즈|빽다방|베이커리|제과|파리바게|뚜레쥬르|치킨|피자|버거|맥도날드|롯데리아|써브웨이|김밥|국밥|국수|칼국수|냉면|갈비|고기|삼겹|족발|보쌈|횟집|수산|초밥|스시|돈까스|파스타|레스토랑|푸드|키친|식품|도시락|해장국|설렁탕|감자탕|순대|곱창|편의점|GS25|지에스25|세븐일레븐|이마트24|씨유|^CU|구내식당/i],
    ['supply', 0, /쿠팡|네이버|11번가|십일번가|지마켓|G마켓|옥션|이마트|홈플러스|롯데마트|코스트코|트레이더스|카카오페이|토스페이/i],
    ['rent', 0, /임대|임차|관리비|부동산|빌딩|타워|공유오피스|패스트파이브|위워크/]
  ];
  const shopKey = s => String(s || '').toLowerCase().replace(/\(주\)|주식회사|㈜|[\s\-_.*()]/g, '');
  function guessCat(shop, biz, known) {
    const k = known?.get(shopKey(shop)); if (k) return [k, true];
    for (const text of [shop, biz]) for (const [c, sure, re] of RULES) if (text && re.test(text)) return [c, !!sure];
    return ['todo', false];
  }
  const toNum = x => {
    if (typeof x === 'number') return Math.round(x);
    let s = String(x ?? '').replace(/[,\s원₩\\]/g, ''); if (!s) return null;
    const neg = /^[-−△▲]|^\(.*\)$|-$/.test(s); s = s.replace(/[-−△▲()+]/g, '');
    return /^\d+(\.\d+)?$/.test(s) ? (neg ? -1 : 1) * Math.round(+s) : null;
  };
  function toDate(x, now) {
    const ok = (y, m, d) => { const s = ymd(y, m, d); return y > 2000 && y < 2100 && m >= 1 && m <= 12 && s === `${y}-${pad(m)}-${pad(d)}` ? s : null; };
    if (typeof x === 'number' && x > 30000 && x < 80000) return ymd(1899, 12, 30 + Math.floor(x));
    const s = String(x ?? '').trim(); let m;
    if (m = s.match(/^(20\d{2})(\d{2})(\d{2})(\d{4}|\d{6})?$/) || s.match(/^(20\d{2})\s*[-./년]\s*(\d{1,2})\s*[-./월]\s*(\d{1,2})/)) return ok(+m[1], +m[2], +m[3]);
    if (m = s.match(/^(\d{2})\s*[-./년]\s*(\d{1,2})\s*[-./월]\s*(\d{1,2})(?!\d)/)) return ok(2000 + +m[1], +m[2], +m[3]);
    if (m = s.match(/^(\d{1,2})\s*[-./월]\s*(\d{1,2})일?(?:\s|$|\()/)) { const y = +now.slice(0, 4), a = ok(y, +m[1], +m[2]); return a && a > now ? ok(y - 1, +m[1], +m[2]) : a; }
    return null;
  }
  const COL = {
    date: [/^작성일/, /^(이용|승인|거래|사용|매출|매입|판매)(일|날짜)/, /^(일자|날짜|일시)/, /^(발급|발행)일/, /^결제일(시|자)/],
    amt: [/^합계금액|^합계$|^총(액|금액|합계)|^합계\(/, /원화|^(이용|승인|사용|거래|매출|매입|결제)(총)?금액|^(이용|승인|사용)액/, /^금액|^청구금액|금액\(원\)/],
    sup: [/^공급(가|금)/], vat: [/^(부가(가치)?세|세액|매입세액|매출세액|vat)/i],
    shop: [/^(이용)?가맹점(명|이름|상호)?$|^가맹점명/, /^(이용하신곳|이용처|사용처|거래처|상호|판매처|공급자상호|이용점)/, /^(이용내용|거래내용|이용내역|내용|적요)/],
    item: [/^품목|^품명/], ap: [/^승인번호/], cancel: [/^취소금액/]
  };
  const NOAMT = /누계|잔액|한도|usd|us\$|달러|외화|현지|취소|수수료|포인트|할인/i;
  function findHead(rows) {
    const norm = x => String(x ?? '').replace(/\s+/g, '');
    const map = h => {
      const col = { biz: [], st: [], ov: [], ded: [], type: [] };
      for (const k in COL) for (const re of COL[k]) { const i = h.findIndex(x => re.test(x) && !(k === 'amt' && NOAMT.test(x)) && !(k === 'date' && /예정/.test(x))); if (i >= 0) { col[k] = i; break; } }
      h.forEach((x, i) => {
        if (/업종|업태|가맹점유형|사업자유형|과세유형/.test(x) && !/코드/.test(x)) col.biz.push(i);
        if (/상태|취소여부|취소구분|승인구분|매출구분|거래구분|이용구분|거래유형/.test(x)) col.st.push(i);
        if (/국내외|해외|통화/.test(x) && !/금액|수수료/.test(x)) col.ov.push(i);
        if (/공제/.test(x)) col.ded.push(i);
        if (/분류|종류/.test(x)) col.type.push(i);
      });
      col.shops = h.flatMap((x, i) => /^상호/.test(x) ? [i] : []);
      return col.date != null && (col.amt != null || col.sup != null) ? col : null;
    };
    const top = Math.min(rows.length, 60);
    for (let i = 0; i < top; i++) { const c = map(rows[i].map(norm)); if (c) return { c, at: i }; }
    for (let i = 0; i + 1 < top; i++) { const a = rows[i].map(norm), b = rows[i + 1].map(norm), n = Math.max(a.length, b.length), c = map([...Array(n)].map((_, j) => b[j] || a[j] || '')); if (c) return { c, at: i + 1 }; }
    return null;
  }
  const hash = s => { let a = 5381, b = 52711; for (const ch of s) { const c = ch.codePointAt(0); a = Math.imul(a, 33) ^ c; b = Math.imul(b, 31) + c | 0; } return (a >>> 0).toString(36) + (b >>> 0).toString(36); };

  // src: corp 법인카드, pcard 개인카드, inv 매입 세금계산서, sinv 매출 세금계산서, scard 카드·현금영수증 매출
  // have: 이미 저장된 { id: 문서 }. 결과 줄마다 저장할 문서(doc), 확인할 점(flags), 기본 선택(on)이 있다
  function readSheets(sheets, src, now, have) {
    const income = src === 'sinv' || src === 'scard', card = src === 'corp' || src === 'pcard', out = []; let bad = 0, cut = 0, found = false;
    const known = new Map(); if (!income) for (const v of Object.values(have)) if (v?.shop && v.cat && v.cat !== 'todo') known.set(shopKey(v.shop), v.cat);
    for (const rows of sheets) {
      const f = findHead(rows); if (!f) continue; found = true;
      const { c } = f, body = rows.slice(f.at + 1), get = (r, i) => i == null ? '' : r[i], txt = (r, a) => a.map(i => String(r[i] ?? '')).join(' ').trim();
      const trust = c.vat != null && body.some(r => toNum(r[c.vat])); // 부가세 칸이 전부 0이면 카드사가 채우지 않은 것
      const list = [];
      for (const r of body) {
        let amt = toNum(get(r, c.amt)); const sup = toNum(get(r, c.sup)); let vat = toNum(get(r, c.vat));
        if (amt == null && sup != null) amt = sup + (vat || 0);
        const date = toDate(get(r, c.date), now);
        if (!date) { if (amt && !/합\s*계|소\s*계|총\s*계|누계/.test(r.join(''))) bad++; continue; }
        if (!amt) continue;
        const off = toNum(get(r, c.cancel)); if (off && card) { amt -= Math.sign(amt) * Math.min(Math.abs(off), Math.abs(amt)); vat = null; if (!amt) { cut++; continue; } }
        const shopCol = c.shops.length > 1 ? c.shops[src === 'sinv' ? 1 : 0] : c.shop;
        list.push({ r, date, amt, vat, shop: String(get(r, shopCol) ?? '').trim().slice(0, 80), st: txt(r, c.st), ap: String(get(r, c.ap) ?? '').trim(), biz: txt(r, c.biz), ov: txt(r, c.ov), ded: txt(r, c.ded), type: txt(r, c.type), item: String(get(r, c.item) ?? '').trim() });
      }
      if (card) { // 승인과 취소가 한 파일에 같이 있으면 둘 다 뺀다
        const isC = x => /취소|환불|반품/.test(x.st);
        for (const x of list) {
          if (x.drop || !(x.amt < 0 || isC(x))) continue;
          const a = Math.abs(x.amt), same = y => y !== x && !y.drop && y.amt === a && !isC(y) && shopKey(y.shop) === shopKey(x.shop) && y.date <= x.date;
          const m = (x.ap && list.find(y => same(y) && y.ap === x.ap)) || (x.amt < 0 && list.find(same));
          if (m) { m.drop = x.drop = 1; cut += 2; }
          else if (x.amt > 0) { x.drop = 1; cut++; const y = list.find(same); if (y) y.maybe = 1; }
        }
      }
      for (const x of list) if (!x.drop) out.push({ x, trust });
    }
    const seen = {}, near = new Set(Object.values(have).filter(Boolean).map(v => v.date + '|' + v.amt));
    const rowsOut = out.map(({ x, trust }) => {
      const flags = [], key = [income ? 'i' : 'e', x.date, shopKey(x.shop), x.amt].join('|'), id = 'f' + hash(key + '|' + (seen[key] = (seen[key] || 0) + 1));
      const abroad = card && /해외|국외|USD|JPY|EUR|CNY|GBP|VND|외화/i.test(x.ov), okVat = x.vat != null && Math.abs(x.vat) <= Math.abs(x.amt) / 10 + 1;
      const doc = { date: x.date, amt: x.amt, shop: x.shop, memo: x.item.slice(0, 200) };
      if (trust && okVat && x.vat) doc.vatAmt = x.vat;
      const noVat = (trust && x.vat === 0) || (!doc.vatAmt && /면세|비과세|간이(?!.*발급)/.test(x.biz));
      if (income) doc.kind = src === 'scard' ? (noVat ? 'exempt' : 'card') : /영세/.test(x.type) ? 'zero' : noVat || (!trust && x.vat === 0) ? 'exempt' : 'inv';
      else {
        const [cat, sure] = guessCat(x.shop, [x.biz, x.item].join(' ').trim(), known);
        doc.cat = cat; doc.book = 'corp'; doc.taxed = !(abroad || noVat || (src === 'inv' && x.vat === 0)); doc.claim = !/불공제/.test(x.ded);
        doc.ev = src === 'inv' ? (doc.taxed ? 'inv' : 'bill') : src;
        if (cat === 'todo') flags.push('항목을 골라 주세요'); else if (cat === 'self') flags.push('개인적으로 쓴 돈인지 확인'); else if (!sure) flags.push('항목이 맞는지 확인');
        if (abroad) flags.push('해외 결제라 부가세 공제 없음');
        if (cat === 'meal' && src !== 'inv') flags.push('거래처와 먹었다면 접대비로');
      }
      if (x.maybe) flags.push('취소된 결제일 수 있음');
      if (x.date > now) flags.push('미래 날짜');
      const dup = have[id] ? 2 : near.has(x.date + '|' + x.amt) ? 1 : 0;
      if (dup) flags.unshift(dup === 2 ? '이미 저장됨' : '같은 날 같은 금액이 이미 있음');
      return { id, income, doc, flags, dup, on: !dup && !x.maybe };
    }).sort((a, b) => a.doc.date < b.doc.date ? 1 : a.doc.date > b.doc.date ? -1 : 0);
    return { found, income, rows: rowsOut, bad, cut };
  }

  /* ── 직접 정리한 엑셀: 수입과 비용이 한 파일에 있다 ── */
  const ALIAS = [['fine', /과태료|벌금|범칙|가산세/], ['gift', /경조/], ['ent', /접대|기업업무추진/], ['meal', /복리후생|식대|식비|회식|간식/], ['hotel', /숙박|출장/], ['car', /차량|승용차|유류|주유|주차/], ['truck', /화물차|경차/], ['trip', /여비|교통|항공|철도|택시|버스/], ['free', /프리랜서|3\.3|사업소득/], ['pay', /급여|상여|인건비|월급|퇴직/], ['fin', /이자|보험|금융/], ['asset', /비품|장비|가구|기계|집기/], ['supply', /소모품|사무용품|도서|인쇄/], ['rent', /임차|임대|월세|관리비/], ['ad', /광고|선전|마케팅/], ['comm', /통신|공공요금|전기|수도|가스/], ['fee', /수수료|외주|용역|구독/], ['tax', /세금|공과/], ['self', /개인/]];
  const EVA = [['pcard', /개인\s*카드/], ['inv', /세금\s*계산서/], ['bill', /계산서/], ['cash', /현금\s*영수증/], ['corp', /카드/], ['wh', /원천/], ['simple', /간이|영수증/], ['wire', /이체|계좌|송금|현금|통장/], ['none', /없음|무증빙/]];
  const KIA = [['zero', /영세|수출/], ['exempt', /면세|(^|[^금])계산서/], ['inv', /세금\s*계산서/], ['card', /카드|현금\s*영수증/], ['out', /이자|보조금|지원금|배당|매출이 아닌/], ['etc', /과세|매출|현금|이체/]];
  const pick = (list, alias, t) => !t ? '' : list.find(([, l]) => l === t)?.[0] || alias.find(([, re]) => re.test(t))?.[0] || '';
  const INW = /수입|매출|입금|수익/, EXW = /비용|지출|매입|출금|경비/;
  function mineHead(rows) {
    for (let at = 0; at < Math.min(rows.length, 60); at++) {
      const h = rows[at].map(x => String(x ?? '').replace(/\s+/g, '')), f = re => { const i = h.findIndex(x => re.test(x)); return i < 0 ? null : i; };
      const c = { date: f(/^(날짜|일자|일시|거래일|작성일|사용일|이용일|승인일|결제일|지출일|입금일|수입일|발행일)/), inn: f(/^(수입|매출|입금)(액|금액|\(|$)/), out: f(/^(지출|비용|출금|매입)(액|금액|\(|$)/), amt: f(/^(금액|합계|총액|총금액|합계금액|결제금액|이용금액|승인금액|거래금액)/), sup: f(/^공급(가|금)/), vat: f(/^(부가(가치)?세(액|\(원\))?$|세액|vat)/i),
        shop: f(/^(거래처|가맹점|상호|업체|사용처)/) ?? f(/^(내용|적요|내역)/), side: f(/^(구분|수입\/|수입지출|입출금)/), cat: f(/^(항목|계정|분류|비용항목|종류)/), ev: f(/^(증빙|결제수단|결제방법|지급수단)/), claim: f(/공제/), memo: f(/^(메모|비고|설명|품목|목적)/) };
      if (c.date != null && (c.amt != null || c.inn != null || c.out != null || c.sup != null)) return { c, at };
    }
    return null;
  }
  function readMine(sheets, names, now, haveEx, haveIn) {
    const res = { found: false, rows: [], bad: 0, cut: 0, noEv: 0, lost: [] }, known = new Map(), seen = {};
    for (const v of Object.values(haveEx)) if (v?.shop && v.cat && v.cat !== 'todo') known.set(shopKey(v.shop), v.cat);
    const near = [haveEx, haveIn].map(h => new Set(Object.values(h).filter(Boolean).map(v => v.date + '|' + v.amt)));
    sheets.forEach((rows, si) => {
      const nm = names[si] || ''; if (/^(안내|목록)$/.test(nm.trim())) return;
      const f = mineHead(rows); if (!f) return; res.found = true;
      const { c } = f, body = rows.slice(f.at + 1), get = (r, k) => c[k] == null ? '' : r[c[k]], str = (r, k) => String(get(r, k) ?? '').trim();
      const bySheet = INW.test(nm) && !EXW.test(nm) ? true : EXW.test(nm) && !INW.test(nm) ? false : null, trust = c.vat != null && body.some(r => toNum(get(r, 'vat')));
      let lost = 0;
      for (const r of body) {
        const parts2 = [], a = toNum(get(r, 'amt')), i = toNum(get(r, 'inn')), o = toNum(get(r, 'out')), sup = toNum(get(r, 'sup')); let vat = toNum(get(r, 'vat'));
        const base = a ?? (sup != null ? sup + (vat || 0) : null), sd = str(r, 'side'), side = INW.test(sd) ? true : EXW.test(sd) ? false : bySheet;
        if (c.inn != null && c.out != null) { if (i) parts2.push([true, i]); if (o) parts2.push([false, o]); }
        else if (i && c.amt == null) parts2.push([true, i]); else if (o && c.amt == null) parts2.push([false, o]);
        else if (base) parts2.push([side, base]);
        if (!parts2.length) continue;
        const date = toDate(get(r, 'date'), now);
        if (!date) { if (!/합\s*계|소\s*계|총\s*계|누계/.test(r.join(''))) res.bad++; continue; }
        for (const [income, amt] of parts2) {
          if (income == null) { lost++; continue; }
          const shop = str(r, 'shop').slice(0, 80), memo = str(r, 'memo').slice(0, 200), flags = [], doc = { date, amt, shop, memo }, ct = str(r, 'cat');
          const okVat = vat != null && Math.abs(vat) <= Math.abs(amt) / 10 + 1, noVat = okVat && vat === 0 && (trust || String(get(r, 'vat')).trim() !== '');
          const key = [income ? 'i' : 'e', date, shopKey(shop), amt].join('|'), id = 'f' + hash(key + '|' + (seen[key] = (seen[key] || 0) + 1));
          if (income) {
            const k = pick(INCS, KIA, ct) || pick(INCS, KIA, str(r, 'ev')); doc.kind = k || (noVat ? 'exempt' : 'etc'); if (!k) flags.push('수입 종류를 확인해 주세요');
            if (noVat && ['inv', 'card', 'etc'].includes(doc.kind)) flags.push('부가세가 0원으로 적혀 있음');
            if (okVat && (vat || noVat) && ['inv', 'card', 'etc'].includes(doc.kind)) doc.vatAmt = vat;
          } else {
            let cat = pick(CATS, ALIAS, ct), sure = !!cat; if (!cat) [cat, sure] = guessCat(shop, memo, known);
            const ev = pick(EVS, EVA, str(r, 'ev')), cl = str(r, 'claim');
            doc.cat = cat; doc.book = 'corp'; doc.ev = ev || 'none'; doc.taxed = !noVat; doc.claim = !/^(x|×|n|no|아니오|아니요|안\s*받음|안함|미공제|불공제)/i.test(cl);
            if (okVat && vat) doc.vatAmt = vat;
            if (cat === 'todo') flags.push('항목을 골라 주세요'); else if (cat === 'self' && !ct) flags.push('개인적으로 쓴 돈인지 확인'); else if (!sure) flags.push('항목이 맞는지 확인');
            if (!ev && !['pay', 'free', 'tax', 'fin'].includes(cat)) { flags.push('증빙이 비어 있음'); }
          }
          if (date > now) flags.push('미래 날짜');
          const have = income ? haveIn : haveEx, dup = have[id] ? 2 : near[income ? 1 : 0].has(date + '|' + amt) ? 1 : 0;
          if (dup) flags.unshift(dup === 2 ? '이미 저장됨' : '같은 날 같은 금액이 이미 있음');
          res.rows.push({ id, income, doc, flags, dup, on: !dup, noEv: flags.includes('증빙이 비어 있음') });
        }
      }
      if (lost) res.lost.push([nm, lost]);
    });
    res.rows.sort((a, b) => b.income - a.income || (a.doc.date < b.doc.date ? 1 : a.doc.date > b.doc.date ? -1 : 0));
    return res;
  }

  const api = { readMine,  vatWhy, INCS, incVat, vatId, vatPeriod, vatReport, corpTax, guessCat, toNum, toDate, readSheets, ymd, eom, add, dow, diff, shift, events, judge, entLimit, car, fiscal, ics, CATS, EVS, DEF };
  if (typeof module !== 'undefined') module.exports = api; else root.TAX = api;
})(typeof self !== 'undefined' ? self : this);
