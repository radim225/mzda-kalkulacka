import "./styles.css";
import { FLAT_TAX_MONTH } from "./constants.js";
import { formatKc, formatSignedKc, parseKc } from "./format.js";
import { compareHppOsvc } from "./tax/compare.js";
import {
  formatFlatTaxSuggestion,
  suggestFlatTaxBand,
} from "./tax/flatTaxBand.js";
import { initMortgage } from "./mortgage/ui.js";
import { calcHpp, grossFromNet } from "./tax/hpp.js";
import { calcOsvc } from "./tax/osvc.js";

const STORAGE_KEY = "mzda-kalkulacka-2026";

const els = {
  tabs: document.querySelectorAll("[data-tab]"),
  panelHpp: document.getElementById("panel-hpp"),
  panelOsvc: document.getElementById("panel-osvc"),
  panelHypo: document.getElementById("panel-hypo"),
  hppInputBtns: document.querySelectorAll("[data-hpp-input]"),
  hppGross: document.getElementById("hpp-gross"),
  hppBonus: document.getElementById("hpp-bonus"),
  hppCredit: document.getElementById("hpp-credit"),
  hppEmployer: document.getElementById("hpp-employer"),
  hppEmployerCard: document.getElementById("hpp-employer-card"),
  osvcIncome: document.getElementById("osvc-income"),
  osvcIncomeLabel: document.getElementById("osvc-income-label"),
  osvcPausalBox: document.getElementById("osvc-pausal-box"),
  osvcKlasikaNote: document.getElementById("osvc-klasika-note"),
  osvcBandSuggest: document.getElementById("osvc-band-suggest"),
  osvcBandReset: document.getElementById("osvc-band-reset"),
  osvcAdvances: document.getElementById("osvc-advances"),
  periodBtns: document.querySelectorAll("[data-period]"),
  bandBtns: document.querySelectorAll("[data-band]"),
  install: document.getElementById("install-hint"),
};

const state = {
  tab: "hpp",
  hppInput: "gross",
  hppGross: "40000",
  hppBonus: "",
  hppCredit: true,
  hppEmployer: false,
  osvcPeriod: "month",
  osvcIncome: "80000",
  osvcMode: "klasika",
  osvcBand: "I",
  osvcBandManual: false,
};

/** Zadání před přepnutím na čistou mzdu, jen do zavření stránky. */
let hppBefore = null;

function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return;
    Object.assign(state, JSON.parse(raw));
  } catch {
    /* ignore */
  }
}

function saveState() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
}

function monthlyOsvcIncome() {
  const value = parseKc(state.osvcIncome);
  return state.osvcPeriod === "year" ? value / 12 : value;
}

function yearlyOsvcIncome() {
  const value = parseKc(state.osvcIncome);
  return state.osvcPeriod === "year" ? value : value * 12;
}

function setTab(tab) {
  state.tab = tab;
  for (const btn of els.tabs) {
    const on = btn.dataset.tab === tab;
    btn.setAttribute("aria-selected", String(on));
  }
  els.panelHpp.hidden = tab !== "hpp";
  els.panelOsvc.hidden = tab !== "osvc";
  els.panelHypo.hidden = tab !== "hypo";
  saveState();
}

