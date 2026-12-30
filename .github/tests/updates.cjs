const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const test = require('node:test');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..', '..');

function createResizableTable(containerWidth = 400, minimumWidth = 0, preservedFirstColumnWidth = 0, options = {}) {
  const handlers = {};
  const frames = [];
  let resize;
  let mutation;
  let observingStyles = false;
  let pendingStyleMutations = 0;
  let mutationQueued = false;
  const recordStyleMutation = () => {
    if (!observingStyles) return;
    pendingStyleMutations++;
    if (mutationQueued) return;
    mutationQueued = true;
    frames.push(() => {
      mutationQueued = false;
      if (!pendingStyleMutations) return;
      pendingStyleMutations = 0;
      mutation();
    });
  };
  const flushFrames = () => {
    let processed = 0;
    while (frames.length) {
      if (++processed > 100) throw new Error('Resizable table updates did not settle');
      frames.shift()();
    }
  };
  const classes = () => {
    const values = new Set();
    return {
      add: value => values.add(value),
      remove: (...names) => names.forEach(value => values.delete(value)),
      contains: value => values.has(value),
      toggle: (value, enabled) => enabled ? values.add(value) : values.delete(value)
    };
  };
  const cell = () => {
    const declarations = { removeProperty(name) { delete this[name]; } };
    const style = options.observeStyleMutations ? new Proxy(declarations, {
      set(target, property, value) {
        const changed = target[property] !== value;
        target[property] = value;
        if (changed && property === 'width') recordStyleMutation();
        return true;
      }
    }) : declarations;
    return {
      dataset: {}, classList: classes(), style,
      getBoundingClientRect() { const width = parseFloat(this.style.width) || Math.max(minimumWidth, containerWidth) / 2; return { width, right: width }; },
      closest() { return this; },
      setPointerCapture() {}
    };
  };
  const headers = [cell(), cell()];
  headers.forEach((header, index) => {
    header.cellIndex = index;
    if (options.headerLabels) {
      const label = options.headerLabels[index];
      header.textContent = label;
      header.querySelector = selector => selector === '.sorttable-button' ? { textContent: label } : null;
    }
    Object.defineProperties(header, {
      clientWidth: { get() { return Math.round(header.getBoundingClientRect().width); } },
      scrollWidth: { get() { return Math.max(header.clientWidth, options.headerContentWidths?.[index] || 0); } }
    });
  });
  if (preservedFirstColumnWidth) {
    headers[0].dataset.columnPreserveWidth = 'true';
    headers[0].style.width = `${preservedFirstColumnWidth}px`;
    headers[1].style.width = `${Math.max(minimumWidth, containerWidth) - preservedFirstColumnWidth}px`;
  }
  const data = [cell(), cell()];
  data.forEach((item, index) => {
    Object.defineProperties(item, {
      clientWidth: { get() { return Math.round(headers[index].getBoundingClientRect().width); } },
      scrollWidth: { get() { return Math.max(item.clientWidth, options.overviewContentWidths?.[index] || 0); } }
    });
  });
  const table = {
    clientLeft: 2,
    dataset: {}, classList: classes(),
    parentElement: { get clientWidth() { return containerWidth; } },
    style: { setProperty(name, value) { this[name] = value; }, removeProperty(name) { delete this[name]; } },
    tHead: { querySelector: () => headers[0], contains: header => headers.includes(header) },
    rows: [{ cells: headers }, { cells: data }],
    closest: selector => options.updates && selector === '.updates-scroll' ? {} : null,
    querySelectorAll: selector => selector === 'thead th' ? headers : [],
    addEventListener(name, callback) { handlers[name] = callback; },
    getBoundingClientRect() { return { left: 0, width: Math.max(minimumWidth, parseFloat(this.style.width) || containerWidth) }; }
  };
  if (options.overviewContentWidths) table.classList.add('overview-table');
  const window = { requestAnimationFrame: callback => frames.push(callback) };
  const context = {
    window,
    document: {
      querySelectorAll: () => [table],
      addEventListener(name, callback) {
        callback();
        containerWidth = 400;
      }
    },
    MutationObserver: class {
      constructor(callback) { mutation = callback; }
      observe() { observingStyles = true; }
      takeRecords() { pendingStyleMutations = 0; return []; }
    },
    ResizeObserver: class {
      constructor(callback) { resize = callback; }
      observe(element) { assert.equal(element, table.parentElement); }
    },
    getComputedStyle: (element) => ({ display: options.hiddenColumns?.includes(headers.indexOf(element)) ? 'none' : 'table-cell', minWidth: `${minimumWidth}px` }),
    setTimeout: callback => frames.push(callback)
  };
  const storageKey = 'site.table-column-widths.v1:/:table-0';
  const stored = new Map();
  if (options.savedWidths) stored.set(storageKey, JSON.stringify(options.savedWidths));
  if (options.lastResized) stored.set(storageKey + ':last-resized', options.lastResized);
  context.localStorage = {
    getItem: key => stored.get(key) ?? null,
    setItem: (key, value) => { stored.set(key, value); },
    removeItem: key => { stored.delete(key); }
  };
  vm.runInNewContext(fs.readFileSync(path.join(root, 'resize_table.js'), 'utf8'), context);
  flushFrames();
  const event = (clientX, options = {}) => ({
    target: headers[0], clientX, button: 0, pointerId: 1, pointerType: 'mouse',
    preventDefault() {}, ...options
  });
  return {
    headers, data, table, handlers, event,
    savedWidths() {
      return JSON.parse(context.localStorage.getItem(storageKey) || '{}');
    },
    lastResized() { return context.localStorage.getItem(storageKey + ':last-resized'); },
    reset() { window.TableControls.reset(); flushFrames(); },
    resize(width) {
      containerWidth = width;
      resize();
      flushFrames();
    },
    mutate() {
      mutation();
      flushFrames();
    }
  };
}

