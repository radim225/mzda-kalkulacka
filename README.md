# Mzda kalkulačka

Mobilní PWA pro **orientační** výpočet čisté mzdy zaměstnance (HPP) a skutečného take-home OSVČ v IT s 60% výdajovým paušálem. Rok **2026**, uživatelské rozhraní česky.

Živá aplikace (GitHub Pages):
**https://radim225.github.io/mzda-kalkulacka/**

Repozitář: https://github.com/radim225/mzda-kalkulacka

> Soukromý repozitář: GitHub Pages u private repo často vyžaduje **GitHub Pro**. V Settings → Pages nastavte zdroj na **GitHub Actions**. Bez toho workflow testy projdou, ale publikování stránek selže.

## Co umí

### Zaměstnanec (HPP)
- Hrubá mzda a volitelný bonus (počítá se jako mzda)
- Okamžitá čistá mzda; daň 15/23 % z daňového základu (hranice 3× průměrná mzda) se počítá automaticky
- Lze zadat i **čistou** mzdu, hrubá se dopočítá
- Přepínač slevy na poplatníka (2 570 Kč / měsíc)
- Rozklad: sociální 7,1 %, zdravotní 4,5 %, daň, čistá
- Volitelně náklady zaměstnavatele 33,8 % (24,8 % + 9 %)

### OSVČ (IT)
- Příjem měsíčně nebo ročně (bez DPH)
- Výchozí režim: klasika + **60% paušál** (strop výdajů 1 200 000 Kč)
- Take-home = příjem − daň − SP − ZP. Paušální výdaje **nejsou** hotovostní výdaj.
- Přepínač paušální daně: **návrh pásma I / II / III** z ročního příjmu
  (předpoklad IT 60 % paušál, ≥ 75 % příjmů). Pásmo lze ručně změnit.
  Zálohy 9 162 / 16 745 / 27 139 Kč měsíčně. V klasice se pásma skryjí —
  nepoužívají se.
- Informativní minimální zálohy SP (5 720 Kč v 1. pololetí, 5 005 Kč od 7/2026) a ZP 3 306 Kč
- Srovnání stejné částky HPP vs. OSVČ

### Hypotéka
- Z čistého příjmu nebo hrubé mzdy odhadne, kolik půjčí 10 bank a za jakou sazbu
- Sazba pro žadatele = zveřejněná „od“ + zveřejněné přirážky (účet, pojištění, energetická třída, LTV nad 80 %, malý úvěr); věk zkracuje splatnost
- Úvěr = nejnižší ze stropů DSTI, DTI a LTV (LTV jen při zadaných vlastních penězích)
- **Doporučené DSTI podle příjmu**: co zbývá po běžných výdajích lidí s podobným příjmem (ČSÚ 2025), nejvýš 60 %.
  Výpočet a zdroje jsou v [`src/mortgage/recommend.js`](src/mortgage/recommend.js). Jde přepnout na 45–60 % nebo zadat vlastní výdaje.
- **DTI je předpoklad** (8,5, do 36 let 9,5), zveřejňuje ho jen Air Bank. DSTI i DTI jdou přepsat u každé banky,
  viz [`src/mortgage/banks.js`](src/mortgage/banks.js)
- Model nezná životní náklady podle norem bank, takže skutečná nabídka může být nižší

#### Sazby
`npm run rates` čte Moneyo a hypoteky.com, porovná je a zapíše `public/data/rates.json`.
GitHub Actions to dělá denně a při každém nasazení. Pravidla:
- neshoda zdrojů → počítá se s vyšší sazbou a aplikace ukáže obě
- skok o více než 1 p. b., který nepotvrdí oba zdroje → 3 dny zůstává předchozí hodnota
- sazba, která ze zdrojů zmizí → 14 dní se nese s původním datem
- změna struktury stránky nebo výpadek zdroje → použije se druhý, případně poslední platná data
- data starší než 7 dní aplikace označí varováním

## Instalace na plochu telefonu

Aplikace je instalovatelná PWA (manifest, service worker, ikony).

1. Otevřete stránku v Safari (iPhone) nebo Chrome (Android).
2. **iPhone:** tlačítko Sdílet → **Přidat na plochu**.
3. **Android:** menu prohlížeče → **Instalovat aplikaci** nebo **Přidat na plochu**.
4. Ikona „Mzda“ se objeví mezi aplikacemi a jde otevřít bez adresního řádku.

Funguje i offline po první návštěvě.

## Lokální spuštění

```bash
npm install
npm test
npm run dev
```

Sestavení statického webu do `dist/`:

```bash
npm run build
npm run preview
```

Žádný backend, žádné tajné klíče. Čistě statický frontend.

## Testy

`npm test` kontroluje daňovou matematiku (mimo jiné hrubá 40 000 Kč → čistá **31 930 Kč** se slevou na poplatníka, roční případ OSVČ 60% paušál a návrh pásma paušální daně podle pravidel Finanční správy).

## Daňové konstanty 2026

Všechny sazby jsou v [`src/constants.js`](src/constants.js) s odkazy na zákony a průměrnou mzdu 48 967 Kč. Úpravy jen tam.

**Toto není daňové poradenství.** Jde o zjednodušený model (bez dětí, bez vedlejší činnosti, bez slevy na manžela/ku). Závazné je vyúčtování mzdy, přiznání a přehledy na OSSZ / zdravotní pojišťovnu.

### Pásma paušální daně (návrh v aplikaci)

Aplikace u IT navrhne **nejnižší přípustné** pásmo:

| Pásmo | Příjem | Podmínka (zjednodušeně) |
| --- | --- | --- |
| I | do 1 000 000 Kč | vždy |
| I | do 1 500 000 Kč | ≥ 75 % příjmů s 60% nebo 80% paušálem (IT) |
| I | do 2 000 000 Kč | ≥ 75 % příjmů s 80% paušálem |
| II | do 1 500 000 Kč | vždy |
| II | do 2 000 000 Kč | ≥ 75 % příjmů s 60% nebo 80% paušálem (IT) |
| III | do 2 000 000 Kč | bez ohledu na činnost |
| — | nad 2 000 000 Kč | paušální daň nelze |

Měsíční zálohy se nemění: I 9 162 Kč, II 16 745 Kč, III 27 139 Kč.
