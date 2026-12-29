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
    revenue: 0, rental: false, extra: ''
  };
  const DEF_ME = { salary: true, twoJobs: false, abroad: false, biz: false, rent: false, fin: false, etc: false, pension: false, faithful: false };

  const L = (law, art) => ({ t: `${law} ${art}`, u: `https://www.law.go.kr/법령/${law.replace(/ /g, '%20')}/${art.split(' ')[0]}` });

  // 종합소득세 신고 대상 판정
  function needIncome(me) {
    const why = [];
    if (me.biz) why.push('사업소득이 있습니다. 적자여도 신고해야 다음 해로 넘길 수 있습니다.');
    if (me.rent) why.push('주택 등 임대소득이 있습니다. 주택임대 수입이 2천만원 이하여도 신고합니다.');
    if (me.twoJobs) why.push('두 곳 이상에서 받은 급여를 합산해 연말정산하지 않았습니다.');
    if (me.abroad) why.push('해외 본사 등에서 원천징수 없이 받은 급여·주식보상은 국내 연말정산에 들어가지 않습니다.');
    if (me.fin) why.push('이자·배당 합계가 연 2천만원을 넘습니다.');
    if (me.etc) why.push('기타소득금액(필요경비를 뺀 금액)이 연 300만원을 넘습니다.');
    if (me.pension) why.push('사적연금 수령액이 연 1,500만원을 넘습니다.');
    return { need: why.length > 0, why };
  }

  const bookName = c => c.type === 'branch' ? '본점' : '법인';

  // 법정기한이 from~to 안에 드는 일정을 만든다. id는 귀속기간 기준이라 설정을 바꿔도 유지된다.
  function events(from, to, cfg, me) {
    const c = { ...DEF, ...cfg }, p = { ...DEF_ME, ...me }, out = [];
    const extra = (c.extra || '').match(/\d{4}-\d{2}-\d{2}/g) || [];
    const ev = (id, nominal, o) => {
      const due = o.fixed ? nominal : shift(nominal, extra);
      if (due < from || due > to) return;
      out.push({ id, nominal, due, who: '법인', site: '홈택스', guess: +due.slice(0, 4) > LAST_HOL, checks: [], ...o });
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
      // 개인
      const inc = needIncome(p), P = { who: '개인' };
      if (inc.need) {
        const d = p.faithful ? ymd(y + 1, 6, 30) : ymd(y + 1, 5, 31), fl = p.faithful ? ' (성실신고)' : '';
        ev(`pit-${y}`, d, { ...P, t: '종합소득세 신고·납부' + fl, sub: `${y}년 귀속`, key: 1, note: '근로소득만 연말정산했더라도 다른 소득과 합쳐 다시 계산합니다. 1천만원이 넘으면 2개월 안에 나눠 낼 수 있습니다.', law: p.faithful ? L('소득세법', '제70조의2') : L('소득세법', '제70조'), checks: ['홈택스 신고도움서비스 확인', '근로소득 원천징수영수증 받기', '소득별 증빙 모으기', '신고서 제출', '환급 계좌 확인'] });
        ev(`pil-${y}`, d, { ...P, t: '개인지방소득세 신고·납부', sub: `${y}년 귀속`, site: '위택스', note: '종합소득세를 신고한 뒤 이어서 따로 신고합니다. 납부서를 받아 기한 안에 내면 신고한 것으로 봅니다.', law: L('지방세법', '제95조'), checks: ['종합소득세 신고 후 위택스로 이동해 제출'] });
        ev(`pip-${y}`, eom(y, 11), { ...P, t: '종합소득세 중간예납', sub: `${y}년 1~6월분`, note: '11월에 고지서가 오면 냅니다. 전년도에 낸 세액의 절반입니다. 고지서가 없으면 대개 할 일이 없습니다.', law: L('소득세법', '제65조'), checks: ['고지서 확인 후 납부', '상반기 소득이 크게 줄었다면 추계액 신고 검토'], opt: 1 });
      }
      if (p.biz) {
        const n = '일반과세 개인사업자 기준입니다. 면세사업자는 2월 10일까지 사업장 현황신고를 합니다.';
        ev(`pvat-${y}-1`, ymd(y, 7, 25), { ...P, t: '개인사업 부가세 확정신고', sub: `${y}년 1기`, note: n, law: L('부가가치세법', '제49조'), checks: ['매출·매입 자료 확인'] });
        ev(`pvat-${y}-2`, ymd(y + 1, 1, 25), { ...P, t: '개인사업 부가세 확정신고', sub: `${y}년 2기`, note: n, law: L('부가가치세법', '제49조'), checks: ['매출·매입 자료 확인'] });
      }
    }
    return out.sort((a, b) => a.due < b.due ? -1 : a.due > b.due ? 1 : a.id < b.id ? -1 : 1);
  }

  /* ── 비용 ── */
  const CATS = [
    ['meal', '직원 식대·복리후생'], ['ent', '접대비 (기업업무추진비)'], ['gift', '거래처 경조금'], ['supply', '사무용품·소모품'], ['asset', '비품·장비·가구'],
    ['rent', '임차료·관리비'], ['fee', '수수료·외주비'], ['ad', '광고선전비'], ['trip', '항공·철도·택시·버스'], ['hotel', '출장 숙박·기타 여비'],
    ['car', '승용차 (유류·리스·수리)'], ['truck', '경차·화물차·9인승 이상'], ['comm', '통신·공공요금'], ['pay', '급여·상여'], ['free', '프리랜서 (3.3%)'],
    ['fin', '이자·보험료·금융수수료'], ['tax', '세금·공과금'], ['fine', '벌금·과태료·가산세'], ['self', '개인적 사용']
  ];
  const EVS = [['inv', '세금계산서'], ['bill', '계산서 (면세)'], ['corp', '법인카드 / 사업용카드'], ['pcard', '임직원 개인카드'], ['cash', '현금영수증 (지출증빙용)'], ['wh', '원천징수영수증'], ['simple', '간이영수증'], ['wire', '계좌이체 내역만'], ['none', '증빙 없음']];
  const GOOD = ['inv', 'bill', 'corp', 'pcard', 'cash'];
  const NOVAT = ['ent', 'gift', 'car', 'trip', 'pay', 'free', 'fin', 'tax', 'fine', 'self'];
  const NOPEN = ['pay', 'free', 'fin', 'tax', 'trip', 'gift', 'fine', 'self'];

  // 한 건의 판정. deduct = 비용 인정 예상액, vat = 공제 예상 매입세액, pen = 증빙불비 가산세
  function judge(e, cfg) {
    const a = +e.amt || 0, c = { ...DEF, ...cfg }, corp = e.book !== 'me', n = [];
    const has = GOOD.includes(e.ev), vatInDoc = ['inv', 'corp', 'pcard', 'cash'].includes(e.ev) && e.taxed !== false;
    const r = { deduct: a, vat: 0, pen: 0, level: 'ok', notes: n };
    const bad = m => { r.deduct = 0; r.level = 'bad'; n.push(m); }, warn = m => { if (r.level === 'ok') r.level = 'warn'; n.push(m); };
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
    if (vatInDoc && c.vat && !NOVAT.includes(e.cat)) { r.vat = Math.round(a / 11); r.deduct = a - r.vat; n.push('부가세는 공제받고, 나머지가 비용입니다.'); }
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
    for (const e of list) o.push('BEGIN:VEVENT', `UID:${e.id}@tax-desk`, 'DTSTAMP:' + stamp, 'DTSTART;VALUE=DATE:' + d(e.due), 'DTEND;VALUE=DATE:' + d(add(e.due, 1)), 'SUMMARY:' + enc(`[${e.who}] ${e.t}`), 'DESCRIPTION:' + enc(`${e.sub}\n${e.site}\n${e.note || ''}`), 'TRANSP:TRANSPARENT', ...al('-P6DT15H', `7일 전: ${e.t}`), ...al('-PT15H', `내일 마감: ${e.t}`), 'END:VEVENT');
    return [...o, 'END:VCALENDAR'].map(fold).join('\r\n') + '\r\n';
  }

  const api = { ymd, eom, add, dow, diff, shift, events, needIncome, judge, entLimit, car, fiscal, ics, CATS, EVS, DEF, DEF_ME };
  if (typeof module !== 'undefined') module.exports = api; else root.TAX = api;
})(typeof self !== 'undefined' ? self : this);
