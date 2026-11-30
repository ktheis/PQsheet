# PQsheet — Physical Quantity Calculator & Spreadsheet

**PQsheet** is a lightweight, 100% offline client-side web application that combines a **physical-quantity scientific calculator** with an **interactive, unit-aware spreadsheet**. Built for science education, laboratory work, and quantitative problem solving, PQsheet lets you first work out a calculation symbolically with named quantities, units, significant figures, uncertainties, and chemical formulas—and then turn that worked calculation into a reusable multi-row spreadsheet with one click.

PQsheet builds on **PQcalc**, originally developed as a web application at [pqcalc.pythonanywhere.com](https://pqcalc.pythonanywhere.com) and described in the *Journal of Chemical Education* paper:

> K. Theis, *J. Chem. Educ.* — [http://dx.doi.org/10.1021/acs.jchemed.5b00366](http://dx.doi.org/10.1021/acs.jchemed.5b00366)

---

## What PQsheet Does

1. **Set up & solve a problem in the Calculator**
   Enter named physical quantities with units, uncertainties, or chemical formulas—for example:
   ```text
   c1 = ?
   c2 = 3.24 mM
   V1 = 19.2 mL
   V2 = 132. mL
   c1 = c2 (V2 / V1 )
   ```
   PQsheet checks dimensional consistency, performs automatic unit conversions, propagates uncertainties/significant figures, and typesets step-by-step work offline using bundled [KaTeX](https://katex.org/) and `mhchem`.

2. **Open the Spreadsheet tab**
   Once a calculation is performed, the **spreadsheet** button activates and opens a full-screen **Spreadsheet** tab (after sanity-checking that all quantities are named and no quantity name is reused):
   - **Value columns** (`c2`, `V1`, `V2`) accept text quantities with units and significant figures (e.g. `19.2 mL`, `0.0500 L`, `1.00 mM`).
   - **Formula columns** (`c1`) automatically evaluate once all dependent values in a row are present, honoring any `using` unit conversions from the calculation.
   - Row 1 is prefilled from your worked calculation, with a blank row ready for new data. Press **Tab** to move across editable columns and **Enter** in the last row to append a new row. The header row stays pinned while scrolling vertically or horizontally, and your session is saved automatically in `localStorage`.

3. **Export publication-ready tables (`.md`, `.html`, and PDF)**
   Click **Export** in the Spreadsheet tab bar to generate a formatted table where:
   - **Row 1** shows quantity names and units in **IUPAC quotient style** (taken from the example row, e.g. `c2 / mM`, `V1 / mL`, `c1 / (mmol/L)`).
   - **Row 2** shows the formulas (no `=` sign): plain text in `.md` for easy re-import into PQcalc/PQsheet, and calculator-style rendered math in `.html` and PDF.
   - **Row 3+** converts every entry into its column's Row-1 unit and outputs plain numbers with the proper significant figures (blank rows omitted; incompatible units flagged as `Error`).

   Example `.md` export:
   ```markdown
   | c2 / mM | V1 / mL | V2 / mL | c1 / mM |
   | --- | --- | --- | --- |
   |  |  |  | c2 (V2 / V1 ) |
   | 3.24 | 19.2 | 132. | 22.3 |
   | 1.00 | 50.0 | 250. | 5.00 |
   ```

---

## Quick Start

### Option 1: Open directly in any browser (no server required)
- Open [`index.html`](index.html) directly in Chrome, Edge, Firefox, or Safari, **or**
- Open the single-file offline bundle [`pqsheet.html`](pqsheet.html) (all CSS, JS, KaTeX, and WOFF2 fonts embedded).

### Option 2: Serve locally or deploy statically
```bash
python -m http.server 8080
```
Then open `http://localhost:8080/`. Because PQsheet is pure static HTML/CSS/JavaScript with zero external network dependencies, it can also be hosted directly on GitHub Pages, Netlify, Cloudflare Pages, or any static web server.

### Rebuilding the single-file bundle
```bash
python build_standalone.py
```
This regenerates `pqsheet.html` with all scripts, styles, icons, and KaTeX fonts embedded.

---

## Repository Structure

```text
PQsheet/
├── index.html             # Main PQsheet application (Calculator + Spreadsheet tab)
├── pqsheet.html           # Self-contained single-file offline bundle
├── build_standalone.py    # Script to rebuild pqsheet.html
├── css/
│   └── style.css          # Calculator, full-screen spreadsheet, export & print styles
├── js/
│   ├── fraction.js        # Exact rational arithmetic
│   ├── quantities.js      # Physical quantities, SI units, sig figs & uncertainties
│   ├── chemistry.js       # Periodic table, molar masses M[...], reaction balancing
│   ├── parser.js          # Mathematical expression tokenizer & evaluator
│   ├── comments.js        # Chemical equation & algebra comment formatting
│   ├── calculator.js      # Calculation state, work rendering & unit conversions
│   ├── spreadsheet.js     # Spreadsheet schema, row evaluator, UI & export formatters
│   ├── manual.js          # Interactive User Manual tab (Basic/Advanced & live examples)
│   └── app.js             # Application controller, modals & localStorage persistence
└── assets/
    ├── favicon.ico
    ├── icon.svg
    └── katex/             # Bundled offline KaTeX + mhchem + 20 WOFF2 fonts
```