test('header-edge drags resize columns, mark the full column and do not sort', () => {
  const { headers, data, table, handlers, event } = createResizableTable();
  handlers.pointerdown(event(100));
  assert.equal(headers[0].classList.contains('column-resizing'), false);
  handlers.pointerdown(event(199));
  assert.equal(headers[0].classList.contains('column-resizing'), true);
  assert.equal(data[0].classList.contains('column-resizing'), true);
  assert.equal(data[1].classList.contains('column-resizing'), false);
  assert.equal(table.style['--column-resize-guide-left'], '198px');
  handlers.pointermove(event(259));
  assert.equal(headers[0].style.width, '260px');
  assert.equal(headers[1].style.width, '200px');
  assert.equal(table.style.width, '460px');
  assert.equal(table.style['--column-resize-guide-left'], '258px');
  handlers.pointerup(event(259));
  assert.equal(data[0].classList.contains('column-resizing'), false);
  assert.equal(table.style['--column-resize-guide-left'], undefined);
  let sorted = true;
  handlers.click(event(100, { detail: 1, stopImmediatePropagation() { sorted = false; } }));
  assert.equal(sorted, false);
  handlers.dblclick(event(259));
  assert.equal(headers[0].style.width, '200px');
});

test('initial column widths are measured after the sidebars have opened', () => {
  const { headers, table } = createResizableTable(800);
  assert.equal(table.style.width, '400px');
  assert.equal(headers[0].dataset.defaultColumnWidth, '200');
});

test('table and default column widths follow both growing and shrinking containers', () => {
  const state = createResizableTable();
  for (const width of [900, 600, 400]) {
    state.resize(width);
    assert.equal(Number.parseFloat(state.table.style.width), width);
    for (const header of state.headers) {
      assert.equal(Number(header.dataset.columnWidth), width / 2);
      assert.equal(Number(header.dataset.defaultColumnWidth), width / 2);
    }
  }
});

