/**
 * Statické parametry bank a limity pro odhad hypotéky.
 *
 * OVĚŘENO ZE ZDROJE:
 * - LTV 80 % / 90 % do 36 let (vlastní bydlení) — závazný limit ČNB.
 * - ČNB aktuálně nestanovuje horní hranici DTI ani DSTI; obezřetnost žádá
 *   nad DTI 8 a DSTI 40 % a splatnost doporučuje zpravidla do 30 let:
 *   https://www.cnb.cz/cs/financni-stabilita/makroobezretnostni-politika/stanoveni-horni-hranice-uverovych-ukazatelu/
 *
 * - Zveřejněné interní limity mají jen dvě banky, viz `published` níže
 *   (KB DSTI v pásmu 50–60 %, počítá se s dolní hranicí; Air Bank DTI 8,5 / 9,5).
 *
 * PŘEDPOKLAD (ostatní banky interní DSTI/DTI nezveřejňují):
 * - DSTI 45 % / 50 % do 36 let a rozpětí DTI 8–9,5 jako „obvyklá praxe“:
 *   https://hypoteky.com/blog/kolik-si-muzu-pujcit-na-hypoteku/ (19. 10. 2026)
 * - DTI 8,5 / 9,5 je volba uvnitř tohoto rozpětí.
 */
export const LIMITS = Object.freeze({
  standard: Object.freeze({ ltv: 0.8, dsti: 0.45, dti: 8.5 }),
  under36: Object.freeze({ ltv: 0.9, dsti: 0.5, dti: 9.5 }),
});

export const MAX_TERM_YEARS = 30;
export const MIN_TERM_YEARS = 5;
/** Předpoklad pro banky, které věk na konci splácení nezveřejňují. */
export const ASSUMED_MAX_AGE = 70;
export const FIXATIONS = Object.freeze([1, 3, 5, 10]);

const page = (slug) => `https://hypoteky.com/srovnani-hypotek/${slug}/`;

/**
 * Podmínky, věk a přirážky: stránky v `source`, stav k datu v `checked`.
 * adjust = o kolik p. b. se liší sazba proti zveřejněné „od“:
 *   account / insurance / energy.missing — podmínka není splněná,
 *   energy.bonus — sleva navíc, v sazbě „od“ ještě není,
 *   ltv90 — LTV 80–90 % do 36 let. null = velikost přirážky není zveřejněná.
 * smallLoan = přirážka pod danou výší úvěru, minLoan = méně banka nepůjčí.
 */
