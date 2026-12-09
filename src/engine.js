/* ===== 노후 자금 고갈 시뮬레이터 엔진 (2026년 세법·건보료 기준) =====
   세금 규칙은 연금 인출 세금 시뮬레이터(ttokjaeTV/pension-tax-sim/src/engine.js)와 같은 값,
   건보료는 같은 파일의 NH·nhRegional·nhDependent와 같은 값입니다. 한쪽을 바꾸면 다른 쪽도 같이 바꾸세요.
   금액 단위: 원 · 나이: 만 나이 · 1년 단위 계산(인출은 매년 초, 수익은 남은 돈에 연말 반영)
   제도 숫자(세율·한도·구간표·건보 요율·국민연금 값)는 공용 기준 파일 rules.js(전역 TTOKJAE_RULES)에서 읽고,
   법정 계산(누진세·연금소득공제·종합과세·퇴직소득세·건보료·피부양자·국민연금 개시 나이)은 공용 계산 엔진 calc-v1.js(전역 TTOKJAE_CALC)가 한다.
   아래 옛 이름 함수(pensionRate·compTax·nhRegional …)는 엔진을 부르는 얇은 껍데기 — 이름·인자·단위·결과(부동소수 끝자리까지)가 전환 전과 같다 */

const TR = TTOKJAE_RULES;
const CALC = TTOKJAE_CALC.bind(TR);
const TAX = { LOCAL: 1 + TR.INCOME_TAX.local, SEP_LIMIT: TR.PENSION.separateLimit, SEP_RATE: TR.PENSION.separateRateNational,
  OTHER_RATE: TR.PENSION.otherIncomeRateNational, BASIC: TR.INCOME_TAX.basicDeduction, ELDER: TR.INCOME_TAX.elderDeduction,
  STD_CREDIT: TR.INCOME_TAX.standardTaxCredit, DIV: TR.FIN_INCOME.withholdingWithLocal };
// 수령 나이 < 상한인 첫 행 (70 미만 5%, 80 미만 4%, 그 이상 3% — 국세)
function pensionRate(age) { return CALC.pension.rate(age); }
// 실제 수령연차 ≤ 상한인 첫 행 (10년 이하 70%, 20년 이하 60%, 초과 50%)
function retireFactor(n) { return CALC.pension.retireRatio(n); }
function progressiveTax(base) { return CALC.incomeTax.basic(base); }
function pensionDeduction(total) { return CALC.incomeTax.pensionDeduction(total); }
// 연금소득 종합과세 (지방세 포함). extraDed: 경로우대·배우자공제 등 추가 인적공제 — 과세표준 = 소득금액 − 기본공제 − extraDed
function compTax(pub, priv, extraDed) { return CALC.incomeTax.comprehensive({ pension: [pub, priv], extraDeduction: extraDed }).total; }
// 퇴직소득세 (국세)
function retirementTax(sev, years) { return CALC.retirementTax.calc(sev, years).national; }

/* ---- 건보료 (pension-tax-sim/src/engine.js NH와 같은 값 — rules.js NHIS) ---- */
const NH = { hi: TR.NHIS.healthRate, ltc: TR.NHIS.ltcRate, floorIncomeM: TR.NHIS.floorIncomeMonthly, floorPrem: TR.NHIS.premiumFloorMonthly,
  capPremM: TR.NHIS.premiumCapMonthly, perPoint: TR.NHIS.perPoint, propDed: TR.NHIS.propertyDeduction, finMin: TR.NHIS.finIncomeThreshold,
  pubRate: TR.NHIS.publicPensionRatio, depIncome: TR.NHIS.dependent.income, depProp1: TR.NHIS.dependent.propLow,
  depProp2: TR.NHIS.dependent.propHigh, depPropIncome: TR.NHIS.dependent.propIncome };
function houseTaxBase(g, multi) { return CALC.property.houseTaxBase(g, multi); }
function propPoints(tb) { return CALC.nhis.propertyPoints(tb); }
// 판정 기준 금액(이자·배당 1,000만원, 피부양자 2,000만원·5.4억·9억·1,000만원)은 법에 정한 명목 금액이라 물가에 연동하지 않는다
// (국민건강보험법 시행규칙 제44조①, 별표 1의2). 오늘 돈 가치로 계산할 때는 k(= 물가 배수)로 기준을 나눠 비교 = 명목 금액을 고정 기준과 비교
// 지역 건보료: 소득분·재산분을 각각 10원 미만 버리고, 장기요양은 버림한 건강보험료 기준으로 다시 버림(고지서 방식, fin-income-tax와 같은 순서). o.ix = 물가 배수
function nhRegional(o) {
  const r = CALC.nhis.regional({ pub: o.pub, fin: o.fin, other: o.other, taxBase: o.taxBase, k: o.ix });
  return { income: r.income, incPrem: r.incPrem, propPrem: r.propPrem, health: r.health, ltc: r.ltc, total: r.total };
}
function nhDependentOk(people, k) {   // 소득 요건은 부부 함께, 재산 요건은 각자. k: 물가 배수(오늘 돈 가치로 넣었을 때 기준을 나눔)
  return CALC.nhis.dependent(people, { k }).ok;
}

