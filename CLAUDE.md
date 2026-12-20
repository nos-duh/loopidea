# Loopidea.me

Personal site for code, writing, papers, and ideas. Plain static HTML/CSS, no build step, so it can be hosted directly on GitHub Pages. The domain is registered at GoDaddy, and `CNAME` holds the custom domain for GitHub Pages.

## Layout
- `index.html`: full-screen hero (the name plus the acronym), then the "What is this?" and "About me" sections (Hudson's own words, so edit them only when he asks), then tiles linking to the four sections
- Contact: hudson@loopidea.me, in every footer and at the end of "About me". The address is assembled by a one-line script from `data-u`/`data-d` so it isn't written out in plain text for scrapers.
- `code.html`, `writing.html`, `papers.html`, `ideas.html`: section pages, in that nav order, newest first.
- Section pages show **creations** as wide alternating rows (`.rows > .row`: photo `.row-media`, or `.row-media.ph` with ∞ when there's no photo; then `.row-body` with meta, h2, a one-line hook, a `.pieces` list, and "Read the story →").
- `projects/`: one story page per creation (e.g. `projects/saddle.html`): a two-column `.story-grid` with Hudson's story on the left (`article.story`) and `aside.side` on the right holding the pieces (`.piece-card`) and a photo `.gallery` (click a photo to enlarge it). Hudson writes the story text himself; leave a visible `.placeholder` until he does.
- Videos: use the click-to-play `.video-facade` (YouTube thumbnail plus ▶; the script swaps in a youtube-nocookie iframe on click), as in `projects/recursion.html`, so nothing loads from YouTube until someone clicks.
- `images/<creation>/`: photos, resized to at most 1600 px and re-encoded as JPEG. Re-encoding removes EXIF data, including GPS. Always do this for Hudson's photos, because the Colorado property's location must not be published.
- `posts/`: one HTML page per full piece (stories, write-ups, longer ideas). Start from `posts/_template.html` and set the body class plus the "Back to" link to the right section.
- `files/`: PDFs and downloads (papers)
- `js/loop.js`: home page animation, ported from Hudson's Java graphics recursion project. A ~5 s intro (Mandelbrot zoom → recursive squares → recursive heptagons → icosahedra flying onto the ∞ path) plays once per visit (sessionStorage `loopidea-intro`) and can be skipped. Then the icosahedra loop on the ∞ path behind the hero title. Reduced-motion users get no intro and a still frame.
- `css/style.css`: all styles. The palette is dark + lava site-wide (no light mode). Section colors come from the classes `c-code`, `c-writing`, `c-papers`, `c-ideas`.
- `_editor/`: Hudson's click-to-edit text tool. Double-clicking `_editor/Edit site.cmd` runs `edit-server.ps1` (127.0.0.1:8090), which serves the site with `edit.js` injected, saves edited text back into the page's .html file, and can publish (it commits tracked .html files, pulls with rebase, and pushes). The folder starts with `_`, so GitHub Pages (Jekyll build) never publishes it. A save rewrites the page from its parsed source, which round-trips the current pages byte-for-byte. If you add new markup patterns (boolean attributes, unusual whitespace before `<head>` or after `</body>`), re-check that a save with no edits leaves the file unchanged.
- Preview locally with the `site` launch config (`.claude/serve.ps1`, port 8080).

## Brand
- The name is pronounced "loo-PID-ee-uh". Never style it so it reads as "loop idea": no LoopIdea casing, no LOOP·IDEA split, no two-tone loop|idea logo. Lowercase `loopidea` or `Loopidea` is fine.
- LOOPIDEA = Lots of odd projects, ideas, drafts, essays, anything.
- Tone: a personal space and work in progress, not a résumé. Clean, minimal, and easy to navigate.
- Explanatory copy: no analogies or metaphors, plain definitions. Render math with KaTeX, never as plain text.

## Conventions
- The header and footer are copied into every page. If you change nav links, update them on every page, including `posts/`.
- Pages in `posts/` use `../` paths.
- Cache busting: every page links `css/style.css?v=N` (and index.html links `js/loop.js?v=N`). GitHub Pages lets browsers cache files for 10 minutes, so after changing the CSS or JS, bump N on every page or returning visitors (Brave especially) keep the old file.
- Entries marked "Example" are placeholders. Replace them when real content arrives.
