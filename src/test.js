// 공용 제도 상수(rules.js)·공용 계산 엔진(calc-v1.js)을 브라우저처럼 전역 TTOKJAE_RULES·TTOKJAE_CALC로 둔다. 버전은 페이지의 <script src>에서 읽음.
// 허브 clone(위쪽 폴더의 ttokjaetv.github.io — 자동 검사에서는 저장소 안에 받아 둠)을 먼저 찾고, 없으면 고정 주소에서 받는다.
(function loadRules() {
  const fs = require('fs'), path = require('path');
  const html = ['template.html', '../src/template.html', '../index.html', 'index.html'].map(f => path.join(__dirname, f)).find(f => fs.existsSync(f) && /rules\/v[\d.]+\/rules\.js/.test(fs.readFileSync(f, 'utf8')));
  const page = fs.readFileSync(html, 'utf8');
  const load = rel => {
    let src = null;
    for (let d = __dirname, i = 0; i < 6 && src === null; i++, d = path.dirname(d)) {
      const f = path.join(d, 'ttokjaetv.github.io', rel);
      if (fs.existsSync(f)) src = fs.readFileSync(f, 'utf8');
    }
    if (src === null) src = require('child_process').execFileSync(process.execPath, ['-e',
      `fetch('https://ttokjaetv.github.io/${rel}').then(r => { if (!r.ok) throw new Error(r.status); return r.text(); }).then(t => process.stdout.write(t))`]).toString();
    const m = { exports: {} };
    new Function('module', 'exports', src)(m, m.exports);
    return m.exports;
  };
  global.TTOKJAE_RULES = load(page.match(/rules\/v[\d.]+\/rules\.js/)[0]);
  global.TTOKJAE_CALC = load(page.match(/rules\/calc-v\d+\.js/)[0]);
})();
const E = require('./engine.js');
let fail = 0;
function eq(name, got, exp, tol = 1) { const ok = Math.abs(got - exp) <= tol; if (!ok) fail++; console.log((ok ? 'PASS ' : 'FAIL ') + name + ` got=${Math.round(got)} exp=${Math.round(exp)}`); }
const base = (o = {}) => Object.assign({ year0: 2026, inf: 0, endAge: 90, rPre: 0, rPost: 0, crash: false, nhOn: false, house: 0, multi: false, dep: false,
  spend: 1e6, spendAge: 0, spend2: null,
  persons: [Object.assign({ age: 60, retireAge: 60, income: true, sev: 0, sevYears: 1, sevMode: 'lump', tc: 0, ntc: 0, isa: 0, cash: 0, cTc: 0, cIsa: 0, nps: 0, npsAge: 65 }, o.me || {})] }, o);