function renderHpp() {
  // V režimu „čistá“ drží pole čistou mzdu a hrubá se dopočítá.
  const fromNet = state.hppInput === "net";
  const amount = parseKc(state.hppGross);
  const r = calcHpp({
    gross: fromNet
      ? grossFromNet(amount, { taxpayerCredit: state.hppCredit })
      : amount,
    bonus: fromNet ? 0 : parseKc(state.hppBonus),
    taxpayerCredit: state.hppCredit,
  });

  document.getElementById("hpp-gross-label").textContent = fromNet
    ? "Čistá mzda"
    : "Hrubá mzda";
  document.getElementById("hpp-bonus-field").hidden = fromNet;
  document.getElementById("hpp-hero-label").textContent = fromNet
    ? "Potřebná hrubá mzda měsíčně"
    : "Čistá mzda měsíčně";
  const main = fromNet ? r.gross : r.net;
  document.getElementById("hpp-net").textContent = formatKc(main);
  document.getElementById("hpp-net-year").textContent =
    `za rok cca ${formatKc(main * 12)}`;
  document.getElementById("hpp-gross-out").textContent = formatKc(r.gross);
  document.getElementById("hpp-sp").textContent = `− ${formatKc(r.sp)}`;
  document.getElementById("hpp-zp").textContent = `− ${formatKc(r.zp)}`;
  document.getElementById("hpp-tax").textContent = `− ${formatKc(r.tax)}`;
  document.getElementById("hpp-net-row").textContent = formatKc(r.net);
  document.getElementById("hpp-zb-hint").textContent =
    `Základ daně ${formatKc(r.zb)} (hrubá na 100 Kč nahoru).`;

  els.hppEmployerCard.hidden = !state.hppEmployer;
  document.getElementById("hpp-er-sp").textContent = formatKc(r.erSoc);
  document.getElementById("hpp-er-zp").textContent = formatKc(r.erHealth);
  document.getElementById("hpp-er-total").textContent = formatKc(r.employerCost);

  const cmp = compareHppOsvc({
    monthlyAmount: r.gross,
    taxpayerCredit: state.hppCredit,
    osvcMode: "klasika",
  });
  document.getElementById("hpp-cmp-hpp").textContent = formatKc(cmp.hppMonthly);
  document.getElementById("hpp-cmp-osvc").textContent = formatKc(cmp.osvcMonthly);
  const diffEl = document.getElementById("hpp-cmp-diff-row");
  diffEl.classList.toggle("plus", cmp.diffMonthly > 0);
  diffEl.classList.toggle("minus", cmp.diffMonthly < 0);
  document.getElementById("hpp-cmp-diff").textContent = formatSignedKc(
    cmp.diffMonthly,
  );
}

function applySuggestedBand() {
  const suggestion = suggestFlatTaxBand(yearlyOsvcIncome());
  if (
    state.osvcMode === "pausal" &&
    !state.osvcBandManual &&
    suggestion.band &&
    state.osvcBand !== suggestion.band
  ) {
    state.osvcBand = suggestion.band;
    saveState();
  }
  return suggestion;
}