test('narrow layouts keep the CSS minimum without carrying excess width into wide layouts', () => {
  const state = createResizableTable(400, 700);
  for (const width of [300, 1200, 500, 1400]) {
    state.resize(width);
    assert.equal(Number.parseFloat(state.table.style.width), Math.max(700, width));
  }
});

test('icon columns retain their width when containers shrink and grow', () => {
  const state = createResizableTable(400, 0, 46);
  for (const width of [200, 800, 300, 400]) {
    state.resize(width);
    assert.equal(Number(state.headers[0].dataset.columnWidth), 46);
    assert.equal(Number(state.headers[0].dataset.defaultColumnWidth), 46);
    assert.ok(Math.abs(Number(state.headers[1].dataset.columnWidth) - (width - 46)) < 0.001);
    assert.ok(Math.abs(Number.parseFloat(state.table.style.width) - width) < 0.001);
  }
});

test('icon columns can be resized, saved, restored and reset', () => {
  const state = createResizableTable(400, 0, 46, {
    savedWidths: { 'column-0': 46, 'column-1': 354 }
  });
  state.handlers.pointermove(state.event(45));
  assert.equal(state.headers[0].classList.contains('column-resize-target'), true);
  state.handlers.pointerdown(state.event(45));
  assert.equal(state.data[0].classList.contains('column-resizing'), true);
  state.handlers.pointermove(state.event(85));
  state.handlers.pointerup(state.event(85));
  assert.equal(state.headers[0].style.width, '86px');
  assert.equal(state.savedWidths()['column-0'], 86);
  for (const width of [200, 800]) {
    state.resize(width);
    assert.equal(state.headers[0].style.width, '86px');
  }

  const restored = createResizableTable(400, 0, 46, { savedWidths: state.savedWidths() });
  assert.equal(restored.headers[0].style.width, '86px');
  restored.handlers.dblclick(restored.event(85));
  assert.equal(restored.headers[0].style.width, '46px');
  assert.equal(restored.savedWidths()['column-0'], undefined);
});

test('container resizing preserves the dragged column and expands only the other column', () => {
  const state = createResizableTable();
  state.handlers.pointerdown(state.event(199));
  state.handlers.pointermove(state.event(259));
  state.handlers.pointerup(state.event(259));
  state.resize(800);
  assert.equal(Number.parseFloat(state.table.style.width), 800);
  assert.equal(Number(state.headers[0].dataset.columnWidth), 260);
  assert.equal(Number(state.headers[1].dataset.columnWidth), 540);
  assert.equal(state.lastResized(), 'column-0');
  state.resize(400);
  assert.equal(Number.parseFloat(state.table.style.width), 460);
  assert.equal(state.headers[0].style.width, '260px');
  state.reset();
  assert.equal(Number.parseFloat(state.table.style.width), 400);
  assert.equal(state.headers[0].style.width, '200px');
  assert.deepEqual(state.savedWidths(), {});
  assert.equal(state.lastResized(), null);
});

test('shrinking a column fills only the remaining deficit and keeps the selected width after reload', () => {
  for (const options of [{}, { updates: true }]) {
    const state = createResizableTable(400, 0, 0, options);
    state.handlers.pointerdown(state.event(199));
    state.handlers.pointermove(state.event(79));
    assert.equal(state.headers[0].style.width, '80px');
    assert.equal(state.headers[1].style.width, '320px');
    assert.equal(state.table.style.width, '400px');
    state.handlers.pointermove(state.event(239));
    assert.equal(state.headers[0].style.width, '240px');
    assert.equal(state.headers[1].style.width, '200px');
    assert.equal(state.table.style.width, '440px');
    state.handlers.pointermove(state.event(79));
    state.handlers.pointerup(state.event(79));
    assert.equal(state.headers[0].style.width, '80px');
    assert.equal(state.lastResized(), 'column-0');
    assert.deepEqual(state.savedWidths(), { 'column-0': 80, 'column-1': 320 });
    const restored = createResizableTable(400, 0, 0, {
      ...options, savedWidths: state.savedWidths(), lastResized: state.lastResized()
    });
    restored.resize(800);
    assert.equal(restored.headers[0].style.width, '80px');
    assert.equal(restored.headers[1].style.width, '720px');
    assert.equal(restored.table.style.width, '800px');
    restored.mutate();
    restored.handlers.tableviewchange();
    assert.equal(restored.headers[0].style.width, '80px');
    restored.handlers.dblclick(restored.event(79));
    assert.equal(restored.lastResized(), null);
    assert.equal(restored.savedWidths()['column-0'], undefined);
  }
});

