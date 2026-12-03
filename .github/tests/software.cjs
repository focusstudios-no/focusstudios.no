const assert = require('node:assert/strict');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const test = require('node:test');

test('section pages show their navigation icon and a view cycle button in the heading', () => {
  const root = path.resolve(__dirname, '..', '..');
  for (const [file, heading, icon] of [
    ['software.php', 'Software', 'display'],
    ['hardware.php', 'Hardware', 'player'],
    ['artists.php', 'Artists', 'band']
  ]) {
    const result = spawnSync('php', ['-r',
      '$_SERVER["DOCUMENT_ROOT"] = $argv[1]; require $argv[1] . "/" . $argv[2];',
      root, file], { cwd: root, encoding: 'utf8' });
    assert.equal(result.status, 0, result.stderr);
    const bar = result.stdout.match(/<div class="top-line">([\s\S]*?)<\/form>\s*<\/div>/);
    assert.ok(bar, file);
    assert.match(bar[1], new RegExp(`<use href="/icons\\.svg#${icon}">`), file);
    assert.match(bar[1], new RegExp(`<h1[^>]*>${heading}</h1>`), file);
    assert.match(bar[1], /<button\b[^>]*name="view" value="list"[^>]*data-overview-toggle/, file);
    assert.match(bar[1], /<use href="\/icons\.svg#view_grid">/, file);
    assert.equal((result.stdout.match(/<h1\b/g) || []).length, 1, file);
  }
});

test('Software renders underscore-separated icon names', () => {
  const root = path.resolve(__dirname, '..', '..');
  const result = spawnSync('php', [path.join(root, 'software.php')], {
    cwd: root,
    encoding: 'utf8'
  });
  assert.equal(result.status, 0, result.stderr);
  for (const id of ['ableton_live', 'premiere_pro', 'visual_studio_code']) {
    assert.match(result.stdout, new RegExp(`#${id}"`));
  }
  assert.doesNotMatch(result.stdout, /Studio information could not be loaded/);
});
