/**
 * Doporučené DSTI podle příjmu: co zbývá po běžných výdajích lidí
 * s podobným příjmem.
 *
 * ZDROJE (ČSÚ):
 * - výdaje podle příjmových pětin 2025 (tab. 3a, 3b), bez nájemného:
 *   https://csu.gov.cz/produkty/spotrebni-vydaje-domacnosti-2025
 * - příjmy podle desetin, příjmy za rok 2024 (tab. 2a):
 *   https://csu.gov.cz/produkty/prijmy-a-zivotni-podminky-domacnosti-2025
 *
 * PŘEPOČET: průměr pětiny za domácnost ÷ spotřební jednotky (modif. stupnice
 * OECD: první dospělý 1, další 0,5, dítě do 13 let 0,3) ÷ 12. Mezi body se
 * interpoluje, nad nejvyšším pokračuje sklon poslední úsečky (předpoklad).
 * Nájemné se odečítá, protože ho nahradí splátka.
 */
const SPENDING = Object.freeze([
  // [čistý příjem, výdaje bez nájemného] v Kč měsíčně na jednotku
  [21_629, 20_305],
  [28_723, 21_626],
  [32_652, 21_771],
  [39_654, 25_588],
  [61_395, 31_497],
]);

/** Nejvyšší doložený interní strop banky (KB, pásmo 50–60 %). */
export const MAX_RECOMMENDED_DSTI = 0.6;

export function typicalLivingCosts(netMonthly, { adults = 1, children = 0 } = {}) {
  const units = 1 + 0.5 * (adults - 1) + 0.3 * children;
  const income = netMonthly / units;
  if (income <= SPENDING[0][0]) return SPENDING[0][1] * units;
  const next = SPENDING.findIndex(([x]) => income <= x);
  const i = next < 0 ? SPENDING.length - 1 : next;
  const [x0, y0] = SPENDING[i - 1];
  const [x1, y1] = SPENDING[i];
  return (y0 + ((income - x0) * (y1 - y0)) / (x1 - x0)) * units;
}

/** ownCosts: vlastní životní náklady místo odhadu z ČSÚ, null = nezadáno. */
export function recommendDsti(netMonthly, { adults, children, ownCosts = null } = {}) {
  const living = ownCosts ?? typicalLivingCosts(netMonthly, { adults, children });
  if (!(netMonthly > 0)) return { dsti: 0, living };
  const free = Math.floor(((netMonthly - living) / netMonthly) * 100) / 100;
  return { dsti: Math.min(MAX_RECOMMENDED_DSTI, Math.max(0, free)), living };
}