test('manual narrowing still honors an authored minimum wider than the viewport', () => {
  const state = createResizableTable(400, 700);
  state.handlers.pointerdown(state.event(349));
  state.handlers.pointermove(state.event(49));
  state.handlers.pointerup(state.event(49));
  assert.equal(state.headers[0].style.width, '50px');
  assert.equal(state.headers[1].style.width, '650px');
  assert.equal(state.table.style.width, '700px');
});

test('a sole visible column remains full width when dragged smaller', () => {
  const state = createResizableTable(400, 0, 0, { hiddenColumns: [1] });
  state.handlers.pointerdown(state.event(state.headers[0].getBoundingClientRect().right - 1));
  state.handlers.pointermove(state.event(49));
  state.handlers.pointerup(state.event(49));
  assert.equal(state.headers[0].style.width, '400px');
  assert.equal(state.table.style.width, '400px');
  state.resize(800);
  assert.equal(state.headers[0].style.width, '800px');
});

test('overview columns fit single-line content across container sizes', () => {
  const state = createResizableTable(400, 0, 46, { overviewContentWidths: [0, 600] });
  assert.equal(state.headers[1].style.width, '600px');
  assert.equal(state.table.style.width, '646px');
  state.resize(200);
  assert.equal(state.headers[1].style.width, '600px');
  assert.equal(state.table.style.width, '646px');
  state.resize(800);
  assert.equal(state.table.style.width, '800px');
});

test('overview content fitting respects saved and manually resized columns', () => {
  const saved = createResizableTable(400, 0, 46, {
    overviewContentWidths: [0, 600],
    savedWidths: { 'column-1': 160 }
  });
  assert.equal(saved.headers[1].style.width, '160px');

  const state = createResizableTable(400, 0, 46, { overviewContentWidths: [0, 600] });
  state.handlers.pointerdown(state.event(599, { target: state.headers[1] }));
  state.handlers.pointermove(state.event(199, { target: state.headers[1] }));
  state.handlers.pointerup(state.event(199, { target: state.headers[1] }));
  assert.equal(state.headers[1].style.width, '200px');
  state.handlers.dblclick(state.event(199, { target: state.headers[1] }));
  assert.equal(state.headers[1].style.width, '600px');
});

test('regular Reset re-enables overview content fitting after a custom width', () => {
  const state = createResizableTable(400, 0, 0, { overviewContentWidths: [200, 600] });
  state.handlers.pointerdown(state.event(599, { target: state.headers[1] }));
  state.handlers.pointermove(state.event(199, { target: state.headers[1] }));
  state.handlers.pointerup(state.event(199, { target: state.headers[1] }));
  assert.equal(state.headers[1].style.width, '200px');
  state.mutate();
  assert.equal(state.headers[1].style.width, '200px');
  state.reset();
  assert.equal(state.headers[1].style.width, '600px');
  assert.equal(state.lastResized(), null);
  assert.deepEqual(state.savedWidths(), {});
});

test('Updates headings fit sort indicators without overriding saved widths', () => {
  const contentWidths = [0, 0];
  const state = createResizableTable(400, 0, 0, { updates: true, headerContentWidths: contentWidths });
  contentWidths[1] = 250;
  state.mutate();
  assert.equal(state.headers[1].style.width, '250px');
  assert.equal(state.table.style.width, '450px');

  const saved = createResizableTable(400, 0, 0, {
    updates: true,
    headerContentWidths: [0, 250],
    savedWidths: { 'column-1': 120 }
  });
  assert.equal(saved.headers[1].style.width, '120px');
});

