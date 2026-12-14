import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';

const codePath = path.resolve('apps-script/Code.gs');
const codeSource = fs.readFileSync(codePath, 'utf8');

function createMockSheet(name, gridRows, maxRows = 1004) {
  // gridRows: map of 1-based row -> 1-based col -> { v, f, nf }
  const data = new Map();
  for (const [r, cols] of Object.entries(gridRows)) {
    const rowNum = Number(r);
    const rowMap = new Map();
    for (const [c, cell] of Object.entries(cols)) {
      rowMap.set(Number(c), { v: cell.v ?? '', f: cell.f ?? '', nf: cell.nf ?? '' });
    }
    data.set(rowNum, rowMap);
  }

  const getCell = (r, c) => {
    if (!data.has(r)) data.set(r, new Map());
    const rm = data.get(r);
    if (!rm.has(c)) rm.set(c, { v: '', f: '', nf: '' });
    return rm.get(c);
  };

  return {
    _data: data,
    _maxRows: maxRows,
    getName: () => name,
    getParent: () => mockSpreadsheet,
    getMaxRows: () => maxRows,
    insertRowsAfter: (after, count) => {
      maxRows += count;
    },
    getRange(row, col, numRows = 1, numCols = 1) {
      return {
        getValues() {
          const out = [];
          for (let r = row; r < row + numRows; r++) {
            const arr = [];
            for (let c = col; c < col + numCols; c++) {
              arr.push(getCell(r, c).v);
            }
            out.push(arr);
          }
          return out;
        },
        getValue() {
          return getCell(row, col).v;
        },
        setValues(vals) {
          for (let dr = 0; dr < vals.length; dr++) {
            for (let dc = 0; dc < vals[dr].length; dc++) {
              const cell = getCell(row + dr, col + dc);
              cell.v = vals[dr][dc];
            }
          }
        },
        setValue(val) {
          const cell = getCell(row, col);
          cell.v = val;
          cell.f = '';
        },
        getFormulas() {
          const out = [];
          for (let r = row; r < row + numRows; r++) {
            const arr = [];
            for (let c = col; c < col + numCols; c++) {
              arr.push(getCell(r, c).f);
            }
            out.push(arr);
          }
          return out;
        },
        getFormula() {
          return getCell(row, col).f;
        },
        setFormula(f) {
          const cell = getCell(row, col);
          cell.f = f;
        },
        setNumberFormat(nf) {
          getCell(row, col).nf = nf;
        },
        clearContent() {
          for (let r = row; r < row + numRows; r++) {
            for (let c = col; c < col + numCols; c++) {
              const cell = getCell(r, c);
              cell.v = '';
              cell.f = '';
            }
          }
        },
        getDataValidation: () => null,
        setDataValidation: () => {},
        copyFormatToRange: () => {},
      };
    },
  };
}

// Seed realistic mock sheets matching the real Finance spreadsheet structure:
// Spendings (gh) (60%) has data up to row 422, and G/H formulas pre-filled to row 1004!
const spGhGrid = {
  1: { 1: { v: 'Date' }, 2: { v: 'Category' }, 3: { v: 'Item/ place' } },
  420: {
    1: { v: new Date(2026, 9, 25) },
    2: { v: 'Food & Beverage' },
    3: { v: 'Sample Dinner' },
    4: { v: 15 },
    5: { v: '' },
    7: { v: 373.02, f: '=SUM(G419,D420)' },
    8: { v: 0, f: '=SUM(H419,E420)' },
  },
  421: {
    1: { v: new Date(2026, 9, 27) },
    2: { v: 'Transportation' },
    3: { v: 'MRT Top-up' },
    4: { v: 20 },
    5: { v: '' },
    7: { v: 393.02, f: '=SUM(G420,D421)' },
    8: { v: 0, f: '=SUM(H420,E421)' },
  },
  422: {
    1: { v: new Date(2026, 9, 29) },
    2: { v: 'Food & Beverage' },
    3: { v: 'Sample Lunch' },
    4: { v: 11 },
    5: { v: '' },
    7: { v: 11, f: '' }, // cycle reset row!
    8: { v: 0, f: '=SUM(H421,E422)' },
  },
};
for (let r = 423; r <= 1004; r++) {
  spGhGrid[r] = {
    7: { v: 11, f: `=SUM(G${r - 1},D${r})` },
    8: { v: 0, f: `=SUM(H${r - 1},E${r})` },
  };
}

