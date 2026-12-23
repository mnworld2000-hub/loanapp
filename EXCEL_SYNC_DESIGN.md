# Excel sync: design reference

Status: **built and tested locally, not yet run on Google** (updated 2026-12-23). Controls screen approved by the user as "put the screens together, update the app".

## 1. Goal

The user loads their source workbook (`Test - Sunti List 29.11 (8.11 to 13.12.26) - Copy.xlsm`) into the system **once**. From then on the app keeps that Excel updated every week, so the Excel and the app can run in parallel for validation.

The app controls everything the Excel macros do today. The workbook password is not stored in this file or in the app's code.

## 2. Workbook structure (what the app must know)

| Sheet | Role |
|---|---|
| `I`, `II`, `Pon-Matte`, `Chetali-GK`, `Santhai`, `Kambivane`, `Pai-Nell`, `Town`, `Sundikopa` | The 9 route sheets. Customer rows start at row 6. |
| `" "` (a blank name) | Unused. Ignored. |
| `Accounts` | Per-route weekly figures, six week blocks (3 across, 2 down). |
| `Data`, `Final`, `Sheet1`, `Maintain` | Monthly history and the macro buttons. **Left alone.** Hidden `GK`, `Nel` also ignored. |

Route sheet columns:

| Column | Meaning |
|---|---|
| A | Agent |
| B | Customer |
| C | Weekly amount |
| D | Week counter (99 = no counter) |
| E | Payable |
| F to K | Six weekly payments |
| L | BAL = `E - SUM(F:K)` (formula) |
| M | CLR, `x` marks a closed loan |
| N to Y | Adapu and A.Patru, one pair per week (N/O, P/Q, R/S, T/U, V/W, X/Y) |
| Z | Next week counter (formula) |
| Row 3 | `SUM(col5:col500)` totals |
| Row 4 | Dates. `F4` is typed, the rest are `=F4+7`. N, P, R, T, V, X follow F to K. |

Other facts:

- **The current week is stored as cell fill colour `11854022`** on the week column (F to K) and on the matching Adapu/A.Patru pair. There is no "current week" value.
- All route sheets and Accounts are **protected**. Only the highlighted columns and column M are unlocked.
- The file is `.xlsm`. The macros live in `xl/vbaProject.bin` and must be kept byte for byte.

## 3. The macros, and what the app does instead

| Macro | What it does in the file | App behaviour |
|---|---|---|
| **Next Week / Prev Week** | Moves the highlight fill across F..K and the N..Y pairs on all 10 sheets. Unlocks only the highlighted columns and M. Then offers an export. | The app moves the highlight when the week changes and keeps the same locking. |
| **Export (gen_list)** | Copies the 10 sheets into a new `Source.xlsx` for others to fill. | Not needed. Staff enter data in the app. |
| **Copy week** | Reads the highlighted week from `Source.xlsx` and pastes values into the master: the payment column, the Adapu/A.Patru pair, column M, and Accounts (expense column, opening cells, Diff cell). Stops if the highlighted weeks differ or row counts differ. | The app writes the same cells straight from its own records. It does the same safety checks. |
| **Insert row** | Copies the row above. Sets `D` to 0, -1 ... -5 by the highlighted week. Sets `C = (Adapu + Adapu*0.25) / 10` and `E = C*10`. Copies the `L` and `Z` formulas from the row below. Rewrites row 3 and hides blank rows. | The app adds each new loan as a row using these rules. |
| **Delete row** | Deletes the selected row and rewrites row 3. | The app removes customers the same way. |
| **Prep list** | Deletes rows marked `x`. Pastes BAL (L) into Payable (E) as values and Z into D as values. Clears F:K and N:Y. Hides blank rows. Zeroes the Accounts openings, expense, Diff and totals cells for all six week blocks. | The app runs this when a new six-week block starts. |
| **Highlight (Ctrl+Shift+H / J)** | Colours columns A to D pink for overdue customers. | The app already shows an Overdue flag. It would also colour the same rows. |
| **Protect / Unprotect** | Locks or unlocks every sheet. | The app keeps the protection in place. |

## 4. Decisions made

1. **One-time upload, then the app updates the file every week.** (Not Claude by hand each week, and not a rebuilt lookalike workbook.)
2. **The app sets `F4` itself** when a new six-week block starts: old `F4` + 42 days (for example 08.11 becomes 20.12).
3. **`Data`, `Final`, `Sheet1`, `Maintain` are left alone.** The app updates only the 9 route sheets and `Accounts`.
4. **Closed rows:** at the start of a new block the app deletes the `x` rows exactly as the Prep list macro does. The user said "follow the macro, it takes care of everything". Note: the macro only looks at rows 5 to 100, so an `x` lower down is never deleted. I assumed that was unintended but the user chose to follow the macro.
5. **Head office is removed from the app.** The Excel's grand totals and Diff will therefore not match the app. Route-level figures should match.
6. The app's earlier **Download Excel** button (a rebuilt layout) was judged "not close to the source". It is not the route forward.