test('sorting indicators do not change saved column-width keys', () => {
  const state = createResizableTable(400, 0, 0, {
    updates: true,
    headerLabels: ['Title', 'Date'],
    savedWidths: { Title: 200, Date: 200 }
  });
  state.headers[0].textContent = 'Title \u25be';
  state.handlers.pointerdown(state.event(199));
  state.handlers.pointermove(state.event(239));
  state.handlers.pointerup(state.event(239));
  assert.deepEqual(Object.keys(state.savedWidths()).sort(), ['Date', 'Title']);
  assert.equal(state.savedWidths().Title, 240);
});

test('saved Updates widths settle after heading changes in wider containers', () => {
  const state = createResizableTable(400, 0, 0, {
    updates: true,
    headerLabels: ['Title', 'Date'],
    savedWidths: { Title: 100, Date: 100 },
    lastResized: 'Title',
    observeStyleMutations: true
  });
  state.mutate();
  assert.equal(state.headers[0].style.width, '100px');
  assert.equal(state.headers[1].style.width, '300px');
});

test('touch resize respects minimum widths and cancellation removes the guide', () => {
  const { headers, data, table, handlers, event } = createResizableTable();
  handlers.pointerdown(event(180, { pointerType: 'touch' }));
  assert.equal(data[0].classList.contains('column-resizing'), true);
  handlers.pointermove(event(-100, { pointerType: 'touch' }));
  assert.equal(headers[0].style.width, '24px');
  handlers.pointercancel();
  assert.equal(data[0].classList.contains('column-resizing'), false);
  assert.equal(table.style['--column-resize-guide-left'], undefined);
});

function createSortableTables(definitions) {
  class Element {
    constructor(text = '') {
      this.nodeType = 1;
      this.className = '';
      this.childNodes = [];
      this.attributes = {};
      this.handlers = {};
      if (text) this.textContent = text;
    }
    get firstChild() { return this.childNodes[0] || null; }
    get textContent() { return this.childNodes.map(child => child.textContent).join(''); }
    set textContent(text) {
      this.childNodes = [];
      if (text) this.appendChild({ nodeType: 3, textContent: text });
    }
    appendChild(child) {
      if (child.parentNode) child.parentNode.removeChild(child);
      this.childNodes.push(child);
      child.parentNode = this;
      return child;
    }
    removeChild(child) {
      const index = this.childNodes.indexOf(child);
      assert.notEqual(index, -1);
      this.childNodes.splice(index, 1);
      child.parentNode = null;
      return child;
    }
    getElementsByTagName() { return []; }
    getAttribute(name) { return this.attributes[name] ?? null; }
    setAttribute(name, value) { this.attributes[name] = String(value); }
    removeAttribute(name) { delete this.attributes[name]; }
    querySelector(selector) {
      return this.childNodes.find(child => child.nodeType === 1
        && child.className.split(/\s+/).includes(selector.slice(1))) || null;
    }
    addEventListener(name, handler) { this.handlers[name] = handler; }
    click() { this.handlers.click.call(this, { target: this, detail: 1 }); }
  }

  const tables = definitions.map(({ columns, rows }) => {
    const headers = columns.map(({ label, type }) => {
      const header = new Element(label);
      header.className = `sorttable_${type}`;
      return header;
    });
    const headRow = { className: '', cells: headers };
    headers.forEach(header => { header.parentNode = headRow; });
    const body = {
      rows: rows.map(values => ({
        className: '',
        cells: values.map(value => {
          const cell = new Element(typeof value === 'string' ? value : value.text);
          if (typeof value !== 'string') cell.setAttribute('sorttable_customkey', value.key);
          return cell;
        })
      })),
      appendChild(row) {
        this.rows.splice(this.rows.indexOf(row), 1);
        this.rows.push(row);
      }
    };
    const table = {
      className: 'sortable',
      tHead: { rows: [headRow] },
      tFoot: null,
      tBodies: [body],
      get rows() { return [headRow, ...body.rows]; },
      getElementsByTagName: name => name === 'thead' ? [table.tHead] : [],
      appendChild(foot) { this.tFoot = foot; }
    };
    return { table, headers, body };
  });
  const document = {
    handlers: {},
    addEventListener(name, handler) { this.handlers[name] = handler; },
    getElementsByTagName: name => name === 'table' ? tables.map(({ table }) => table) : [],
    createElement: () => new Element()
  };
  const existingLoad = () => {};
  const window = {
    onload: existingLoad,
    handlers: {},
    addEventListener(name, handler) { this.handlers[name] = handler; }
  };
  vm.runInNewContext(fs.readFileSync(path.join(root, 'sort_table.js'), 'utf8'), {
    document, window, navigator: { userAgent: 'test' }, Intl, clearInterval
  });
  document.handlers.DOMContentLoaded();
  return { tables, window, existingLoad };
}

