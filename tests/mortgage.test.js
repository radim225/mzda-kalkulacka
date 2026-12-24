import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { parseKc } from "../src/format.js";
import { loanFromPayment, maxMortgage, monthlyPayment } from "../src/mortgage/calc.js";
import { LIMITS } from "../src/mortgage/banks.js";
import { personalOffer } from "../src/mortgage/offer.js";
import { recommendDsti, typicalLivingCosts } from "../src/mortgage/recommend.js";
import { mergeRates, parseRateTable } from "../src/mortgage/rates.js";
import { calcHpp, grossFromNet } from "../src/tax/hpp.js";

describe("čistá → hrubá", () => {
  it("čistá 31 930 Kč → hrubá 40 000 Kč", () => {
    assert.equal(grossFromNet(31_930), 40_000);
  });

  it("dopočtená hrubá dává cílovou čistou i přes hranici 23 % a strop SP", () => {
    for (const taxpayerCredit of [true, false]) {
      for (let net = 1; net < 400_000; net += 1_237) {
        const got = calcHpp({ gross: grossFromNet(net, { taxpayerCredit }), taxpayerCredit }).net;
        assert.ok(got >= net && got - net <= 1, `${net} → ${got}`);
      }
    }
  });
});

describe("hypotéka", () => {
  const base = { netMonthly: 50_000, rate: 0.05, years: 30, dsti: 0.45, dti: 8.5, ltv: 0.8 };

  it("splátka sedí na zveřejněný příklad (4 mil., 30 let, 4,99 % → 21 448 Kč)", () => {
    assert.equal(Math.round(monthlyPayment(4_000_000, 0.0499, 30)), 21_448);
  });

  it("úvěr ze splátky je inverzní, i při nulové sazbě", () => {
    assert.ok(Math.abs(monthlyPayment(loanFromPayment(20_000, 0.05, 25), 0.05, 25) - 20_000) < 1e-6);
    assert.equal(loanFromPayment(1_000, 0, 10), 120_000);
  });

  it("DSTI: splátka nepřekročí limit po odečtení jiných splátek", () => {
    const r = maxMortgage({ ...base, otherPayments: 5_000 });
    assert.equal(r.binding, "dsti");
    assert.ok(r.payment <= 17_500 && r.payment > 17_490);
  });

  it("DTI: omezuje při nízké sazbě a odečítá jiné dluhy", () => {
    const r = maxMortgage({ ...base, rate: 0.01, otherDebt: 100_000 });
    assert.equal(r.binding, "dti");
    assert.equal(r.loan, 5_000_000);
  });

  it("LTV: 500 000 Kč vlastních při 80 % → úvěr 2 mil., cena 2,5 mil.", () => {
    const r = maxMortgage({ ...base, ownFunds: 500_000 });
    assert.equal(r.binding, "ltv");
    assert.ok(Math.abs(r.loan - 2_000_000) <= 1_000);
    assert.ok(r.ltv <= 0.8);
  });

  it("splátky nad limit → nulový úvěr", () => {
    assert.equal(maxMortgage({ ...base, otherPayments: 30_000 }).loan, 0);
  });
});

describe("sazby ze srovnávačů", () => {
  const names = ["MONETA Money Bank", "Fio banka", "Air Bank", "ČSOB", "mBank", "Komerční banka"];
  const table = (rows) =>
    `<table class="x" id="t"><tr><th>Banka</th><th>1&nbsp;rok</th><th>3&nbsp;roky</th></tr>${rows}</table>`;
  const row = (n, a, b) => `<tr><th>${n}</th><td><span>1 rok</span> ${a}</td><td>${b}</td></tr>`;

  it("čte sazby a nebere poznámku k jiné fixaci jako sazbu", () => {
    const html = table(
      names.map((n) => row(n, n === "Air Bank" ? "Nenabízí Od 2 let za 5,39 %" : "4,79&nbsp;%", "<b>4,99 %</b>")).join(""),
    );
    const r = parseRateTable(html, "t");
    assert.deepEqual(r.moneta, { 1: 4.79, 3: 4.99 });
    assert.deepEqual(r.airbank, { 3: 4.99 });
  });

  it("při změně struktury vyhodí chybu místo tichých nesmyslů", () => {
    assert.throws(() => parseRateTable("<p>nic</p>", "t"));
    assert.throws(() => parseRateTable(table(row("Fio banka", "4,79 %", "4,99 %")), "t"));
  });

  it("neshoda → vyšší sazba; skok bez potvrzení → předchozí hodnota", () => {
    const conflict = mergeRates({ a: { fio: { 3: 5.1 } }, b: { fio: { 3: 5.3 } } });
    assert.equal(conflict.fio[3].rate, 5.3);
    assert.equal(conflict.fio[3].status, "conflict");

    const previous = { banks: conflict };
    const day = (n) => new Date(Date.UTC(2026, 0, n)).toISOString();
    const jump = { a: { fio: { 3: 1.5 } } };
    const held = mergeRates(jump, previous, day(1));
    assert.equal(held.fio[3].rate, 5.3);
    assert.equal(held.fio[3].status, "held");
    const still = mergeRates(jump, { banks: held, fetchedAt: day(1) }, day(3));
    assert.equal(still.fio[3].rate, 5.3);
    const accepted = mergeRates(jump, { banks: still, fetchedAt: day(3) }, day(4));
    assert.equal(accepted.fio[3].rate, 1.5);

    const confirmed = mergeRates({ a: { fio: { 3: 4 } }, b: { fio: { 3: 4.05 } } }, previous);
    assert.equal(confirmed.fio[3].rate, 4.05);
  });

  it("zmizelou sazbu nese 14 dní s původním datem, pak ji vyřadí", () => {
    const day = (n) => new Date(Date.UTC(2026, 0, n)).toISOString();
    const first = mergeRates({ a: { moneta: { 3: 4.99 } } }, null, day(1));
    const kept = mergeRates({}, { banks: first, fetchedAt: day(1) }, day(10));
    assert.equal(kept.moneta[3].status, "stale");
    assert.equal(kept.moneta[3].since, day(1));
    assert.equal(mergeRates({}, { banks: kept, fetchedAt: day(10) }, day(16)).moneta, undefined);
  });
});

