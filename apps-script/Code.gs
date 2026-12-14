/**
 * Finance Logger — Google Apps Script Bridge
 * ------------------------------------------------------------
 * Paste into your Finance Google Sheet via Extensions -> Apps Script.
 * SpreadsheetApp.getActiveSpreadsheet() binds automatically to the sheet.
 *
 * Tabs supported:
 *   - gh: "Spendings (gh) (60%)" & "Overall (gh)"
 *   - yz: "Spendings (yz) (60%)" & "Overall (yz)"
 *
 * Spendings columns (A:H):
 *   A = Date (dd/mm/yyyy Date value)
 *   B = Category (exact data-validation list)
 *   C = Item/ place
 *   D = Individual Spending
 *   E = Shared Spending
 *   F = Blank spacer (never modified)
 *   G = Total Individual Spending (=SUM(G{r-1},D{r}))
 *   H = Total Shared Spending (=SUM(H{r-1},E{r}))
 */

const API_SECRET = 'change-me-to-your-pin';
// Optional fallback if deployed standalone instead of bound to the sheet:
const SPREADSHEET_ID = '';

const CATEGORIES = [
  'Food & Beverage',
  'Shopping',
  'Entertainment & Leisure',
  'Transportation',
  'Gifts',
  'Health',
  'Others',
];

const SHEET_MAP = {
  gh: {
    spendings: 'Spendings (gh) (60%)',
    overall: 'Overall (gh)',
  },
  yz: {
    spendings: 'Spendings (yz) (60%)',
    overall: 'Overall (yz)',
  },
};

const MONTH_NAME_FIXES = {
  january: 1,
  januaray: 1,
  jan: 1,
  february: 2,
  feburary: 2,
  feb: 2,
  march: 3,
  mar: 3,
  april: 4,
  apr: 4,
  may: 5,
  june: 6,
  jun: 6,
  july: 7,
  jul: 7,
  august: 8,
  aug: 8,
  september: 9,
  sept: 9,
  sep: 9,
  october: 10,
  oct: 10,
  november: 11,
  novemeber: 11,
  nov: 11,
  december: 12,
  dec: 12,
};

const CLEAN_MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

function getSecret_() {
  const propSecret = PropertiesService.getScriptProperties().getProperty('API_SECRET');
  return (propSecret && propSecret.trim()) || API_SECRET;
}

function getSpreadsheet_() {
  const active = SpreadsheetApp.getActiveSpreadsheet();
  if (active) return active;
  return SpreadsheetApp.openById(SPREADSHEET_ID);
}

function jsonResponse_(payload) {
  return ContentService.createTextOutput(JSON.stringify(payload)).setMimeType(
    ContentService.MimeType.JSON
  );
}

function authorize_(providedSecret) {
  const expected = getSecret_();
  if (!expected || expected === 'change-me-to-your-pin') {
    if (!providedSecret) {
      throw new Error('Missing secret token.');
    }
  }
  if (String(providedSecret || '') !== String(expected)) {
    throw new Error('Unauthorized: secret PIN does not match Code.gs.');
  }
}

function doGet(e) {
  try {
    const params = (e && e.parameter) || {};
    authorize_(params.token);
    const action = params.action || 'ping';

    if (action === 'ping') {
      return jsonResponse_(handlePing_());
    }
    if (action === 'getState') {
      const person = validatePerson_(params.person || 'gh');
      return jsonResponse_({ ok: true, state: buildState_(person) });
    }
    return jsonResponse_({ ok: false, error: 'Unknown GET action: ' + action });
  } catch (err) {
    return jsonResponse_({ ok: false, error: err && err.message ? err.message : String(err) });
  }
}

function doPost(e) {
  try {
    const raw = (e && e.postData && e.postData.contents) || '{}';
    const body = JSON.parse(raw);
    authorize_(body.secret || body.token);
    const action = body.action;

    if (action === 'logSpending') {
      return jsonResponse_(handleLogSpending_(body));
    }
    if (action === 'updateEntry') {
      return jsonResponse_(handleUpdateEntry_(body));
    }
    if (action === 'deleteLastEntry' || action === 'deleteEntry') {
      return jsonResponse_(handleDeleteLastEntry_(body));
    }
    if (action === 'updateOverall') {
      return jsonResponse_(handleUpdateOverall_(body));
    }
    if (action === 'sortCycle') {
      return jsonResponse_(handleSortCycle_(body));
    }
    return jsonResponse_({ ok: false, error: 'Unknown POST action: ' + action });
  } catch (err) {
    return jsonResponse_({ ok: false, error: err && err.message ? err.message : String(err) });
  }
}

function validatePerson_(person) {
  if (person !== 'gh' && person !== 'yz') {
    throw new Error('Invalid profile: expected "gh" or "yz".');
  }
  return person;
}

function round2_(n) {
  return Math.round((Number(n) + Number.EPSILON) * 100) / 100;
}

function toNumberOrNull_(val) {
  if (val === '' || val === null || val === undefined) return null;
  const n = Number(val);
  return isNaN(n) ? null : round2_(n);
}

function parseIsoDate_(iso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso || '').trim());
  if (!m) throw new Error('Invalid date format. Expected YYYY-MM-DD, got: ' + iso);
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  const d = new Date(year, month - 1, day, 12, 0, 0);
  if (d.getFullYear() !== year || d.getMonth() !== month - 1 || d.getDate() !== day) {
    throw new Error('Invalid calendar date: ' + iso);
  }
  return d;
}

function formatCellDate_(val, tz) {
  if (val instanceof Date && !isNaN(val.getTime())) {
    return Utilities.formatDate(val, tz, 'yyyy-MM-dd');
  }
  const s = String(val || '').trim();
  if (!s) return '';
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  const dmy = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(s);
  if (dmy) {
    return (
      dmy[3] +
      '-' +
      String(dmy[2]).padStart(2, '0') +
      '-' +
      String(dmy[1]).padStart(2, '0')
    );
  }
  return s;
}