test('sortable headings order text naturally, reverse, and keep table indicators independent', () => {
  const definitions = [{
    columns: [
      { label: 'Icon', type: 'nosort' },
      { label: 'Equipment', type: 'alpha' },
      { label: 'Website', type: 'alpha' }
    ],
    rows: [
      ['', 'Item 10', 'ten.example'],
      ['', 'apple', 'zeta.example'],
      ['', 'Item 2', 'two.example']
    ]
  }, {
    columns: [{ label: 'Title', type: 'alpha' }],
    rows: [['Beta'], ['Alpha']]
  }];
  const { tables, window, existingLoad } = createSortableTables(definitions);
  const [overview, other] = tables;
  const names = () => overview.body.rows.map(row => row.cells[1].textContent);
  assert.equal(window.onload, existingLoad);
  assert.equal(typeof window.handlers.load, 'function');
  assert.equal(overview.headers[0].handlers.click, undefined);
  assert.equal(overview.headers[0].querySelector('.sorttable-button'), null);
  assert.equal(overview.headers[1].querySelector('.sorttable-button').getAttribute('aria-label'), 'Sort by Equipment');

  overview.headers[1].click();
  assert.deepEqual(names(), ['apple', 'Item 2', 'Item 10']);
  assert.equal(overview.headers[1].getAttribute('aria-sort'), 'ascending');
  assert.equal(overview.headers[1].querySelector('.sorttable-button').getAttribute('aria-label'), 'Sort by Equipment, currently ascending');
  other.headers[0].click();
  overview.headers[1].click();
  assert.deepEqual(names(), ['Item 10', 'Item 2', 'apple']);
  assert.equal(overview.headers[1].getAttribute('aria-sort'), 'descending');
  assert.equal(other.headers[0].getAttribute('aria-sort'), 'ascending');
  assert.ok(other.headers[0].querySelector('.sorttable-indicator'));

  overview.headers[2].click();
  assert.deepEqual(overview.body.rows.map(row => [row.cells[1].textContent, row.cells[2].textContent]), [
    ['Item 10', 'ten.example'], ['Item 2', 'two.example'], ['apple', 'zeta.example']
  ]);
  assert.equal(overview.headers[1].getAttribute('aria-sort'), null);
  assert.equal(overview.headers[2].getAttribute('aria-sort'), 'ascending');
});

test('sortable Updates dates use chronological keys and numbers sort numerically', () => {
  const date = (text, iso) => ({ text, key: Date.parse(iso) / 1000 });
  const { tables: [updates] } = createSortableTables([{
    columns: [
      { label: 'Title', type: 'alpha' },
      { label: 'Date', type: 'numeric' },
      { label: 'Number', type: 'numeric' }
    ],
    rows: [
      ['Newest', date('01-01-2026 00:01', '2026-01-01T00:01:00Z'), '12'],
      ['Previous', date('31-12-2025 23:59', '2025-12-31T23:59:00Z'), '2'],
      ['Earliest', date('01-02-2025 23:59', '2025-02-01T23:59:00Z'), '10']
    ]
  }]);
  const names = () => updates.body.rows.map(row => row.cells[0].textContent);
  updates.headers[1].click();
  assert.deepEqual(names(), ['Earliest', 'Previous', 'Newest']);
  updates.headers[1].click();
  assert.deepEqual(names(), ['Newest', 'Previous', 'Earliest']);
  updates.headers[2].click();
  assert.deepEqual(names(), ['Previous', 'Earliest', 'Newest']);
});

