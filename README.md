# Everything Data

Personal site for data strategy, architecture, engineering, sandbox notes, and machine learning learnings.

Published with [Eleventy](https://www.11ty.dev/) on GitHub Pages.

## Local development

```bash
npm install
npm start
```

Build only:

```bash
npm run build
```

## Content

Write Markdown under:

- `src/foundation/`
- `src/architecture/`
- `src/engineering/`
- `src/sandbox/`
- `src/machine-learning/`

Section landing pages live at each folder’s `index.md`.

## Deploy

Pushes to `master` build and deploy through `.github/workflows/pages.yml`.

In the GitHub repo settings, set **Pages → Source** to **GitHub Actions**.
