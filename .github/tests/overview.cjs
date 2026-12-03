const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const test = require('node:test');

const root = path.resolve(__dirname, '..', '..');
const records = JSON.parse(fs.readFileSync(path.join(root, 'data', 'studio.json'), 'utf8'));

function render(section, view) {
  const result = spawnSync('php', ['-r',
    '$_SERVER["DOCUMENT_ROOT"] = $argv[1]; $_GET["view"] = json_decode($argv[3], true); register_shutdown_function(function () { fwrite(STDERR, "STATUS:" . (http_response_code() ?: 200)); }); require $argv[1] . "/" . $argv[2] . ".php";',
    root, section, JSON.stringify(view)], { cwd: root, encoding: 'utf8' });
  assert.equal(result.status, 0, result.stderr);
  return { html: result.stdout, status: Number(result.stderr.match(/STATUS:(\d+)/)[1]) };
}

test('All three overview views contain the same records and server-render the selected mode', () => {
  const modes = ['grid', 'list', 'table'];
  const introSubjects = {
    software: /software we use at Focus Studios/i,
    hardware: /hardware we use at Focus Studios/i,
    artists: /artists and bands that have used Focus Studios/i
  };
  for (const section of ['software', 'hardware', 'artists']) {
    for (const [index, view] of modes.entries()) {
      const { html, status } = render(section, view);
      assert.equal(status, 200);
      assert.match(html, new RegExp(`data-overview="${section}" data-overview-view="${view}"`));
      assert.match(html, new RegExp(`name="view" value="${modes[(index + 1) % modes.length]}"`));
      assert.match(html, new RegExp(`icons.svg#view_${view}`));
      const intro = html.match(/<div class="studio-intro\b[^"]*">([^<]+)<\/div>/);
      assert.ok(intro, `${section} ${view} introduction`);
      assert.match(intro[1], introSubjects[section]);
      assert.ok(html.indexOf(intro[0]) < html.indexOf('data-overview-content'));
      const items = html.match(/<ul\b[^>]*data-overview-items([^>]*)>([\s\S]*?)<\/ul>/);
      const table = html.match(/<div\b[^>]*data-overview-table([^>]*)>([\s\S]*?)<\/table>/);
      assert.equal(items[1].includes('hidden'), view === 'table');
      assert.equal(table[1].includes('hidden'), view !== 'table');
      assert.equal((items[2].match(/<li\b/g) || []).length, records[section].length);
      assert.equal((table[2].match(/<tbody>([\s\S]*)<\/tbody>/)[1].match(/<tr\b/g) || []).length, records[section].length);
      for (const record of records[section]) {
        const name = record.name.replaceAll('&', '&amp;').replaceAll("'", '&#039;');
        assert.ok(items[2].includes(name), `${section} ${view} card: ${record.name}`);
        assert.ok(table[2].includes(name), `${section} ${view} table: ${record.name}`);
        if (record.id) {
          assert.equal((html.match(new RegExp(`id="${record.id}"`, 'g')) || []).length, 1);
          assert.ok((view === 'table' ? table[2] : items[2]).includes(`id="${record.id}"`));
        }
        if (record.url) {
          const url = record.url.replaceAll('&', '&amp;');
          assert.ok(items[2].includes(`href="${url}"`));
          assert.ok(table[2].includes(`href="${url}"`));
          const host = new URL(record.url).hostname.replace(/^www\./, '');
          assert.ok(table[2].includes(`>${host}</a>`), `${section} website text: ${host}`);
        }
      }
      assert.doesNotMatch(table[2], />www\./);
      assert.doesNotMatch(table[2], /<wbr\b/);
    }
  }
});

test('Invalid overview view values are explicit bad requests rather than silent defaults', () => {
  for (const view of ['', 'cards', ['table']]) {
    const result = render('software', view);
    assert.equal(result.status, 400);
    assert.match(result.html, /Invalid view\. Choose Grid, List or Table\./);
    assert.doesNotMatch(result.html, /data-overview/);
  }
});

