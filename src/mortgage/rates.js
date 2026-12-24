import { BANKS, bankIdFromName } from "./banks.js";

export const SOURCES = Object.freeze({
  moneyo: "https://www.moneyo.cz/hypotecni-sazby/",
  hypoteky: "https://hypoteky.com/srovnani-hypotek/",
});

const TERMS = [1, 3, 5, 10];
const MIN_BANKS = 6;
const MAX_JUMP = 1; // p. b.; větší skok musí potvrdit druhý zdroj nebo čas
const HOLD_DAYS = 3; // jak dlouho držet starou hodnotu při nepotvrzeném skoku
const KEEP_DAYS = 14; // jak dlouho nést sazbu, která ze zdrojů zmizela

const daysBetween = (from, to) => (Date.parse(to) - Date.parse(from)) / 86_400_000;

function text(html) {
  return html
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;|&#160;|\u00a0/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Sazba jen tehdy, když buňka začíná číslem (volitelně po popisku „3 roky“).
 * „1 rok Nenabízí Od 2 let za 5,39 %“ tedy není sazba na 1 rok.
 */
function parseRate(cell) {
  const m = cell.match(/^(?:\d+ (?:rok|roky|let) )?(\d{1,2},\d{1,2}) ?%/);
  if (!m) return null;
  const value = Number(m[1].replace(",", "."));
  return value >= 1 && value <= 15 ? value : null;
}

/** Vrátí { bankId: { 1: 4.79, 3: … } }; při změně struktury vyhodí chybu. */
export function parseRateTable(html, tableId) {
  const table = html.match(
    new RegExp(`<table[^>]*\\bid="${tableId}"[^>]*>([\\s\\S]*?)</table>`),
  )?.[1];
  if (!table) throw new Error(`tabulka #${tableId} nenalezena`);

  const rows = [...table.matchAll(/<tr[\s\S]*?<\/tr>/g)].map(([row]) =>
    [...row.matchAll(/<t[hd][^>]*>([\s\S]*?)<\/t[hd]>/g)].map((m) => text(m[1])),
  );
  const header = rows[0] ?? [];
  const nameCol = header.indexOf("Banka");
  const terms = header.flatMap((h, col) => {
    const m = h.match(/^(\d+) (?:rok|roky|let)$/);
    return m ? [{ years: Number(m[1]), col }] : [];
  });
  if (nameCol < 0 || !terms.some((t) => t.years === 3)) {
    throw new Error("neznámá hlavička tabulky");
  }

  const out = {};
  for (const row of rows.slice(1)) {
    const id = bankIdFromName(row[nameCol] ?? "");
    if (!id) continue;
    const rates = {};
    for (const { years, col } of terms) {
      const rate = parseRate(row[col] ?? "");
      if (rate !== null) rates[years] = rate;
    }
    if (Object.keys(rates).length) out[id] = rates;
  }
  if (Object.keys(out).length < MIN_BANKS) {
    throw new Error(`jen ${Object.keys(out).length} bank, čekáno aspoň ${MIN_BANKS}`);
  }
  return out;
}

/**
 * Sloučí zdroje. Při neshodě bere vyšší sazbu (opatrnější odhad úvěru)
 * a obě hodnoty ponechá v `sources`, aby je aplikace mohla ukázat.
 */
export function mergeRates(bySource, previous = null, now = new Date().toISOString()) {
  const banks = {};
  for (const { id } of BANKS) {
    const terms = {};
    for (const years of TERMS) {
      const sources = {};
      for (const [name, data] of Object.entries(bySource)) {
        const value = data[id]?.[years];
        if (value !== undefined) sources[name] = value;
      }
      const old = previous?.banks?.[id]?.[years];
      const term = mergeTerm(sources, old, previous?.fetchedAt ?? now, now);
      if (term) terms[years] = term;
    }
    // Zdroj, který se u téže banky jinde rozchází, může mít starý ceník.
    if (Object.values(terms).some((t) => t.status === "conflict")) {
      for (const t of Object.values(terms)) {
        if (t.status === "single") t.status = "suspect";
      }
    }
    if (Object.keys(terms).length) banks[id] = terms;
  }
  return banks;
}

function mergeTerm(sources, old, oldDate, now) {
  const values = Object.values(sources);
  if (!values.length) {
    if (!old) return null;
    const since = old.since ?? oldDate;
    return daysBetween(since, now) <= KEEP_DAYS
      ? { ...old, status: "stale", since }
      : null;
  }

  const rate = Math.max(...values);
  const jumped = (v) => old && Math.abs(v - old.rate) > MAX_JUMP;
  const confirmed = values.length > 1 && values.every(jumped);
  if (jumped(rate) && !confirmed) {
    const since = old.status === "held" ? old.since : now;
    if (daysBetween(since, now) < HOLD_DAYS) {
      return { ...old, status: "held", since };
    }
  }
  const status =
    values.length < 2
      ? "single"
      : values.every((v) => v === rate)
        ? "match"
        : "conflict";
  return { rate, status, sources };
}
