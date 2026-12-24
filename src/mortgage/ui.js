import { formatKc, parseKc } from "../format.js";
import { calcHpp } from "../tax/hpp.js";
import { BANKS, FIXATIONS, LIMITS, MAX_TERM_YEARS } from "./banks.js";
import { personalOffer } from "./offer.js";
import { recommendDsti } from "./recommend.js";

const STORAGE_KEY = "mzda-kalkulacka-hypoteka";
const STALE_DAYS = 7;
const BINDING = {
  dsti: "omezuje DSTI",
  dti: "omezuje DTI",
  ltv: "omezují vlastní peníze (LTV)",
};
const SOURCE_NAMES = { moneyo: "Moneyo", hypoteky: "hypoteky.com" };

const state = {
  incomeType: "net",
  income: "50000",
  partner: "",
  own: "",
  payments: "",
  debt: "",
  years: MAX_TERM_YEARS,
  fix: 3,
  age: "",
  account: true,
  insurance: true,
  energy: false,
  dstiChoice: "rec", // "rec" nebo procenta: "45", "50", …
  children: "",
  living: "",
  dti: "",
  rate: "",
  overrides: {}, // { bankId: { dsti: "50", dti: "9" } }
};

const TEXT_FIELDS = [
  "income", "partner", "age", "own", "payments", "debt", "dti", "rate", "children", "living",
];
const $ = (id) => document.getElementById(id);
const pct = (n, digits = 2) =>
  `${n.toLocaleString("cs-CZ", { minimumFractionDigits: digits, maximumFractionDigits: digits })} %`;
const num = (n) => n.toLocaleString("cs-CZ");

let rates = null;
let ratesFailed = false;
const cards = new Map();

function save() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
}

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  return node;
}

function netIncome() {
  const amount = Math.max(0, parseKc(state.income));
  const own = state.incomeType === "gross" ? calcHpp({ gross: amount }).net : amount;
  return own + Math.max(0, parseKc(state.partner));
}

function age() {
  const value = Math.floor(parseKc(state.age));
  return value >= 18 && value <= 99 ? value : null;
}

function baseLimits() {
  const a = age();
  return a !== null && a < 36 ? LIMITS.under36 : LIMITS.standard;
}

function recommendation() {
  return recommendDsti(netIncome(), {
    adults: parseKc(state.partner) > 0 ? 2 : 1,
    children: Math.min(10, Math.max(0, Math.floor(parseKc(state.children)))),
    ownCosts: /\d/.test(state.living) ? Math.max(0, parseKc(state.living)) : null,
  });
}

function chosenDsti() {
  return state.dstiChoice === "rec"
    ? recommendation().dsti
    : Number(state.dstiChoice) / 100;
}

/** DSTI volí uživatel; DTI: společná hodnota → údaj banky → předpoklad. */
function defaultLimits(bankId) {
  const base = baseLimits();
  const group = base === LIMITS.under36 ? "under36" : "standard";
  const published = BANKS.find((b) => b.id === bankId)?.published;
  const dti = parseKc(state.dti);
  return {
    dsti: chosenDsti(),
    dti: dti > 0 ? dti : (published?.dti?.[group] ?? base.dti),
  };
}

/** Hodnota zadaná u banky má přednost před vším. */
function limitsFor(bankId) {
  const limits = defaultLimits(bankId);
  const own = state.overrides[bankId] ?? {};
  const dsti = parseKc(own.dsti ?? "");
  const dti = parseKc(own.dti ?? "");
  if (dsti > 0) limits.dsti = Math.min(dsti, 100) / 100;
  if (dti > 0) limits.dti = dti;
  return limits;
}