/* ---- 연금계좌 운용손익 ----
   수익은 모두 ③. 손실은 원금을 인출 순서의 반대(③ → ② → ①)로 차감 (소득세법 시행령 제40조의3 제5항) — 바구니가 음수가 되지 않게.
   pension-tax-sim/src/engine.js와 같은 규칙 */
function growPension(x, r) {
  const g = (x.b1 + x.b2 + x.b3) * r;
  if (g >= 0) { x.b3 += g; return; }
  let loss = -g;
  const l3 = Math.min(x.b3, loss); x.b3 -= l3; loss -= l3;
  const l2 = Math.min(x.b2, loss); x.b2 -= l2; loss -= l2;
  x.b1 -= Math.min(x.b1, loss);
}

/* ---- 국민연금 ---- */
function npsLegalAge(by) { return CALC.nps.startAge(by); }
function npsFactor(shift) { return CALC.nps.timingFactor(shift); }   // 1년 앞당길 때 −6%, 미룰 때 +7.2% (5년 제한은 simulateOnce에서 개시 나이를 자름)

/* ---- 인출 순서 후보 ----
   T 예금·일반계좌 · F ISA·국내주식(비과세) · P1 세액공제 받지 않은 원금 · P2 퇴직금(IRP, 한도 안)
   P3a 세액공제 받은 원금·운용수익(1인 연 상한까지) · P3b 그 위(한도 안) · P2x·P3x 연금수령한도 넘겨서 */
const ORDERS = [
  ['T', 'P3a', 'P1', 'F', 'P2', 'P3b', 'P2x', 'P3x'],
  ['T', 'P3a', 'P2', 'P1', 'F', 'P3b', 'P2x', 'P3x'],
  ['T', 'P2', 'P3a', 'P1', 'F', 'P3b', 'P2x', 'P3x'],
  ['T', 'P1', 'F', 'P3a', 'P2', 'P3b', 'P2x', 'P3x'],
  ['P3a', 'T', 'P2', 'P1', 'F', 'P3b', 'P2x', 'P3x'],
  ['T', 'F', 'P1', 'P2', 'P3a', 'P3b', 'P2x', 'P3x'],
];
const CAPS_NOPUB = [TAX.SEP_LIMIT, 20e6, 25e6];   // 공적연금 받기 전 해의 P3a 상한 후보 (종합과세가 더 싼 구간을 쓸지) // rules-ok: 인출 탐색 후보값(제도 아님)
const TIER_NAME = { T: '예금·일반계좌', F: 'ISA·국내주식', P1: '세액공제 받지 않은 원금', P2: '퇴직금 IRP', P3a: '세액공제 받은 원금·수익', P3b: `세액공제 받은 원금·수익(${(TAX.SEP_LIMIT / 1e4).toLocaleString('ko-KR')}만원 넘겨서)`, P2x: '퇴직금(수령한도 넘겨서)', P3x: '세액공제 받은 원금·수익(수령한도 넘겨서)' };