// 1) 예금 1억, 월 100만, 수익·물가 0 → 1,200만씩 8년(60~67세), 68세에 400만만 남아 바닥
let r = E.simulateOnce(base({ me: { cash: 1e8 } }), E.ORDERS[0], 15e6);
eq('예금만: 68세 바닥', r.deplAge, 68, 0);
eq('예금만: 68세 부족액 800만', r.rows[8].short, 8e6);
// 2) 세액공제분 3억(③), 60세, 월 100만 → 1,200만 순수령. 종합과세(약 26만)가 5.5%(약 70만)보다 싸서 종합과세 선택
r = E.simulateOnce(base({ me: { tc: 3e8 } }), E.ORDERS[0], 15e6);
const y0 = r.rows[0];
// 손계산: 인출 g, 세금 compTax(0,g) = g − 1,200만. g≈1,226.3만
const g = y0.w[0].P3; const tx = E.compTax(0, g, 0);
eq('③만: 세후 − 돌려받은 차액(일반계좌로) = 1,200만', g - tx - y0.surplus, 12e6, 2);
eq('③만: 돌려받은 차액 = 5.5% 가정 − 실제 종합과세', y0.surplus, g * 0.055 - tx, 2);
eq('③만: 종합과세 세액 = 손계산', tx, (() => { const inc = g - E.pensionDeduction(g) - 1.5e6; return Math.max(0, inc * 0.06 - 7e4) * 1.1; })(), 1);
eq('③만: 종합과세 선택', y0.tax[0].how === 'comp' ? 1 : 0, 1, 0);
// 3) 퇴직금 일시금: 2억·25년 → 퇴직소득세 5,075,000(국세)×1.1 = 5,582,500 뗀 돈이 예금으로
r = E.simulateOnce(base({ me: { sev: 2e8, sevYears: 25, sevMode: 'lump' } }), E.ORDERS[0], 15e6);
eq('퇴직소득세 2억·25년 국세', E.retirementTax(2e8, 25), 5075000);
eq('일시금 → 예금 1억 9,441만 7,500', r.retireAssets, 2e8 - 5582500);
// 4) 퇴직금 IRP 연금: 1년차 70% 납부 → 세율 2.5375%×0.7×1.1
r = E.simulateOnce(base({ me: { sev: 2e8, sevYears: 25, sevMode: 'irp' } }), E.ORDERS[0], 15e6);
const rr = 5075000 / 2e8 * 0.7 * 1.1;
eq('IRP 1년차 세후 1,200만', r.rows[0].w[0].P2 * (1 - rr), 12e6, 2);
eq('IRP 1년차 퇴직소득세', r.rows[0].tax[0].tRet, r.rows[0].w[0].P2 * rr, 1);
// 5) 국민연금: 1971년생(55세) 법정 65세, 월 100만, 2년 연기 → +14.4%
const pp = base({ me: { age: 55, retireAge: 55, cash: 5e8, nps: 1e6, npsAge: 67 } });
r = E.simulateOnce(pp, E.ORDERS[0], 15e6);
eq('법정 나이 65', r.npsLegal[0], 65, 0);
eq('연기 2년 월 114.4만', r.npsMon[0], 1.144e6);
eq('67세부터 연 1,372.8만', r.rows[12].pub, 1.144e6 * 12);
eq('66세 공적연금 0', r.rows[11].pub, 0);
// 6) 공적연금 소득세: 연 1,372.8만 → 공제 4,90+(1372.8−700)×0.2=624.56 → 소득 748.24 − 150 = 598.24 × 6% − 7 → ×1.1
eq('공적연금 소득세', r.rows[12].pubTax, ((13728000 - (4.9e6 + (13728000 - 7e6) * 0.2) - 1.5e6) * 0.06 - 7e4) * 1.1, 1);
// 7) 모으는 시기: 52세, 60세 은퇴, 연 900만 공제 + 300만 초과 납입, 수익 0 → 8년 뒤 ③ 7,200만 ① 2,400만
r = E.simulateOnce(base({ me: { age: 52, cTc: 1.2e7 } }), E.ORDERS[0], 15e6);
eq('적립 ③ 7,200만', r.rows[7].bal[0].b3, 7.2e7);
eq('적립 ① 2,400만', r.rows[7].bal[0].b1, 2.4e7);
// 8) 건보료: 연 공적연금 1,372.8만(50%) + 집 공시가 5억(과표 2.2억 → 490점), 물가 0
r = E.simulateOnce(Object.assign(pp, { nhOn: true, house: 5e8 }), E.ORDERS[0], 15e6);
const nhm = E.nhRegional({ pub: [13728000], fin: [0], taxBase: 2.2e8 });
eq('건보료 67세 연액', r.rows[12].nh, nhm.total * 12, 1);
// 10원 미만 버림(고지서 방식, fin-income-tax와 같음): 소득분 41,126.8 → 41,120 / 재산분 490점×211.5 = 103,635 → 103,630
// 건강보험료 144,750 → 장기요양 144,750×0.9448/7.19 = 19,020.6 → 19,020 → 월 163,770
eq('건보료 소득분 (686.4만÷12×7.19% → 10원 미만 버림)', nhm.incPrem, Math.floor(13728000 * 0.5 / 12 * 0.0719 / 10) * 10, 0);
eq('건보료 재산분 (490점×211.5원 → 10원 미만 버림)', nhm.propPrem, 103630, 0);
eq('건보료 월 합계 (장기요양도 따로 버림)', nhm.total, 163770, 0);
// 9) 은퇴 직후 폭락: 1년차·2년차 −20%
r = E.simulateOnce(base({ crash: true, rPost: 0.05, me: { isa: 1e8 } }), E.ORDERS[0], 15e6);
eq('폭락 1년차 수익률', r.rows[0].r * 100, -20, 0);
eq('폭락 3년차 수익률', r.rows[2].r * 100, 5, 0);
eq('폭락 1년차 말 ISA (1억−1,200만)×0.8', r.rows[0].bal[0].F, 8.8e7 * 0.8);
// 10) 물가: 2.5%면 3년 뒤 생활비 1,200만×1.025^3
r = E.simulateOnce(base({ inf: 0.025, me: { cash: 5e8 } }), E.ORDERS[0], 15e6);
eq('물가 반영 생활비', r.rows[3].spend, 12e6 * Math.pow(1.025, 3));
// 11) 최대 생활비: 예금 3억, 60→89세(30년), 수익 0 → 월 83.33만
const ms = E.maxSpend(base({ endAge: 89, me: { cash: 3e8 } }));
eq('최대 월 생활비 3억/30년/12', ms, 3e8 / 30 / 12, 50);
// 12) 수령한도: 56세 ③ 1억 (n=2) → 한도 1억/9×1.2 = 1,333만 → 그 이상은 P3x(16.5%)
r = E.simulateOnce(base({ spend: 2e6, me: { age: 56, retireAge: 56, tc: 1e8 } }), E.ORDERS[0], 15e6);
eq('수령한도 안 ③ = 1,333.3만', r.rows[0].w[0].P3in, 1e8 / 9 * 1.2, 1);
eq('한도 넘긴 ③에 16.5%', r.rows[0].tax[0].tOth, r.rows[0].w[0].P3x * 0.165, 1);
// 13) 부부: 각자 1,500만원 기준
const cp = base({ spend: 2.5e6, persons: [
  { age: 60, retireAge: 60, income: true, sev: 0, sevYears: 1, sevMode: 'lump', tc: 3e8, ntc: 0, isa: 0, cash: 0, cTc: 0, cIsa: 0, nps: 0, npsAge: 65 },
  { age: 60, retireAge: 60, income: true, sev: 0, sevYears: 1, sevMode: 'lump', tc: 3e8, ntc: 0, isa: 0, cash: 0, cTc: 0, cIsa: 0, nps: 0, npsAge: 65 }] });