function createCard(bank) {
  const root = el("details", "bank");
  const summary = el("summary");
  const line = el("div", "bank-line");
  const loan = el("strong");
  line.append(el("strong", "", bank.name), loan);
  const sub = el("div", "bank-sub");
  summary.append(line, sub);
  const flag = el("p", "bank-flag");

  const rows = el("dl", "rows");
  const cells = {};
  for (const [key, label] of [
    ["dsti", "Strop podle DSTI"],
    ["dti", "Strop podle DTI"],
    ["ltv", "Strop podle LTV"],
    ["left", "Po splátkách zbude"],
    ["price", "Cena nemovitosti"],
    ["rate", "Sazba pro mě"],
    ["term", "Délka splácení"],
    ["terms", "Zveřejněné sazby 1 / 3 / 5 / 10 let"],
    ["sources", "Zdroj sazby"],
    ["age", "Splatit nejpozději do"],
  ]) {
    const row = el("div");
    const dt = el("dt", "", label);
    const dd = el("dd");
    row.append(dt, dd);
    rows.append(row);
    cells[key] = { row, dt, dd };
  }
  root.append(summary, flag, rows);

  const inputs = {};
  if (bank.id !== "custom") {
    const pair = el("div", "field-pair");
    for (const [key, label] of [
      ["dsti", "DSTI této banky (%)"],
      ["dti", "DTI této banky"],
    ]) {
      const field = el("label", "field");
      const input = el("input");
      input.type = "text";
      input.inputMode = "decimal";
      input.autocomplete = "off";
      input.value = state.overrides[bank.id]?.[key] ?? "";
      input.addEventListener("change", () => {
        state.overrides[bank.id] = {
          ...state.overrides[bank.id],
          [key]: input.value,
        };
        save();
        // Bez řazení: přesun karet by spolkl klepnutí, kterým pole ztratilo fokus.
        render({ sort: false });
      });
      inputs[key] = input;
      field.append(el("span", "", label), input);
      pair.append(field);
    }
    const hint = el("p", "hint", `Podmínky sazby: ${bank.conditions} `);
    const link = el("a", "", `Zdroj podmínek (${new Date(bank.checked).toLocaleDateString("cs-CZ")})`);
    link.href = bank.source;
    link.target = "_blank";
    link.rel = "noopener";
    hint.append(link);
    root.append(pair, hint);
  }
  return { root, loan, sub, flag, cells, inputs };
}

function renderCard(bank, offer, result, limits) {
  let card = cards.get(bank.id);
  if (!card) {
    card = createCard(bank);
    cards.set(bank.id, card);
  }
  const { cells } = card;
  card.loan.textContent = result?.available ? formatKc(result.loan) : "—";
  const flags = [];

  if (result?.available) {
    card.sub.textContent =
      `${pct(result.rate)} · splátka ${formatKc(result.payment)} · ${result.years} let`;
    flags.push(`Výši ${BINDING[result.binding]}.`);
    if (offer.status === "conflict") flags.push("Zdroje sazby se neshodují, počítám s vyšší.");
    if (offer.status === "single") flags.push("Sazba jen z jednoho zdroje.");
    if (offer.status === "suspect") flags.push("Sazba jen z jednoho zdroje, který může mít starý ceník.");
    if (offer.status === "held") flags.push("Neověřený skok sazby, zatím držím předchozí hodnotu.");
    if (offer.status === "stale") {
      flags.push(`Sazba ze zdrojů zmizela, je z ${new Date(offer.since).toLocaleDateString("cs-CZ")}.`);
    }
    const unknown = result.adjustments.filter((a) => a.pp === null);
    if (unknown.length) {
      flags.push(`Přirážka není zveřejněná, sazba bude vyšší: ${unknown.map((a) => a.label).join(", ")}.`);
    }
    if (result.shortened) {
      flags.push(
        `Kvůli věku jen na ${result.years} let` +
          (result.ageAssumed ? " (limit 70 let je předpoklad)." : "."),
      );
    }
  } else if (result) {
    card.sub.textContent = result.reason +
      (result.loan > 0 && bank.minLoan ? ` Banka chce aspoň ${formatKc(bank.minLoan)}.` : "");
  } else {
    card.sub.textContent = rates || ratesFailed ? "Pro tuto fixaci nemám sazbu." : "Načítám…";
  }
  card.flag.textContent = flags.join(" ");
  card.flag.hidden = !flags.length;
  const doubtful =
    result?.available &&
    (["conflict", "suspect", "held", "stale"].includes(offer.status) ||
      result.adjustments.some((a) => a.pp === null));
  if (doubtful) card.sub.append(el("span", "bank-check", " · sazbu ověřte"));

  for (const [key, value] of Object.entries(defaultLimits(bank.id))) {
    if (card.inputs[key]) {
      card.inputs[key].placeholder = num(key === "dsti" ? Math.round(value * 100) : value);
    }
  }
  cells.dsti.dt.textContent = `Strop podle DSTI ${num(Math.round(limits.dsti * 100))} %`;
  cells.dti.dt.textContent = `Strop podle DTI ${num(limits.dti)}×`;
  cells.ltv.dt.textContent = "Strop podle LTV";
  for (const key of ["dsti", "dti", "ltv"]) {
    const cap = result?.caps?.[key];
    cells[key].row.hidden = cap === undefined;
    cells[key].dd.textContent = formatKc(cap);
  }
  cells.left.row.hidden = !result?.available;
  if (result?.available) {
    cells.left.dd.textContent = formatKc(
      netIncome() - Math.max(0, parseKc(state.payments)) - result.payment,
    );
  }
  cells.price.row.hidden = !(result?.available && result.price);
  if (result?.price) {
    cells.price.dd.textContent = `${formatKc(result.price)} (LTV ${pct(result.ltv * 100, 0)})`;
  }

  cells.rate.row.hidden = !result?.adjustments?.length;
  if (result?.adjustments?.length) {
    cells.rate.dd.textContent = [
      `${pct(result.baseRate)} od`,
      ...result.adjustments.map((a) =>
        a.pp === null
          ? `? ${a.label}`
          : `${a.pp < 0 ? "−" : "+"} ${pct(Math.abs(a.pp)).replace("%", "p. b.")} ${a.label}`,
      ),
      `= ${pct(result.rate)}`,
    ].join("\n");
  }
  cells.term.row.hidden = !result?.years;
  cells.term.dd.textContent = `${result?.years} let`;

  const terms = rates?.banks[bank.id];
  cells.terms.row.hidden = !terms;
  cells.terms.dd.textContent = FIXATIONS.map((y) =>
    terms?.[y] ? pct(terms[y].rate) : "—",
  ).join(" / ");
  cells.sources.row.hidden = !offer?.sources;
  cells.sources.dd.textContent = Object.entries(offer?.sources ?? {})
    .map(([name, value]) => `${SOURCE_NAMES[name] ?? name} ${pct(value)}`)
    .join(", ");
  cells.age.row.hidden = !bank.maxAge;
  cells.age.dd.textContent = `${bank.maxAge} let věku`;
  return card.root;
}