/*
 p = {
   year0, inf, endAge, rPre, rPost, crash, nhOn, house, multi, dep,
   taxIndex (true면 세법 기준금액 — 연금소득공제·과표구간·인적공제·1,500만원·2,000만원 — 도 물가만큼 오른다고 봄, 기본 false = 현행법 고정),
   divPre, divPost (일반계좌 수익 중 배당률, 소수. null이면 수익 전체를 이자·배당으로 봄 — 직접 입력 수익률일 때),
   rSeq (선택: 꺼내 쓰는 시기 n년째 수익률 배열 — 있으면 rPost·crash 대신), ixSeq (선택: t년째 물가 지수 배열 — 있으면 inf 대신),
   divSeq (선택: 꺼내 쓰는 시기 n년째 일반계좌 배당·이자율 배열 — 있으면 divPost 대신),
   spend (월, 오늘 돈 가치), spendAge, spend2 (중간 변경: 본인 spendAge부터 월 spend2, 없으면 null),
   persons: [{ age, retireAge(본인만, 배우자는 같은 해 은퇴), income(true/false),
     sev(은퇴 때 퇴직금 세전), sevYears, sevMode 'lump'|'irp',
     tc(세액공제 받은 원금 잔액), ntc(세액공제 받지 않은 원금), isa, cash, cTc(연 연금 납입), cIsa(연 ISA 납입),
     nps(월, 오늘 돈 가치, 법정 나이 기준), npsAge(받기 시작 나이) }]
 }
*/
function simulateOnce(p, order, capNoPub) {
  const P = p.persons.map(x => ({ ...x }));
  const me = P[0];
  const R = Math.max(0, me.retireAge - me.age);           // 은퇴까지 남은 해
  const endT = Math.max(R, p.endAge - me.age);             // 본인 계획 나이까지
  const couple = P.length > 1;
  P.forEach(x => {
    x.b1 = x.ntc; x.b2 = 0; x.b3 = x.tc; x.F = x.isa; x.T = x.cash; x.Tb = x.cash; x.retRate = 0; x.n2 = 0; x.n2Start = null;
    x.by = p.year0 - x.age; x.npsLegal = npsLegalAge(x.by);
    x.npsStart = Math.min(x.npsLegal + TR.NPS.maxDeferralYears, Math.max(x.npsLegal - TR.NPS.maxEarlyYears, Math.round(x.npsAge || x.npsLegal)));
    x.npsMon = (x.nps || 0) * npsFactor(x.npsStart - x.npsLegal);
  });
  const rows = [];
  // taxDivPre: 은퇴 전 적립 기간에 일반계좌에서 뗀 세금 — '은퇴 후 세금 합계'에는 넣지 않고 따로 둔다
  const sum = { tax: 0, taxRetire: 0, taxPension: 0, taxOther: 0, taxPub: 0, taxDiv: 0, taxDivPre: 0, nh: 0, withdrawn: 0, pub: 0, spend: 0, short: 0,
    compYears: 0, sepYears: 0, overYears: 0, finWarnYears: 0 };
  let depleteT = null, retireAssets = 0, retireAssetsBy = null;

  /* 일반계좌 한 해 수익 반영.
     세금: 수익 전체에 해마다 15.4% (국내상장 해외 ETF라면 팔 때 낼 세금을 미리 떼는 보수적 단순화).
     p.taxOnSale(그해에 은퇴했다면)은 은퇴한 해부터 다르다: 이자·배당만 해마다, 매매차익은 팔 때 15.4%.
     이때 Tb는 평균 원가(은퇴 시점 잔액 + 이후 넣은 돈·재투자 배당)이고, 손실에서 팔면 세금 0 — 환급·손실 이월 없음.
     건보료·금융소득종합과세 판정용 이자·배당(lastFin): 배당 + 그해 팔아서 생긴 차익만.
     배당률을 모르면(직접 입력 수익률) 수익 전체를 이자·배당으로 본다(예금처럼).
     배당은 주가와 따로 나온다: 총수익률이 배당률보다 낮거나 마이너스인 해(폭락)에도 배당은 그대로 받고 그만큼 세금·건보료 판정에 잡힌다.
     (총수익률 = 배당 + 주가 변동이므로, 배당을 받는 해에는 주가 몫이 그만큼 더 떨어진 것으로 본다 — 총자산 변화는 같다) */
  function growT(x, r, div, sold, onSale) {
    const tg = x.T * r;
    const d = div == null ? 0 : Math.max(0, x.T * Math.max(0, div));
    // 배당이 총수익보다 크면 최소한 배당에는 세금이 붙는다. onSale이면 배당·이자에만(주가 차익은 draw에서 팔 때)
    const dt = (onSale && div != null ? d : Math.max(0, tg, d)) * TAX.DIV;
    let fin;
    if (div == null) { fin = Math.max(0, tg); x.Tb = x.T + tg - dt; }
    else {
      x.Tb += d * (1 - TAX.DIV);                      // 받은 배당(세후)은 다시 산 원금
      fin = d + (sold || 0);
    }
    x.T += tg - dt;
    if (!onSale) x.Tb = Math.min(x.Tb, x.T);            // 원가 추적 중에는 평가손이 나도 원가를 깎지 않는다
    x.lastFin = fin;
    return dt;
  }

  for (let t = 0; t <= endT; t++) {
    const yr = p.year0 + t, ix = p.ixSeq ? p.ixSeq[t] : Math.pow(1 + p.inf, t);   // ixSeq: 과거 연도별 물가 지수(그해에 은퇴했다면)
    const kx = p.taxIndex ? ix : 1;                     // 세법 기준금액 물가연동이면 오늘 돈 가치로 세금 계산
    const ct = (pub, priv, ded) => compTax(pub / kx, priv / kx, ded) * kx;
    const SEP = TAX.SEP_LIMIT * kx;
    const ages = P.map(x => x.age + t);
    const row = { t, yr, ages, phase: t < R ? 'save' : 'draw' };

    if (t < R) {   // ---------- 모으는 시기 ----------
      const r = p.rPre;
      P.forEach(x => {
        growPension(x, r);                              // 연금계좌 운용수익은 모두 ③, 손실은 ③ → ② → ①
        x.F *= 1 + r;
        sum.taxDivPre += growT(x, r, p.divPre, 0);
        const c = Math.min(Math.max(0, x.cTc || 0), TR.PENSION_SAVINGS.contributionLimit);
        const ded = x.income === false ? 0 : Math.min(c, TR.PENSION_SAVINGS.creditLimitTotal);
        x.b3 += ded; x.b1 += c - ded;
        x.F += Math.min(Math.max(0, x.cIsa || 0), TR.ISA.annualLimit);
      });
      row.bal = P.map(x => ({ T: x.T, F: x.F, b1: x.b1, b2: x.b2, b3: x.b3 }));
      row.total = P.reduce((a, x) => a + x.T + x.F + x.b1 + x.b2 + x.b3, 0);
      rows.push(row);
      continue;
    }

    // ---------- 은퇴하는 해: 퇴직금 ----------
    if (t === R) {
      P.forEach(x => {
        if (x.income === false || !(x.sev > 0)) return;
        const rt = retirementTax(x.sev, x.sevYears || 1);
        if (x.sevMode === 'irp') { x.b2 += x.sev; x.retRate = rt / x.sev; x.n2Start = x.age + t; }
        else { x.T += x.sev - rt * TAX.LOCAL; x.Tb += x.sev - rt * TAX.LOCAL; sum.taxRetire += rt * TAX.LOCAL; sum.tax += rt * TAX.LOCAL; row.sevTax = (row.sevTax || 0) + rt * TAX.LOCAL; }
      });
      if (p.taxOnSale) P.forEach(x => { x.Tb = x.T; });   // 은퇴 전 수익은 이미 해마다 과세 → 은퇴 시점 잔액이 원가
      retireAssets = P.reduce((a, x) => a + x.T + x.F + x.b1 + x.b2 + x.b3, 0);
      retireAssetsBy = P.map(x => ({ T: x.T, F: x.F, b1: x.b1, b2: x.b2, b3: x.b3 }));
    }

    // ---------- 꺼내 쓰는 시기 ----------
    const tr = t - R;
    const r = p.rSeq ? p.rSeq[tr] : (p.crash && tr < 2 ? -0.2 : p.rPost);   // rSeq: 은퇴 n년째 실제 수익률(그해에 은퇴했다면)
    const mon = (p.spend2 != null && ages[0] >= p.spendAge) ? p.spend2 : p.spend;
    const spendY = mon * 12 * ix;
    const pub = P.map((x, i) => (ages[i] >= x.npsStart ? x.npsMon * 12 * ix : 0));
    // 공적연금 소득세 (공적연금만 있을 때) — 2002년 이후 납입분만 과세지만 전액 과세로 단순화
    // 공제액(extra)은 오늘 돈 가치. 세법 기준금액 물가연동이 꺼져 있으면 kx = 1이라 그대로 명목 고정
    const extra = P.map((x, i) => { const sp = pub[1 - i] / kx; return (ages[i] >= TR.INCOME_TAX.elderAge ? TAX.ELDER : 0) + (couple && (sp - pensionDeduction(sp)) <= TR.INCOME_TAX.dependentIncomeLimit ? TAX.BASIC : 0); });
    const pubTax = P.map((x, i) => ct(pub[i], 0, extra[i]));
    // 건보료: 오늘 돈 가치로 계산한 뒤 물가만큼 키움. 이자·배당은 지난해 일반계좌 수익
    // 판정 기준 금액(1,000만·2,000만·5.4억·9억)은 명목 고정이라 ix를 넘겨 기준을 오늘 돈 가치로 낮춰 비교
    let nh = 0;
    if (p.nhOn) {
      const finR = P.map(x => (x.lastFin || 0) / ix);
      const pubR = pub.map(v => v / ix);
      const tb = houseTaxBase(p.house || 0, p.multi);
      const depOk = p.dep && nhDependentOk(P.map((x, i) => ({ pub: pubR[i], fin: finR[i], taxBase: i === 0 ? tb : 0 })), ix);
      nh = depOk ? 0 : nhRegional({ pub: pubR, fin: finR, taxBase: tb, ix }).total * 12 * ix;
      row.nhDep = depOk;
    }
    let need = spendY + nh + pubTax.reduce((a, v) => a + v, 0) - pub.reduce((a, v) => a + v, 0);
    let surplus = 0;
    if (need < 0) { surplus = -need; need = 0; }

    // 연금수령한도 (계좌를 나눠 둔 것으로 보고 ②·③ 각각)
    const lim = P.map((x, i) => {
      const a = ages[i];
      const MA = TR.PENSION.minAge, FY = TR.PENSION.payoutLimitFreeYear, LF = TR.PENSION.payoutLimitFactor;
      const n3 = 1 + Math.max(0, a - MA);
      const n2 = x.n2Start == null ? 1 : 1 + Math.max(0, a - Math.max(MA, x.n2Start));
      return { l2: n2 >= FY ? Infinity : x.b2 / (FY - n2) * LF, l3: n3 >= FY ? Infinity : x.b3 / (FY - n3) * LF };
    });
    const W = P.map(() => ({ T: 0, F: 0, P1: 0, P2: 0, P3: 0, P2x: 0, P3x: 0, P3in: 0 }));
    const assumed = P.map(() => 0);   // 인출하면서 미리 떼어 둔 세금
    const capOf = i => (pub[i] > 0 ? SEP : capNoPub * kx);
    const sold = P.map(() => 0);      // 일반계좌에서 팔아 실현한 차익 (건보료·종합과세 판정용)
    const gainTax = P.map(() => 0);   // 일반계좌를 팔 때 낸 세금 (taxOnSale일 때만, 아니면 0)

    function draw(netNeed) {
      let N = netNeed;
      for (const tier of order) {
        if (N <= 0.5) break;
        for (let i = 0; i < P.length && N > 0.5; i++) {
          const x = P[i], a = ages[i], w = W[i];
          let avail = 0, tau = 0;
          if (tier === 'T') { avail = x.T; if (p.taxOnSale && x.T > 0) tau = Math.max(0, 1 - x.Tb / x.T) * TAX.DIV; }   // 판 몫 중 차익에만
          else if (tier === 'F') avail = x.F;
          else if (tier === 'P1') avail = x.b1;              // 세액공제 받지 않은 원금은 언제든 세금 없이
          else if (a < TR.PENSION.minAge) continue;
          else if (tier === 'P2') { avail = Math.max(0, Math.min(x.b2, lim[i].l2 - w.P2)); tau = x.retRate * retireFactor(x.n2 + 1) * TAX.LOCAL; }
          else if (tier === 'P2x') { avail = x.b2; tau = x.retRate * TAX.LOCAL; }
          else if (tier === 'P3a') { avail = Math.max(0, Math.min(x.b3, lim[i].l3 - w.P3in, capOf(i) - w.P3in)); tau = pub[i] > 0 || capOf(i) <= SEP ? pensionRate(a) * TAX.LOCAL : 0.03; } // rules-ok: 미리 떼는 세금 추정치(뒤에서 실제 세금으로 보정)
          else if (tier === 'P3b') { avail = Math.max(0, Math.min(x.b3, lim[i].l3 - w.P3in)); tau = TAX.SEP_RATE * TAX.LOCAL; }
          else if (tier === 'P3x') { avail = x.b3; tau = TAX.OTHER_RATE * TAX.LOCAL; }
          if (avail <= 0.5) continue;
          const g = Math.min(avail, N / (1 - tau));
          N -= g * (1 - tau); assumed[i] += g * tau;
          if (tier === 'T') {
            const gs = x.T > 0 ? Math.max(0, 1 - x.Tb / x.T) : 0; sold[i] += g * gs; gainTax[i] += g * tau;
            x.Tb -= p.taxOnSale ? g * (x.Tb / x.T) : g * (1 - gs);   // 원가 추적은 평균 원가: 손실이어도 판 비율만큼 원가가 빠진다
            x.T -= g; w.T += g;
          }
          else if (tier === 'F') { x.F -= g; w.F += g; }
          else if (tier === 'P1') { x.b1 -= g; w.P1 += g; }
          else if (tier === 'P2') { x.b2 -= g; w.P2 += g; }
          else if (tier === 'P2x') { x.b2 -= g; w.P2x += g; }
          else if (tier === 'P3x') { x.b3 -= g; w.P3x += g; }
          else { x.b3 -= g; w.P3 += g; w.P3in += g; }
        }
      }
      return Math.max(0, N);
    }
    function actualTax() {
      return P.map((x, i) => {
        const w = W[i], a = ages[i];
        const tRet = w.P2 * x.retRate * retireFactor(x.n2 + 1) * TAX.LOCAL + w.P2x * x.retRate * TAX.LOCAL;
        const p3 = w.P3in; let tPen = 0, how = '';
        if (p3 > 0.5) { // rules-ok: 반올림 문턱
          const comp = ct(pub[i], p3, extra[i]) - pubTax[i];
          const alt = p3 <= SEP ? p3 * pensionRate(a) * TAX.LOCAL : p3 * TAX.SEP_RATE * TAX.LOCAL;
          if (comp < alt) { tPen = comp; how = 'comp'; } else { tPen = alt; how = p3 <= SEP ? 'low' : 'sep'; }
        }
        const tOth = w.P3x * TAX.OTHER_RATE * TAX.LOCAL;
        return { tRet, tPen, tOth, how, all: tRet + tPen + tOth + gainTax[i] };
      });
    }
    let short = draw(need), tx = actualTax();
    for (let k = 0; k < 6; k++) {       // 실제 세금이 미리 떼어 둔 것보다 많으면 그만큼 더 꺼낸다
      const diff = tx.reduce((a, v) => a + v.all, 0) - assumed.reduce((a, v) => a + v, 0);
      if (diff > 1) { assumed[0] += diff; short += draw(diff); tx = actualTax(); }
      else { if (diff < -1) surplus += -diff; break; }
    }
    const taxAll = tx.reduce((a, v) => a + v.all, 0);
    P.forEach((x, i) => { if (W[i].P2 + W[i].P2x > 0.5) x.n2++; });

    // 남는 돈(공적연금이 생활비보다 많거나 세금을 덜 낸 해)은 일반계좌로
    if (surplus > 0) { P[0].T += surplus; P[0].Tb += surplus; }
    if (short > 1e4 && depleteT == null) depleteT = t;

    // 수익 반영
    P.forEach(x => {
      growPension(x, r);
      x.F *= 1 + r;
    });
    P.forEach((x, i) => {
      // divSeq: 은퇴 n년째 배당·이자율(그해에 은퇴했다면)
      const dt = growT(x, r, p.divSeq ? p.divSeq[tr] : p.divPost, sold[i], p.taxOnSale); sum.taxDiv += dt; row.taxDiv = (row.taxDiv || 0) + dt;
      if (x.lastFin > TR.FIN_INCOME.threshold * kx) sum.finWarnYears++;
    });

    const wsum = W.reduce((a, w) => a + w.T + w.F + w.P1 + w.P2 + w.P3 + w.P2x + w.P3x, 0);
    Object.assign(row, {
      spend: spendY, nh, pub: pub.reduce((a, v) => a + v, 0), pubTax: pubTax.reduce((a, v) => a + v, 0), need,
      w: W, wsum, tax: tx, taxW: taxAll, short, surplus, r,
      fin: P.map(x => x.lastFin),   // 그해 건보료·종합과세 판정용 이자·배당 (다음 해 건보료에 반영)
      bal: P.map(x => ({ T: x.T, F: x.F, b1: x.b1, b2: x.b2, b3: x.b3 })),
      total: P.reduce((a, x) => a + x.T + x.F + x.b1 + x.b2 + x.b3, 0),
    });
    rows.push(row);
    sum.withdrawn += wsum; sum.nh += nh; sum.pub += row.pub; sum.spend += spendY; sum.short += short;
    sum.taxPub += row.pubTax;
    tx.forEach(v => { sum.taxRetire += v.tRet; sum.taxPension += v.tPen; sum.taxOther += v.tOth;
      if (v.how === 'comp') sum.compYears++; if (v.how === 'sep') sum.sepYears++; });
    sum.tax += taxAll + row.pubTax + (row.taxDiv || 0);
    if (p.taxOnSale) sum.taxGain = (sum.taxGain || 0) + gainTax.reduce((a, v) => a + v, 0);
    if (W.some(w => w.P2x + w.P3x > 0.5)) sum.overYears++;
  }
  const last = P;
  // 끝까지 남은 돈을 다 찾았을 때 손에 쥐는 돈 (퇴직금은 퇴직소득세, 세액공제분·수익은 16.5%)
  // taxOnSale이면 아직 안 판 일반계좌 차익의 세금도 뺀다
  const liquid = last.reduce((a, x) => a + x.T + x.F + x.b1 + x.b2 * (1 - x.retRate * TAX.LOCAL) + x.b3 * (1 - TAX.OTHER_RATE * TAX.LOCAL)
    - (p.taxOnSale ? Math.max(0, x.T - x.Tb) * TAX.DIV : 0), 0);
  const deplAge = depleteT == null ? null : me.age + depleteT;
  return { rows, sum, depleteT, deplAge, liquid, retireAssets, retireAssetsBy, R, order, capNoPub,
    npsStart: P.map(x => x.npsStart), npsLegal: P.map(x => x.npsLegal), npsMon: P.map(x => x.npsMon) };
}