function parseOverallMonthCell_(val, tz) {
  if (val instanceof Date && !isNaN(val.getTime())) {
    const year = Number(Utilities.formatDate(val, tz, 'yyyy'));
    const month = Number(Utilities.formatDate(val, tz, 'M'));
    return {
      monthKey: year + '-' + String(month).padStart(2, '0'),
      label: CLEAN_MONTH_NAMES[month - 1] + ' ' + year,
      rawLabel: Utilities.formatDate(val, tz, 'MMMM yyyy'),
    };
  }
  const raw = String(val || '').trim();
  if (!raw) return null;
  const m = /^([a-zA-Z]+)\s+(\d{4})$/.exec(raw);
  if (!m) return null;
  const monthNum = MONTH_NAME_FIXES[m[1].toLowerCase()];
  const year = Number(m[2]);
  if (!monthNum || !year) return null;
  return {
    monthKey: year + '-' + String(monthNum).padStart(2, '0'),
    label: CLEAN_MONTH_NAMES[monthNum - 1] + ' ' + year,
    rawLabel: raw,
  };
}

/**
 * Scans A2:E{maxRows} bottom-up so pre-filled =SUM(...) formulas in G:H never cause false positives.
 */
function findLastFilledSpendingRow_(sheet) {
  const maxRows = sheet.getMaxRows();
  if (maxRows < 2) return 1;
  const values = sheet.getRange(2, 1, maxRows - 1, 5).getValues();
  for (let i = values.length - 1; i >= 0; i--) {
    const row = values[i];
    if (
      row[0] !== '' ||
      row[1] !== '' ||
      row[2] !== '' ||
      row[3] !== '' ||
      row[4] !== ''
    ) {
      return i + 2;
    }
  }
  return 1;
}

function ensureSpendingsRowCapacity_(sheet, targetRow) {
  const currentMax = sheet.getMaxRows();
  if (targetRow <= currentMax) return;
  const rowsToAdd = targetRow - currentMax + 20;
  sheet.insertRowsAfter(currentMax, rowsToAdd);
  const templateRow = currentMax;
  const newCount = rowsToAdd;
  sheet
    .getRange(templateRow, 1, 1, 8)
    .copyFormatToRange(sheet, 1, 8, currentMax + 1, currentMax + newCount);

  const rule = sheet.getRange(templateRow, 2).getDataValidation();
  if (rule) {
    sheet.getRange(currentMax + 1, 2, newCount, 1).setDataValidation(rule);
  }
  for (let r = currentMax + 1; r <= currentMax + newCount; r++) {
    sheet.getRange(r, 7).setFormula('=SUM(G' + (r - 1) + ',D' + r + ')');
    sheet.getRange(r, 8).setFormula('=SUM(H' + (r - 1) + ',E' + r + ')');
  }
}

function isRunningSumFormula_(formula, colLetter, rowNum) {
  if (!formula) return false;
  const normalized = String(formula).replace(/\s+/g, '').toUpperCase();
  if (rowNum <= 2) return normalized.indexOf('=SUM(') === 0;
  return normalized.indexOf('=SUM(' + colLetter + (rowNum - 1)) === 0;
}

function handlePing_() {
  const ss = getSpreadsheet_();
  const sheets = {};
  const missing = [];
  ['gh', 'yz'].forEach(function (p) {
    const spName = SHEET_MAP[p].spendings;
    const ovName = SHEET_MAP[p].overall;
    const sp = ss.getSheetByName(spName);
    const ov = ss.getSheetByName(ovName);
    if (!sp) missing.push(spName);
    if (!ov) missing.push(ovName);
    sheets[p] = {
      spendings: spName,
      spendingsExists: Boolean(sp),
      overall: ovName,
      overallExists: Boolean(ov),
    };
  });
  return {
    ok: missing.length === 0,
    spreadsheetName: ss.getName(),
    spreadsheetId: ss.getId(),
    sheets: sheets,
    missingSheets: missing,
  };
}

