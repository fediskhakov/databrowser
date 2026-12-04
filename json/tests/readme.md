# Tests for json-browser.html

```sh
./run.sh                 # everything
./run.sh links url       # only suites whose name contains "links" or "url"
PORT=9000 ./run.sh       # serve on a specific port
CHROME=/path/to/chrome ./run.sh
```

Needs **node 18+** (for the built-in `fetch` and `WebSocket` — no `npm install`,
no dependencies) and **python3** for the throwaway static server. The page suites
also need Chrome or Chromium; without one they are skipped and the unit suites
still run.

## How they work

The viewer is a single HTML file with no build step and no module system, so
there is nothing to `import`. The suites work around that in two ways.

**Unit suites** lift a run of source straight out of `json-browser.html` with
`lib.js`'s `slice(firstLine, lastLine)`, prepend stubs for the few globals that
run of code touches (`state`, `bare`, `normKey` …), and evaluate the result in
Node. They test the shipped code itself, so a change to the page is picked up
immediately — but if you rename a function or reword the line a slice is anchored
to, the slice throws with the marker it could not find. Re-anchor it; do not copy
the function into the test.

**Page suites** launch headless Chrome against a static server on `127.0.0.1`
and drive the real page over the DevTools Protocol, asserting on rendered DOM and
`location.search`. They catch what unit tests structurally cannot: CSS
specificity, event delegation, layout at a given viewport.

## The suites