function renderOsvc() {
  const yearly = yearlyOsvcIncome();
  const suggestion = applySuggestedBand();
  const r = calcOsvc({
    incomeYearly: yearly,
    mode: state.osvcMode,
    band: state.osvcBand,
  });
  const monthly = r.takeHome / 12;
  const pausal = state.osvcMode === "pausal";
  const overridden =
    pausal &&
    suggestion.eligible &&
    state.osvcBandManual &&
    state.osvcBand !== suggestion.band;

  document.getElementById("osvc-hero-label").textContent = pausal
    ? "Take-home měsíčně (paušální daň)"
    : "Take-home měsíčně";
  document.getElementById("osvc-net").textContent = formatKc(monthly);
  document.getElementById("osvc-net-year").textContent =
    `za rok ${formatKc(r.takeHome)}`;
  document.getElementById("osvc-income-label").textContent =
    state.osvcPeriod === "year" ? "Roční příjem (bez DPH)" : "Měsíční příjem (bez DPH)";

  els.osvcPausalBox.hidden = !pausal;
  els.osvcKlasikaNote.hidden = pausal;
  document.getElementById("osvc-exp-row").hidden = pausal;
  document.getElementById("osvc-zd-row").hidden = pausal;
  document.getElementById("osvc-sp-row").hidden = pausal;
  document.getElementById("osvc-zp-row").hidden = pausal;
  els.osvcAdvances.hidden = pausal;

  if (pausal) {
    els.osvcBandSuggest.textContent = formatFlatTaxSuggestion(
      suggestion,
      state.osvcBand,
    );
    els.osvcBandSuggest.classList.toggle("override", overridden);
    els.osvcBandSuggest.classList.toggle("warn", !suggestion.eligible);
    els.osvcBandReset.hidden = !overridden;
    for (const btn of els.bandBtns) {
      const on = btn.dataset.band === state.osvcBand;
      btn.classList.toggle("on", on);
      btn.setAttribute("aria-pressed", String(on));
    }
  }

  document.getElementById("osvc-p").textContent = formatKc(r.income);
  document.getElementById("osvc-exp").textContent = formatKc(r.expensesPausal);
  document.getElementById("osvc-zd").textContent = formatKc(r.taxBaseRounded);
  document.getElementById("osvc-tax-label").textContent = pausal
    ? `Paušální daň pásmo ${state.osvcBand} (12× ${formatKc(FLAT_TAX_MONTH[state.osvcBand] ?? FLAT_TAX_MONTH.I)})`
    : "Daň z příjmů";
  document.getElementById("osvc-tax").textContent = `− ${formatKc(r.tax)}`;
  document.getElementById("osvc-sp").textContent = `− ${formatKc(r.soc)}`;
  document.getElementById("osvc-zp").textContent = `− ${formatKc(r.health)}`;
  document.getElementById("osvc-th").textContent = formatKc(r.takeHome);
  document.getElementById("osvc-cash-note").textContent = pausal
    ? "Paušální daň je jedna měsíční platba místo daně, sociálního i zdravotního pojištění."
    : "Paušální výdaje snižují daňový základ, ale z účtu je neplatíte. Take-home = příjem − daň − SP − ZP.";

  document.getElementById("osvc-h1").textContent = formatKc(r.advances.spH1);
  document.getElementById("osvc-h2").textContent = formatKc(r.advances.spH2);
  document.getElementById("osvc-zpmin").textContent = formatKc(r.advances.zpMin);

  const cmp = compareHppOsvc({
    monthlyAmount: monthlyOsvcIncome(),
    taxpayerCredit: true,
    osvcMode: state.osvcMode,
    osvcBand: state.osvcBand,
  });
  document.getElementById("osvc-cmp-hpp").textContent = formatKc(cmp.hppMonthly);
  document.getElementById("osvc-cmp-osvc").textContent = formatKc(cmp.osvcMonthly);
  const diffEl = document.getElementById("osvc-cmp-diff-row");
  diffEl.classList.toggle("plus", cmp.diffMonthly > 0);
  diffEl.classList.toggle("minus", cmp.diffMonthly < 0);
  document.getElementById("osvc-cmp-diff").textContent = formatSignedKc(
    cmp.diffMonthly,
  );
}

function render() {
  renderHpp();
  renderOsvc();
}

function syncForm() {
  for (const btn of els.hppInputBtns) {
    const on = btn.dataset.hppInput === state.hppInput;
    btn.classList.toggle("on", on);
    btn.setAttribute("aria-pressed", String(on));
  }
  els.hppGross.value = state.hppGross;
  els.hppBonus.value = state.hppBonus;
  els.hppCredit.checked = state.hppCredit;
  els.hppEmployer.checked = state.hppEmployer;
  els.osvcIncome.value = state.osvcIncome;
  for (const btn of els.periodBtns) {
    btn.classList.toggle("on", btn.dataset.period === state.osvcPeriod);
  }
  for (const radio of document.querySelectorAll("[name=osvc-mode]")) {
    radio.checked = radio.value === state.osvcMode;
  }
  for (const btn of els.bandBtns) {
    const on = btn.dataset.band === state.osvcBand;
    btn.classList.toggle("on", on);
    btn.setAttribute("aria-pressed", String(on));
  }
  setTab(state.tab);
}