function buildState_(person) {
  const ss = getSpreadsheet_();
  const tz = ss.getSpreadsheetTimeZone() || 'Asia/Singapore';
  const spSheet = ss.getSheetByName(SHEET_MAP[person].spendings);
  const ovSheet = ss.getSheetByName(SHEET_MAP[person].overall);
  if (!spSheet || !ovSheet) {
    throw new Error('Required sheet tabs not found for ' + person);
  }

  const lastFilledRow = findLastFilledSpendingRow_(spSheet);
  const nextRow = lastFilledRow + 1;

  let recentEntries = [];
  let itemSuggestions = [];
  const allTimeBreakdown = {};
  let currentCycle = {
    startRow: 2,
    startDate: '',
    totalIndividual: 0,
    totalShared: 0,
    combinedTotal: 0,
    entryCount: 0,
    categoryBreakdown: {},
  };

  if (lastFilledRow >= 2) {
    const numRows = lastFilledRow - 1;
    const aeValues = spSheet.getRange(2, 1, numRows, 5).getValues();
    const ghValues = spSheet.getRange(2, 7, numRows, 2).getValues();
    const ghFormulas = spSheet.getRange(2, 7, numRows, 2).getFormulas();

    // Detect cycle start row scanning backwards from lastFilledRow
    let cycleStartIdx = 0;
    for (let i = numRows - 1; i >= 0; i--) {
      const rowNum = i + 2;
      const gf = ghFormulas[i][0];
      const hf = ghFormulas[i][1];
      const gIsSum = isRunningSumFormula_(gf, 'G', rowNum);
      const hIsSum = isRunningSumFormula_(hf, 'H', rowNum);
      if (rowNum === 2 || !gIsSum || !hIsSum) {
        cycleStartIdx = i;
        break;
      }
    }

    const breakdown = {};
    let cycleCount = 0;
    for (let i = cycleStartIdx; i < numRows; i++) {
      const row = aeValues[i];
      const hasContent =
        row[0] !== '' || row[1] !== '' || row[2] !== '' || row[3] !== '' || row[4] !== '';
      if (!hasContent) continue;
      cycleCount++;
      const cat = String(row[1] || 'Others');
      const ind = Number(row[3] || 0) || 0;
      const sha = Number(row[4] || 0) || 0;
      if (!breakdown[cat]) {
        breakdown[cat] = { individual: 0, shared: 0, total: 0, count: 0 };
      }
      breakdown[cat].individual = round2_(breakdown[cat].individual + ind);
      breakdown[cat].shared = round2_(breakdown[cat].shared + sha);
      breakdown[cat].total = round2_(breakdown[cat].total + ind + sha);
      breakdown[cat].count += 1;
    }

    currentCycle = {
      startRow: cycleStartIdx + 2,
      startDate: formatCellDate_(aeValues[cycleStartIdx][0], tz),
      totalIndividual: round2_(ghValues[numRows - 1][0] || 0),
      totalShared: round2_(ghValues[numRows - 1][1] || 0),
      combinedTotal: round2_(
        (Number(ghValues[numRows - 1][0] || 0) || 0) +
          (Number(ghValues[numRows - 1][1] || 0) || 0)
      ),
      entryCount: cycleCount,
      categoryBreakdown: breakdown,
    };

    // Build recent entries (last 40 non-empty rows, newest first)
    for (let i = numRows - 1; i >= 0 && recentEntries.length < 40; i--) {
      const r = aeValues[i];
      if (r[0] === '' && r[1] === '' && r[2] === '' && r[3] === '' && r[4] === '') continue;
      const rowNum = i + 2;
      const gf = ghFormulas[i][0];
      const hf = ghFormulas[i][1];
      recentEntries.push({
        row: rowNum,
        date: formatCellDate_(r[0], tz),
        category: String(r[1] || 'Others'),
        item: String(r[2] || ''),
        individual: toNumberOrNull_(r[3]),
        shared: toNumberOrNull_(r[4]),
        runningIndividual: round2_(ghValues[i][0] || 0),
        runningShared: round2_(ghValues[i][1] || 0),
        isCycleStart:
          rowNum === 2 ||
          !isRunningSumFormula_(gf, 'G', rowNum) ||
          !isRunningSumFormula_(hf, 'H', rowNum),
      });
    }

    // Build item autocomplete suggestions & all-time category breakdown from all historical rows
    const freqMap = {};
    for (let i = 0; i < numRows; i++) {
      const rowHasContent =
        aeValues[i][0] !== '' ||
        aeValues[i][1] !== '' ||
        aeValues[i][2] !== '' ||
        aeValues[i][3] !== '' ||
        aeValues[i][4] !== '';
      const cat = String(aeValues[i][1] || 'Others');
      const ind = toNumberOrNull_(aeValues[i][3]);
      const sha = toNumberOrNull_(aeValues[i][4]);
      if (rowHasContent && ((ind !== null && ind > 0) || (sha !== null && sha > 0))) {
        if (!allTimeBreakdown[cat]) {
          allTimeBreakdown[cat] = { individual: 0, shared: 0, total: 0, count: 0 };
        }
        const indAmt = ind !== null ? ind : 0;
        const shaAmt = sha !== null ? sha : 0;
        allTimeBreakdown[cat].individual = round2_(allTimeBreakdown[cat].individual + indAmt);
        allTimeBreakdown[cat].shared = round2_(allTimeBreakdown[cat].shared + shaAmt);
        allTimeBreakdown[cat].total = round2_(allTimeBreakdown[cat].total + indAmt + shaAmt);
        allTimeBreakdown[cat].count += 1;
      }

      const itemName = String(aeValues[i][2] || '').trim();
      if (!itemName) continue;
      const key = itemName.toLowerCase();
      if (!freqMap[key]) {
        freqMap[key] = {
          item: itemName,
          count: 0,
          lastRow: i,
          categories: {},
          lastAmount: ind !== null ? ind : sha,
          lastMode: ind !== null && sha !== null ? 'both' : sha !== null ? 'shared' : 'individual',
        };
      }
      freqMap[key].item = itemName; // keep most recent casing
      freqMap[key].count += 1;
      freqMap[key].lastRow = i;
      freqMap[key].categories[cat] = (freqMap[key].categories[cat] || 0) + 1;
      if (ind !== null || sha !== null) {
        freqMap[key].lastAmount = ind !== null ? ind : sha;
        freqMap[key].lastMode =
          ind !== null && sha !== null ? 'both' : sha !== null ? 'shared' : 'individual';
      }
    }

    itemSuggestions = Object.keys(freqMap)
      .map(function (k) {
        const entry = freqMap[k];
        let topCat = 'Others';
        let topCount = -1;
        Object.keys(entry.categories).forEach(function (c) {
          if (entry.categories[c] > topCount) {
            topCount = entry.categories[c];
            topCat = c;
          }
        });
        return {
          item: entry.item,
          category: topCat,
          count: entry.count,
          lastRow: entry.lastRow,
          lastAmount: entry.lastAmount,
          lastMode: entry.lastMode,
        };
      })
      .sort(function (a, b) {
        return b.count - a.count || b.lastRow - a.lastRow;
      })
      .slice(0, 250)
      .map(function (s) {
        return {
          item: s.item,
          category: s.category,
          count: s.count,
          lastAmount: s.lastAmount,
          lastMode: s.lastMode,
        };
      });
  }

  // Parse Overall (gh) / Overall (yz)
  const ovMaxRows = Math.min(ovSheet.getMaxRows(), 100);
  const ovValues = ovSheet.getRange(2, 1, ovMaxRows - 1, 16).getValues();
  const now = new Date();
  const cutoffDate = new Date(now.getFullYear(), now.getMonth() + 2, 1);
  const cutoffKey =
    cutoffDate.getFullYear() + '-' + String(cutoffDate.getMonth() + 1).padStart(2, '0');

  const overallMonths = [];
  for (let i = 0; i < ovValues.length; i++) {
    const row = ovValues[i];
    const parsed = parseOverallMonthCell_(row[0], tz);
    if (!parsed) continue;
    if (parsed.monthKey > cutoffKey && row[1] === '' && row[7] === '' && row[11] === '') {
      continue;
    }
    overallMonths.push({
      row: i + 2,
      monthKey: parsed.monthKey,
      label: parsed.label,
      rawLabel: parsed.rawLabel,
      moneyIn: toNumberOrNull_(row[1]),
      moneyOut: toNumberOrNull_(row[2]),
      totalBalance: toNumberOrNull_(row[3]),
      savingBudget: toNumberOrNull_(row[4]),
      totalSavings: toNumberOrNull_(row[5]),
      individualBudget: toNumberOrNull_(row[6]),
      actualIndividual: toNumberOrNull_(row[7]),
      balanceIndividual: toNumberOrNull_(row[8]),
      totalIndividual: toNumberOrNull_(row[9]),
      sharedBudget: toNumberOrNull_(row[10]),
      actualShared: toNumberOrNull_(row[11]),
      balanceShared: toNumberOrNull_(row[12]),
      totalShared: toNumberOrNull_(row[13]),
      investBudget: toNumberOrNull_(row[14]),
      totalInvest: toNumberOrNull_(row[15]),
    });
  }

  return {
    person: person,
    spendingsSheet: SHEET_MAP[person].spendings,
    overallSheet: SHEET_MAP[person].overall,
    lastFilledRow: lastFilledRow,
    nextRow: nextRow,
    currentCycle: currentCycle,
    allTimeCategoryBreakdown: allTimeBreakdown,
    recentEntries: recentEntries,
    itemSuggestions: itemSuggestions,
    overallMonths: overallMonths,
    fetchedAt: new Date().toISOString(),
  };
}