// 여러 인출 순서를 모두 계산해 가장 오래 버티는(끝까지 버티면 다 찾았을 때 손에 쥐는 돈이 가장 많은) 순서를 고른다
function simulate(p) {
  let best = null;
  for (const o of ORDERS) for (const c of CAPS_NOPUB) {
    const r = simulateOnce(p, o, c);
    const score = (r.depleteT == null ? 1e6 : r.depleteT) * 1e13 + r.liquid - (r.depleteT == null ? 0 : r.sum.short);
    if (!best || score > best.score) best = Object.assign(r, { score });
  }
  return best;
}

// 계획 나이까지 버틸 수 있는 최대 월 생활비 (오늘 돈 가치, 만원 단위로 반올림 전 원 단위)
function maxSpend(p) {
  const ok = s => simulate({ ...p, spend: s, spend2: p.spend2 != null ? p.spend2 * s / Math.max(1, p.spend) : null }).depleteT == null;
  let lo = 0, hi = Math.max(1e6, p.spend * 4);
  if (!ok(lo)) return 0;
  while (ok(hi) && hi < 1e9) hi *= 2;
  for (let k = 0; k < 22; k++) { const m = (lo + hi) / 2; if (ok(m)) lo = m; else hi = m; }
  return lo;
}

/* ---- 그해에 은퇴했다면: 과거 실제 연도별 수익률로 다시 계산 ----
 HIST.stock: S&P500 총수익(배당 재투자) 지수의 원화 환산 연간 수익률 = (연말 지수 × 연말 원/달러) ÷ (전년 연말 지수 × 전년 연말 원/달러) − 1
   지수: Yahoo Finance ^SP500TR 종가 · 환율: 서울외국환중개 매매기준율(연말 거래일 또는 그 직전 값) · 보수·세금 빼기 전
 HIST.cpi: 한국 소비자물가 상승률 (World Bank FP.CPI.TOTL.ZG, 2026-11-11 갱신본)
 둘 다 1991~2025년 35개 연도. 없는 해를 지어내거나 다른 기간을 이어 붙이지 않는다. */