function renderRatesInfo() {
  const warn = $("hypo-rates-warn");
  if (!rates) {
    $("hypo-rates-date").textContent = ratesFailed ? "" : "Načítám sazby…";
    warn.hidden = !ratesFailed;
    warn.textContent = "Sazby bank se nepodařilo načíst. Zadejte vlastní sazbu výše.";
    return;
  }
  const fetched = new Date(rates.fetchedAt);
  const days = Math.floor((Date.now() - fetched) / 86_400_000);
  $("hypo-rates-date").textContent =
    `Sazby načteny ${fetched.toLocaleString("cs-CZ", { dateStyle: "medium", timeStyle: "short" })}. Klepnutím na banku uvidíte výpočet.`;
  warn.hidden = days <= STALE_DAYS;
  warn.textContent = `Sazby jsou ${days} dní staré, ověřte je u banky.`;
}

function renderDsti(net) {
  const rec = recommendation();
  const recPct = Math.round(rec.dsti * 100);
  const chosen = chosenDsti();
  const own = /\d/.test(state.living);
  const note = [
    net <= 0
      ? "Zadejte příjem."
      : rec.dsti > 0
        ? `Doporučeno ${recPct} %: ${own ? "vaše výdaje" : "lidé s podobným příjmem utratí"} asi ${formatKc(Math.round(rec.living / 100) * 100)} měsíčně.`
        : `Splátku nedoporučuji: ${own ? "vaše" : "běžné"} výdaje asi ${formatKc(Math.round(rec.living / 100) * 100)} spolknou celý příjem.`,
  ];
  if (net > 0 && chosen > 0) note.push(`Při ${Math.round(chosen * 100)} % zbude ${formatKc(net * (1 - chosen))}.`);
  if (chosen > 0.5) note.push("Nad 50 % mám doloženou jen KB, u ostatních se zeptejte.");
  const end = age() === null ? 0 : age() + state.years;
  if (end > 65) note.push(`Splácení skončí v ${end} letech, v důchodu příjem obvykle klesne.`);
  const box = $("hypo-dsti-note");
  box.textContent = note.join(" ");
  box.classList.toggle("warn", chosen > rec.dsti || chosen > 0.5);
  $("hypo-dsti-rec").textContent = rec.dsti > 0 ? `Doporučeno ${recPct} %` : "Doporučeno";
  $("hypo-living").placeholder = net > 0 ? num(Math.round(rec.living / 100) * 100) : "";
  for (const btn of document.querySelectorAll("[data-hypo-dsti]")) {
    const on = btn.dataset.hypoDsti === state.dstiChoice;
    btn.classList.toggle("on", on);
    btn.setAttribute("aria-pressed", String(on));
  }
}