/**
 * Finds the start row of the latest pay cycle by scanning backwards for the latest
 * plain-number break in G or H (or row 2).
 */
function findCurrentCycleStartRow_(lastFilledRow, ghFormulas) {
  if (lastFilledRow <= 2) return 2;
  for (let i = ghFormulas.length - 1; i >= 0; i--) {
    const rowNum = i + 2;
    const gIsSum = isRunningSumFormula_(ghFormulas[i][0], 'G', rowNum);
    const hIsSum = isRunningSumFormula_(ghFormulas[i][1], 'H', rowNum);
    if (rowNum === 2 || !gIsSum || !hIsSum) {
      return rowNum;
    }
  }
  return 2;
}

/**
 * Stably sorts the current pay cycle (cycleStartRow..lastFilledRow) by Date ascending,
 * preserves the cycle-reset break on cycleStartRow, and restores =SUM(...) below it.
 * Optional trackIndex (0-based index within cycleStartRow..lastFilledRow) returns the
 * final sheet row where that entry landed after sorting.
 */
function sortCurrentCycleByDate_(sheet, tz, trackIndex) {
  const lastFilledRow = findLastFilledSpendingRow_(sheet);
  if (lastFilledRow < 2) {
    return { changed: false, startRow: 2, endRow: lastFilledRow, trackedRow: null };
  }

  const numRows = lastFilledRow - 1;
  const ghFormulas = sheet.getRange(2, 7, numRows, 2).getFormulas();
  const cycleStartRow = findCurrentCycleStartRow_(lastFilledRow, ghFormulas);
  const count = lastFilledRow - cycleStartRow + 1;

  if (count <= 1) {
    return {
      changed: false,
      startRow: cycleStartRow,
      endRow: lastFilledRow,
      trackedRow: trackIndex !== undefined && trackIndex !== null ? cycleStartRow + trackIndex : null,
    };
  }

  const aeValues = sheet.getRange(cycleStartRow, 1, count, 5).getValues();
  const tagged = aeValues.map(function (row, idx) {
    const iso = formatCellDate_(row[0], tz);
    return {
      idx: idx,
      sortKey: /^\d{4}-\d{2}-\d{2}$/.test(iso) ? iso : '9999-99-99',
      row: row,
    };
  });

  const sorted = tagged.slice().sort(function (a, b) {
    if (a.sortKey < b.sortKey) return -1;
    if (a.sortKey > b.sortKey) return 1;
    return a.idx - b.idx;
  });

  let changed = false;
  let trackedRow = null;
  for (let i = 0; i < sorted.length; i++) {
    if (sorted[i].idx !== i) changed = true;
    if (trackIndex !== undefined && trackIndex !== null && sorted[i].idx === trackIndex) {
      trackedRow = cycleStartRow + i;
    }
  }

  if (changed) {
    sheet.getRange(cycleStartRow, 1, count, 5).setValues(
      sorted.map(function (item) {
        return item.row;
      })
    );
    for (let r = cycleStartRow; r <= lastFilledRow; r++) {
      sheet.getRange(r, 1).setNumberFormat('dd/mm/yyyy');
    }
  }

  // Always ensure cycleStartRow has plain-number cycle reset in G/H and subsequent rows use =SUM
  const firstRow = sorted[0].row;
  const firstInd = toNumberOrNull_(firstRow[3]);
  const firstSha = toNumberOrNull_(firstRow[4]);
  const gfStart = sheet.getRange(cycleStartRow, 7).getFormula();
  const hfStart = sheet.getRange(cycleStartRow, 8).getFormula();
  if (changed || gfStart !== '' || hfStart !== '') {
    sheet.getRange(cycleStartRow, 7).setValue(firstInd !== null && firstInd > 0 ? firstInd : 0);
    sheet.getRange(cycleStartRow, 8).setValue(firstSha !== null && firstSha > 0 ? firstSha : 0);
  }

  for (let r = cycleStartRow + 1; r <= lastFilledRow; r++) {
    if (changed || !isRunningSumFormula_(sheet.getRange(r, 7).getFormula(), 'G', r)) {
      sheet.getRange(r, 7).setFormula('=SUM(G' + (r - 1) + ',D' + r + ')');
    }
    if (changed || !isRunningSumFormula_(sheet.getRange(r, 8).getFormula(), 'H', r)) {
      sheet.getRange(r, 8).setFormula('=SUM(H' + (r - 1) + ',E' + r + ')');
    }
  }

  if (lastFilledRow + 1 <= sheet.getMaxRows()) {
    if (!sheet.getRange(lastFilledRow + 1, 7).getFormula()) {
      sheet
        .getRange(lastFilledRow + 1, 7)
        .setFormula('=SUM(G' + lastFilledRow + ',D' + (lastFilledRow + 1) + ')');
    }
    if (!sheet.getRange(lastFilledRow + 1, 8).getFormula()) {
      sheet
        .getRange(lastFilledRow + 1, 8)
        .setFormula('=SUM(H' + lastFilledRow + ',E' + (lastFilledRow + 1) + ')');
    }
  }

  return {
    changed: changed,
    startRow: cycleStartRow,
    endRow: lastFilledRow,
    trackedRow: trackedRow,
  };
}

