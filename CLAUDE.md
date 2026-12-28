# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Overview

Browser-only meeting cost timer (UI in German and English). Plain HTML/CSS/JS, no build step, no dependencies, no persistence — state lives only in memory by design (do not add localStorage/backend).

## Running

Open `index.html` directly in a browser (works from `file://`, so scripts are classic `<script>` tags, not ES modules).

Check the pure logic in Node: `node -e 'const C=require("./js/calc.js"); ...'` — `calc.js` exports via `module.exports` in Node and `window.MeetingCost` in the browser.

## Architecture

- `js/calc.js` — pure cost/time math, no DOM. Cost per participant entry = `rate × count × active time`, where `joinedAt === null` means "since meeting start" and `leftAt === null` means "still present". Removing someone mid-meeting sets `leftAt`, so their accrued cost is kept.
- `js/app.js` — single `state` object (`phase: setup | running | stopped`), DOM rendering, a 50 ms `setInterval` ticker (not rAF, so it keeps updating when the window is shared/occluded). Once stopped, `now()` returns `endedAt`, so every calculation freezes.
- `js/share.js` — pure encode/decode of share links (`#s=<base64url JSON>`, optional meeting title as field `t`, omitted when empty), exported as `window.MeetingShare`. Opening such a link sets `state.readonly` (and `state.anonymous`); the link is a snapshot, no live sync and no backend. Anonymous links replace participants with time segments (`count` = heads, `rate` = total/heads) so `calc.js` stays unchanged.
- `js/i18n.js` + `js/i18n/<lang>.js` — UI texts per language as classic scripts (not JSON, because `fetch` fails on `file://`), registered on `MeetingLocales`. German is the source language and the fallback for missing keys. Never hardcode UI text: use `data-i18n` / `data-i18n-attr` in HTML, `t(key, params)` or `setText(el, key)` in `app.js`, and add the key to every language file. Run `node scripts/check-i18n.js` afterwards. The language choice is not persisted and not part of share links.
- `js/version.js` — `window.APP_VERSION`, committed as `'dev'` (the app then shows a prominent "Entwicklungsversion" banner). Overwritten at deploy time from `git describe --tags` by `.github/workflows/pages.yml` (deploys GitHub Pages only on `v*` tags, never on branch pushes) and by the Dockerfile (`--build-arg VERSION`). Do not commit a real version number into it.
- `css/style.css` — color tokens on `:root` with dark-mode overrides; `body.present` is the fullscreen presentation mode for screen sharing.

Extend or change the README.md file every time a new feature is added or documented functionality is changed.
create for every feature and Bug Fix and so on a separate branch if necessary.
Commit Messages and Pull Requests should be in english.
