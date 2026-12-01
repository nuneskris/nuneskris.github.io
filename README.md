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

Pushes to `master` build through `.github/workflows/pages.yml` and publish a `gh-pages` branch.

In the GitHub repo settings, set Pages to one of these:

1. **Source: GitHub Actions** (preferred), or
2. **Source: Deploy from a branch** → Branch `gh-pages` → folder `/ (root)`

If Pages still points at `master`, GitHub’s old Jekyll publisher will overwrite the Eleventy site and pages will look unstyled.