/**
 * Pay-cycle key rule (reset every 27th):
 *   - Day 1..26  -> YYYY-MM
 *   - Day 27..31 -> next calendar month (YYYY-(MM+1), wrapping Dec -> Jan)
 */
function getPayCycleKey_(isoDate) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(isoDate || '').trim());
  if (!m) return null;
  let year = Number(m[1]);
  let month = Number(m[2]);
  const day = Number(m[3]);
  if (day >= 27) {
    month += 1;
    if (month > 12) {
      month = 1;
      year += 1;
    }
  }
  return year + '-' + String(month).padStart(2, '0');
}

/**
 * Finds the chronological insertion row for newIsoDate (YYYY-MM-DD) across rows 2..lastFilledRow.
 * Entries with date <= newIsoDate stay above; entries with date > newIsoDate shift down by 1.
 */
function findInsertRowByDate_(aeValues, newIsoDate, tz) {
  let insertRow = aeValues.length + 2;
  for (let i = aeValues.length - 1; i >= 0; i--) {
    const rowIso = formatCellDate_(aeValues[i][0], tz);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(rowIso)) continue;
    if (rowIso > newIsoDate) {
      insertRow = i + 2;
    } else if (rowIso <= newIsoDate) {
      break;
    }
  }
  return insertRow;
}