const spYzGrid = {
  1: { 1: { v: 'Date' } },
  543: {
    1: { v: new Date(2026, 11, 4) },
    2: { v: 'Food & Beverage' },
    3: { v: 'Sample Coffee' },
    4: { v: 4.5 },
    5: { v: '' },
    7: { v: 61.34, f: '=SUM(G542,D543)' },
    8: { v: 0, f: '=SUM(H542,E543)' },
  },
};
for (let r = 544; r <= 1000; r++) {
  spYzGrid[r] = {
    7: { v: 61.34, f: `=SUM(G${r - 1},D${r})` },
    8: { v: 0, f: `=SUM(H${r - 1},E${r})` },
  };
}

const ovGhGrid = {
  19: { 1: { v: new Date(2026, 9, 1) }, 2: { v: 1200 }, 8: { v: 300 }, 12: { v: 0 } },
  20: { 1: { v: 'Novemeber 2026' }, 2: { v: 1200 } },
  21: { 1: { v: new Date(2026, 11, 1) } },
  22: { 1: { v: 'Januaray 2027' } },
  23: { 1: { v: 'Feburary 2027' } },
};

const ovYzGrid = {
  20: { 1: { v: 'Novemeber 2026' }, 2: { v: 1200 }, 8: { v: 310 }, 12: { v: 150 } },
  21: { 1: { v: new Date(2026, 11, 1) }, 2: { v: 1250 } },
};

const spGh = createMockSheet('Spendings (gh) (60%)', spGhGrid, 1004);
const spYz = createMockSheet('Spendings (yz) (60%)', spYzGrid, 1000);
const ovGh = createMockSheet('Overall (gh)', ovGhGrid, 1000);
const ovYz = createMockSheet('Overall (yz)', ovYzGrid, 1038);

const sheetMap = {
  'Spendings (gh) (60%)': spGh,
  'Spendings (yz) (60%)': spYz,
  'Overall (gh)': ovGh,
  'Overall (yz)': ovYz,
};

const mockSpreadsheet = {
  getName: () => 'Finance',
  getId: () => 'SAMPLE_SPREADSHEET_ID',
  getSpreadsheetTimeZone: () => 'Asia/Singapore',
  getSheetByName: (name) => sheetMap[name] || null,
};

