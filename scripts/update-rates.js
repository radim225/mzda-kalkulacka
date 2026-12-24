/**
 * Stáhne sazby ze dvou nezávislých srovnávačů, porovná je a uloží do
 * public/data/rates.json. Když selžou oba, nechá poslední platná data
 * (s původním datem), aby výpadek zdroje neshodil nasazení.
 *
 * RATES_PREVIOUS_URL — volitelně naposledy nasazený rates.json.
 * --strict — skončí chybou, když selže kterýkoli zdroj (kontrola na PR).
 */
import { readFile, writeFile } from "node:fs/promises";
import { mergeRates, parseRateTable, SOURCES } from "../src/mortgage/rates.js";

const OUT = new URL("../public/data/rates.json", import.meta.url);
const TABLE_ID = { moneyo: "hs-table", hypoteky: "bankTable" };

async function get(url) {
  const res = await fetch(url, { signal: AbortSignal.timeout(30_000) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res;
}

async function loadPrevious() {
  const local = JSON.parse(await readFile(OUT, "utf8").catch(() => "null"));
  if (!process.env.RATES_PREVIOUS_URL) return local;
  try {
    const live = await (await get(process.env.RATES_PREVIOUS_URL)).json();
    const usable = live?.banks && !Number.isNaN(Date.parse(live.fetchedAt));
    return usable && (!local || live.fetchedAt > local.fetchedAt) ? live : local;
  } catch {
    return local; // první nasazení: soubor na webu ještě není
  }
}

const previous = await loadPrevious();
const bySource = {};
for (const [name, url] of Object.entries(SOURCES)) {
  try {
    bySource[name] = parseRateTable(await (await get(url)).text(), TABLE_ID[name]);
    console.log(`${name}: ${Object.keys(bySource[name]).length} bank`);
  } catch (err) {
    console.log(`::warning::Sazby ${name}: ${err.message}`);
  }
}

if (
  process.argv.includes("--strict") &&
  Object.keys(bySource).length < Object.keys(SOURCES).length
) {
  throw new Error("Některý zdroj sazeb nejde přečíst");
}

let result = previous;
if (Object.keys(bySource).length) {
  result = {
    fetchedAt: new Date().toISOString(),
    sources: Object.keys(bySource),
    banks: mergeRates(bySource, previous),
  };
} else if (previous) {
  console.log(`::warning::Zdroje sazeb selhaly, zůstávají data z ${previous.fetchedAt}`);
} else {
  throw new Error("Zdroje sazeb selhaly a nejsou žádná starší data");
}
await writeFile(OUT, `${JSON.stringify(result, null, 2)}\n`);