function handleLogSpending_(body) {
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    const person = validatePerson_(body.person);
    const dateObj = parseIsoDate_(body.date);
    const newIsoDate = String(body.date).trim();
    const category = String(body.category || '').trim();
    if (CATEGORIES.indexOf(category) === -1) {
      throw new Error('Invalid category: ' + category);
    }
    const item = String(body.item || '').trim();
    if (!item) throw new Error('Item / place is required.');

    const indVal = toNumberOrNull_(body.individual);
    const shaVal = toNumberOrNull_(body.shared);
    if ((indVal === null || indVal <= 0) && (shaVal === null || shaVal <= 0)) {
      throw new Error('Enter a positive Individual or Shared amount.');
    }

    const ss = getSpreadsheet_();
    const tz = ss.getSpreadsheetTimeZone() || 'Asia/Singapore';
    const sheetName = SHEET_MAP[person].spendings;
    const sheet = ss.getSheetByName(sheetName);
    if (!sheet) throw new Error('Missing sheet: ' + sheetName);

    let lastFilledRow = findLastFilledSpendingRow_(sheet);
    let nextRow = lastFilledRow + 1;
    ensureSpendingsRowCapacity_(sheet, nextRow + 2);

    const rowValues = [
      dateObj,
      category,
      item,
      indVal !== null && indVal > 0 ? indVal : '',
      shaVal !== null && shaVal > 0 ? shaVal : '',
    ];

    let writtenRow = nextRow;
    let insertedMidSheet = false;
    let closedTotals = null;
    let autoReset = false;
    let closedMonthKey = null;

    let existingAE = [];
    let existingGHFormulas = [];
    let cycleStartRow = 2;
    let cycleStartIso = '';
    let currentCycleKey = null;
    const newCycleKey = getPayCycleKey_(newIsoDate);

    if (lastFilledRow >= 2) {
      const numRows = lastFilledRow - 1;
      existingAE = sheet.getRange(2, 1, numRows, 5).getValues();
      existingGHFormulas = sheet.getRange(2, 7, numRows, 2).getFormulas();
      cycleStartRow = findCurrentCycleStartRow_(lastFilledRow, existingGHFormulas);
      cycleStartIso = formatCellDate_(existingAE[cycleStartRow - 2][0], tz);
      currentCycleKey = getPayCycleKey_(cycleStartIso);

      if (
        !body.startNewCycle &&
        !body.skipAutoReset &&
        currentCycleKey &&
        newCycleKey &&
        newCycleKey > currentCycleKey
      ) {
        autoReset = true;
      }
    }

    const effectiveStartNewCycle = Boolean(body.startNewCycle || autoReset);
    const effectiveCloseMonth = body.closeOverallMonth
      ? String(body.closeOverallMonth)
      : autoReset && body.syncOverall !== false && currentCycleKey
        ? currentCycleKey
        : null;

    if (effectiveStartNewCycle) {
      // Ensure closing cycle is cleanly sorted before recording its closing G/H totals
      if (lastFilledRow >= 2) {
        sortCurrentCycleByDate_(sheet, tz);
        SpreadsheetApp.flush();
        const prevGH = sheet.getRange(lastFilledRow, 7, 1, 2).getValues()[0];
        closedTotals = {
          individual: round2_(prevGH[0] || 0),
          shared: round2_(prevGH[1] || 0),
        };
      }

      sheet.getRange(nextRow, 1, 1, 5).setValues([rowValues]);
      sheet.getRange(nextRow, 1).setNumberFormat('dd/mm/yyyy');
      sheet.getRange(nextRow, 7).setValue(indVal !== null && indVal > 0 ? indVal : 0);
      sheet.getRange(nextRow, 8).setValue(shaVal !== null && shaVal > 0 ? shaVal : 0);

      if (!sheet.getRange(nextRow + 1, 7).getFormula()) {
        sheet
          .getRange(nextRow + 1, 7)
          .setFormula('=SUM(G' + nextRow + ',D' + (nextRow + 1) + ')');
      }
      if (!sheet.getRange(nextRow + 1, 8).getFormula()) {
        sheet
          .getRange(nextRow + 1, 8)
          .setFormula('=SUM(H' + nextRow + ',E' + (nextRow + 1) + ')');
      }

      if (effectiveCloseMonth && closedTotals) {
        try {
          writeOverallFields_(
            ss,
            person,
            effectiveCloseMonth,
            null,
            closedTotals.individual,
            closedTotals.shared
          );
          closedMonthKey = effectiveCloseMonth;
        } catch (ovErr) {
          if (body.closeOverallMonth) {
            throw ovErr;
          }
        }
      }
    } else if (lastFilledRow < 2) {
      sheet.getRange(2, 1, 1, 5).setValues([rowValues]);
      sheet.getRange(2, 1).setNumberFormat('dd/mm/yyyy');
      if (!isRunningSumFormula_(sheet.getRange(2, 7).getFormula(), 'G', 2)) {
        sheet.getRange(2, 7).setValue(indVal !== null && indVal > 0 ? indVal : 0);
      }
      if (!isRunningSumFormula_(sheet.getRange(2, 8).getFormula(), 'H', 2)) {
        sheet.getRange(2, 8).setValue(shaVal !== null && shaVal > 0 ? shaVal : 0);
      }
      writtenRow = 2;
    } else if (!currentCycleKey || !newCycleKey || newCycleKey === currentCycleKey) {
      // Same pay cycle (even if backdated onto the 27th after the 28th):
      // append then stably sort the current cycle by date
      sheet.getRange(nextRow, 1, 1, 5).setValues([rowValues]);
      sheet.getRange(nextRow, 1).setNumberFormat('dd/mm/yyyy');
      if (!sheet.getRange(nextRow, 7).getFormula()) {
        sheet
          .getRange(nextRow, 7)
          .setFormula('=SUM(G' + (nextRow - 1) + ',D' + nextRow + ')');
      }
      if (!sheet.getRange(nextRow, 8).getFormula()) {
        sheet
          .getRange(nextRow, 8)
          .setFormula('=SUM(H' + (nextRow - 1) + ',E' + nextRow + ')');
      }

      const sortRes = sortCurrentCycleByDate_(sheet, tz, nextRow - cycleStartRow);
      writtenRow = sortRes.trackedRow !== null ? sortRes.trackedRow : nextRow;
      insertedMidSheet = writtenRow < nextRow;
    } else {
      // Entry predates the current cycle (newCycleKey < currentCycleKey): insert into earlier cycle & shift rows down
      const insertRow = findInsertRowByDate_(existingAE, newIsoDate, tz);
      writtenRow = insertRow;
      insertedMidSheet = insertRow <= lastFilledRow;

      const startIdx = insertRow - 2;
      const shiftRows = existingAE.slice(startIdx);
      const isResetG = {};
      const isResetH = {};
      for (let i = startIdx; i < existingAE.length; i++) {
        const oldRow = i + 2;
        isResetG[oldRow] = !isRunningSumFormula_(existingGHFormulas[i][0], 'G', oldRow);
        isResetH[oldRow] = !isRunningSumFormula_(existingGHFormulas[i][1], 'H', oldRow);
      }

      sheet.getRange(insertRow + 1, 1, shiftRows.length, 5).setValues(shiftRows);
      sheet.getRange(insertRow, 1, 1, 5).setValues([rowValues]);
      for (let r = insertRow; r <= lastFilledRow + 1; r++) {
        sheet.getRange(r, 1).setNumberFormat('dd/mm/yyyy');
      }

      for (let r = insertRow; r <= lastFilledRow + 1; r++) {
        if (r === insertRow) {
          if (r === 2) {
            sheet.getRange(r, 7).setValue(indVal !== null && indVal > 0 ? indVal : 0);
            sheet.getRange(r, 8).setValue(shaVal !== null && shaVal > 0 ? shaVal : 0);
          } else {
            sheet.getRange(r, 7).setFormula('=SUM(G' + (r - 1) + ',D' + r + ')');
            sheet.getRange(r, 8).setFormula('=SUM(H' + (r - 1) + ',E' + r + ')');
          }
        } else {
          const oldR = r - 1;
          const shiftedRow = existingAE[oldR - 2];
          const shiftedD = toNumberOrNull_(shiftedRow[3]);
          const shiftedE = toNumberOrNull_(shiftedRow[4]);
          if (isResetG[oldR]) {
            sheet.getRange(r, 7).setValue(shiftedD !== null && shiftedD > 0 ? shiftedD : 0);
          } else {
            sheet.getRange(r, 7).setFormula('=SUM(G' + (r - 1) + ',D' + r + ')');
          }
          if (isResetH[oldR]) {
            sheet.getRange(r, 8).setValue(shiftedE !== null && shiftedE > 0 ? shiftedE : 0);
          } else {
            sheet.getRange(r, 8).setFormula('=SUM(H' + (r - 1) + ',E' + r + ')');
          }
        }
      }

      if (!sheet.getRange(lastFilledRow + 2, 7).getFormula()) {
        sheet
          .getRange(lastFilledRow + 2, 7)
          .setFormula('=SUM(G' + (lastFilledRow + 1) + ',D' + (lastFilledRow + 2) + ')');
      }
      if (!sheet.getRange(lastFilledRow + 2, 8).getFormula()) {
        sheet
          .getRange(lastFilledRow + 2, 8)
          .setFormula('=SUM(H' + (lastFilledRow + 1) + ',E' + (lastFilledRow + 2) + ')');
      }
    }

    SpreadsheetApp.flush();
    return {
      ok: true,
      writtenRow: writtenRow,
      insertedMidSheet: insertedMidSheet,
      writtenRange: "'" + sheetName + "'!A" + writtenRow + ':E' + writtenRow,
      sheetName: sheetName,
      autoReset: autoReset,
      closedMonthKey: closedMonthKey,
      closedTotals: closedTotals,
      state: buildState_(person),
    };
  } finally {
    lock.releaseLock();
  }
}