test('Overview tables keep equipment icons in their own labelled column', () => {
  for (const section of ['software', 'hardware', 'artists']) {
    const { html } = render(section, 'table');
    assert.match(html, /<script src="\/sort_table\.js\?v=\d+" defer><\/script>/);
    const table = html.match(/<table class="overview-table sortable"[\s\S]*?<\/table>/)[0];
    assert.match(table, /<th\b[^>]*class="[^"]*\bsorttable_nosort\b[^"]*"[^>]*data-column-key="icon"[^>]*data-column-preserve-width="true"[^>]*><span class="sr-only">Icon<\/span><\/th>/);
    for (const header of table.match(/<th\b[^>]*data-column-key="(?!icon")[^"]*"[^>]*>/g)) {
      assert.match(header, /class="sorttable_alpha"/);
    }
    const rows = [...table.match(/<tbody>([\s\S]*?)<\/tbody>/)[1].matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/g)];
    for (const [index, row] of rows.entries()) {
      const cells = [...row[1].matchAll(/<td\b([^>]*)>([\s\S]*?)<\/td>/g)];
      assert.equal(cells.length, { software: 5, hardware: 4, artists: 3 }[section]);
      assert.match(cells[0][1], /class="overview-icon-column"/);
      const record = records[section][index];
      if (record.image) {
        assert.ok(cells[0][2].includes(`src="${record.image}?v=`));
        assert.match(cells[0][2], /<img class="overview-logo"[^>]*alt="">/);
      } else {
        assert.ok(cells[0][2].includes(`#${record.icon || 'band'}"`));
      }
      assert.doesNotMatch(cells[0][2], /<a\b/);
      assert.doesNotMatch(cells[1][2], /<svg\b/);
      if (section !== 'artists') {
        const use = records[section][index].use;
        assert.ok(typeof use === 'string' && use.trim(), `${section} use: ${records[section][index].name}`);
        assert.equal(cells[section === 'software' ? 3 : 2][2], use.replaceAll('&', '&amp;'));
      }
    }
    assert.equal(table.includes('data-column-key="use">Used for</th>'), section !== 'artists');
  }
});

test('Artist logos and generic icons appear in each overview view', () => {
  const artists = records.artists;
  for (const id of ['mc-peko', 'silentlab', 'the-skys-gone-out', 'bronson-comet-lighter', 'howlin-of-the-wolf', 'arctica-antarctica']) {
    assert.ok(artists.find(artist => artist.id === id)?.image, `Missing logo for ${id}`);
  }
  assert.equal(artists.find(artist => artist.id === 'the-skys-gone-out')?.url, 'https://tsgo.no');
  for (const artist of artists.filter(record => record.image)) {
    const image = fs.readFileSync(path.join(root, artist.image.slice(1)), 'utf8');
    assert.match(image, /<svg\b[^>]*viewBox=/, artist.name);
  }
  for (const view of ['grid', 'list', 'table']) {
    const { html } = render('artists', view);
    const items = [...html.matchAll(/<li\b[^>]*data-overview-entry="[^"]+"[^>]*>([\s\S]*?)<\/li>/g)];
    assert.equal(items.length, artists.length);
    for (const [index, artist] of artists.entries()) {
      if (artist.image) {
        assert.ok(items[index][1].includes(`src="${artist.image}?v=`), artist.name);
        assert.match(items[index][1], /<img class="overview-logo"[^>]*alt="">/);
      } else {
        assert.ok(items[index][1].includes('#band"'), artist.name);
      }
    }
  }
});

test('Updates does not opt in to overview views', () => {
  const { html } = render('updates', 'table');
  assert.match(html, /<h1>Updates<\/h1>/);
  assert.doesNotMatch(html, /data-overview|overview-view-control/);
});
