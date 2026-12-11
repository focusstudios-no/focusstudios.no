<!DOCTYPE html>
<html>
<head>
<?php require($_SERVER['DOCUMENT_ROOT'] . "/head.php"); ?>
</head>
<body>

<?php require($_SERVER['DOCUMENT_ROOT'] . "/toc.php"); ?>

<?php require($_SERVER['DOCUMENT_ROOT'] . "/releases_toc.php"); ?>

<div class="standard colored content-frame">
  <?php
  $artistFiles = glob('releases/*.txt'); // Get text files from folder
  ?>
    <p>
      <?php echo
    	"Releases: " . count($artistFiles) . ".
    	Sorting is alphabetical."; 
    	?>
    </p>
</div>

<br>

<div class="grid-container release-grid" id="gridContainer">
	
<?php
$releasesFiles = glob('releases/*.txt'); // Get text files from folder

foreach ($releasesFiles as $index => $txtFile) {
    $releasesName = basename($txtFile, '.txt');
    $releasesUrl = 'releases.php?a=' . urlencode($releasesName);
    
    $imgUrl = 'releases_photos_small/' . $releasesName . '.png';
    if (!file_exists($imgUrl)) {
        $imgUrl = 'img/lp.png'; // Use default image if no photo found
    }

    // Read the third line from the text file
    $thirdLine = '';
    if (file_exists($txtFile)) {
        $fileContents = file($txtFile); // Read all lines into an array
        if (isset($fileContents[3])) { // Check if there is a third line
            $thirdLine = trim($fileContents[3]); // Remove any leading/trailing whitespace
        }
    }

    echo sprintf(
        '<div class="grid-item">
            <a href="%s">
                <img src="%s" alt="%s" title="%s" class="release-thumbnail">
            </a>
        </div>',
        $releasesUrl,
        $imgUrl,
        $releasesName,
        $thirdLine // Set the third line as the title
    );
}
?>

</div>

<?php require($_SERVER['DOCUMENT_ROOT'] . "/footer.php"); ?>

</body>
</html>