const HIST = {
  from: 1991, to: 2025,
  stock: [0.385512, 0.115247, 0.128284, -0.009979, 0.347187, 0.34252, 1.235667, 0.097355, 0.147877, -0.006446, -0.06671, -0.294844, 0.284055, -0.033739, 0.018161, 0.062611, 0.064697, -0.155558, 0.174232, 0.122351, 0.034029, 0.077352, 0.304356, 0.184177, 0.080984, 0.154467, 0.080102, -0.002165, 0.36155, 0.11261, 0.402392, -0.124605, 0.284899, 0.425306, 0.150653],
  cpi: [0.093328, 0.062133, 0.04801, 0.062659, 0.044807, 0.049245, 0.044389, 0.075136, 0.00813, 0.022592, 0.040666, 0.027623, 0.035149, 0.035907, 0.027538, 0.022423, 0.025346, 0.046739, 0.027565, 0.029393, 0.04026, 0.021871, 0.013013, 0.012748, 0.007063, 0.009717, 0.019443, 0.014758, 0.00383, 0.005373, 0.024983, 0.050895, 0.035975, 0.023217, 0.021231],
  safeOverCpi: 0.01,   // 주식이 아닌 몫(예금·채권)은 그해 물가 + 연 1%p로 가정 — 실제 예금금리는 1996~2025년 평균 물가 + 약 1.7%p, 2010년 이후 약 0.5%p (World Bank FR.INR.DPST, 해마다 금리 − 물가의 단순 평균)
  divStock: 0.015,     // 직접 입력 수익률(배당률 모름)일 때 주식 몫의 배당률 가정(S&P500 배당률 약 1.5%) — 세금·건보료 판정용. 예금 몫은 이자 전체
};