r = E.simulate(cp);
eq('부부 1년차 각자 1,500만원 이하', Math.max(r.rows[0].w[0].P3in, r.rows[0].w[1].P3in) <= 25e6 + 1 ? 1 : 0, 1, 0);
// 14) 전체 최적화는 버티는 나이가 순서 하나로 계산한 것보다 짧지 않다
const big = base({ inf: 0.025, rPost: 0.04, nhOn: true, house: 5e8, spend: 3.5e6, me: { age: 52, retireAge: 60, sev: 2e8, sevYears: 25, sevMode: 'irp', tc: 5e7, ntc: 2e7, isa: 5e7, cash: 3e7, cTc: 9e6, nps: 1.5e6, npsAge: 65 } });
const best = E.simulate(big); const one = E.simulateOnce(big, E.ORDERS[5], 15e6);
eq('최적 순서 ≥ 임의 순서', (best.depleteT ?? 999) >= (one.depleteT ?? 999) ? 1 : 0, 1, 0);
// 15) 은퇴 전 일반계좌 세금은 taxDivPre로 따로, 은퇴 후 세금 합계(sum.tax)에 안 들어감 → 카드 내역 합 = 카드 금액
r = E.simulateOnce(base({ age: 53, rPre: 0.07, rPost: 0.06, me: { age: 53, cash: 2e7, tc: 3e8 } }), E.ORDERS[0], 15e6);
eq('은퇴 전 일반계좌 세금 = 2,000만 7년 복리 15.4%', r.sum.taxDivPre, (() => { let T = 2e7, s = 0; for (let k = 0; k < 7; k++) { const d = T * 0.07 * 0.154; s += d; T += T * 0.07 - d; } return s; })(), 1);
eq('카드 내역 합 = 카드 금액', r.sum.taxRetire + r.sum.taxPension + r.sum.taxOther + r.sum.taxPub + r.sum.taxDiv, r.sum.tax, 1);
// 16) 세법 기준금액 물가연동: 물가 0%면 켜도 같고, 켜면 공적연금 소득세 = 오늘 돈 가치로 계산 × 물가
const ix = base({ inf: 0.03, me: { age: 55, retireAge: 55, cash: 5e8, nps: 1e6, npsAge: 65 } });
const offR = E.simulateOnce(ix, E.ORDERS[0], 15e6), onR = E.simulateOnce({ ...ix, taxIndex: true }, E.ORDERS[0], 15e6);
const z = base({ me: { age: 55, retireAge: 55, cash: 5e8, nps: 1e6, npsAge: 65 } });
eq('물가 0%면 연동 켜도 같은 세금', E.simulateOnce({ ...z, taxIndex: true }, E.ORDERS[0], 15e6).sum.tax, E.simulateOnce(z, E.ORDERS[0], 15e6).sum.tax, 1);
eq('연동 켜면 65세 공적연금 소득세 = 오늘 돈 가치 세금 × 1.03^10', onR.rows[10].pubTax, E.compTax(12e6, 0, 0) * Math.pow(1.03, 10), 1);
eq('연동 끄면 명목 공적연금에 지금 공제를 그대로', offR.rows[10].pubTax, E.compTax(12e6 * Math.pow(1.03, 10), 0, 0), 1);
// 17) 배당률을 알면 건보료용 이자·배당 = 배당 + 판 금액 × 차익 비율 (미실현 주가상승분은 빠짐)
{ const p0 = base({ rPost: 0.08, divPost: 0.03, endAge: 61, spend: 0, spendAge: 61, spend2: 1e6, me: { cash: 1e8 } });
  const o = E.simulateOnce(p0, E.ORDERS[0], 15e6);
  eq('안 판 해: 이자·배당 = 배당 3% (300만)', o.rows[0].fin[0], 3e6, 1);
  eq('1년 뒤 일반계좌 = 1억 + 800만×(1−15.4%)', o.rows[0].bal[0].T, 1e8 + 8e6 * 0.846, 1);
  const T1 = 1e8 + 8e6 * 0.846, Tb1 = 1e8 + 3e6 * 0.846, sold = 12e6 * (1 - Tb1 / T1);
  eq('판 해: 이자·배당 = 남은 돈 배당 + 판 1,200만의 차익', o.rows[1].fin[0], (T1 - 12e6) * 0.03 + sold, 1);
  const q = E.simulateOnce({ ...p0, divPost: null }, E.ORDERS[0], 15e6);
  eq('배당률 모르면(직접 입력) 수익 전체 8% = 800만', q.rows[0].fin[0], 8e6, 1);
  // 폭락 연도(총수익률 −20%)에도 배당 3%는 나온다 → 이자·배당 300만, 세금은 배당분 300만×15.4%
  const c = E.simulateOnce({ ...p0, rPost: -0.2 }, E.ORDERS[0], 15e6);
  eq('폭락 해에도 이자·배당 = 배당 3% (300만)', c.rows[0].fin[0], 3e6, 1);
  eq('폭락 해 일반계좌 = 1억 − 2,000만 − 배당세 46.2만', c.rows[0].bal[0].T, 1e8 - 2e7 - 3e6 * 0.154, 1);
  // 총수익률 2% < 배당률 3% 인 해도 배당은 3% 그대로
  const s = E.simulateOnce({ ...p0, rPost: 0.02 }, E.ORDERS[0], 15e6);
  eq('총수익률<배당률 해에도 이자·배당 = 3% (300만)', s.rows[0].fin[0], 3e6, 1); }