function bind() {
  for (const btn of els.tabs) {
    btn.addEventListener("click", () => setTab(btn.dataset.tab));
  }
  for (const btn of els.hppInputBtns) {
    btn.addEventListener("click", () => {
      const next = btn.dataset.hppInput;
      if (next === state.hppInput) return;
      // Přepočte částku v poli, aby přepnutí nezměnilo mzdu (bonus se sečte).
      const amount = parseKc(state.hppGross);
      const taxpayerCredit = state.hppCredit;
      if (next === "net") {
        const bonus = parseKc(state.hppBonus);
        const net = Math.round(calcHpp({ gross: amount, bonus, taxpayerCredit }).net);
        hppBefore = { gross: state.hppGross, bonus: state.hppBonus, net, taxpayerCredit };
        state.hppGross = String(net);
        state.hppBonus = "";
      } else if (
        hppBefore?.net === amount &&
        hppBefore.taxpayerCredit === taxpayerCredit
      ) {
        // Čistá se nezměnila: vrať původní zadání, zpětný výpočet není jednoznačný.
        state.hppGross = hppBefore.gross;
        state.hppBonus = hppBefore.bonus;
      } else {
        state.hppGross = String(grossFromNet(amount, { taxpayerCredit }));
      }
      state.hppInput = next;
      saveState();
      syncForm();
      render();
    });
  }
  els.hppGross.addEventListener("input", () => {
    state.hppGross = els.hppGross.value;
    saveState();
    render();
  });
  els.hppBonus.addEventListener("input", () => {
    state.hppBonus = els.hppBonus.value;
    saveState();
    render();
  });
  els.hppCredit.addEventListener("change", () => {
    state.hppCredit = els.hppCredit.checked;
    saveState();
    render();
  });
  els.hppEmployer.addEventListener("change", () => {
    state.hppEmployer = els.hppEmployer.checked;
    saveState();
    render();
  });
  els.osvcIncome.addEventListener("input", () => {
    state.osvcIncome = els.osvcIncome.value;
    saveState();
    render();
  });
  for (const btn of els.periodBtns) {
    btn.addEventListener("click", () => {
      const next = btn.dataset.period;
      if (next === state.osvcPeriod) return;
      const current = parseKc(state.osvcIncome);
      state.osvcIncome = String(
        next === "year" ? Math.round(current * 12) : Math.round(current / 12),
      );
      state.osvcPeriod = next;
      els.osvcIncome.value = state.osvcIncome;
      saveState();
      syncForm();
      render();
    });
  }
  for (const radio of document.querySelectorAll("[name=osvc-mode]")) {
    radio.addEventListener("change", () => {
      if (!radio.checked) return;
      state.osvcMode = radio.value;
      saveState();
      render();
    });
  }
  for (const btn of els.bandBtns) {
    btn.addEventListener("click", () => {
      const suggested = suggestFlatTaxBand(yearlyOsvcIncome());
      state.osvcBand = btn.dataset.band;
      state.osvcBandManual = state.osvcBand !== suggested.band;
      saveState();
      syncForm();
      render();
    });
  }
  els.osvcBandReset.addEventListener("click", () => {
    state.osvcBandManual = false;
    saveState();
    render();
  });
  for (const input of [els.hppGross, els.hppBonus, els.osvcIncome]) {
    input.addEventListener("focus", () => {
      requestAnimationFrame(() => input.select());
    });
  }
}

function setupPwa() {
  const standalone = window.matchMedia("(display-mode: standalone)").matches
    || window.navigator.standalone === true;
  if (standalone && els.install) els.install.hidden = true;

  if ("serviceWorker" in navigator) {
    window.addEventListener("load", () => {
      navigator.serviceWorker.register("./sw.js", { scope: "./" }).catch(() => {
        /* Pages / file protocol */
      });
    });
  }
}

loadState();
syncForm();
bind();
render();
initMortgage();
setupPwa();