function render({ sort = true } = {}) {
  const net = netIncome();
  const own = !/\d/.test(state.own) ? null : Math.max(0, parseKc(state.own));
  const base = baseLimits();

  $("hypo-income-label").textContent =
    state.incomeType === "gross" ? "Hrubá měsíční mzda" : "Čistý měsíční příjem";
  const badAge = state.age.trim() !== "" && age() === null;
  $("hypo-income-hint").textContent = badAge
    ? "Věk zadejte mezi 18 a 99 lety, zatím s ním nepočítám."
    : state.incomeType === "gross"
      ? `Čistý příjem celkem ${formatKc(net)} (HPP, sleva na poplatníka).`
      : "Bez jednorázových odměn. U OSVČ si banky příjem počítají po svém.";
  $("hypo-years-out").textContent = `${state.years} let`;
  $("hypo-dti").placeholder = num(base.dti);
  for (const btn of document.querySelectorAll("[data-hypo-income]")) {
    const on = btn.dataset.hypoIncome === state.incomeType;
    btn.classList.toggle("on", on);
    btn.setAttribute("aria-pressed", String(on));
  }
  renderDsti(net);
  for (const btn of document.querySelectorAll("[data-hypo-fix]")) {
    const on = Number(btn.dataset.hypoFix) === state.fix;
    btn.classList.toggle("on", on);
    btn.setAttribute("aria-pressed", String(on));
  }

  const customRate = parseKc(state.rate);
  const banks = [...BANKS];
  if (customRate > 0 && customRate <= 30) {
    banks.push({ id: "custom", name: "Vlastní sazba", maxAge: null, adjust: { ltv90: 0 } });
  } else {
    cards.get("custom")?.root.remove();
  }

  const profile = {
    netMonthly: net,
    age: age(),
    partner: parseKc(state.partner) > 0,
    years: state.years,
    account: state.account,
    insurance: state.insurance,
    energy: state.energy,
    otherPayments: Math.max(0, parseKc(state.payments)),
    otherDebt: Math.max(0, parseKc(state.debt)),
    ownFunds: own,
  };
  const list = banks.map((bank) => {
    const offer =
      bank.id === "custom"
        ? { rate: customRate, status: "own" }
        : rates?.banks[bank.id]?.[state.fix];
    const limits = limitsFor(bank.id);
    const result = personalOffer(bank, offer?.rate, profile, limits);
    return { bank, offer, limits, result };
  });
  // Nejvyšší úvěr první, při shodě nižší sazba, nedostupné na konec.
  const rank = (r) => (r?.available ? r.loan : -1);
  list.sort(
    (a, b) =>
      rank(b.result) - rank(a.result) ||
      (a.result?.rate ?? 99) - (b.result?.rate ?? 99),
  );
  const nodes = list.map((x) => renderCard(x.bank, x.offer, x.result, x.limits));
  if (sort) $("hypo-banks").append(...nodes);

  const best = list[0].result?.available ? list[0].result : null;
  $("hypo-hero-label").textContent =
    state.dstiChoice === "rec" ? "Doporučený úvěr" : `Nejvyšší odhad úvěru při DSTI ${state.dstiChoice} %`;
  $("hypo-best").textContent = best ? formatKc(best.loan) : "—";
  $("hypo-best-note").textContent = best
    ? `${list[0].bank.name}, ${pct(best.rate)}, splátka ${formatKc(best.payment)}` +
      (best.price ? `, nemovitost do ${formatKc(best.price)}` : "")
    : "";
  renderRatesInfo();
}

export async function initMortgage() {
  try {
    Object.assign(state, JSON.parse(localStorage.getItem(STORAGE_KEY)) ?? {});
  } catch {
    /* ignore */
  }

  const update = (key, value) => {
    state[key] = value;
    save();
    render();
  };
  for (const key of TEXT_FIELDS) {
    const input = $(`hypo-${key}`);
    input.value = state[key];
    input.addEventListener("input", () => update(key, input.value));
  }
  const income = $("hypo-income");
  income.addEventListener("focus", () => {
    requestAnimationFrame(() => income.select());
  });
  $("hypo-years").value = state.years;
  $("hypo-years").addEventListener("input", (e) => update("years", Number(e.target.value)));
  for (const key of ["account", "insurance", "energy"]) {
    const box = $(`hypo-${key}`);
    box.checked = state[key];
    box.addEventListener("change", () => update(key, box.checked));
  }
  for (const btn of document.querySelectorAll("[data-hypo-income]")) {
    btn.addEventListener("click", () => update("incomeType", btn.dataset.hypoIncome));
  }
  for (const btn of document.querySelectorAll("[data-hypo-dsti]")) {
    btn.addEventListener("click", () => update("dstiChoice", btn.dataset.hypoDsti));
  }
  for (const btn of document.querySelectorAll("[data-hypo-fix]")) {
    btn.addEventListener("click", () => update("fix", Number(btn.dataset.hypoFix)));
  }

  render();
  try {
    const data = await (await fetch("./data/rates.json")).json();
    if (data?.banks && !Number.isNaN(Date.parse(data.fetchedAt))) rates = data;
  } catch {
    /* offline bez cache nebo vadný soubor: zůstane vlastní sazba */
  }
  ratesFailed = !rates;
  render();
}