function handleUpdateEntry_(body) {
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    const person = validatePerson_(body.person);
    const row = Number(body.row);
    const dateObj = parseIsoDate_(body.date);
    const category = String(body.category || '').trim();
    if (CATEGORIES.indexOf(category) === -1) {
      throw new Error('Invalid category: ' + category);
    }
    const item = String(body.item || '').trim();
    if (!item) throw new Error('Item / place is required.');
    const indVal = toNumberOrNull_(body.individual);
    const shaVal = toNumberOrNull_(body.shared);
    if ((indVal === null || indVal <= 0) && (shaVal === null || shaVal <= 0)) {
      throw new Error('Enter a positive Individual or Shared amount.');
    }

    const ss = getSpreadsheet_();
    const tz = ss.getSpreadsheetTimeZone() || 'Asia/Singapore';
    const sheet = ss.getSheetByName(SHEET_MAP[person].spendings);
    const lastFilledRow = findLastFilledSpendingRow_(sheet);
    if (!row || row < 2 || row > lastFilledRow) {
      throw new Error('Row ' + row + ' is outside the active log range (2..' + lastFilledRow + ').');
    }

    const ghFormulas = sheet.getRange(2, 7, lastFilledRow - 1, 2).getFormulas();
    const cycleStartRow = findCurrentCycleStartRow_(lastFilledRow, ghFormulas);

    sheet.getRange(row, 1, 1, 5).setValues([
      [
        dateObj,
        category,
        item,
        indVal !== null && indVal > 0 ? indVal : '',
        shaVal !== null && shaVal > 0 ? shaVal : '',
      ],
    ]);
    sheet.getRange(row, 1).setNumberFormat('dd/mm/yyyy');

    // If this row is a cycle-reset row (plain numbers in G/H instead of =SUM), keep G/H synced
    const gf = sheet.getRange(row, 7).getFormula();
    const hf = sheet.getRange(row, 8).getFormula();
    if (!isRunningSumFormula_(gf, 'G', row)) {
      sheet.getRange(row, 7).setValue(indVal !== null && indVal > 0 ? indVal : 0);
    }
    if (!isRunningSumFormula_(hf, 'H', row)) {
      sheet.getRange(row, 8).setValue(shaVal !== null && shaVal > 0 ? shaVal : 0);
    }

    let finalRow = row;
    if (row >= cycleStartRow) {
      const sortRes = sortCurrentCycleByDate_(sheet, tz, row - cycleStartRow);
      if (sortRes.trackedRow !== null) finalRow = sortRes.trackedRow;
    }

    SpreadsheetApp.flush();
    return {
      ok: true,
      writtenRow: finalRow,
      state: buildState_(person),
    };
  } finally {
    lock.releaseLock();
  }
}

function handleSortCycle_(body) {
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    const person = validatePerson_(body.person);
    const ss = getSpreadsheet_();
    const tz = ss.getSpreadsheetTimeZone() || 'Asia/Singapore';
    const sheet = ss.getSheetByName(SHEET_MAP[person].spendings);
    if (!sheet) throw new Error('Missing sheet: ' + SHEET_MAP[person].spendings);

    const res = sortCurrentCycleByDate_(sheet, tz);
    SpreadsheetApp.flush();
    return {
      ok: true,
      changed: res.changed,
      startRow: res.startRow,
      endRow: res.endRow,
      state: buildState_(person),
    };
  } finally {
    lock.releaseLock();
  }
}

/**
 * Convenience helper you can run directly from the Apps Script toolbar to sort
 * the current pay cycle of both Spendings (gh) (60%) and Spendings (yz) (60%).
 */
function sortCurrentCyclesNow() {
  const ss = getSpreadsheet_();
  const tz = ss.getSpreadsheetTimeZone() || 'Asia/Singapore';
  ['gh', 'yz'].forEach(function (person) {
    const sheet = ss.getSheetByName(SHEET_MAP[person].spendings);
    if (sheet) {
      sortCurrentCycleByDate_(sheet, tz);
    }
  });
  SpreadsheetApp.flush();
}

/**
 * Simple trigger: automatically keeps the current pay cycle sorted by Date ascending
 * even when rows are added or edited directly inside Google Sheets.
 * Waits until the edited row has Date (A), Item (C), and a positive Amount (D or E)
 * so rows never jump mid-typing.
 */
function onEdit(e) {
  try {
    if (!e || !e.range) return;
    const sheet = e.range.getSheet();
    if (!sheet) return;
    const sheetName = sheet.getName();
    const isSpendings =
      sheetName === SHEET_MAP.gh.spendings || sheetName === SHEET_MAP.yz.spendings;
    if (!isSpendings) return;

    const editedRow = e.range.getRow();
    const editedCol = e.range.getColumn();
    if (editedRow < 2 || editedCol > 5) return;

    const lock = LockService.getScriptLock();
    if (!lock.tryLock(5000)) return;
    try {
      const ss = sheet.getParent() || getSpreadsheet_();
      const tz = ss.getSpreadsheetTimeZone() || 'Asia/Singapore';
      const lastFilledRow = findLastFilledSpendingRow_(sheet);
      if (lastFilledRow < 2 || editedRow > lastFilledRow) return;

      const ghFormulas = sheet.getRange(2, 7, lastFilledRow - 1, 2).getFormulas();
      const cycleStartRow = findCurrentCycleStartRow_(lastFilledRow, ghFormulas);
      if (editedRow < cycleStartRow) return;

      const rowVals = sheet.getRange(editedRow, 1, 1, 5).getValues()[0];
      const editedIso = formatCellDate_(rowVals[0], tz);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(editedIso)) return;

      const hasItem = String(rowVals[2] || '').trim() !== '';
      const indVal = toNumberOrNull_(rowVals[3]);
      const shaVal = toNumberOrNull_(rowVals[4]);
      const hasAmount = (indVal !== null && indVal > 0) || (shaVal !== null && shaVal > 0);
      if (!hasItem || !hasAmount) return;

      const cycleStartIso = formatCellDate_(sheet.getRange(cycleStartRow, 1).getValue(), tz);
      const currentCycleKey = getPayCycleKey_(cycleStartIso);
      const editedCycleKey = getPayCycleKey_(editedIso);
      if (currentCycleKey && editedCycleKey && editedCycleKey !== currentCycleKey) {
        return;
      }

      sortCurrentCycleByDate_(sheet, tz);
    } finally {
      lock.releaseLock();
    }
  } catch (_err) {
    // Never interrupt manual editing in Google Sheets
  }
}