const sandbox = {
  console,
  Date,
  Math,
  Number,
  String,
  Boolean,
  Object,
  Array,
  JSON,
  Error,
  isNaN,
  PropertiesService: {
    getScriptProperties: () => ({ getProperty: () => 'test-pin' }),
  },
  LockService: {
    getScriptLock: () => ({ waitLock: () => {}, tryLock: () => true, releaseLock: () => {} }),
  },
  Utilities: {
    formatDate(d, _tz, fmt) {
      const y = d.getFullYear();
      const m = d.getMonth() + 1;
      const day = d.getDate();
      const months = [
        'January', 'February', 'March', 'April', 'May', 'June',
        'July', 'August', 'September', 'October', 'November', 'December',
      ];
      if (fmt === 'yyyy-MM-dd') {
        return `${y}-${String(m).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
      }
      if (fmt === 'yyyy') return String(y);
      if (fmt === 'M') return String(m);
      if (fmt === 'MMMM yyyy') return `${months[m - 1]} ${y}`;
      return d.toISOString();
    },
  },
  SpreadsheetApp: {
    getActiveSpreadsheet: () => mockSpreadsheet,
    flush: () => {
      [spGh, spYz].forEach((sh) => {
        const maxR = sh.getMaxRows();
        for (let r = 2; r <= maxR; r++) {
          for (const [col, amtCol] of [[7, 4], [8, 5]]) {
            const cell = sh._data.get(r)?.get(col);
            if (!cell || !cell.f) continue;
            const m = /^=SUM\([GH](\d+),[DE](\d+)\)$/i.exec(cell.f.replace(/\s+/g, ''));
            if (m) {
              const prev = Number(sh._data.get(Number(m[1]))?.get(col)?.v || 0) || 0;
              const amt = Number(sh._data.get(Number(m[2]))?.get(amtCol)?.v || 0) || 0;
              cell.v = Math.round((prev + amt + Number.EPSILON) * 100) / 100;
            }
          }
        }
      });
    },
  },
  ContentService: {
    MimeType: { JSON: 'application/json' },
    createTextOutput: (txt) => ({
      _txt: txt,
      setMimeType() {
        return JSON.parse(txt);
      },
    }),
  },
};

vm.createContext(sandbox);
vm.runInContext(codeSource, sandbox);

// 1. Test findLastFilledSpendingRow_ ignores pre-filled G:H down to 1004!
assert.equal(sandbox.findLastFilledSpendingRow_(spGh), 422, 'gh last filled row must be 422, not 1004');
assert.equal(sandbox.findLastFilledSpendingRow_(spYz), 543, 'yz last filled row must be 543, not 1000');

// 2. Test month typo parsing in Overall (serialize across vm realm boundary)
assert.deepEqual(
  JSON.parse(JSON.stringify(sandbox.parseOverallMonthCell_('Novemeber 2026', 'Asia/Singapore'))),
  {
    monthKey: '2026-11',
    label: 'November 2026',
    rawLabel: 'Novemeber 2026',
  }
);
assert.deepEqual(
  JSON.parse(JSON.stringify(sandbox.parseOverallMonthCell_('Januaray 2027', 'Asia/Singapore'))),
  {
    monthKey: '2027-01',
    label: 'January 2027',
    rawLabel: 'Januaray 2027',
  }
);
assert.deepEqual(
  JSON.parse(JSON.stringify(sandbox.parseOverallMonthCell_('Feburary 2027', 'Asia/Singapore'))),
  {
    monthKey: '2027-02',
    label: 'February 2027',
    rawLabel: 'Feburary 2027',
  }
);

// 3. Test normal same-cycle logSpending writes strictly to Row 423 A:E and keeps G423/H423 =SUM formulas intact
const logRes = sandbox.handleLogSpending_({
  person: 'gh',
  date: '2026-11-05',
  category: 'Food & Beverage',
  item: 'Kopitiam Chicken Rice',
  individual: 6.5,
  shared: null,
  startNewCycle: false,
});
assert.equal(logRes.ok, true);
assert.equal(logRes.writtenRow, 423);
assert.equal(logRes.writtenRange, "'Spendings (gh) (60%)'!A423:E423");
assert.equal(spGh.getRange(423, 1)._data?.get(423)?.get(1)?.nf ?? spGh._data.get(423).get(1).nf, 'dd/mm/yyyy');
assert.equal(spGh._data.get(423).get(2).v, 'Food & Beverage');
assert.equal(spGh._data.get(423).get(3).v, 'Kopitiam Chicken Rice');
assert.equal(spGh._data.get(423).get(4).v, 6.5);
assert.equal(spGh._data.get(423).get(5).v, '');
assert.equal(spGh._data.get(423).get(7).f, '=SUM(G422,D423)', 'Existing G423 formula must be preserved');
assert.equal(spGh._data.get(423).get(8).f, '=SUM(H422,E423)', 'Existing H423 formula must be preserved');

// 4. Test deleteLastEntry clears A423:E423 and rejects out-of-range rows
const delRes = sandbox.handleDeleteLastEntry_({ person: 'gh', row: 423 });
assert.equal(delRes.ok, true);
assert.equal(delRes.deletedRow, 423);
assert.equal(sandbox.findLastFilledSpendingRow_(spGh), 422);
assert.throws(() => sandbox.handleDeleteLastEntry_({ person: 'gh', row: 999 }), /outside the active log range/);

// 5. Test startNewCycle on Row 423 + Overall Novemeber 2026 sync
const cycleRes = sandbox.handleLogSpending_({
  person: 'gh',
  date: '2026-12-06',
  category: 'Transportation',
  item: 'Simply Go Topup',
  individual: 20,
  shared: null,
  startNewCycle: true,
  closeOverallMonth: '2026-11',
});
assert.equal(cycleRes.writtenRow, 423);
assert.equal(spGh._data.get(423).get(7).v, 20, 'Cycle reset row sets G423 to plain number 20');
assert.equal(spGh._data.get(423).get(7).f, '', 'Cycle reset row removes =SUM formula on G423');
assert.equal(spGh._data.get(424).get(7).f, '=SUM(G423,D424)', 'Row 424 retains running SUM');
assert.equal(ovGh._data.get(20).get(8).v, 11, 'Closed cycle G422=11 written to Overall (gh) H20');
assert.equal(ovGh._data.get(20).get(12).v, 0, 'Closed cycle H422=0 written to Overall (gh) L20');
assert.equal(ovGh._data.get(20).get(1).v, 'Novemeber 2026', 'Col A label in Overall must never be overwritten');

// 6. Test updateOverall Money In on yz
const ovRes = sandbox.handleUpdateOverall_({
  person: 'yz',
  monthKey: '2026-12',
  moneyIn: 1500,
});
assert.equal(ovRes.ok, true);
assert.equal(ovRes.updatedRow, 21);
assert.equal(ovYz._data.get(21).get(2).v, 1500);

// 7. Test backdated entry inserts chronologically BEFORE cycle-reset Row 422 & shifts cycle reset to Row 423!
// Rows currently: 420 (2026-10-25), 421 (2026-10-27), 422 (2026-10-29, cycle reset G=11), 423 (2026-12-06, cycle reset G=20)
const backdateRes = sandbox.handleLogSpending_({
  person: 'gh',
  date: '2026-10-28',
  category: 'Food & Beverage',
  item: 'Backdated Snack',
  individual: 4.5,
  shared: null,
  startNewCycle: false,
});
assert.equal(backdateRes.writtenRow, 422, '2026-10-28 must insert at Row 422 before 2026-10-29');
assert.equal(backdateRes.insertedMidSheet, true);
assert.equal(spGh._data.get(422).get(3).v, 'Backdated Snack');
assert.equal(spGh._data.get(422).get(7).f, '=SUM(G421,D422)', 'Inserted mid-cycle row uses =SUM');
assert.equal(spGh._data.get(423).get(3).v, 'Sample Lunch', 'Old Row 422 shifted to Row 423');
assert.equal(spGh._data.get(423).get(7).v, 11, 'Cycle reset plain number shifted from 422 to 423');
assert.equal(spGh._data.get(423).get(7).f, '', 'Row 423 preserves cycle-reset break');
assert.equal(spGh._data.get(424).get(3).v, 'Simply Go Topup', 'Old Row 423 shifted to Row 424');
assert.equal(spGh._data.get(424).get(7).v, 20, 'Cycle reset plain number shifted from 423 to 424');
assert.equal(spGh._data.get(425).get(7).f, '=SUM(G424,D425)', 'Next empty row 425 keeps =SUM chain');

// 8. Test mid-sheet undo/delete on Row 422 shifts Row 423/424 back up to 422/423 cleanly
const midDelRes = sandbox.handleDeleteLastEntry_({ person: 'gh', row: 422 });
assert.equal(midDelRes.ok, true);
assert.equal(sandbox.findLastFilledSpendingRow_(spGh), 423);
assert.equal(spGh._data.get(422).get(3).v, 'Sample Lunch', 'Sample Lunch shifted back to Row 422');
assert.equal(spGh._data.get(422).get(7).v, 11, 'Cycle reset restored at Row 422');
assert.equal(spGh._data.get(422).get(7).f, '');
assert.equal(spGh._data.get(423).get(3).v, 'Simply Go Topup', 'Simply Go Topup shifted back to Row 423');
assert.equal(spGh._data.get(423).get(7).v, 20, 'Cycle reset restored at Row 423');
assert.equal(spGh._data.get(424).get(7).f, '=SUM(G423,D424)', 'Cleared Row 424 has =SUM restored');

// 9. Test sortCycle fixes an out-of-order current cycle (like Rows 422..436 where 05/11..11/11 sat below 27/11)
// Seed an out-of-order cycle starting at Row 422 (Row 422 is cycle reset 2026-10-29)
const outOfOrderRows = [
  [new Date(2026, 9, 29), 'Food & Beverage', 'Sample Lunch', 11, ''],
  [new Date(2026, 10, 4), 'Food & Beverage', 'Company card', 50, ''],
  [new Date(2026, 10, 5), 'Entertainment & Leisure', 'Racket restring', 25, ''],
  [new Date(2026, 10, 10), 'Transportation', 'ezlink topup', 20, ''],
  [new Date(2026, 10, 20), 'Transportation', 'ezlink topup', 20, ''],
  [new Date(2026, 10, 24), 'Food & Beverage', 'Company card', 20, ''],
  [new Date(2026, 10, 25), 'Others', 'Driving test booking', 17.99, ''],
  [new Date(2026, 10, 25), 'Others', 'Driving test', 44.58, ''],
  [new Date(2026, 10, 27), 'Food & Beverage', 'Company card', 50, ''],
  [new Date(2026, 10, 5), 'Food & Beverage', 'Malaysia Boleh ban mian', 6.5, ''],
  [new Date(2026, 10, 6), 'Food & Beverage', 'Encik Tan', 5.8, ''],
  [new Date(2026, 10, 7), 'Food & Beverage', 'Yoshinoya', 14.5, ''],
  [new Date(2026, 10, 7), 'Food & Beverage', 'Tender fresh chicken', 6.9, ''],
  [new Date(2026, 10, 8), 'Food & Beverage', 'Tender fresh chicken', 6.9, ''],
  [new Date(2026, 10, 11), 'Food & Beverage', 'Gong yuan mala tang', 33.92, ''],
];
spGh.getRange(422, 1, outOfOrderRows.length, 5).setValues(outOfOrderRows);
spGh.getRange(422, 7).setValue(11);
spGh.getRange(422, 8).setValue(0);
for (let r = 423; r <= 436; r++) {
  spGh.getRange(r, 7).setFormula(`=SUM(G${r - 1},D${r})`);
  spGh.getRange(r, 8).setFormula(`=SUM(H${r - 1},E${r})`);
}

const sortRes = sandbox.handleSortCycle_({ person: 'gh' });
assert.equal(sortRes.ok, true);
assert.equal(sortRes.changed, true);
assert.equal(sortRes.startRow, 422);
assert.equal(sortRes.endRow, 436);

// Verify strict chronological order and stability on same-day ties
const expectedOrder = [
  'Sample Lunch',            // 29/10
  'Company card',            // 04/11
  'Racket restring',         // 05/11 (first)
  'Malaysia Boleh ban mian', // 05/11 (second)
  'Encik Tan',               // 06/11
  'Yoshinoya',               // 07/11 (first)
  'Tender fresh chicken',    // 07/11 (second)
  'Tender fresh chicken',    // 08/11
  'ezlink topup',            // 10/11
  'Gong yuan mala tang',     // 11/11
  'ezlink topup',            // 20/11
  'Company card',            // 24/11
  'Driving test booking',    // 25/11 (first)
  'Driving test',            // 25/11 (second)
  'Company card',            // 27/11
];
for (let i = 0; i < expectedOrder.length; i++) {
  const r = 422 + i;
  assert.equal(spGh._data.get(r).get(3).v, expectedOrder[i], `Row ${r} mismatch after sort`);
  if (i === 0) {
    assert.equal(spGh._data.get(r).get(7).v, 11, 'Row 422 keeps plain-number cycle reset');
    assert.equal(spGh._data.get(r).get(7).f, '');
  } else {
    assert.equal(spGh._data.get(r).get(7).f, `=SUM(G${r - 1},D${r})`, `Row ${r} keeps =SUM`);
  }
}

// 10. Test 27th auto-reset:
// First start a clean 2026-12 cycle on 2026-11-28 (Row 437 = $10)
const decStartRes = sandbox.handleLogSpending_({
  person: 'gh',
  date: '2026-11-28',
  category: 'Food & Beverage',
  item: 'Nov 28 Lunch',
  individual: 10,
  shared: null,
  startNewCycle: true,
});
assert.equal(decStartRes.writtenRow, 437);
assert.equal(sandbox.getPayCycleKey_('2026-11-28'), '2026-12');
assert.equal(sandbox.getPayCycleKey_('2026-12-26'), '2026-12');
assert.equal(sandbox.getPayCycleKey_('2026-12-27'), '2027-01');
assert.equal(sandbox.getPayCycleKey_('2027-01-26'), '2027-01');
assert.equal(sandbox.getPayCycleKey_('2027-01-27'), '2027-02');

// Logging on 2026-12-26 stays inside 2026-12 cycle (no reset!)
const dec26Res = sandbox.handleLogSpending_({
  person: 'gh',
  date: '2026-12-26',
  category: 'Food & Beverage',
  item: 'Dec 26 Dinner',
  individual: 15,
  shared: null,
  startNewCycle: false,
});
assert.equal(dec26Res.autoReset, false);
assert.equal(dec26Res.writtenRow, 438);
assert.equal(spGh._data.get(438).get(7).f, '=SUM(G437,D438)');

// 11. Logging on 2026-12-27 (even with startNewCycle: false!) auto-resets into 2027-01 and closes 2026-12 in Overall (gh) Row 21!
const dec27FirstRes = sandbox.handleLogSpending_({
  person: 'gh',
  date: '2026-12-27',
  category: 'Food & Beverage',
  item: 'Dec 27 Breakfast',
  individual: 8.5,
  shared: null,
  startNewCycle: false,
});
assert.equal(dec27FirstRes.autoReset, true, 'First entry on 27th must auto-reset');
assert.equal(dec27FirstRes.closedMonthKey, '2026-12');
assert.equal(dec27FirstRes.writtenRow, 439);
assert.equal(spGh._data.get(439).get(7).v, 8.5, 'Auto-reset row sets G439 to plain 8.5');
assert.equal(spGh._data.get(439).get(7).f, '', 'Auto-reset row clears =SUM on G439');
assert.equal(spGh._data.get(440).get(7).f, '=SUM(G439,D440)', 'Next row 440 resumes =SUM');
assert.equal(ovGh._data.get(21).get(8).v, 25, 'Overall (gh) Dec 2026 H21 receives closed 10+15=25');
assert.equal(ovGh._data.get(21).get(12).v, 0, 'Overall (gh) Dec 2026 L21 receives closed 0');

// 12. Logging a SECOND entry on the same 2026-12-27 must NOT reset again!
const dec27SecondRes = sandbox.handleLogSpending_({
  person: 'gh',
  date: '2026-12-27',
  category: 'Food & Beverage',
  item: 'Dec 27 Coffee',
  individual: 4.5,
  shared: null,
  startNewCycle: false,
});
assert.equal(dec27SecondRes.autoReset, false, 'Second entry on 27th must NOT reset again');
assert.equal(dec27SecondRes.writtenRow, 440);
assert.equal(spGh._data.get(440).get(7).f, '=SUM(G439,D440)');

// 13. Skip Jan 27 (log 2027-01-28 -> auto-resets to 2027-02), then backdate 2027-01-27 -> stays in 2027-02, sorts to front, keeps reset!
const jan28Res = sandbox.handleLogSpending_({
  person: 'gh',
  date: '2027-01-28',
  category: 'Food & Beverage',
  item: 'Jan 28 Lunch',
  individual: 12,
  shared: null,
  startNewCycle: false,
});
assert.equal(jan28Res.autoReset, true, '2027-01-28 auto-resets into 2027-02 when 27th had no entries');
assert.equal(jan28Res.writtenRow, 441);
assert.equal(spGh._data.get(441).get(7).v, 12);
assert.equal(spGh._data.get(441).get(7).f, '');

const jan27BackdatedRes = sandbox.handleLogSpending_({
  person: 'gh',
  date: '2027-01-27',
  category: 'Food & Beverage',
  item: 'Jan 27 Forgotten',
  individual: 6,
  shared: null,
  startNewCycle: false,
});
assert.equal(jan27BackdatedRes.autoReset, false, 'Backdated 27th stays in 2027-02 cycle');
assert.equal(jan27BackdatedRes.writtenRow, 441, '2027-01-27 sorts ahead of 2027-01-28 at Row 441');
assert.equal(spGh._data.get(441).get(3).v, 'Jan 27 Forgotten');
assert.equal(spGh._data.get(441).get(7).v, 6, 'Cycle reset moves cleanly to 2027-01-27 at Row 441');
assert.equal(spGh._data.get(441).get(7).f, '');
assert.equal(spGh._data.get(442).get(3).v, 'Jan 28 Lunch');
assert.equal(spGh._data.get(442).get(7).f, '=SUM(G441,D442)', '2027-01-28 at Row 442 uses =SUM');

// 14. Test 12/12/2026 then 11/12/2026 on yz places 11/12/2026 directly ABOVE 12/12/2026!
const yzDecCycleStart = sandbox.handleLogSpending_({
  person: 'yz',
  date: '2026-11-27',
  category: 'Food & Beverage',
  item: 'Nov 27 Reset',
  individual: 10,
  shared: null,
  startNewCycle: true,
});
assert.equal(yzDecCycleStart.writtenRow, 544);

const yzDec12Res = sandbox.handleLogSpending_({
  person: 'yz',
  date: '2026-12-12',
  category: 'Food & Beverage',
  item: 'Dinner @Northpoint City',
  individual: 12,
  shared: null,
  startNewCycle: false,
});
assert.equal(yzDec12Res.writtenRow, 545);

const yzDec11Res = sandbox.handleLogSpending_({
  person: 'yz',
  date: '2026-12-11',
  category: 'Food & Beverage',
  item: 'Lunch @Junction 8',
  individual: 8.5,
  shared: null,
  startNewCycle: false,
});
assert.equal(yzDec11Res.writtenRow, 545, '11/12/2026 must insert directly above 12/12/2026 at Row 545');
assert.equal(yzDec11Res.insertedMidSheet, true);
assert.equal(spYz._data.get(545).get(3).v, 'Lunch @Junction 8');
assert.equal(spYz._data.get(545).get(7).v, 18.5);
assert.equal(spYz._data.get(546).get(3).v, 'Dinner @Northpoint City');
assert.equal(spYz._data.get(546).get(7).v, 30.5);
assert.equal(spYz._data.get(546).get(7).f, '=SUM(G545,D546)');

// 15. Test direct Google Sheet onEdit(e) trigger:
// (a) Partial row (Date only, no Item/Amount) must NOT jump yet while user is still typing
spYz.getRange(547, 1, 1, 1).setValues([[new Date(2026, 11, 10, 12, 0, 0)]]);
sandbox.onEdit({ range: { getSheet: () => spYz, getRow: () => 547, getColumn: () => 1 } });
assert.equal(spYz._data.get(547).get(3).v, '', 'Incomplete row must remain at Row 547 until Item + Amount are entered');

// (b) Completing Category, Item, and Amount triggers onEdit auto-sort: 10/12/2026 moves to Row 545 above 11/12 and 12/12!
spYz.getRange(547, 2, 1, 3).setValues([['Food & Beverage', 'Manual Snack', 5.5]]);
sandbox.onEdit({ range: { getSheet: () => spYz, getRow: () => 547, getColumn: () => 4 } });
sandbox.SpreadsheetApp.flush();
assert.equal(spYz._data.get(545).get(3).v, 'Manual Snack', 'onEdit must sort 10/12/2026 above 11/12/2026');
assert.equal(spYz._data.get(546).get(3).v, 'Lunch @Junction 8');
assert.equal(spYz._data.get(547).get(3).v, 'Dinner @Northpoint City');
assert.equal(spYz._data.get(547).get(7).f, '=SUM(G546,D547)');
assert.equal(spYz._data.get(547).get(7).v, 36);

// (c) Editing Overall sheet must be ignored safely
assert.doesNotThrow(() => {
  sandbox.onEdit({ range: { getSheet: () => ovGh, getRow: () => 21, getColumn: () => 2 } });
});

// 16. Test Row-2 edge case on an empty Spendings sheet: deleting Row 2 clears G2:H2, and logging Row 2 writes cleanly
spYz._data.clear();
spYz._data.set(1, new Map([[1, { v: 'Date', f: '', nf: '' }]]));
const row2First = sandbox.handleLogSpending_({
  person: 'yz',
  date: '2026-12-14',
  category: 'Food & Beverage',
  item: 'First Row2 Entry',
  individual: 12.5,
  shared: null,
  startNewCycle: false,
});
assert.equal(row2First.writtenRow, 2);
assert.equal(spYz._data.get(2).get(7).v, 12.5);

sandbox.handleDeleteLastEntry_({ person: 'yz', row: 2 });
assert.equal(sandbox.findLastFilledSpendingRow_(spYz), 1);
assert.equal(spYz._data.get(2).get(7).v, '', 'G2 must be cleared after deleting only entry at Row 2');
assert.equal(spYz._data.get(2).get(8).v, '', 'H2 must be cleared after deleting only entry at Row 2');

const row2Second = sandbox.handleLogSpending_({
  person: 'yz',
  date: '2026-12-14',
  category: 'Food & Beverage',
  item: 'Fresh Row2 Entry',
  individual: 7.5,
  shared: null,
  startNewCycle: false,
});
assert.equal(row2Second.writtenRow, 2);
assert.equal(spYz._data.get(2).get(7).v, 7.5, 'G2 must update cleanly to 7.5 even if prior state existed');

console.log('ALL 16 SHEET BRIDGE LOGIC TESTS PASSED!');
