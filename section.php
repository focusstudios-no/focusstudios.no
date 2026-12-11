<?php
if (!isset($section, $heading) || !in_array($section, ['software', 'hardware', 'artists'], true)) {
  http_response_code(404);
  echo 'Page not found.';
  exit;
}
$pageTitle = 'Focus Studios - ' . $heading;
$canonicalUrl = 'https://focusstudios.no/' . $section;
$sectionIcon = ['software' => 'display', 'hardware' => 'player', 'artists' => 'band'][$section];
$sectionIntro = [
  'software' => 'The software we use at Focus Studios includes tools for music production, audio editing, mastering, graphic design and video editing. Explore the applications below to learn more about each one.',
  'hardware' => 'The hardware we use at Focus Studios includes equipment for recording, music production and listening. Explore some of the instruments and equipment in the studio below.',
  'artists' => 'These are some of the artists and bands that have used Focus Studios for recording, record sleeves or mastering. Where available, you can visit their websites for more information.'
][$section];
$viewNames = ['grid' => 'Grid', 'list' => 'List', 'table' => 'Table'];
$view = $_GET['view'] ?? 'grid';
if (!is_string($view) || !isset($viewNames[$view])) {
  error_log('Studio view: Invalid view parameter.');
  http_response_code(400);
  exit('Invalid view. Choose Grid, List or Table.');
}
$viewOrder = array_keys($viewNames);
$nextView = $viewOrder[(array_search($view, $viewOrder, true) + 1) % count($viewOrder)];
$escape = static fn($value) => htmlspecialchars((string) $value, ENT_QUOTES, 'UTF-8');
try {
  $records = file_get_contents(__DIR__ . '/data/studio.json');
  if ($records === false) {
    throw new RuntimeException('Unable to read studio records.');
  }
  $studio = json_decode($records, true, 512, JSON_THROW_ON_ERROR);
  if (!isset($studio[$section]) || !is_array($studio[$section])) {
    throw new RuntimeException('Invalid studio section.');
  }
  foreach ($studio[$section] as $item) {
    if ($section === 'software') {
      if (!is_array($item) || !isset($item['vendor'], $item['name'], $item['icon'], $item['url'])
        || !is_string($item['vendor']) || trim($item['vendor']) === ''
        || !is_string($item['name']) || trim($item['name']) === ''
        || !is_string($item['use'] ?? null) || trim($item['use']) === ''
        || !is_string($item['icon']) || !preg_match('/^[a-z0-9_]+$/', $item['icon'])
        || !is_string($item['url']) || !filter_var($item['url'], FILTER_VALIDATE_URL)
        || !preg_match('~^https://~', $item['url'])) {
        throw new RuntimeException('Invalid software record.');
      }
    } elseif ($section === 'hardware') {
      if (!is_array($item) || !isset($item['name'], $item['icon'], $item['url'])
        || !is_string($item['name']) || trim($item['name']) === ''
        || !is_string($item['use'] ?? null) || trim($item['use']) === ''
        || !is_string($item['icon']) || !preg_match('/^[a-z0-9_]+$/', $item['icon'])
        || !is_string($item['url']) || !filter_var($item['url'], FILTER_VALIDATE_URL)
        || !preg_match('~^https://~', $item['url'])) {
        throw new RuntimeException('Invalid equipment record.');
      }
    } elseif (!is_array($item) || !isset($item['id'], $item['name'])
      || !is_string($item['id']) || !preg_match('/^[a-z0-9-]+$/', $item['id'])
      || !is_string($item['name']) || trim($item['name']) === ''
      || (isset($item['image']) && (!is_string($item['image'])
        || !preg_match('~^/img/[a-z0-9_]+\.svg$~', $item['image'])
        || !is_file(__DIR__ . $item['image'])))
      || (isset($item['url']) && (!is_string($item['url'])
        || !filter_var($item['url'], FILTER_VALIDATE_URL)
        || !preg_match('~^https?://~', $item['url'])))) {
      throw new RuntimeException('Invalid artist record.');
    }
  }
} catch (RuntimeException | JsonException $error) {
  error_log('Studio records: ' . $error->getMessage());
  http_response_code(500);
  $studio = null;
}
?>
<!DOCTYPE html>
<html lang="en">
<head><?php require __DIR__ . '/head.php'; ?></head>
<body>
  <?php require __DIR__ . '/toc.php'; ?>
  <main id="<?php echo $section; ?>" data-overview="<?php echo $section; ?>" data-overview-view="<?php echo $view; ?>">
    <div class="top-line">
      <svg class="icons" aria-hidden="true"><use href="/icons.svg#<?php echo $sectionIcon; ?>"></use></svg>
      <h1 id="<?php echo $section; ?>-heading"><?php echo $heading; ?></h1>
      <form method="get" class="overview-view-control" data-overview-form>
        <button class="settings-toggle" type="submit" name="view" value="<?php echo $nextView; ?>" data-overview-toggle
          aria-controls="<?php echo $section; ?>-items <?php echo $section; ?>-table"
          aria-label="<?php echo $viewNames[$view]; ?> view. Switch to <?php echo $viewNames[$nextView]; ?> view."
          title="<?php echo $viewNames[$view]; ?> view. Switch to <?php echo $viewNames[$nextView]; ?> view."<?php if ($studio === null): ?> disabled<?php endif; ?>>
          <svg class="icons" aria-hidden="true"><use href="/icons.svg#view_<?php echo $view; ?>"></use></svg>
        </button>
      </form>
    </div>
    <div class="studio-intro standard colored justifyText centerOnMediumScreen content-frame">
      <?php echo $escape($sectionIntro); ?>
    </div>
    <div class="studio-section standard colored"<?php if ($studio !== null): ?> data-overview-content<?php endif; ?>>
    <?php if ($studio === null): ?>
      <p role="alert">Studio information could not be loaded. Please try again later.</p>
    <?php else: ?>
      <ul id="<?php echo $section; ?>-items" class="equipment-list <?php echo $section; ?>-list overview-items" data-overview-items<?php if ($view === 'table'): ?> hidden<?php endif; ?>>
        <?php foreach ($studio[$section] as $item): ?>
          <?php
          $label = $section === 'software' ? $item['vendor'] . ' ' . $item['name'] : $item['name'];
          $icon = $item['icon'] ?? 'band';
          ?>
          <li<?php if (isset($item['id'])): ?> data-overview-entry="<?php echo $escape($item['id']); ?>"<?php if ($view !== 'table'): ?> id="<?php echo $escape($item['id']); ?>"<?php endif; ?><?php endif; ?>>
            <?php if (isset($item['url'])): ?><a href="<?php echo $escape($item['url']); ?>"><?php else: ?><div class="overview-item-content"><?php endif; ?>
              <?php if ($section === 'artists' && isset($item['image'])): ?>
              <img class="overview-logo" src="<?php echo $escape($item['image']); ?>?v=<?php echo filemtime(__DIR__ . $item['image']); ?>" alt="">
              <?php else: ?>
              <svg class="icons" aria-hidden="true"><use href="/icons.svg?v=<?php echo filemtime(__DIR__ . '/icons.svg'); ?>#<?php echo $escape($icon); ?>"></use></svg>
              <?php endif; ?>
              <?php if ($section === 'artists'): ?>
                <h2 class="overview-item-label"><?php echo $escape($label); ?></h2>
              <?php else: ?>
                <span class="overview-item-label"><?php echo $escape($label); ?></span>
              <?php endif; ?>
            <?php if (isset($item['url'])): ?></a><?php else: ?></div><?php endif; ?>
          </li>
        <?php endforeach; ?>
      </ul>
      <div id="<?php echo $section; ?>-table" class="table-scroll" data-overview-table<?php if ($view !== 'table'): ?> hidden<?php endif; ?>>
        <table class="overview-table sortable" aria-labelledby="<?php echo $section; ?>-heading" data-column-widths-key="<?php echo $section; ?>-overview-v3">
          <thead>
            <tr>
              <th scope="col" class="overview-icon-column sorttable_nosort" data-column-key="icon" data-column-preserve-width="true"><span class="sr-only">Icon</span></th>
              <th scope="col" class="sorttable_alpha" data-column-key="name"><?php echo ['software' => 'Software', 'hardware' => 'Equipment', 'artists' => 'Artist'][$section]; ?></th>
              <?php if ($section === 'software'): ?><th scope="col" class="sorttable_alpha" data-column-key="vendor">Vendor</th><?php endif; ?>
              <?php if ($section !== 'artists'): ?><th scope="col" class="sorttable_alpha" data-column-key="use">Used for</th><?php endif; ?>
              <th scope="col" class="sorttable_alpha" data-column-key="website">Website</th>
            </tr>
          </thead>
          <tbody>
        <?php foreach ($studio[$section] as $item): ?>
            <tr<?php if (isset($item['id'])): ?> data-overview-entry="<?php echo $escape($item['id']); ?>"<?php if ($view === 'table'): ?> id="<?php echo $escape($item['id']); ?>"<?php endif; ?><?php endif; ?>>
              <td class="overview-icon-column">
                <?php if ($section === 'artists' && isset($item['image'])): ?>
                <img class="overview-logo" src="<?php echo $escape($item['image']); ?>?v=<?php echo filemtime(__DIR__ . $item['image']); ?>" alt="">
                <?php else: ?>
                <svg class="icons" aria-hidden="true"><use href="/icons.svg?v=<?php echo filemtime(__DIR__ . '/icons.svg'); ?>#<?php echo $escape($item['icon'] ?? 'band'); ?>"></use></svg>
                <?php endif; ?>
              </td>
              <td>
                <?php if (isset($item['url'])): ?><a href="<?php echo $escape($item['url']); ?>"><?php echo $escape($item['name']); ?></a><?php else: ?><span><?php echo $escape($item['name']); ?></span><?php endif; ?>
              </td>
              <?php if ($section === 'software'): ?><td><?php echo $escape($item['vendor']); ?></td><?php endif; ?>
              <?php if ($section !== 'artists'): ?><td><?php echo $escape($item['use']); ?></td><?php endif; ?>
              <td>
                <?php if (isset($item['url'])): ?>
                  <a href="<?php echo $escape($item['url']); ?>" title="<?php echo $escape($item['url']); ?>"><?php echo $escape(preg_replace('/^www\./i', '', parse_url($item['url'], PHP_URL_HOST))); ?></a>
                <?php else: ?>
                  Not linked
                <?php endif; ?>
              </td>
            </tr>
        <?php endforeach; ?>
          </tbody>
        </table>
      </div>
    <?php endif; ?>
    </div>
  </main>
  <?php require __DIR__ . '/footer.php'; ?>
</body>
</html>
