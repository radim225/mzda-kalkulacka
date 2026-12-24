import { ASSUMED_MAX_AGE, LIMITS, MIN_TERM_YEARS } from "./banks.js";
import { maxMortgage } from "./calc.js";

const NO_LOAN = {
  ltv: "Bez vlastních peněz úvěr nevychází.",
  dti: "Současné dluhy už vyčerpaly limit DTI.",
  dsti: "Příjem na splátku nestačí.",
};

const round2 = (n) => Math.round(n * 100) / 100;

/**
 * Úpravy zveřejněné sazby „od“ podle žadatele, v procentních bodech.
 * pp === null: banka podmínku má, ale velikost přirážky není známá.
 */
export function rateAdjustments(bank, profile) {
  const { account, insurance, energy } = bank.adjust;
  const out = [];
  if (account) {
    const lowIncome = account.minIncome && profile.netMonthly < account.minIncome;
    if (!profile.account || lowIncome) {
      out.push({
        label: profile.account ? "příjem pod minimem pro účet" : "bez účtu s příjmem",
        pp: account.pp,
      });
    }
  }
  if (insurance && !profile.insurance) {
    out.push({ label: "bez pojištění", pp: insurance.pp });
  }
  if (energy?.missing !== undefined && !profile.energy) {
    out.push({ label: "bez energetické třídy A/B", pp: energy.missing });
  }
  if (energy?.bonus && profile.energy) {
    out.push({ label: "energetická třída A/B", pp: -energy.bonus });
  }
  if (bank.singleApplicant && !profile.partner) {
    out.push({ label: "jen jeden žadatel", pp: null });
  }
  return out;
}

/**
 * Odhad nabídky jedné banky pro konkrétního žadatele.
 * profile: { netMonthly, age|null, years, account, insurance, energy,
 *            partner (spolužadatel ano/ne), otherPayments, otherDebt, ownFunds|null }
 * Vrací null, když banka pro danou fixaci sazbu nemá.
 */
export function personalOffer(bank, baseRate, profile, limits) {
  if (!baseRate) return null;
  const young = profile.age !== null && profile.age < 36;
  const maxAge = bank.maxAge ?? ASSUMED_MAX_AGE;
  const years =
    profile.age === null
      ? profile.years
      : Math.min(profile.years, maxAge - profile.age);
  const shortened = years < profile.years;
  if (years < MIN_TERM_YEARS) {
    return { available: false, reason: `Splatit je třeba do ${maxAge} let věku.` };
  }
  if (bank.minIncome && profile.netMonthly < bank.minIncome) {
    return {
      available: false,
      reason: `Čistý příjem je pod minimem ${bank.minIncome.toLocaleString("cs-CZ")} Kč.`,
    };
  }

  const quote = (ltv, extra) => {
    const run = (adjustments) => {
      const rate = round2(
        baseRate + adjustments.reduce((sum, a) => sum + (a.pp ?? 0), 0),
      );
      return {
        rate,
        adjustments,
        ...maxMortgage({ ...profile, ...limits, ltv, years, rate: rate / 100 }),
      };
    };
    const adjustments = [...rateAdjustments(bank, profile), ...extra];
    const first = run(adjustments);
    const small = bank.smallLoan;
    return small && first.loan < small.under
      ? run([...adjustments, { label: "malý úvěr", pp: small.pp }])
      : first;
  };

  let best = quote(LIMITS.standard.ltv, []);
  // Vyšší LTV dává smysl zkoušet jen při zadaných vlastních penězích.
  if (young && profile.ownFunds !== null) {
    const high = quote(LIMITS.under36.ltv, [
      { label: "LTV nad 80 %", pp: bank.adjust.ltv90 ?? null },
    ]);
    if (high.loan > best.loan) best = high;
  }

  const available = best.loan > 0 && best.loan >= (bank.minLoan ?? 0);
  return {
    ...best,
    baseRate,
    years,
    shortened,
    ageAssumed: shortened && bank.maxAge === null,
    maxAge,
    available,
    reason: available
      ? null
      : best.loan > 0
        ? "Pod minimální výší úvěru."
        : NO_LOAN[best.binding],
  };
}