| suite | kind | covers |
|---|---|---|
| `test-links` | unit | identifier detection (DOI, ORCID, arXiv, RePEc …), the three tiers, URL label collapsing |
| `test-images` | unit | image-field detection, which fields are offered vs auto-chosen |
| `test-sort` | unit | comparators: multi-level cascade, last-word ordering, missing values |
| `test-text` | unit | long-text detection by 90th-percentile-by-record |
| `test-url` | unit | the URL writer and reader round-tripping, packing, old spellings. Its `state` stub lists `filterFields` — every field with a filter panel, nested ones included — since that is what the writer walks |
| `test-numsort` | unit | numeric-column detection and facet value ordering |
| `test-search` | unit | the global-search query syntax and its three modes: exact text (the default), words OR-ed with `"quoted"` exact phrases, and whole-field matching; unclosed quotes and the term cache |
| `test-interaction` | page | the bulk of the UI: filters, facets, OR sets, sorting, paging — including that the pager is on screen only while the records need more than one page — and mobile layout |
| `test-messy` | page | hostile JSON — `messy-test.json`: a primitive among the records, a `__proto__` field name, an empty field name, mixed arrays. Filtering on `__proto__`, opening its facet panel and saving it as an OR set are the assertions that matter: prototype-named fields are where presence tests and field-keyed tables go wrong |
| `test-boot` | page | a `?file=` that 404s says why instead of showing a blank start page; **all** / **none** act on every value the panel offers rather than the 1000 rows it drew (`many-test.json`) |
| `test-notes` | page | the green button's two jobs and its two colours, the **N** copy beside it, up only while the boxes are and only while a note exists, filled in the notes' green like the S and F copies and one group's 4px from the green one, the boxes running full width above the select box and growing with their content, Tab walking only the notes while they are up, notes reaching both copies and the short-copy field row, the JSON the green button writes under the file's own name (captured with `Page.setDownloadBehavior` and read back from disk: wrapper keys and sibling arrays whole, a field only where a note was written), the N's green confirming flash, a file that arrives with notes of its own — adopted into the boxes, opened straight into writing, written back into the same field — and a `notes` field of objects, which is not, and the guard on changing the record array |
| `test-apply` | page | the work `apply()` is allowed to skip: a page turn re-sorts, re-filters and re-facets nothing, and every real change — filters, search, field switches, sort levels, saved sets, record source — is still picked up. Asserted against `state.stats`, not a stopwatch |
| `test-ortip` | page | the OR button's help tooltip stays reachable while the button is disabled |
| `test-numfacet` | page | numeric facet ordering as it reaches the screen, including under a live filter |
| `test-select` | page | the select boxes and the two copy buttons: where the box lands, double-click and the **page** box both taking the page, Tab walking the checkboxes with Space to tick and Escape to leave, the bar appearing, selection surviving filter/sort/page, copies following the page's sort even for records the filters hide, both copy formats, the short-copy field row (heading included) round-tripping through `h2`, the **⧉** mirror button taking the page's field switches and leaving a re-enabled field out of the copy, and the `execCommand` fallback — reached by deleting `window.ClipboardItem`, since headless Chrome on `127.0.0.1` would otherwise always take the async path |
| `test-describe` | page | the filter pane's **⧉** button: the description's three shapes (nothing set, panels only, saved OR sets), that a suspended filter is never described, and that the clipboard gets exactly what was described |
| `test-nested` | page | filtering on nested fields — `nested-test.json`: a panel per nested field after the scalar ones, the values being the scalar leaves of arrays and objects however deep, a value repeated in one record counted once, `[]`, `{}`, `[null, ""]` and an absent key all missing, any one value being enough to match, AND with a scalar filter and the honest counts on both sides, numbers in an array listed as a scale, a field that is a scalar in one record and an array in another, the filter round-tripping through the URL, suspension when the field is switched off, and a saved OR set |
| `test-color` | page | card colors and badges — `color-test.json`: which fields are badge fields and which near-misses are not, a scalar badge keeping its label, a nested one leaving its expander, badge colors — the same text wearing the same colors everywhere, no two texts sharing them (also with forty texts, past the standard hues), dark text on a light fill with a border in between, `true`/`false` green and red, the commonest value taking the first standard color — the **Value badges** switch and `badges=0`; the color field's panel listing values with default colors, cards taking them as background, a record without the value staying plain, the color field itself printing as plain text while the other badges keep their colors (and still taking the Cmd-click), filtering repainting nothing, a row opening the palette of twelve pale colors and *none* (no free picker, every palette color light enough for dark text), a pick reaching the cards, **reset**, the URL writing only the changes as `cc=<color>~<value>` with one character per palette color, the reload round trip — a value full of commas and tildes and a hand-written hex color included, the dark one turning the text light — the note's green winning on the card being written on, and the colors being dropped with the field or the record array. Also changing a badge by hand: a plain click doing nothing, Cmd- and Ctrl-click cycling a scalar badge through the field's values and round again, a boolean staying a boolean, nested chips not taking the click, values the panels or the search box would hide being passed over, the file turning unsaved and the download (read back from disk) carrying the new values. And dot scales: only whole-number fields over a short range being offered and none switched on by itself, a stop per value filled from the left, `sc=` in the URL and back from it, Cmd/Ctrl-click on a stop setting the value (a number staying a number), the stop it ends at stepping one back down to none filled, and a stop the filter disallows being refused. A reload with unsaved edits stops at the browser's own prompt, so the suite clears `state.edits` before each one. `SHOT=<dir>` saves screenshots there |
| `test-shell` | page | the page's frame: the panel's edge dragged with a real pointer (`Input.dispatchMouseEvent`, so the pointer capture is exercised) to a new width, its minimum, the width kept in local storage across a reload and out of the URL, double-click restoring the default, no grip while the panel is folded; and the save key — Cmd+S and Ctrl+S prevented from reaching the browser and downloading the JSON under the file's own name (read back from disk), unchanged when nothing was written and carrying a note when one was, from inside a note box too; and the views — the two capped card grids being upper bounds (viewport set with `Emulation.setDeviceMetricsOverride`), `view=` round-tripping and ignoring unknown values, and full-width rows laying their fields out in three, two or one column with values starting on the same line down each column and the field names styled exactly as on a card |

Fixtures live one level up beside the viewer, so the same server serves both:
`link-test.json`, `image-test.json`, `sort-test.json`, `text-test.json`,
`messy-test.json`, `copy-test.json`, `many-test.json`, `notes-test.json`,
`nested-test.json`, `color-test.json`, and the
real `econ_departments.json`.

## Two traps worth knowing

**Synthetic events must bubble.** The page uses delegated listeners on
containers. `el.dispatchEvent(new Event("change"))` does not bubble by default,
so the handler never fires and assertions fail in a way that looks like broken
application code. Real user events bubble; pass `{bubbles: true}`.

**Headless Chrome's default window is 800px wide**, which is below the 820px
breakpoint where the sidebar folds away — so filter panels are not in the DOM and
every sidebar assertion fails. Page suites set a wider window explicitly; keep
doing so, or set it via `Emulation.setDeviceMetricsOverride`.

**The clipboard needs a user gesture.** `navigator.clipboard.write` and
`document.execCommand("copy")` both refuse without transient user activation, which
a bare `Runtime.evaluate` does not carry — pass `userGesture: true` for the click
that copies, and grant `clipboardReadWrite` with `Browser.grantPermissions`.
Otherwise the copy silently fails and the button reports it, which reads like a
broken feature rather than a missing test flag.