// 18) 건보 판정 기준 금액은 명목 고정: 물가 2.5%·20년 뒤 명목 금융 1,300만은 전액 반영, 명목 공적연금 2,200만은 피부양자 탈락
{ const k = Math.pow(1.025, 20);
  eq('명목 금융 1,300만 → 건보 반영 1,300만', E.nhRegional({ fin: [13e6 / k], ix: k }).income * k, 13e6, 1);
  eq('명목 공적연금 2,200만 → 피부양자 탈락', E.nhDependentOk([{ pub: 22e6 / k, fin: 0, taxBase: 0 }], k) ? 1 : 0, 0, 0);
  eq('명목 공적연금 1,900만 → 피부양자 유지', E.nhDependentOk([{ pub: 19e6 / k, fin: 0, taxBase: 0 }], k) ? 1 : 0, 1, 0);
  // 국민연금 오늘 연 1,800만(물가연동) → 1,800×1.025^5 = 2,036만 > 2,000만이라 5년차(70세)부터 탈락
  const o = E.simulateOnce(base({ inf: 0.025, nhOn: true, dep: true, endAge: 75, me: { age: 65, retireAge: 65, cash: 5e8, nps: 1.5e6, npsAge: null } }), E.ORDERS[0], 15e6);
  eq('69세까지 피부양자', o.rows[4].nhDep ? 1 : 0, 1, 0);
  eq('70세부터 지역가입자', o.rows[5].nhDep ? 1 : 0, 0, 0); }