// 시작 연도 Y에 은퇴했다고 보고 꺼내 쓰는 시기에 Y, Y+1, …년의 실제 수익률·물가를 넣는다. 은퇴 전 모으는 시기는 입력값 그대로.
// 데이터가 끝나는 해(HIST.to)에서 멈춘다 — 그때까지 안 바닥나면 'open'(판정 안 됨). eq = 주식 비중(0~1)
function historyWindow(p, Y, eq, H = HIST) {
  const me = p.persons[0], R = Math.max(0, me.retireAge - me.age);
  const need = Math.max(R, p.endAge - me.age) - R + 1;          // 계획한 꺼내 쓰는 햇수
  const n = Math.min(need, H.to - Y + 1);                       // 데이터로 확인할 수 있는 햇수
  const i0 = Y - H.from;
  const rSeq = [], ixSeq = [], divSeq = [];
  const dS = p.divPost != null ? p.divPost : H.divStock;          // 주식 몫 배당률: 종목 모드면 고른 종목 배당률, 직접 입력이면 S&P500 가정
  for (let k = 0; k < n; k++) {
    const safe = H.cpi[i0 + k] + H.safeOverCpi;
    rSeq.push(eq * H.stock[i0 + k] + (1 - eq) * safe);
    divSeq.push(eq * dS + (1 - eq) * Math.max(0, safe));          // 예금 몫은 이자 전체가 이자소득
  }
  for (let t = 0; t <= R; t++) ixSeq.push(Math.pow(1 + p.inf, t));
  for (let k = 0; k < n; k++) ixSeq.push(ixSeq[R + k] * (1 + H.cpi[i0 + k]));   // 연말 = 다음 해 연초 물가
  const res = simulate({ ...p, crash: false, endAge: me.age + R + n - 1, rSeq, ixSeq, divSeq, taxOnSale: true });
  const endT = R + n - 1, endRow = res.rows[endT];
  const status = res.depleteT != null ? 'depl' : n >= need ? 'full' : 'open';
  return {
    y: Y, n, need, status, deplAge: res.deplAge, deplYear: res.depleteT == null ? null : Y + res.depleteT - R,
    lastAge: me.retireAge + n - 1, lastYear: Y + n - 1,
    endReal: endRow.total / ixSeq[endT + 1],                      // 마지막 해 연말 금융자산(오늘 돈 가치)
    retireReal: res.retireAssets / ixSeq[R],
    r1: rSeq[0], r3: n >= 3 ? rSeq.slice(0, 3).reduce((a, r) => a * (1 + r), 1) - 1 : null,   // 3년이 안 되면 null(화면엔 —)
    res,
  };
}

