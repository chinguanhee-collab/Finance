# Finance Logger — Setup & Deployment Guide

This web app is built 1:1 around your **Finance** Google Sheet layout (`Spendings (gh) (60%)`, `Spendings (yz) (60%)`, `Overall (gh)`, and `Overall (yz)`).

## How It Matches Your Exact Sheet Layout
- **Tabs**:
  - `gh` → `Spendings (gh) (60%)` & `Overall (gh)`
  - `yz` → `Spendings (yz) (60%)` & `Overall (yz)`
- **Exact Cell Writes (`Spendings`)**:
  - Scans columns `A:E` bottom-up so pre-filled `=SUM(...)` formulas in `G:H` (down to row 1000/1004) never cause entries to jump to row 1005.
  - Writes only to `A{nextRow}:E{nextRow}`:
    - `A`: Real Google Sheets Date formatted `dd/mm/yyyy`
    - `B`: Exact dropdown category (`Food & Beverage`, `Shopping`, `Entertainment & Leisure`, `Transportation`, `Gifts`, `Health`, `Others`)
    - `C`: `Item/ place`
    - `D`: Individual Spending (or blank)
    - `E`: Shared Spending (or blank)
  - Never touches column `F` or existing `G:H` running-sum formulas during normal logging.
- **Pay-Cycle Resets & `Overall` Sync**:
  - Checking **Start a new pay cycle** resets `G{row}` & `H{row}` to that entry's amounts (matching your manual 26th–29th cycle reset) while preserving `=SUM(...)` from `row + 1` onward.
  - Optionally writes the closing `G` and `H` totals into `Overall (...)` columns `H` (`Actual Individual Spending`) and `L` (`Actual Shared Spending`), handling both real Date cells and string month labels like `Novemeber 2026` / `Januaray 2027`.
  - **Update Overall** writes only to columns `B` (`Money In`), `H`, or `L`, leaving all 30/30/30/10 formulas untouched.

---

## 1. Run the Website Locally
```bash
npm install
npm run dev
```
The app opens in **Demo Mode** first (seeded with your sheet's latest rows so you can test logging, editing, cycle resets, and `Overall` updates immediately).

---

## 2. Connect Your Real Google Sheet (2 Minutes)
1. Open your Finance Google Sheet.
2. Click **Extensions → Apps Script**.
3. Replace the default code in `Code.gs` with the contents of `apps-script/Code.gs` (or click **Connect Sheet → Copy Code.gs** inside the app).
4. At line 19 of `Code.gs`, change `'change-me-to-your-pin'` to your own secret PIN:
   ```js
   const API_SECRET = 'your-pin-here';
   ```
5. Click **Deploy → New deployment**:
   - Type: **Web app**
   - Execute as: **Me**
   - Who has access: **Anyone** *(protected by your `API_SECRET` PIN)*
6. Click **Deploy**, grant spreadsheet access, and copy the **Web app URL** (`https://script.google.com/macros/s/.../exec`).
7. In the Finance Logger website, click **Connect Sheet**, paste the Web App URL and PIN, click **Test Connection**, and click **Save & Connect Live**.

---

## 3. Optional: Deploy Frontend for Phone & Anywhere Access
Because the backend runs inside Google Apps Script, the frontend is 100% static:
```bash
npm run build
```
Upload the `dist/` folder to **Vercel**, **Netlify**, or **Cloudflare Pages** (or GitHub Pages), then open it on your phone and tap **Add to Home Screen**.