export const BANKS = Object.freeze([
  {
    id: "moneta",
    name: "MONETA",
    aliases: ["moneta"],
    conditions: "Účet s příjmem aspoň 15 000 Kč měsíčně, pojištění schopnosti splácet.",
    minLoan: 300_000,
    smallLoan: { under: 1_000_000, pp: null },
    adjust: { account: { pp: 0.5, minIncome: 15_000 }, insurance: { pp: 0.2 }, ltv90: null },
    maxAge: null,
    source: "https://www.moneyo.cz/hypotecni-sazby/",
    checked: "2026-12-16",
  },
  {
    id: "fio",
    name: "Fio banka",
    aliases: ["fio"],
    conditions: "Pojištění schopnosti splácet, účet u Fio. Přirážka za LTV 85–90 % je z kalkulačky banky.",
    minLoan: 1_500_000,
    adjust: { insurance: { pp: 0.2 }, ltv90: 0.25 },
    maxAge: 70,
    source: "https://www.fio.cz/docs/cz/urokove_sazby_FO.pdf",
    checked: "2026-12-24",
  },
  {
    id: "airbank",
    name: "Air Bank",
    aliases: ["air bank", "airbank"],
    conditions: "Pojištění schopnosti splácet. DTI 8,5 (do 36 let 9,5) uvádí banka ve svém slovníčku.",
    minLoan: 500_000,
    published: { dti: { standard: 8.5, under36: 9.5 } },
    adjust: { insurance: { pp: 0.1 }, ltv90: 0 },
    maxAge: null,
    source: "https://www.airbank.cz/co-vas-nejvic-zajima/urokove-sazby-u-hypoteky/",
    checked: "2026-12-24",
  },
  {
    id: "unicredit",
    name: "UniCredit Bank",
    aliases: ["unicredit"],
    conditions: "Pojištění, příjem na účet aspoň 1,5× splátky a 3 platby kartou měsíčně. Slevy do 36 let (0,5 p. b.) a za třídu A/B (0,1 p. b.) nezapočítávám, banka neuvádí, od jaké sazby platí.",
    smallLoan: { under: 1_000_000, pp: 1 },
    adjust: { account: { pp: null }, insurance: { pp: 0.3 }, ltv90: 0.5 },
    maxAge: null,
    source: page("unicredit"),
    checked: "2026-12-24",
  },
  {
    id: "csas",
    name: "Česká spořitelna",
    aliases: ["česká spořitelna"],
    conditions: "Aktivní účet, pojištění, energetická třída A nebo B.",
    minLoan: 300_000,
    adjust: { account: { pp: 0.5 }, insurance: { pp: 0.1 }, energy: { missing: 0.1 }, ltv90: 0.2 },
    maxAge: null,
    source: "https://www.csas.cz/banka/content/inet/internet/cs/pomucka_sazby_hypotecnich_uveru.pdf",
    checked: "2026-12-24",
  },
  {
    id: "partners",
    name: "Partners Banka",
    aliases: ["partners"],
    conditions: "Aktivní účet (20 000 Kč a 5 plateb kartou měsíčně), doložený energetický průkaz.",
    adjust: { account: { pp: 0.1, minIncome: 20_000 }, ltv90: null },
    maxAge: null,
    source: "https://www.moneyo.cz/hypotecni-sazby/",
    checked: "2026-12-16",
  },
  {
    id: "rb",
    name: "Raiffeisenbank",
    aliases: ["raiffeisenbank"],
    conditions: "Aktivní účet, pojištění schopnosti splácet (0,3 p. b.) a nemovitosti (0,1 p. b.), čistý příjem aspoň 25 000 Kč. Slevu 0,1 p. b. za úspornou nemovitost nezapočítávám, má přísnější pravidla než třída A/B.",
    minLoan: 1_000_000,
    minIncome: 25_000,
    smallLoan: { under: 2_000_000, pp: null },
    adjust: { account: { pp: 0.5 }, insurance: { pp: 0.4 }, ltv90: 0.2 },
    maxAge: 70,
    source: page("raiffeisenbank"),
    checked: "2026-12-24",
  },
  {
    id: "csob",
    name: "ČSOB",
    aliases: ["čsob"],
    conditions: "Dva žadatelé, účet s příjmem a 5 platbami kartou, životní pojištění, energetická třída A nebo B.",
    smallLoan: { under: 2_000_000, pp: 0.2 },
    minLoan: 500_000,
    singleApplicant: true,
    adjust: { account: { pp: 0.5, minIncome: 15_000 }, insurance: { pp: 0.2 }, energy: { missing: 0.2 }, ltv90: 0.15 },
    maxAge: 65,
    source: page("csob"),
    checked: "2026-12-24",
  },
  {
    id: "mbank",
    name: "mBank",
    aliases: ["mbank"],
    conditions: "Povinné mKonto po celou dobu úvěru.",
    minLoan: 200_000,
    adjust: { ltv90: 0.2 },
    maxAge: 70,
    source: "https://www.mbank.cz/informace-k-produktum/urokovy-listek/osobni-finance/urokovy_listek_aktualni.pdf",
    checked: "2026-12-24",
  },
  {
    id: "kb",
    name: "Komerční banka",
    aliases: ["komerční banka"],
    conditions: "Příjem na účet v KB, životní pojištění a pojištění nemovitosti u KP (každé 0,15 p. b.), energetická třída A nebo B. Metodika KB uvádí nejvyšší DSTI v pásmu 50–60 %, počítám s 50 %.",
    minLoan: 200_000,
    published: { dsti: { standard: 50, under36: 50 } },
    adjust: { account: { pp: 0.5 }, insurance: { pp: 0.3 }, energy: { missing: 0.2 }, ltv90: 0 },
    maxAge: 75,
    source: "https://www.kb.cz/getmedia/0be647a9-681a-435a-936a-4644c09357fa/KB-Metodika-produkty-HU.pdf",
    checked: "2026-12-24",
  },
]);

export function bankIdFromName(name) {
  const n = String(name).trim().toLowerCase();
  return BANKS.find((b) => b.aliases.some((a) => n.startsWith(a)))?.id ?? null;
}
