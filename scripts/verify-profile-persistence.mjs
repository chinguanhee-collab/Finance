import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import ts from 'typescript';

const apiTsPath = path.resolve('src/lib/api.ts');
const apiSource = fs.readFileSync(apiTsPath, 'utf8');
const transpiled = ts.transpileModule(apiSource, {
  compilerOptions: {
    module: ts.ModuleKind.CommonJS,
    target: ts.ScriptTarget.ES2022,
    esModuleInterop: true,
  },
});

function createEnv() {
  const store = new Map();
  const cookieJar = new Map();
  let currentPath = '/Finance/';
  let currentSearch = '';
  let currentHash = '';

  const localStorageMock = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k),
    clear: () => store.clear(),
  };

  const documentMock = {
    get cookie() {
      return Array.from(cookieJar.entries())
        .map(([k, v]) => `${k}=${v}`)
        .join('; ');
    },
    set cookie(raw) {
      const pair = String(raw).split(';')[0] || '';
      const eqIdx = pair.indexOf('=');
      if (eqIdx > 0) {
        cookieJar.set(pair.slice(0, eqIdx).trim(), pair.slice(eqIdx + 1).trim());
      }
    },
  };

  const windowMock = {
    location: {
      get pathname() {
        return currentPath;
      },
      set pathname(v) {
        currentPath = v;
      },
      get search() {
        return currentSearch;
      },
      set search(v) {
        currentSearch = v;
      },
      get hash() {
        return currentHash;
      },
      set hash(v) {
        currentHash = v;
      },
    },
    history: {
      replaceState(_state, _title, url) {
        const str = String(url);
        const hashIdx = str.indexOf('#');
        currentHash = hashIdx >= 0 ? str.slice(hashIdx) : '';
      },
    },
  };

  const moduleObj = { exports: {} };
  const stubDemo = new Proxy({}, { get: () => () => ({}) });
  const sandbox = {
    module: moduleObj,
    exports: moduleObj.exports,
    require: (id) => {
      if (id === './demoStore') return stubDemo;
      throw new Error(`Unexpected import: ${id}`);
    },
    localStorage: localStorageMock,
    document: documentMock,
    window: windowMock,
    URLSearchParams,
    URL,
    JSON,
    String,
    Boolean,
    console,
  };

  vm.createContext(sandbox);
  vm.runInContext(transpiled.outputText, sandbox);

  return {
    api: moduleObj.exports,
    store,
    cookieJar,
    windowMock,
  };
}

// 1. Default without any stored state is 'gh'
{
  const { api } = createEnv();
  assert.equal(api.loadLastPerson(), 'gh');
  assert.equal(api.loadConfig().defaultPerson, 'gh');
}

// 2. Switching to 'yz' persists to localStorage, cookie, config, and #yz hash
{
  const { api, store, cookieJar, windowMock } = createEnv();
  api.saveConfig({
    mode: 'live',
    scriptUrl: 'https://script.google.com/macros/s/test/exec',
    secret: '1234',
    defaultPerson: 'gh',
  });
  api.saveLastPerson('yz');

  assert.equal(store.get('finance_logger_last_person_v1'), 'yz');
  assert.equal(cookieJar.get('finance_logger_person'), 'yz');
  assert.equal(windowMock.location.hash, '#yz');

  // Simulate closing the app and reopening the bare URL (no hash, empty search)
  windowMock.location.hash = '';
  windowMock.location.search = '';
  assert.equal(api.loadLastPerson(), 'yz');
  assert.equal(api.loadConfig().defaultPerson, 'yz');
}

// 3. Even if localStorage is cleared, cookie recovers 'yz' on fresh bare URL launch
{
  const { api, store, windowMock } = createEnv();
  api.saveLastPerson('yz');
  store.clear();
  windowMock.location.hash = '';
  windowMock.location.search = '';
  assert.equal(api.loadLastPerson(), 'yz');
}

// 4. Hash '#yz' or query '?person=yz' recovers 'yz' even with empty storage & cookie
{
  const { api, cookieJar, windowMock } = createEnv();
  cookieJar.clear();
  windowMock.location.hash = '#yz';
  assert.equal(api.loadLastPerson(), 'yz');

  windowMock.location.hash = '';
  windowMock.location.search = '?person=yz';
  assert.equal(api.loadLastPerson(), 'yz');
}

// 5. Explicitly switching back to 'gh' overwrites 'yz' cleanly
{
  const { api, store, windowMock } = createEnv();
  api.saveLastPerson('yz');
  assert.equal(api.loadLastPerson(), 'yz');
  api.saveLastPerson('gh');
  windowMock.location.hash = '';
  assert.equal(store.get('finance_logger_last_person_v1'), 'gh');
  assert.equal(api.loadLastPerson(), 'gh');
  assert.equal(api.loadConfig().defaultPerson, 'gh');
}

console.log('ALL 5 PROFILE PERSISTENCE TESTS PASSED!');