// 19) 지역 하한: 월 소득 280,000원 바로 위도 하한 20,160원
eq('공적연금 672.5만 → 소득분 하한 20,160', E.nhRegional({ pub: [6.725e6] }).incPrem, 20160, 0.01);
// 20) 연금계좌 손실은 ③ → ② → ① 순서로 (시행령 제40조의3 ⑤)
{ const o = E.simulateOnce(base({ rPre: -0.1, endAge: 62, spend: 0, me: { age: 57, ntc: 1e8 } }), E.ORDERS[0], 15e6);
  eq('은퇴 전 −10%×3년: ① 7,290만', o.rows[2].bal[0].b1, 7.29e7, 1);
  eq('은퇴 전 −10%×3년: ③ 음수 아님', o.rows[2].bal[0].b3, 0, 0);
  const c = E.simulateOnce(base({ rPre: 0.1, crash: true, endAge: 61, spend: 0, me: { age: 59, ntc: 1e8 } }), E.ORDERS[0], 15e6);
  eq('+10% 후 −20%: ③ 1,000만이 먼저 0', c.rows[1].bal[0].b3, 0, 0);
  eq('+10% 후 −20%: ① 8,800만', c.rows[1].bal[0].b1, 8.8e7, 1); }
// 21) 그해에 은퇴했다면: rSeq·ixSeq를 넣으면 그 수익률·물가로 계산 (손계산)
{ const p0 = base({ endAge: 62, me: { isa: 1e8 } });   // 60세 은퇴, 3년, ISA만 → 세금·건보료 없음
  const o = E.simulateOnce({ ...p0, rSeq: [0.1, -0.2, 0.05], ixSeq: [1, 1.1, 1.21, 1.3] }, E.ORDERS[0], 15e6);
  const F1 = (1e8 - 12e6) * 1.1, F2 = (F1 - 12e6 * 1.1) * 0.8, F3 = (F2 - 12e6 * 1.21) * 1.05;
  eq('과거 1년차 ISA (1억−1,200만)×1.1', o.rows[0].bal[0].F, F1, 1);
  eq('과거 2년차 생활비 = 1,200만×물가지수 1.1', o.rows[1].spend, 12e6 * 1.1, 1);
  eq('과거 2년차 ISA ×0.8', o.rows[1].bal[0].F, F2, 1);
  eq('과거 3년차 ISA', o.rows[2].bal[0].F, F3, 1);
  // 폭락 가정은 rSeq가 있으면 쓰지 않는다
  const c = E.simulateOnce({ ...p0, crash: true, rSeq: [0.1, -0.2, 0.05], ixSeq: [1, 1.1, 1.21, 1.3] }, E.ORDERS[0], 15e6);
  eq('rSeq가 있으면 폭락 가정 무시', c.rows[0].r * 100, 10, 1e-9);
  // rSeq = rPost 반복, ixSeq = (1+inf)^t 면 기존 계산과 완전히 같다
  const q = base({ inf: 0.025, rPost: 0.04, rPre: 0.06, endAge: 95, nhOn: true, house: 4e8, me: { age: 53, retireAge: 60, sev: 1e8, sevYears: 20, sevMode: 'irp', tc: 1e8, isa: 3e7, cash: 5e7, nps: 1.2e6 } });
  const same = E.simulate({ ...q, rSeq: Array(36).fill(0.04), ixSeq: Array.from({ length: 44 }, (_, t) => Math.pow(1.025, t)) });
  eq('상수 배열 주입 = 기존 결과 (완전히 같음)', JSON.stringify(same) === JSON.stringify(E.simulate(q)) ? 1 : 0, 1, 0); }
