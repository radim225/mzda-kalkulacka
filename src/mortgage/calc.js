/** Anuitní splátka; rate = roční sazba (0,05 = 5 %). */
export function monthlyPayment(loan, rate, years) {
  const n = years * 12;
  if (!(loan > 0) || !(n > 0)) return 0;
  const i = rate / 12;
  return i === 0 ? loan / n : (loan * i) / (1 - (1 + i) ** -n);
}

/** Výše úvěru, kterou splatí daná měsíční splátka. */
export function loanFromPayment(payment, rate, years) {
  const n = years * 12;
  if (!(payment > 0) || !(n > 0)) return 0;
  const i = rate / 12;
  return i === 0 ? payment * n : (payment * (1 - (1 + i) ** -n)) / i;
}

/**
 * Nejvyšší úvěr = nejnižší ze stropů DSTI, DTI a (při zadaných vlastních
 * penězích) LTV. Životní náklady domácnosti podle norem bank model nezná.
 *
 * ownFunds: null = nezadáno, strop LTV se nepočítá.
 */
export function maxMortgage({
  netMonthly,
  rate,
  years,
  dsti,
  dti,
  ltv,
  otherPayments = 0,
  otherDebt = 0,
  ownFunds = null,
}) {
  const net = Math.max(0, netMonthly);
  const caps = {
    dsti: loanFromPayment(net * dsti - otherPayments, rate, years),
    dti: Math.max(0, net * 12 * dti - otherDebt),
  };
  // úvěr ≤ LTV × (úvěr + vlastní peníze)
  if (ownFunds !== null) caps.ltv = (ownFunds * ltv) / (1 - ltv);

  const binding = Object.keys(caps).reduce((a, b) =>
    caps[b] < caps[a] ? b : a,
  );
  // Dolů na tisíce, aby zaokrouhlení nikdy nepřekročilo limit.
  const loan = Math.floor(caps[binding] / 1000) * 1000;
  const price = ownFunds === null ? null : loan + ownFunds;

  return {
    loan,
    binding,
    caps,
    payment: monthlyPayment(loan, rate, years),
    price,
    ltv: price ? loan / price : null,
  };
}
