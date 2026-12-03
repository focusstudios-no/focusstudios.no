const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const test = require('node:test');

const root = path.resolve(__dirname, '..', '..');

test('Hardware links each equipment item and its sprite icon to an external page', () => {
  const records = JSON.parse(fs.readFileSync(path.join(root, 'data', 'studio.json'), 'utf8')).hardware;
  const sprite = fs.readFileSync(path.join(root, 'icons.svg'), 'utf8');
  const result = spawnSync('php', [path.join(root, 'hardware.php')], { cwd: root, encoding: 'utf8' });
  assert.equal(result.status, 0, result.stderr);
  assert.doesNotMatch(result.stdout, /Studio information could not be loaded/);

  const list = result.stdout.match(/<ul\b[^>]*class="equipment-list hardware-list overview-items"[^>]*>([\s\S]*?)<\/ul>/);
  assert.ok(list);
  const items = [...list[1].matchAll(/<li>([\s\S]*?)<\/li>/g)].map(match => match[1]);
  assert.equal(items.length, records.length);

  records.forEach((record, index) => {
    assert.match(record.url, /^https:\/\//);
    assert.ok(items[index].includes(`<a href="${record.url.replaceAll('&', '&amp;')}">`));
    assert.ok(items[index].includes(record.name.replaceAll('&', '&amp;')));
    assert.match(items[index], /<svg class="icons" aria-hidden="true">/);
    assert.ok(items[index].includes(`#${record.icon}"`));
    assert.ok(sprite.includes(`<symbol id="${record.icon}"`), `Missing icon ${record.icon}`);
    assert.doesNotMatch(items[index], /<img\b/);
  });
});
