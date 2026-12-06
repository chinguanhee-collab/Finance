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
              cell.f = '';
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
    getScriptLock: () => ({ waitLock: () => {}, releaseLock: () => {} }),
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
    getActiveSpreadsheet: () => ({
      getName: () => 'Finance',
      getId: () => 'SAMPLE_SPREADSHEET_ID',
      getSpreadsheetTimeZone: () => 'Asia/Singapore',
      getSheetByName: (name) => sheetMap[name] || null,
    }),
    flush: () => {},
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

// 3. Test normal logSpending writes strictly to Row 423 A:E and keeps G423/H423 =SUM formulas intact
const logRes = sandbox.handleLogSpending_({
  person: 'gh',
  date: '2026-12-06',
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

// 4. Test deleteLastEntry clears A423:E423 and prevents deleting non-last rows
const delRes = sandbox.handleDeleteLastEntry_({ person: 'gh', row: 423 });
assert.equal(delRes.ok, true);
assert.equal(delRes.deletedRow, 423);
assert.equal(sandbox.findLastFilledSpendingRow_(spGh), 422);
assert.throws(() => sandbox.handleDeleteLastEntry_({ person: 'gh', row: 421 }), /Only the latest row/);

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

console.log('ALL 6 SHEET BRIDGE LOGIC TESTS PASSED!');
