<?php
$pageTitle = 'Focus Studios - Stats';
$canonicalUrl = 'https://focusstudios.no/stats';
$trafficSiteDomain = 'focusstudios.no';
?>
<!DOCTYPE html>
<html lang="en">
<head>
  <?php require __DIR__ . '/head.php'; ?>
  <link rel="stylesheet" href="/traffic_stats.css?v=<?= filemtime(__DIR__ . '/traffic_stats.css') ?>">
</head>
<body>
  <?php require __DIR__ . '/toc.php'; ?>

  <div class="top-line"><svg class="icons" aria-hidden="true"><use href="/icons.svg#cake_diagram"></use></svg><h1>Stats</h1><svg class="icons" aria-hidden="true"><use href="/icons.svg#cake_diagram"></use></svg></div>
  <?php require __DIR__ . '/traffic_stats_view.php'; ?>
  <?php require __DIR__ . '/footer.php'; ?>
</body>
</html>