// 22) 과거 데이터·창 나누기
{ const H = E.HIST;
  eq('과거 데이터 35개 연도 (1991~2025)', H.stock.length === 35 && H.cpi.length === 35 && H.to - H.from + 1 === 35 ? 1 : 0, 1, 0);
  eq('1997년 원화 S&P500 +123.6% (외환위기 환율 급등)', H.stock[1997 - 1991] * 1000, 1235.667, 0.001);
  eq('2008년 원화 −15.6%', H.stock[2008 - 1991] * 1000, -155.558, 0.001);
  // 60세 은퇴·95세까지 = 36년 → 1991년 시작도 2025년까지 35년만 확인 가능 → 판정 안 됨(open)
  const p1 = base({ endAge: 95, spend: 1e6, me: { isa: 3e8 } });
  const w = E.historyWindow(p1, 1991, 1);
  eq('36년 계획: 1991년 시작은 35년만 확인', w.n, 35, 0);
  eq('36년 계획: 판정 안 됨', w.status === 'open' ? 1 : 0, 1, 0);
  eq('마지막 확인 나이 = 60+34 = 94세', w.lastAge, 94, 0);
  // 주식 0%면 수익률 = 그해 물가 + 1%p
  const w0 = E.historyWindow(base({ endAge: 62, me: { isa: 1e8 } }), 2022, 0);
  eq('주식 0%: 2022년 수익률 = 물가 5.09% + 1%p', w0.r1 * 1e4, (H.cpi[31] + 0.01) * 1e4, 1e-6);
  // 손계산: 2022년 60세 은퇴, ISA 1억, 연 1,200만(오늘 돈 가치), 3년, 주식 100%
  const w2 = E.historyWindow(base({ endAge: 62, me: { isa: 1e8 } }), 2022, 1);
  const s = H.stock, cp = H.cpi, i = 31;
  let F = (1e8 - 12e6) * (1 + s[i]); F = (F - 12e6 * (1 + cp[i])) * (1 + s[i + 1]); F = (F - 12e6 * (1 + cp[i]) * (1 + cp[i + 1])) * (1 + s[i + 2]);
  eq('2022년 은퇴 3년 뒤 ISA 손계산', w2.res.rows[2].bal[0].F, F, 1);
  eq('2022년 은퇴: 끝까지 확인(full)', w2.status === 'full' ? 1 : 0, 1, 0);
  eq('남은 돈 오늘 돈 가치 = 명목 ÷ 3년 물가', w2.endReal, F / ((1 + cp[i]) * (1 + cp[i + 1]) * (1 + cp[i + 2])), 1);
  // 요약: 10년 계획(60~69세) → 1991~2016년 26개 판정, 2017~2025년 9개 판정 안 됨
  const h = E.simulateHistory(base({ endAge: 69, spend: 2e6, me: { isa: 2e8 } }), 1);
  eq('10년 계획: 판정 안 된 시작 연도 9개', h.open, 9, 0);
  eq('10년 계획: 판정 26개 = 바닥 + 완주', h.full + h.depl, 26, 0);
  eq('겹치지 않는 구간 35÷10 = 3개', h.indep, 3, 0);
  eq('가장 나쁜 해가 가장 좋은 해보다 나쁘거나 같음', (h.worst.status === 'depl' ? h.worst.deplAge : 999) <= (h.best.status === 'depl' ? h.best.deplAge : 999) ? 1 : 0, 1, 0);
  eq('10년 계획: 끝까지 확인된 시작 연도 = 1991~2016 26개', h.nComp, 26, 0);
  eq('중간·가장 좋은 해는 끝까지 확인된 해(2016년 이전)에서만', h.median.y <= 2016 && h.best.y <= 2016 ? 1 : 0, 1, 0);
  // 36년 계획(데이터 35년)이면 끝까지 확인된 해가 없어 중간·가장 좋은 해를 내지 않는다
  const h36 = E.simulateHistory(p1, 1);
  eq('36년 계획: 끝까지 확인된 시작 연도 0개', h36.nComp, 0, 0);
  eq('36년 계획: 중간·가장 좋은 해 없음', h36.median === null && h36.best === null ? 1 : 0, 1, 0);
  eq('36년 계획: 겹치지 않는 구간 0개', h36.indep, 0, 0); }