// 모든 시작 연도 결과와 요약.
// 가장 나빴던 해 = 바닥난 해가 있으면 가장 일찍 바닥난 해(데이터 끝 전에 바닥났으면 결과가 확정), 없으면 끝까지 확인된 해 중 가장 적게 남은 해.
// 중간·가장 좋았던 해 = 계획 나이까지 데이터로 끝까지 확인된 시작 연도(complete)에서만 고른다(늦게 시작해 아직 진행 중인 해를 빼면 나쁜 쪽으로 치우치므로).
function simulateHistory(p, eq = 1, H = HIST) {
  const wins = [];
  for (let Y = H.from; Y <= H.to; Y++) wins.push(historyWindow(p, Y, eq, H));
  const cnt = s => wins.filter(w => w.status === s).length;
  const full = cnt('full'), depl = cnt('depl'), open = cnt('open');
  const key = w => (w.status === 'depl' ? w.deplAge : 1e4 + w.endReal / 1e12);
  const sorted = a => a.slice().sort((x, y) => key(x) - key(y) || x.y - y.y);
  const comp = sorted(wins.filter(w => w.n >= w.need));
  const worstPool = sorted(wins.filter(w => w.status === 'depl' || w.n >= w.need));
  const need = wins[0].need, nData = H.to - H.from + 1, me = p.persons[0];
  const lastComp = H.to - need + 1;                              // 끝까지 확인되는 마지막 시작 연도
  return {
    wins, N: wins.length, full, depl, open, need, eq,
    // 서로 겹치지 않게 나눈 세 묶음(합 = N): 끝까지 확인(nComp) · 늦게 시작해 2025년 전에 이미 바닥(lateDepl) · 아직 확인 중(open)
    nComp: comp.length, compFull: comp.filter(w => w.status === 'full').length,   // 끝까지 확인된 시작 연도 수, 그중 버틴 수
    lateDepl: wins.filter(w => w.status === 'depl' && w.n < w.need).length,
    lastComp,
    with97: comp.length > 0 && comp.every(w => w.y <= 1997 && w.y + need - 1 >= 1997),   // 끝까지 본 해가 모두 1997년(원화 +124%)을 지남
    fitAge: me.age + Math.max(0, me.retireAge - me.age) + nData - 1,                   // 이 나이 이하로 계획하면 끝까지 확인되는 해가 생김
    cagr: Math.pow(H.stock.reduce((a, r) => a * (1 + r), 1), 1 / nData) - 1,          // 원화 S&P500 연평균(복리)
    indep: Math.floor((H.to - H.from + 1) / need),               // 서로 겹치지 않는 구간 수
    worst: worstPool[0] || null,
    median: comp.length ? comp[Math.floor((comp.length - 1) / 2)] : null, best: comp.length ? comp[comp.length - 1] : null,
  };
}

if (typeof module !== 'undefined') module.exports = {
  TAX, NH, pensionRate, retireFactor, progressiveTax, pensionDeduction, compTax, retirementTax,
  houseTaxBase, propPoints, nhRegional, nhDependentOk, npsLegalAge, npsFactor, ORDERS, CAPS_NOPUB, TIER_NAME,
  simulateOnce, simulate, maxSpend, HIST, historyWindow, simulateHistory,
};
