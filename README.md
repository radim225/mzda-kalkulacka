# Mzda kalkulačka

Mobile-first progressive web app that estimates **2026 Czech net pay** for employees (HPP) and IT contractors (OSVČ) using the 60% lump-sum expense regime, then compares the two. A third tab estimates mortgage capacity from net income across ten Czech banks.

The UI is in Czech. Figures are an orientation model, not tax or lending advice.

**Live demo:** https://radim225.github.io/mzda-kalkulacka/

## What it does

### Employee (HPP)
- Gross salary plus optional bonus, or reverse calculation from a target net amount
- Automatic 15% / 23% income-tax bracket from the tax base
- Taxpayer credit (2,570 CZK / month) as a toggle
- Breakdown of social insurance (7.1%), health insurance (4.5%), tax, and net pay
- Optional employer cost at 33.8% (24.8% social + 9% health)

### Self-employed IT (OSVČ)
- Monthly or annual income (excluding VAT)
- Default regime: classic tax with a **60% lump-sum expense** (expense cap 1,200,000 CZK)
- Take-home = income − tax − social − health. Lump-sum expenses reduce the tax base; they are not cash leaving the account
- Flat-tax toggle with a suggested band I / II / III from annual income (IT, 60% lump sum, at least 75% of income in that activity). The band can be overridden
- Side-by-side comparison of the same amount as HPP vs OSVČ

### Mortgage
- From net income or gross salary, estimates how much ten Czech banks would lend and at what rate
- Loan size is the lowest of DSTI, DTI, and LTV caps (LTV only when own funds are entered)
- Recommended DSTI from remaining income after typical household spending (CZSO 2025), capped at 60%
- Published “from” rates are refreshed daily from two comparison sites; disagreements use the higher rate

## Tech stack

- Vanilla JavaScript (ES modules), HTML, and CSS
- [Vite](https://vitejs.dev/) 7 for local dev and the static production build
- Installable PWA: web app manifest, service worker, icons; works offline after the first visit
- Node.js built-in test runner (`node --test`)
- GitHub Actions: tests, production build, daily mortgage-rate refresh, deploy to GitHub Pages

No backend and no API keys. Calculation runs in the browser. Last-used inputs stay in `localStorage` on the device.

Tax constants for 2026 live in [`src/constants.js`](src/constants.js), with statute references and the 2026 average wage of 48,967 CZK.

## Local setup

Requires Node.js 22 (same version as CI).

```bash
npm install
npm test
npm run dev
```

Production build into `dist/`:

```bash
npm run build
npm run preview
```

Refresh mortgage rates from the two public comparison sites:

```bash
npm run rates
```

## Tests

`npm test` covers the tax math and mortgage helpers, including:

- Gross 40,000 CZK with the taxpayer credit → net **31,930 CZK**
- Reverse net-to-gross conversion
- OSVČ 60% lump-sum annual case and flat-tax band suggestion
- Mortgage payment, DSTI / DTI / LTV caps, and rate-table merge rules

## Disclaimer

This is a simplified 2026 model (no children, no secondary activity, no spouse credit). Binding figures come from the payroll statement, the tax return, and OSSZ / health-insurance filings. Mortgage estimates ignore each bank’s living-cost norms, so a real offer can be lower.