function handleDeleteLastEntry_(body) {
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    const person = validatePerson_(body.person);
    const row = Number(body.row);
    const ss = getSpreadsheet_();
    const sheet = ss.getSheetByName(SHEET_MAP[person].spendings);
    const lastFilledRow = findLastFilledSpendingRow_(sheet);
    if (!row || row < 2 || row > lastFilledRow) {
      throw new Error(
        'Row ' + row + ' is outside the active log range (2..' + lastFilledRow + ').'
      );
    }

    if (row === lastFilledRow) {
      // Clear only A:E values (preserves background colors & dropdown validation)
      sheet.getRange(row, 1, 1, 5).clearContent();
      if (row > 2) {
        sheet.getRange(row, 7).setFormula('=SUM(G' + (row - 1) + ',D' + row + ')');
        sheet.getRange(row, 8).setFormula('=SUM(H' + (row - 1) + ',E' + row + ')');
      } else {
        sheet.getRange(2, 7, 1, 2).clearContent();
      }
    } else {
      // Mid-sheet delete: shift A{row+1}:E{lastFilledRow} up by 1 row and preserve cycle resets
      const count = lastFilledRow - row + 1;
      const aeSlice = sheet.getRange(row, 1, count, 5).getValues();
      const ghFormulasSlice = sheet.getRange(row, 7, count, 2).getFormulas();

      const isResetG = {};
      const isResetH = {};
      for (let i = 0; i < count; i++) {
        const rNum = row + i;
        isResetG[rNum] = !isRunningSumFormula_(ghFormulasSlice[i][0], 'G', rNum);
        isResetH[rNum] = !isRunningSumFormula_(ghFormulasSlice[i][1], 'H', rNum);
      }

      const shiftedUp = aeSlice.slice(1);
      sheet.getRange(row, 1, shiftedUp.length, 5).setValues(shiftedUp);
      for (let r = row; r < lastFilledRow; r++) {
        sheet.getRange(r, 1).setNumberFormat('dd/mm/yyyy');
      }
      sheet.getRange(lastFilledRow, 1, 1, 5).clearContent();

      for (let r = row; r < lastFilledRow; r++) {
        const oldR = r + 1;
        const rowData = aeSlice[oldR - row];
        const dVal = toNumberOrNull_(rowData[3]);
        const eVal = toNumberOrNull_(rowData[4]);
        const keepResetG = isResetG[oldR] || (r === row && isResetG[row]);
        const keepResetH = isResetH[oldR] || (r === row && isResetH[row]);

        if (keepResetG || r === 2) {
          sheet.getRange(r, 7).setValue(dVal !== null && dVal > 0 ? dVal : 0);
        } else {
          sheet.getRange(r, 7).setFormula('=SUM(G' + (r - 1) + ',D' + r + ')');
        }
        if (keepResetH || r === 2) {
          sheet.getRange(r, 8).setValue(eVal !== null && eVal > 0 ? eVal : 0);
        } else {
          sheet.getRange(r, 8).setFormula('=SUM(H' + (r - 1) + ',E' + r + ')');
        }
      }

      sheet.getRange(lastFilledRow, 7).setFormula('=SUM(G' + (lastFilledRow - 1) + ',D' + lastFilledRow + ')');
      sheet.getRange(lastFilledRow, 8).setFormula('=SUM(H' + (lastFilledRow - 1) + ',E' + lastFilledRow + ')');
    }

    SpreadsheetApp.flush();
    return {
      ok: true,
      deletedRow: row,
      state: buildState_(person),
    };
  } finally {
    lock.releaseLock();
  }
}

function writeOverallFields_(ss, person, monthKey, moneyIn, actualIndividual, actualShared) {
  const tz = ss.getSpreadsheetTimeZone() || 'Asia/Singapore';
  const ovSheet = ss.getSheetByName(SHEET_MAP[person].overall);
  if (!ovSheet) throw new Error('Missing Overall sheet for ' + person);

  const maxRows = Math.min(ovSheet.getMaxRows(), 100);
  const colA = ovSheet.getRange(2, 1, maxRows - 1, 1).getValues();
  let targetRow = -1;
  for (let i = 0; i < colA.length; i++) {
    const parsed = parseOverallMonthCell_(colA[i][0], tz);
    if (parsed && parsed.monthKey === monthKey) {
      targetRow = i + 2;
      break;
    }
  }
  if (targetRow === -1) {
    throw new Error('Could not find month "' + monthKey + '" in ' + ovSheet.getName());
  }

  // Only update B (2), H (8), or L (12) — never touch A or formula columns!
  if (moneyIn !== null && moneyIn !== undefined && moneyIn !== '') {
    ovSheet.getRange(targetRow, 2).setValue(round2_(moneyIn));
  }
  if (actualIndividual !== null && actualIndividual !== undefined && actualIndividual !== '') {
    ovSheet.getRange(targetRow, 8).setValue(round2_(actualIndividual));
  }
  if (actualShared !== null && actualShared !== undefined && actualShared !== '') {
    ovSheet.getRange(targetRow, 12).setValue(round2_(actualShared));
  }
  return { row: targetRow, sheetName: ovSheet.getName() };
}

function handleUpdateOverall_(body) {
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    const person = validatePerson_(body.person);
    const monthKey = String(body.monthKey || '').trim();
    if (!/^\d{4}-\d{2}$/.test(monthKey)) {
      throw new Error('Invalid monthKey: expected YYYY-MM');
    }
    const ss = getSpreadsheet_();
    const res = writeOverallFields_(
      ss,
      person,
      monthKey,
      body.moneyIn,
      body.actualIndividual,
      body.actualShared
    );
    SpreadsheetApp.flush();
    return {
      ok: true,
      updatedRow: res.row,
      sheetName: res.sheetName,
      state: buildState_(person),
    };
  } finally {
    lock.releaseLock();
  }
}
