# 001: Plain HTML, CSS and JavaScript modules, no build step, tests with node:test

Date: 2026-12-09 | Status: accepted | Work: 001-score-tracker-v1

## Context
The owner wants a small score tracker for a bar night. It runs only in the browser, on phones, with data kept in the browser. The project is an empty repo, so there is no existing stack. The brief asks for the simplest stack that is easy to test and that can be hosted as static files, with few dependencies. The app has about four screen parts (participants, activities, points, top list) and a few hundred lines of code.

## Decision
- Write the app in plain HTML, CSS and JavaScript ES modules in `app/`. Browsers run the files as they are, so there is no build step and no bundler.
- Keep all logic (state changes, top list, load and save) in pure modules that do not touch the DOM. `app/main.js` is the only file that touches the DOM.
- Test the pure modules with Node's built-in test runner (`node --test`) and `node:assert`, through `npm test`.
- Serve the app locally with a small Node script that uses only `node:http` (`npm start`), because ES modules do not load from `file://`.
- Add zero runtime and zero dev dependencies. `package.json` exists only for `"type": "module"` and the scripts.
- Target Node 22 or later for the tests and the local server (the machine has Node 24).

## Options considered
- **Plain JS modules + node:test (chosen).** No dependencies, no build, nothing to update or audit. Every evergreen phone browser runs ES modules. Downside: no type checking and DOM rendering by hand, which is fine at this size.
- **Vite + TypeScript + Vitest.** Good tooling and types, but adds 3 dev dependencies, a build step and a `dist/` folder for an app of a few hundred lines.
- **Svelte or React with Vite.** Component model helps larger UIs, but adds a framework, a build and more to learn for no gain at this size.
- **Single `index.html` with inline script.** Simplest to host, but the logic cannot be imported by unit tests.

## Consequences
- The deployable app is the `app/` folder as is. Any static host works (GitHub Pages, Netlify, a plain web server).
- There is no automated browser test in v1. The UI is checked by hand on a phone. Adding a browser test tool later needs a new decision record.
- Without a framework, `main.js` must render with `createElement` and `textContent`, never `innerHTML` with user text, so names typed by users cannot inject HTML.
- If the app grows a lot, moving to Vite is easy because the modules are already standard ES modules.