// 23) 감사 지적 반영: 겹치지 않는 나눔·3년 누적·1997년 알림·나이 안내·배당률 가정
{ const H = E.HIST;
  const h10 = E.simulateHistory(base({ endAge: 69, spend: 2e6, me: { isa: 2e8 } }), 1);
  eq('10년: 끝까지 확인 + 중간 바닥 + 확인 중 = 35', h10.nComp + h10.lateDepl + h10.open, 35, 0);
  eq('10년: 마지막 끝까지 확인 연도 2016', h10.lastComp, 2016, 0);
  eq('10년: 2016년 시작은 1997년을 안 지남 → 알림 없음', h10.with97 ? 1 : 0, 0, 0);
  const h30 = E.simulateHistory(base({ endAge: 89, spend: 1e6, me: { isa: 3e8 } }), 1);
  eq('30년: 나눔 합 35', h30.nComp + h30.lateDepl + h30.open, 35, 0);
  eq('30년: 끝까지 확인 1991~1996 → 모두 1997년 지남', h30.with97 ? 1 : 0, 1, 0);
  const h35 = E.simulateHistory(base({ endAge: 94, spend: 1e6, me: { isa: 3e8 } }), 1);
  eq('35년: 끝까지 확인은 1991년 하나', h35.lastComp, 1991, 0);
  const h36 = E.simulateHistory(base({ endAge: 95, spend: 1e6, me: { isa: 3e8 } }), 1);
  eq('36년: 끝까지 확인하려면 94세 이하(60+35−1)', h36.fitAge, 94, 0);
  eq('36년: 나눔 합 35', h36.nComp + h36.lateDepl + h36.open, 35, 0);
  const pr = base({ endAge: 62, me: { isa: 1e8 } });
  eq('2025년 시작(1년)은 첫 3년 누적 없음', E.historyWindow(pr, 2025, 1).r3 === null ? 1 : 0, 1, 0);
  eq('2024년 시작(2년)도 없음', E.historyWindow(pr, 2024, 1).r3 === null ? 1 : 0, 1, 0);
  eq('2023년 시작(3년)은 있음', (1 + H.stock[32]) * (1 + H.stock[33]) * (1 + H.stock[34]) - 1, E.historyWindow(pr, 2023, 1).r3, 1e-12);
  const g = Math.pow(H.stock.reduce((a, r) => a * (1 + r), 1), 1 / 35) - 1;
  eq('연평균(복리) = 35년 곱의 35제곱근', h10.cagr, g, 1e-12);
  eq('연평균(복리) 약 13.5%', Math.round(h10.cagr * 1000), 135, 0);
  // 배당률: 직접 입력(배당률 모름)이면 주식 몫 1.5%로 판정 = divPost 1.5%를 준 것과 같다
  const pc = base({ endAge: 79, spend: 1e6, me: { cash: 3e8 } });
  const wd = E.historyWindow(pc, 2000, 1), w15 = E.historyWindow({ ...pc, divPost: H.divStock }, 2000, 1), w30 = E.historyWindow({ ...pc, divPost: 0.03 }, 2000, 1);
  eq('직접 입력 = 배당률 1.5% 가정', JSON.stringify(wd.res) === JSON.stringify(w15.res) ? 1 : 0, 1, 0);
  eq('종목 모드는 그 배당률(3%)로 → 판정용 배당이 다름', w30.res.rows[0].fin[0] > wd.res.rows[0].fin[0] ? 1 : 0, 1, 0);
  eq('일반계좌 세금은 해마다 잡힘(과거 계산)', wd.res.sum.taxDiv > 0 ? 1 : 0, 1, 0);
  // divSeq를 divPost와 같은 상수로 주면 기존 계산과 완전히 같다
  const q = base({ inf: 0.025, rPost: 0.04, endAge: 90, nhOn: true, divPost: 0.02, me: { cash: 3e8, isa: 5e7 } });
  eq('divSeq 상수 = divPost (완전히 같음)', JSON.stringify(E.simulate({ ...q, divSeq: Array(31).fill(0.02) })) === JSON.stringify(E.simulate(q)) ? 1 : 0, 1, 0); }
