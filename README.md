# Focus Studios

The Focus Studios music and visuals website.

Use Arial for website text, with a generic sans-serif fallback.

Public pages use extensionless URLs, including `/software`, `/hardware`,
`/artists`, `/release`, `/releases_grid` and `/releases_list`. `.htaccess`
permanently redirects old PHP URLs and preserves query strings.

Software, Hardware and Artists have separate pages. The front page retains
the studio introduction, address and floor plan. Individual artists appear
only on the Artists page, not on the front page or in the Menu.
Studio equipment and artist records
are stored in `data/studio.json`. Only verified artist website links are
included. The original studio introduction, address, floor plan, release
pages and artwork are retained.

On phones, release artwork fills the page width in both Grid and List.
Desktop thumbnail sizes and layouts remain unchanged.

Software records specify `vendor`, `name`, a short typical `use`, a shared
`icon` symbol and an official HTTPS `url`. Hardware records specify `name`,
`use`, `icon` and `url`. Each icon and program name link to that product's website.
Keep software records alphabetized by their displayed vendor-first names.
The Software page displays vendor-first names with monochrome symbols from
Pekosoft's master sprite. BandLab, Live, Premiere Pro, Photoshop, Illustrator
and Visual Studio Code use recognizable brand artwork from
[Simple Icons](https://github.com/simple-icons/simple-icons), distributed under
[CC0](https://github.com/simple-icons/simple-icons/blob/develop/LICENSE.md):
version 11 for all except Live (version 5). Adobe tiles retain rounded corners.
ChatGPT and VLC also use Simple Icons version 11 artwork. Spotify uses the
existing shared Spotify symbol.
Audacity follows the supplied current icon, with rounded headphones and a
central waveform, adapted to monochrome without the background disc.
WaveLab's triangular W, RX's concentric rings and Waves' waveform
are monochrome SVG adaptations of the supplied application-icon captures.
Brand names and marks belong to their respective owners.
Traktor uses a simplified monochrome adaptation of its circular deck mark,
referenced from the TraktorLogo.png artwork on Wikimedia Commons.

Hardware records specify a `name`, a shared `icon` symbol and an official HTTPS
`url`. Each icon and equipment name link to the model's page, or to the maker's
site (Wikipedia for defunct brands) when no model page exists. The Hardware page
uses monochrome equipment icons from Pekosoft's master sprite.

The Artists page uses the supplied logos for The Sky's Gone Out, Bronson Comet
Lighter and Howlin' of the Wolf, the Arctica / Antarctica logo, and the MC Peko
and Silentlab SVG logos from Fuzz Pop. Artists without a logo use the shared
band icon. SVG logos use transparent backgrounds and artwork-width viewBoxes.

Software, Hardware and Artists each introduce the page above their shared Grid,
List and Table views. One button in
the heading's right corner shows the current view and cycles to the next one
in that order. Grid uses icon cards, List uses compact icon-and-text links in
responsive columns on a black background, and Table shows the available fields
with a dedicated icon column and resizable columns. The icon column keeps its
width when the available space changes. Heading and content edges align without
an outer padded frame;
Grid and Table borders are 4px; List has no frame or row dividers.
Table views keep visible left and right outer borders while horizontally scrolling.
Use a text-column heading to sort, and activate it again to reverse the order;
the heading buttons also support Enter and Space. The icon column is not
sortable. Sorting the Updates table affects the currently displayed page of
history.
Table headers and values align left and stay on one line. Columns fit their
contents by default and the table scrolls horizontally when needed; saved
column widths remain adjustable. Icons are centered at 16px, with proportionate
artist wordmarks up to 16px high. Website cells show
the hostname without `www.`, while links keep the full URL. Column-width
preferences use the `overview-v3` key. Software and Hardware tables include a
"Used for" column from each record's required `use` field. All views use the
same JSON records and links; artists without a website remain unlinked.
Each overview remembers its own view. An explicit `?view=grid`, `?view=list`
or `?view=table` takes precedence and can be shared. Reset restores Grid.
The GET form also cycles views without JavaScript.
The reusable controller and styles live in the shared `site_ui` component;
other sites opt in through `data-overview` markup rather than page-specific code.
Run `node --test .github/tests/overview.cjs` for overview rendering tests.

All pages include the Menu and Settings sidebars used by MC Peko and
Silentlab. Settings provides Dark mode, Fullscreen, Share, Background and Reset.
Background is off by default and uses the existing studio photo. The TOC starts
with Home, Previous page, Play and Next page. Shared component copies
`site_ui.php`, `site_ui.css` and `site_ui.js` are maintained from Pekosoft,
with local image configuration in `data/site_ui.json`.
Desktop sidebar preferences persist. On phones, only one sidebar opens at
a time. The header home link displays the Focus Studios logo. Original bitmap
artwork is preserved in both interface modes.

Run the shared `local-tools/startup.ps1` command from the parent workspace
to preview the site at http://localhost:8002/.

Deploy runtime pages, assets and JSON records. Keep this README, Git
metadata and development files out of production uploads.

The standardized GitHub Actions workflow uploads runtime files using lftp
over SFTP after changes are pushed to `main`. It reads `.ftpignore` and
recovers changes since the last successful upload.
Configure `SFTP_HOST`, `SFTP_USERNAME`, `SFTP_PASSWORD`
and optional `SFTP_PORT` (22 by default). Existing `FTP_SERVER`,
`FTP_USERNAME` and `FTP_PASSWORD` secrets are accepted as
compatibility aliases. Verify their SFTP access and destination using the
read-only **check** mode before uploading. Full mode preserves remote-only files.
The workflow defines `SFTP_REMOTE_DIR` as `/home/flamenco/focusstudios.no`.
The old destination variable and `SERVER_DIR` secret are not used.
Run `node --test .github/tests/deployment.cjs` for deployment tests.
See the shared [deployment procedure](../SITES.md#deployment).
