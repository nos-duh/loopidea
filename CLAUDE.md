# Loopidea.me

Personal site for code, writing, papers, and ideas. Plain static HTML/CSS, no build step, so it can be hosted directly on GitHub Pages. The domain is registered at GoDaddy, and `CNAME` holds the custom domain for GitHub Pages.

## Layout
- `index.html`: full-screen hero (the name plus the acronym), then the "What is this?" and "About me" sections (Hudson's own words, so edit them only when he asks), then tiles linking to the four sections
- Contact: hudson@loopidea.me, in every footer and at the end of "About me". The address is assembled by a one-line script from `data-u`/`data-d` so it isn't written out in plain text for scrapers.
- `code.html`, `writing.html`, `papers.html`, `ideas.html`: section list pages, in that nav order. Each entry is an `<li class="entry">`, newest first.
- `posts/`: one HTML page per full piece (stories, write-ups, longer ideas). Start from `posts/_template.html` and set the body class plus the "Back to" link to the right section.
- `files/`: PDFs and downloads (papers)
- `js/loop.js`: home page animation, ported from Hudson's Java graphics recursion project. A ~5 s intro (Mandelbrot zoom → recursive squares → recursive heptagons → icosahedra flying onto the ∞ path) plays once per visit (sessionStorage `loopidea-intro`) and can be skipped. Then the icosahedra loop on the ∞ path behind the hero title. Reduced-motion users get no intro and a still frame.
- `css/style.css`: all styles. The palette is dark + lava site-wide (no light mode). Section colors come from the classes `c-code`, `c-writing`, `c-papers`, `c-ideas`.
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