test('Updates paginates Git history and reports invalid input or feeds', t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'site-updates-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  fs.mkdirSync(path.join(dir, 'data'));
  for (const file of ['updates_view.php', 'updates.css']) {
    fs.copyFileSync(path.join(root, file), path.join(dir, file));
  }
  for (const file of ['head.php', 'toc.php', 'footer.php']) {
    fs.writeFileSync(path.join(dir, file), '');
  }
  const runs = Array.from({ length: 28 }, (_, index) => ({
    head_sha: index.toString(16).padStart(40, '0'),
    created_at: '2026-01-01T00:00:00Z',
    display_title: `Update ${index} <test>`
  }));
  const feed = path.join(dir, 'data', 'updates.json');
  fs.writeFileSync(feed, JSON.stringify({ workflow_runs: runs }));
  const render = query => {
    const script = `$_GET = json_decode(getenv('TEST_QUERY'), true); $repository = 'https://github.com/example/site'; require ${JSON.stringify(path.join(dir, 'updates_view.php'))}; fwrite(STDERR, "\\nSTATUS:" . (http_response_code() ?: 200));`;
    const result = spawnSync('php', ['-r', script], {
      encoding: 'utf8',
      env: { ...process.env, TEST_QUERY: JSON.stringify(query) }
    });
    assert.equal(result.status, 0, result.stderr);
    return { body: result.stdout, status: Number(result.stderr.match(/STATUS:(\d+)/)?.[1]) };
  };
  const first = render({});
  assert.equal(first.status, 200);
  assert.match(first.body, /<svg class="icons" aria-hidden="true"><use href="\/icons\.svg#github"><\/use><\/svg>\s*<h1>Updates<\/h1>\s*<svg class="icons" aria-hidden="true"><use href="\/icons\.svg#github"><\/use><\/svg>/);
  assert.match(first.body, /Page 1 of 2/);
  assert.match(first.body, /Update 0 &lt;test&gt;/);
  assert.match(first.body, /<time datetime="2026-01-01T00:00:00Z">01-01-2026 00:00<\/time>/);
  assert.match(first.body, /<table class="sortable">\s*<thead><tr><th scope="col" class="sorttable_alpha">Title<\/th><th scope="col" class="sorttable_numeric">Date<\/th><th scope="col" class="sorttable_numeric">Number<\/th><th scope="col" class="sorttable_alpha">Commit<\/th><\/tr><\/thead>\s*<tbody>/);
  assert.ok(first.body.includes(`<td sorttable_customkey="${Date.parse(runs[0].created_at) / 1000}"><time`));
  assert.doesNotMatch(first.body, /data-label=/);
  const styles = fs.readFileSync(path.join(root, 'updates.css'), 'utf8');
  assert.doesNotMatch(styles, /container-type|@container|data-label|display:\s*grid/);
  assert.match(first.body, new RegExp(`https://github.com/example/site/commit/${runs[0].head_sha}`));
  assert.doesNotMatch(first.body, /Update 25 &lt;test&gt;/);
  const second = render({ page: '2' });
  assert.match(second.body, /Update 25 &lt;test&gt;/);
  assert.equal(render({ page: ['1'] }).status, 400);
  fs.writeFileSync(feed, '{"workflow_runs":[{}]}');
  const invalid = render({});
  assert.equal(invalid.status, 503);
  assert.match(invalid.body, /Updates unavailable/);
});
