const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const path = require('node:path');
const test = require('node:test');

test('TOC marks only the current page', () => {
  for (const [request, expected] of [['/', '/'], ['/software?filter=one', '/software'], ['/updates', '/updates'], ['/release', null]]) {
    const html = execFileSync('php', ['-r', '$_SERVER["REQUEST_URI"] = $argv[2]; require $argv[1];',
      path.join(__dirname, '..', '..', 'burger.php'), request], { encoding: 'utf8' });
    const selected = [...html.matchAll(/<a href="([^"]+)" aria-current="page"/g)].map(match => match[1]);
    assert.deepEqual(selected, expected === null ? [] : [expected], request);
  }
});

test('front page starts with its introduction rather than a Home heading', () => {
  const root = path.join(__dirname, '..', '..');
  const html = execFileSync('php', ['-r',
    '$_SERVER["DOCUMENT_ROOT"] = $argv[1]; $_SERVER["REQUEST_URI"] = "/"; $_SERVER["SCRIPT_NAME"] = "/index.php"; require $argv[1] . "/index.php";',
    root], { cwd: root, encoding: 'utf8' });

  assert.match(html, /Focus Studios is a music and visuals establishment/);
  assert.match(html, /<h1[^>]*>Focus Studios<\/h1>/);
  assert.doesNotMatch(html, /<h1[^>]*>\s*Home\s*<\/h1>/i);
});