// 24) 과거 계산의 일반계좌 과세(taxOnSale): 이자·배당은 해마다, 매매차익은 팔 때 15.4% (평균 원가)
{ const TD = E.TAX.DIV;
  const run = o => E.simulateOnce(base({ taxOnSale: true, spend: 0, me: { cash: 1e8 }, ixSeq: [1, 1, 1, 1, 1], ...o }), E.ORDERS[0], 15e6);
  // 첫해 5,000만 쓰고(원가 그대로라 세금 0) 남은 5,000만이 2배 → 둘째 해 5,000만: 차익 비율 50% → 판 돈의 7.7%가 세금
  const a = run({ endAge: 61, spend: 5e7 / 12, rSeq: [1, 0], divSeq: [0, 0] });
  const g1 = 5e7 / (1 - 0.5 * TD);
  eq('팔 때 과세: 안 팔아 생긴 차익은 그해 세금 0', a.rows[0].taxDiv + a.rows[0].taxW, 0);
  eq('팔 때 과세: 판 돈 = 5,000만 ÷ (1 − 차익 50% × 15.4%)', a.rows[1].w[0].T, g1);
  eq('팔 때 과세: 세금 = 판 돈 × 50% × 15.4%', a.sum.taxGain, g1 * 0.5 * TD);
  eq('팔 때 과세: 세금 항목 합 = 세금 합계', a.sum.taxRetire + a.sum.taxPension + a.sum.taxOther + a.sum.taxPub + a.sum.taxDiv + a.sum.taxGain, a.sum.tax);
  // 2,000만씩: 8,000만이 −50% → 손실에서 팔면 세금 0, 원가도 판 비율(절반)만 빠짐 → +200% 뒤 6,000만(원가 4,000만) 차익 비율 1/3
  const l = run({ endAge: 62, spend: 2e7 / 12, rSeq: [-0.5, 2, 0], divSeq: [0, 0, 0] });
  eq('손실에서 팔면 세금 0', l.rows[1].taxW, 0);
  eq('평균 원가: 다음 매도는 차익 1/3에 과세(손실 이월 없음)', l.rows[2].taxW, 2e7 / (1 - TD / 3) * TD / 3);
  // 배당 2%·총수익 10%·인출 0: 배당에만 과세, 안 판 차익의 세금은 '다 찾았을 때'에서 뺀다
  const d = run({ endAge: 60, rSeq: [0.1], divSeq: [0.02] });
  const T = 1.1e8 - 2e6 * TD, cost = 1e8 + 2e6 * (1 - TD);
  eq('배당·이자는 해마다 과세', d.sum.taxDiv, 2e6 * TD);
  eq('다 찾았을 때 = 잔액 − 안 판 차익 × 15.4%', d.liquid, T - (T - cost) * TD);
  // 은퇴 전 수익은 현행대로 해마다 과세했으니 은퇴 시점 잔액이 원가
  const s = run({ endAge: 60, spend: 1e6, rPre: 0.1, divPre: 0, rSeq: [0], divSeq: [0], me: { age: 59, retireAge: 60, cash: 1e8 } });
  eq('은퇴 전 수익은 다시 과세하지 않음', s.sum.taxGain, 0);
  const pc = base({ endAge: 79, spend: 1e6, me: { cash: 3e8 } });
  eq('과거 계산은 팔 때 과세를 쓴다', E.historyWindow(pc, 2000, 1).res.sum.taxGain > 0 ? 1 : 0, 1, 0);
  eq('고정 수익률 결과에는 없음', 'taxGain' in E.simulate(pc).sum ? 1 : 0, 0, 0); }
console.log('예시 결과: 고갈', best.deplAge, '순서', best.order.join('>'), 'cap', best.capNoPub / 1e4, '최대 월', Math.round(E.maxSpend(big) / 1e4));
console.log(fail ? `\n${fail} FAIL` : '\nALL PASS');