## 5. Planned flow

**One time (More > Excel copy)**

- The user chooses the `.xlsm`.
- The app checks it: 9 route sheets and Accounts found, which week is highlighted, how many customers match the app, and which customers exist only in the Excel or only in the app.
- The original is kept as an untouched backup. The app works on a copy in the user's Google Drive.

**Every week (Update now)**

- Writes the week's payments into the highlighted column and Adapu/A.Patru into the highlighted pair.
- Marks `x` in column M for loans closed in the app.
- Adds new customers using the Insert row rules.
- Fills the Accounts figures.
- Moves the highlight to the next week.
- Shows a preview of what will change before it writes.

**Every sixth week (Start a new six-week block)**

- Shown only after the last week of the block is done.
- Does what Prep list does, and sets `F4` to the old value + 42 days.

## 6. Matching rows

Match each app loan to an Excel row on **route + agent + customer + weekly amount**. Anything ambiguous or not found is listed and never guessed or overwritten. Two customers named Surya on route I (agent Merry) show why name alone is not enough.

## 7. Technical approach and risks

- The edit runs on the server in Google Apps Script. It changes only the sheet XML inside the `.xlsm` (unzip, edit cell values, re-zip) and saves the file back to Drive. Formulas, fill colours, protection, form buttons and `vbaProject.bin` stay in the file. Libraries that rebuild the workbook (openpyxl and similar) would drop the form controls and some conditional formats, so they are not used.
- Cell values are edited in place. Strings use inline strings or shared strings with care. Formula results are recalculated by Excel on open (`fullCalcOnLoad`).
- Limits: Apps Script time limits and file size (the sample file is about 700 KB, so it should fit). It cannot be tested inside Google from the sandbox, only against the sample file.
- **The first release writes to a copy only.** The user compares it with their own Excel, then the real file is switched over.
- Everything must stay safe: never overwrite the only copy, list unmatched customers, and show a preview before writing.

## 8. Open items

- Confirm what the Accounts "Diff" cells should hold now that head office is removed.
- Confirm that the app writes the Accounts "M.Varavu" (writing charge) as the app's own figure, since the macro treats it as 5% of Adapu.
- F4 handling for the very first connect (the block must start on the same date the Excel shows).
- Phone numbers are not in the source workbook. Decide whether to write them to a new column or leave them app-only.

## 9. Working rule

The user's standing rule: **present the screen and get an explicit yes before coding any screen.** Screens for this feature were shown (one-time connect, weekly update, new-block action). Build only after the user says "build it".


## 10. What was built (supersedes parts of sections 4 and 5)

More now has a **Menu**: *Route order* (own screen) and *Excel controls* (admin only, own screen). Back returns to the menu.

Excel controls, every action is **reviewed first, then Approve** (nothing written before), and a copy of the file as it is now is kept first (Undo restores it):

| Control | What it does |
|---|---|
| Set F4 | Sets sheet I F4. All dates follow. Warns if not a Sunday. **Prep list no longer changes F4**, the user sets it. |
| Highlighted week | Tap one of the 6 dates, or Previous / Next. Moves the green fill and unlock on all 9 sheets (payments + Adapu/A.Patru pair). |
| Set Z4 | Weeks Prep list adds to each counter in column D (default 6). Warns if not 6. |
| Write week data | Payments, Adapu, A.Patru, x marks, new customers, Accounts expense + first-route opening, then moves the highlight to that week. |
| Prep list | Deletes x rows (rows 5 to 100 only, as the macro), BAL -> Payable, counter + Z4 -> D, clears F:K and N:Y, hides blank rows, resets Accounts. Does not change F4, the highlight, Z4, or column M. Warns about x rows left below row 100. |

Files: `backend/ExcelSync.gs` (editor + Drive wrapper + `excelAct_`, `excelUndo_`), `Code.gs` (`excelRoute_`: excelStatus / excelConnect / excelPreview / excelApply / excelUndo), `appsscript.json` (Drive v3 advanced service), `pwa/index.html` (More menu, Route order screen, Excel controls and review screens).

Verified in Node on the real workbook, recalculated with LibreOffice: F4 change moves every date; highlight moves with unlock; Z4 changes column Z; Prep list matches the macro result for all 9 routes with Z4 = 5 and 6; week 29.11 write reproduces the source figures with 0 differences; macros, ActiveX and drawings stay byte-identical.

Not verified: Apps Script runtime (Utilities.zip/unzip, Drive.Files.update with Drive v3, time and size limits).