describe("sazba podle žadatele", () => {
  const bank = {
    minLoan: 1_500_000,
    maxAge: 65,
    adjust: {
      account: { pp: 0.5, minIncome: 15_000 },
      insurance: { pp: 0.2 },
      energy: { missing: 0.1 },
      ltv90: 0.3,
    },
  };
  const profile = {
    netMonthly: 60_000, age: 30, years: 30,
    account: true, insurance: true, energy: true,
    otherPayments: 0, otherDebt: 0, ownFunds: null,
  };
  const offer = (change = {}, b = bank, limits = LIMITS.under36) =>
    personalOffer({ ...bank, ...b }, 5, { ...profile, ...change }, { dsti: 0.45, ...limits });

  it("splněné podmínky nechají sazbu „od“, nesplněné přičtou přirážky", () => {
    assert.equal(offer().rate, 5);
    assert.equal(offer({ account: false, insurance: false, energy: false }).rate, 5.8);
  });

  it("příjem pod minimem pro účet slevu nedá", () => {
    const r = offer({ netMonthly: 14_000 }, { minLoan: 0 });
    assert.equal(r.rate, 5.5);
  });

  it("neznámá přirážka se nepřičte, ale zůstane označená", () => {
    const r = offer({ account: false }, { adjust: { account: { pp: null } } });
    assert.equal(r.rate, 5);
    assert.equal(r.adjustments[0].pp, null);
  });

  it("věk zkrátí splatnost podle banky a sníží úvěr", () => {
    const r = offer({ age: 45 }, {}, LIMITS.standard);
    assert.equal(r.years, 20);
    assert.ok(r.loan < offer({ age: 36 }, { maxAge: 70 }, LIMITS.standard).loan);
    assert.equal(offer({ age: 62 }).available, false);
  });

  it("LTV do 90 % s přirážkou jen do 36 let a jen když pomůže", () => {
    const own = { ownFunds: 300_000 };
    const young = offer(own);
    assert.equal(young.rate, 5.3);
    assert.ok(young.ltv > 0.8 && young.ltv <= 0.9);
    const older = offer({ ...own, age: 36 }, { minLoan: 0 }, LIMITS.standard);
    assert.equal(older.rate, 5);
    assert.ok(older.ltv <= 0.8);
    assert.equal(offer({ ownFunds: 5_000_000 }).rate, 5);
  });

  it("nulové vlastní peníze nejsou totéž co nízký příjem", () => {
    assert.match(offer({ ownFunds: 0 }).reason, /vlastních peněz/);
  });

  it("pod minimem úvěru je banka nedostupná", () => {
    assert.equal(offer({ netMonthly: 15_000 }).available, false);
  });
});

describe("zápis čísel", () => {
  it("rozumí běžným českým zápisům", () => {
    for (const raw of ["50000", "50 000", "50.000", "50 000 Kč", "50000,-", "50.000,00"]) {
      assert.equal(parseKc(raw), 50_000, raw);
    }
    assert.equal(parseKc("1.500.000"), 1_500_000);
    assert.equal(parseKc("4,5 %"), 4.5);
    assert.equal(parseKc("4.5"), 4.5);
    assert.equal(parseKc("8,5x"), 8.5);
  });
});

describe("doporučené DSTI", () => {
  it("roste s příjmem a zastaví se na 60 %", () => {
    const at = (net, who) => recommendDsti(net, who).dsti;
    assert.deepEqual([20_000, 30_000, 50_000, 200_000].map((n) => at(n)), [0, 0.27, 0.43, 0.6]);
    let last = 0;
    for (let net = 10_000; net <= 300_000; net += 500) {
      assert.ok(at(net) >= last, String(net));
      last = at(net);
    }
  });

  it("výdaje sedí na bod ČSÚ a rostou s domácností", () => {
    assert.equal(typicalLivingCosts(39_654), 25_588);
    assert.ok(typicalLivingCosts(80_000, { adults: 2, children: 2 }) > typicalLivingCosts(80_000, { adults: 2 }));
    assert.equal(recommendDsti(80_000, { adults: 2 }).dsti, 0.45);
  });

  it("vlastní výdaje mají přednost, i nulové", () => {
    assert.equal(recommendDsti(50_000, { ownCosts: 30_000 }).dsti, 0.4);
    assert.equal(recommendDsti(50_000, { ownCosts: 0 }).dsti, 0.6);
  });
});
