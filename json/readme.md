# JSON DB Viewer (`json-browser.html`)

A single-file, dependency-free web app for browsing, filtering and sharing views of
**any** JSON dataset. Markup, CSS, JS and the favicon all live in one
`json-browser.html` — no build step, no backend, and no network calls beyond
fetching the file you point it at.

Nothing is hard-coded to a dataset: it inspects whatever JSON you load, finds the
record array and the fields, and builds the interface around them.

![The viewer on the bundled dataset](screenshot.png)

*Above, on `econ_departments.json`: records sorted by number of authors descending
and then by rank; one [saved filter set](#combining-sets-of-filters-with-or) OR-ed
with the panels, showing that it matches 230 records of which 209 depend on it; filter
values ordered [commonest first](#filtering) (numeric fields by value); cards
[colored by `country`](#card-colors), the twelve commonest countries each with a pale
color of its own; `category` printed as a [color-coded badge](#badges); and `repec_id`
values resolved into [EDIRC links](#identifiers) with long URLs collapsed to what
following them does.*

---

## Quick start

```bash
cd json
./serve-json.sh path/to/data.json                   # default port 8753
./serve-json.sh path/to/data.json 9000              # custom port (a bare integer)
./serve-json.sh path/to/data.json q=harvard ps=all  # open with a preset view
./serve-json.sh path/to/data.json '?sd=rank&cf=tier' # a view copied from the address bar
```

`serve-json.sh` symlinks the viewer and your JSON (from anywhere on disk) into a
temp directory, serves it on `127.0.0.1`, opens the browser at the right `?file=`
URL, and tears it down on Ctrl-C. If the port is already in use it says so and
offers the next one up. Extra arguments become query parameters, so you
can launch straight into a preset view — see [Shareable URLs](#shareable-urls).
Each `key=value` argument is one parameter, encoded for you. To reuse a view you
already have open, pass its address instead — the whole URL, or its query string
from the `?` on, in quotes: its parameters are applied as they stand, and its
`file=` is ignored in favor of the file named on the command line.

To serve it yourself, run any static server from the directory holding
`json-browser.html`. A server is needed for `?file=` and shareable links because
browsers block `fetch()` on `file://` URLs. You can still open the file directly
from disk — the **Load file…** button and drag-and-drop work there, the rest
doesn't.

## Loading data

- **`?file=<path-or-URL>`** — resolved relative to the page, or an absolute URL the
  server's CORS policy allows. The only method that participates in shareable links.
- **Load from URL** / **Load file…** — in the *Metadata & dataset info* panel, and
  also on the start page. A URL load is written into `?file=`, so the view becomes
  shareable.
- **Drag and drop** a `.json` file anywhere on the window.

With no `?file=` the app starts blank; there is no default dataset. A `?file=` that
cannot be fetched — wrong path, 404, CORS — says so on the start page instead of
looking like a link that was never given. The data is fetched with `no-store`, so a
refresh always re-reads it, handy while a dataset is being regenerated; the viewer
itself is cached like any other page, so hard-refresh it after editing.

## Records and fields

On load the app scans the top level: if the root is an **array**, its elements are
the records; if it is an **object**, every array-valued key is offered as a
candidate and it auto-selects the first of `authors, records, data, items, rows,
results`, else the first array found. An object with no array child is shown as a
single record. Every other top-level key becomes dataset metadata. Change the choice
with **Main record array** in the metadata panel.

A field is **scalar** if its value is never an object or array *in any record*.
Scalar fields get filters, sorting and key/value rows. A field that is sometimes an
object or array is **nested**: it appears on the card as a collapsible expander (or,
for a short list of one-word tags, as a row of [badges](#badges)), and is
[filtered on the values inside it](#nested-fields), but is not a sort key.

---

## Layout

- **Header** — the **☰** panel button, filename, **search** box, live record count,
  pagination (shown only when there is more than one page — a filter that narrows the
  result to a single page takes it away, as does *Records per page* = `all`), then —
  once something is ticked — the [selection bar](#selecting-and-copying), and the
  [notes](#notes) buttons at the far right.
- **Left panel** — **Sort**, **Filters** (its buttons — including **⧉**, which
  [copies the filters in words](#copying-the-filters-in-words) — any saved filter
  sets, then a collapsible panel per field), and **Display** options.
- **Main area** — the collapsed *Metadata & dataset info* panel, then the records.

**Panel width.** Drag the panel's right edge to make it wider or narrower (never
below 200px, never past 70% of the window); double-click the edge for the default
310px. The width is remembered in the browser's local storage, not in the URL — like
the fold, it belongs to your screen rather than to the view you share.

**Small screens.** ☰ folds the panel away entirely. Below 820px the layout stacks
instead of squeezing: the panel becomes a scrollable band above the records and
starts folded, so a phone shows data first and controls on demand. Crossing the
breakpoint resets that default; a click on ☰ overrides it until the next crossing.
This is deliberately *not* in the URL — a shared link shouldn't carry your screen
width.

---

## Sorting

The **Sort** dropdown orders records by any switched-on scalar field. Every field is listed
twice — `world_rank ▴` ascending, `world_rank ▾` descending. `(file order)` is the
default.

**Ties open another level.** If the chosen field has repeated values, a second
dropdown appears indented below the first, then a third, each ordering only what the
levels above left tied:

```
SORT
  country ▴
    category ▴
      world_rank ▾
```

A level is offered only while ties remain — a unique field ends the cascade at once
— and it stops at three. Each level has its own direction; `(none)` drops it and
everything below.

**How values compare.** Numbers, and strings that are numbers, compare numerically
(`9` before `10`); text compares case-insensitively with embedded digits still
ordered numerically (`item2` before `item10`); booleans put `false` first; ties keep
file order. Records **missing** the field sort last in *both* directions —
reversing the data shouldn't dredge empty rows to the top.

**Surnames.** A field called exactly `name` (any capitalization) gets two extra
options ordering by the **last word**: `Grace Hopper, Ada Lovelace, Madonna, John von
Neumann, Ann Smith, John Smith, Alan Turing`. One-word names sort on themselves,
multi-part surnames on their last word, and equal last words fall back to the whole
name so the Smiths land together *and* in order. Widen the one-line `NAME_FIELD`
regex to recognize a differently-named column.

The whole result is sorted, not just the visible page, and the underlying data is
never reordered — `(file order)` restores it exactly. Switching a sort field off
suspends that level and promotes the ones below it.

---

## Filtering

Each switched-on field gets a collapsible panel — the scalar fields first, then the
[nested](#nested-fields) ones:

- **not missing** / **missing** checkboxes with counts (missing means `null`,
  `undefined` or empty string);
- a checkbox per **value** with its count, **commonest first** — ties fall back to
  value order. **Numeric fields are the exception**: a column whose values are
  numbers is a scale rather than a set of labels, so it is listed **in ascending
  numeric order** instead, keeping years or scores in sequence. A column counts as
  numeric when at least 90% of its distinct values parse as numbers end to end —
  `2020 Census` and `45%` do not, so a text column that merely starts with digits
  keeps count order. The verdict is taken once from the whole dataset, so filtering
  never changes a panel's ordering rule. Many-valued fields get a type-ahead; the
  list shows at most 1000 entries, though a value you have checked always stays
  visible;
- **all** / **none** to bulk toggle. They act on every value the panel is offering,
  including any beyond the 1000 the list draws, and on exactly what the type-ahead
  has narrowed it to.

Within a field values are **OR**-ed; across fields, **AND**-ed. **Reset filters**
clears everything, saved sets and search included.

### Nested fields

A field holding arrays or objects gets the same panel as a scalar one, marked `[ ]`
after its name, and everything above applies to it unchanged — counts, numeric
ordering, type-ahead, **all** / **none**, OR sets, the URL, suspension when the field
is switched off. What differs is only that a record has several values rather than
one:

- **The values are the field's scalar leaves.** Every element of an array and every
  value of an object, however deep, with the keys dropped: `["math", "econ"]` offers
  `math` and `econ`; `[{"title": "Note G", "year": 1843}]` offers `Note G` and `1843`;
  `{"dept": "Economics", "groups": ["IO"]}` offers `Economics` and `IO`. A record
  where the field happens to hold a bare scalar contributes that scalar.
- **A record is shown if at least one of its values is checked.** Checking `math`
  shows every record with `math` among its tags, whatever else is there. Checking
  two values is still OR: a record needs either, not both.
- **A value counts once per record.** A tag repeated inside one record is one record
  in the count, so the counts remain counts of records. They no longer add up to the
  number of records, since one record sits under each of its values.
- **Missing means no values at all**: `null`, an absent key, `[]`, `{}`, or a
  container holding nothing but `null` and empty strings.

Because the keys are dropped, an array of objects pools all its properties into one
list — titles next to years next to venues. The type-ahead finds a value in it
quickly; there is no way to filter on one property of the objects alone.

### Search

The **search** box in the header matches every field of every record — nested and
switched-off ones included — case-insensitively. The **▼** button inside the box
opens a small menu choosing between three matching modes; the box's own tooltip
always states the rules of whichever mode is on.

**Exact text** (the default): the whole query — spaces, quotes and all — matches
as one literal substring, so `york boston` finds only records containing exactly
that string, and `york` finds every record mentioning it anywhere.

**Any word**: the query is a list of terms, and a record is shown when **any**
term occurs anywhere in it:

- words separated by spaces are separate terms, so `york boston` finds records
  containing either word;
- `"double quotes"` make an exact phrase, spaces included: `"new york"` finds
  only records where the two words appear together in one field — the way to
  *require* words jointly rather than accept each on its own;
- words and phrases mix freely, each one more alternative: `"new york" "boston
  college" oxford` shows records matching any of the three.

**Whole field**: the same terms, OR-ed the same way, but a term has to *be* a
field rather than occur in one — `york` keeps a record whose city is exactly
York and drops one merely named *University of York*. Multi-word values are
asked for in `"quotes"`, as above; in an array field each element counts as one
whole value, so `jesuit` matches a record tagged `["private","jesuit"]` while
the bracketed list itself never matches. It is the search-box equivalent of
picking a value out of a filter panel, over every field at once.

### Honest faceting

As soon as anything is filtered, every *other* field's panel shows only the values —
and counts — still reachable. Values that can no longer occur drop out; a value you
have already checked stays visible (with count 0) so you can uncheck it. The field
you are actively filtering keeps all of *its* options, so you can always broaden it.
A [nested field](#nested-fields) follows the same rule, a record counting toward each
of the values it holds.

### Combining sets of filters with OR

The panels express one set of constraints. To ask for *US economics departments **or**
UK business schools* — two combinations at once — press **OR**. The current panels
are saved as a set, summarised above the field list, and cleared for the next one:

```
SAVED FILTERS — ANY OF THESE
✕  country: United States                  154  ×78
✕  category: economics_dept                230 ×119
✕  country: United Kingdom                  37  ×16
```

A record is shown when it matches **any** saved set, or the set you are currently
building (which counts as one more — empty panels add nothing). Each set carries two
numbers: how many records **match** it, and how many would **disappear if removed**.
They differ when sets overlap — above, only 78 of the 154 US records depend on the
first set, the rest being economics departments the second shows anyway. A set
reading `×0` is fully covered by the others. **✕** removes a set.

The global **search** stays outside the sets, narrowing whatever they produce, and
the facet counts keep describing the set you are *building*, so the panels remain
usable for composing the next one. A saved set is static: it keeps applying even if
one of its fields is later switched off.

### Copying the filters in words

The **⧉** button in the filter pane's button row copies a plain-text description of
what is currently filtered — for pasting into a note or a message beside the records
themselves, so the numbers you quote come with the question they answer:

```
econ_departments.json — 158 of 379 records

search: school

any of these sets:
  1. country: United States or Canada, and category: economics_dept   (9 records, 0 only here)
  2. country: United Kingdom   (26 records, 0 only here)
  3. repec_authors: not missing   (the panels, as they stand)
```

Values within a field are joined with **or** and fields with **and**, matching how
they actually combine; saved sets are listed as the union they are, each with the
same two counts its chip shows, and the panels appear last as one more set. Without
saved sets it is simply the count and a line per field. It describes only what
*applied*: a filter [suspended](#switching-fields-on-and-off) because its field is
switched off is absent here exactly as it is absent from the result. The button is
never disabled — "no filters — every record is shown" is a description too.

---

## Display options

| Option | Effect |
|--------|--------|
| **Records per page** | `100` / `500` / `1000` / `all`. The pager appears only while the records need more than one page |
| **Card title field** | Card heading; defaults to the first of `name, title, display_name, label, id, uid`, else the first scalar field |
| **Card subtitle field** | Optional smaller heading; `(none)` by default |
| **Card image field** | Which column supplies the [thumbnail](#images) |
| **Card color field** | Colors each card by its value of this field — see [Card colors](#card-colors); `(none)` by default |
| **View** | `cards` (a grid of as many columns as fit), `cards (two columns)` / `cards (three columns)` (the same grid with an upper bound on the columns — a narrow window still drops to fewer), or `full-width records` (one per row, see below) |
| **Auto-link IDs** | Turns recognized [identifiers](#identifiers) into links |
| **Value badges** | `auto` prints the values of [badge fields](#badges) as badges; `off` prints them as plain text |
| **Dot scale fields** | Tick a whole-number field to draw its value as a [dot scale](#dot-scales); shown only when the data has such a field |

The title and subtitle fields are omitted from the card body to avoid repetition.

**Full-width records** show the same things a card does, arranged for a wide row. A
card's fixed label column would strand most of the width, so the scalar fields run in
**aligned columns** — three on a wide record, two on a narrower one, one at phone
width, judged by the width of the record itself rather than of the window. Each
column is a card's own list of rows: the field names look exactly as they do on a
card (same lettering, same fixed label width, same hairline between rows), so the
values start together down a column. Fields fill row by row in field order.
[Badge rows](#badges) sit in the same columns; nested fields are the same expanders a
card has; [long text](#long-text) is printed in place below, since a full-width row
has the room to read it.

### Card colors

Pick a scalar field under **Card color field** and every card takes, as its
background, the color of the value it holds there. The field's values are listed
under the select — in the order its filter panel lists them, with their counts — each
with a color swatch:

- **Defaults.** The first twelve values get a color each, in palette order. The
  palette is not cycled: from the thirteenth on, a value has no color until you give
  it one, so two values never share a color by accident. The panel lists the first
  60 values.
- **Click a row** to open the palette under it: twelve very pale colors of different
  hues — pale enough that the card's text reads on every one — and a struck-through
  box for *none*. Pick one and the palette closes. **reset** returns every value to
  its default. A fixed palette rather than a free color picker keeps the colors apart
  from one another, and lets a link name one in a single character.
  Paleness comes first: the twelve are a wash behind the text rather than signal
  colors, so neighboring hues are close relatives and the value's own badge or row
  remains the thing to read.
- **The color belongs to the value**, not to its position: defaults are assigned
  from the whole dataset, so filtering, sorting and paging never repaint a card. A
  record with no value in the field stays plain.
- The field need not be switched on: cards can be colored by a field they do not
  print. Choosing another field starts again from that field's defaults.
- A card being [written on](#notes) shows the notes' green instead while it has the
  cursor. Colors are a property of the page: the text and HTML copies do not carry
  them.

The choice travels in the link as `cf=<field>`, and `cc=` lists only the colors that
differ from the defaults, as `<color>~<value>`: the color is its position in the
palette as one base-36 digit (`0`–`b`), or `-` for a default taken away —
`cf=city&cc=3~Oslo,-~Bergen`. Because the defaults are derived from the data rather
than written down, such a link shows the same colors only against the same file; a
color you picked yourself is always in the link. A hand-written link may also give
any color as 3- or 6-digit hex (`fc0~Oslo`); a dark one turns the card's text light.

### Badges

Some fields sort their records into a few short labels — a status, a category, a
yes/no, a handful of tags. Their values are printed as badges (rounded chips), the
way the elements of an array already are. A field is a **badge field** when, over the
whole dataset,

- it has at most 12 distinct values,
- every one of them is a single word of at most 24 characters,
- they repeat — there are at most half as many distinct values as records that have
  the field, so a column of names in a six-record file does not qualify — and
- it is not an [identifier](#identifiers) or [image](#images) field.

A scalar badge field keeps its row and label; only the value wears the badge. A
**nested** field qualifies when it holds nothing but scalars (a list of tags, not a
list of objects), and then moves out of its expander into an ordinary row of badges —
a handful of one-word tags is not worth a click to see. A small set of numbers (a
rating, a few years) counts as labels too.

**Each badge text has its own color.** Colors are handed out over all the badge
fields at once, so two badges are the same color exactly when they say the same
thing — `active` is the same blue in whichever field it turns up, and no other text
is that blue. A badge wears one hue at three weights: **dark for the text, very
light for the fill, in between for the border**.

- **The commonest values get the standard colors** — blue, green, red, orange,
  purple, teal, pink, amber, lime, magenta, indigo, in that order of frequency over
  the whole dataset (counting a text once per record per field it appears in).
- Past those eleven, the rest get hues spun evenly round the color wheel, in a
  second, more muted tone, so they stay different from the standard ones and from
  each other. With many dozens of badge texts the later ones are necessarily close.
- `true` and `false` keep green and red, as everywhere else in the viewer.
- The assignment is made once from the file as loaded: filtering, paging and
  [changing a value by hand](#changing-a-badge-by-hand) never reshuffle it.

**The field a card is colored by prints as plain text.** When the
[card color field](#card-colors) is a badge field, the whole card already says its
value, so that one field drops its badge; every other badge keeps exactly the color
it had, and the field gets its badge back when the card color field is changed or
cleared. Its value can still be [changed with a Cmd/Ctrl-click](#changing-a-badge-by-hand),
which recolors the card.

The badge colors are not stored in the URL — they follow from the data. Chips inside an expander (the elements of an
array that is not a badge field) stay neutral.

The fields detected are listed in the metadata panel as **badge fields**. **Value
badges** = `off` returns all of them to plain text and expanders (`badges=0` in the
link). Detection is a display rule only: filtering, sorting and the copies are
unchanged.

#### Changing a badge by hand

**Cmd-click** a scalar badge (**Ctrl-click** on Windows and Linux) and that record
moves on to the field's next value; click again for the one after, and past the last
it comes round to the first. Reclassifying records — a status, a category, a yes/no —
is then one click each.

- **The cycle** is the field's own set of values in the file as loaded, in the order
  its filter panel lists them. It is the same on every card and does not shift as
  values are moved about. No new value can be typed in, and a record cannot be
  cycled to *missing*; a record with no value shows no badge to click.
- **Values the current filter disallows are passed over.** If the new value would
  take the record off the screen — because of the panels, a saved OR set or the
  search box — the cycle skips it, so the card you clicked never disappears under
  the pointer. With `city` filtered to Oslo and Paris, a click alternates between
  those two; with one value allowed, nothing happens. If the page is sorted by that
  field, the card may move to its new place.
- **The record itself is changed**, keeping the value's type (a boolean stays a
  boolean). Counts, facets, and [card colors](#card-colors) follow at once.
- **It makes the file unsaved, exactly as a note does**: the green button turns into
  the download arrow, [Ctrl/Cmd+S](#the-two-ways-out) or that button writes the JSON
  out with the changed values in it, and leaving, loading another file or changing
  the record array first raises the same warning. Nothing is kept across a reload.
- Only scalar badge fields can be changed this way: the chips of a nested field (a
  list of tags) and the title or subtitle are not editable. There is no undo other
  than cycling on round.

### Dot scales

A rating, a level, a count out of a few: a whole number over a short range reads
faster as a picture. Tick the field under **Dot scale fields** and each card draws
its value as a thin line with a round stop per value, **filled from the left** as far
as the record's own, with the number itself beside it.

- **Which fields are offered.** Scalar fields whose values are all whole numbers
  (as numbers or as digit strings) and whose range needs at most 12 stops. Nothing
  is switched on by itself: whether an integer is a scale or a year or an id is your
  call, so the viewer only lists the candidates. A chip's tooltip gives its range.
- **The stops.** When the largest value in the file is 12 or below (and none is
  negative) the scale starts at 0: the stops run from 1 to the largest value, whatever
  the smallest one is, and 0 fills none of them. Otherwise — years, say — they run
  from the smallest value to the largest, the smallest filling one stop.
- **Changing a value** works as for [badges](#changing-a-badge-by-hand): **Cmd-click**
  (**Ctrl-click** on Windows and Linux) a stop and the record takes that stop's
  value — any stop, whether or not another record has it. Cmd-clicking the stop the
  line already ends at steps one back, which is also the way down to 0. A value the
  current filters or search would hide the record at is refused; a number stays a
  number; and the change makes the file unsaved until it is
  [downloaded](#the-two-ways-out).
- A field shown as a scale is not also shown as a badge. The designation travels in
  the link as `sc=` followed by the field names; filtering, sorting and the copies
  still see the plain number.

---

## Metadata & dataset info panel

Above the records, holding everything about *what* is loaded: the **loaders**, the
**main record array**, the record and field counts (how many fields are one-to-one
and how many nested — all of them filterable), the field switches, the identifier
schemes, image columns and [badge fields](#badges) detected, and every non-record
top-level key of the file. A key whose value
is an object has its entries listed at the same level rather than spending a whole
indentation layer on the wrapper (only that layer — anything deeper still nests).

### Switching fields on and off

Every field in the inventory has a checkbox, in two groups: **one-to-one fields**
(scalar) and **nested fields**. Unchecking one removes it from the records **and**
from the filter list, and stops its facets being computed. The **all** / **none**
buttons switch a whole group.

If that field carried a filter, the filter is **suspended** rather than dropped:
matching widens as though it were cleared, the record count updates immediately, and
its chip turns accent-coloured. Switch the field back on and the panel returns
exactly as you left it — same open state, same checked values — and the filter
reapplies. The same applies to a sort level.

The **title and subtitle fields cannot be switched off** (they are in the heading);
their boxes show fixed on and **none** skips them. Global search still matches
switched-off fields — search is for finding records, not for choosing what to show.

Below these rows sits a third one of the same shape, **short copy fields**, which
picks what the **S** button copies rather than what the page shows — and there the
title and subtitle *can* be unticked, since nothing about the card depends on it.
See [choosing what the short copy prints](#choosing-what-the-short-copy-prints).

---

## How records render

- **Cards** show the title, optional subtitle, then one label/value row per
  non-empty scalar field. **Empty fields are hidden.** The card's background can
  follow the value of a field — see [Card colors](#card-colors). The same content
  laid out for a wide row is the [full-width view](#display-options).
- **Badges.** A field with a small set of one-word values prints them as
  [badges](#badges), and a scalar one can be
  [changed with a Cmd/Ctrl-click](#changing-a-badge-by-hand).
- **Dot scales.** A whole-number field you designate is drawn as a
  [line of filled stops](#dot-scales), editable the same way.
- **Nested fields** appear as collapsible `field (n)` expanders, rendered lazily:
  an array of objects renders each item compactly (a `title`/`name` gets any of
  `journal, venue, source, year, date` appended); an array of scalars renders as
  chips; an object renders as nested rows. **Double-click** an expander to open that
  field on *every* card at once, and again to close them all. A nested
  [badge field](#badges) skips the expander and shows its chips in a row.
- **Values** are formatted by type: booleans get a true/false pill, `null`/empty
  shows as an em dash, and URLs and recognized identifiers become links.

### Long text

A column whose values run long — an abstract, a description — is not squeezed into
the value column. On a **card** it becomes a collapsible section across the full
width, with the opening words as a teaser; in **full-width** view, where there is
room already, it is printed in place. Newlines in the value are ordinary
whitespace, so text hard-wrapped in the source file doesn't arrive pre-broken.

Decided per column, so cards stay uniform: a column qualifies when the 90th
percentile of its values, weighted by record, prints longer than 160 characters. One
freak value doesn't move a column, and what counts is what a value *prints* — a
column of long URLs isn't long text, since those collapse to a short label.

### Links

A URL in the data longer than 20 characters is replaced by a label saying what
following it does — judged from the file extension, the only clue available without
fetching anything:

| The URL points at | Label |
|---|---|
| an image | `show image` (always, whatever the length) |
| a PDF | `download pdf` |
| another downloadable file | `download` |
| anything else | `open <field>` |

The full address stays in the link and its tooltip. `…/paper.pdf#page=3` downloads;
`…/pdf/browse` opens.

### Identifiers

Values recognizable as persistent identifiers link to their canonical resolver, so a
bare `10.1257/aer.20190623` becomes clickable without the data carrying a URL. The
**displayed text is always the identifier** — only the target is derived, and it is
never collapsed the way a long URL is. Resolved links look exactly like URLs that
came with the data; their tooltip names the scheme. Nothing is fetched while
rendering.

Recognized: **DOI**, **ORCID**, **arXiv**, **PMCID**, **PubMed**, **RePEc** (EDIRC),
**OpenAlex**, **ROR**, **ISSN**, **ISBN**, **Wikidata**, **SSRN**, **Semantic
Scholar**, **Handle**, **VIAF**, **ISNI**, **GitHub**, email, and bare hostnames.

Detection is conservative, in three tiers: *self-identifying* values (a DOI, an
ORCID) link anywhere; ambiguous ones need the **field name** to match too
(`pmid: 12345678` links, `world_rank: 12345678` does not); distinctive patterns with
no name hint (a bare OpenAlex ID in a field called `id`) link only when ≥90% of the
column matches. Add a scheme by adding one row to the `LINKERS` table; set
**Auto-link IDs** to `off` to disable it (`links=0`).

### Images

A column of image URLs is shown as a **square thumbnail** — top right of a card,
sharing the top line with the title, or at the right of a full-width row. One size
for every record, scaling with the viewport (43–80px). The picture fills the square,
cropped **from the top** so portraits keep faces rather than midriffs. Clicking opens
the full image.

A value counts as a picture if it is an `http(s)`/protocol-relative URL ending in a
known image extension, a `data:image/…` URI, or *any* URL in a field named like a
picture (`photo`, `avatar`, `logo`, `thumbnail`, …). The **Card image field** select
offers every column holding at least one picture, and defaults to the first that is
*mostly* pictures — so a stray image URL in a column of notes never hijacks the
cards, but you can still pick it. Every other picture renders as a **show image**
link. A missing value gets no thumbnail; a URL that fails to load collapses its box.

Thumbnails are the one thing besides your JSON that the viewer fetches. They load
lazily and with `referrerpolicy="no-referrer"`, and switching the column off stops
them entirely; `data:` URIs never touch the network.

---

## Selecting and copying

Every record carries an unlabelled **checkbox in its bottom-right corner** — of the
card, or of the row in full-width view. **Double-click** one to tick every card on
the page at once, and again to clear them — the page, so under a filter it takes
exactly what the filter left, and with *Records per page* at `all`, everything.
Tick one and a bar appears at the right of the header, the search box giving up the
width for it:

```
                                   ▣ page  2 selected  ✕  [⧉S]  [⧉F]
```

The **page** box is that double-click as an ordinary control — for touch, which has
no double-click, and for the keyboard, which cannot make one. It reads like the
header checkbox of a table: ticked when the whole page is selected, part-way when
only some of it is, and clicking it takes or gives back the page.

**From the keyboard**, once focus is on any record's checkbox, **Tab** moves down the
records from one checkbox to the next — not through the links and expanders on each
card — wrapping at the end, and **Space** ticks the one it lands on. That makes
picking records a single pass with two keys. **Escape** steps back out of the run,
leaving what you picked. This works whether or not the [note](#notes) boxes are
showing; a checkbox in focus always means the record-picking pass.

The two blue buttons copy the selected records to the clipboard: **S** is the
*short* copy — plain text, carrying only the fields you
[chose for it](#choosing-what-the-short-copy-prints) — and **F** the *full* one,
rich HTML with every field the card shows. Their tooltips say which is which. **✕**
clears the selection.

**What is copied** is what the cards show: the same fields, in the same order,
honoring [switched-off fields](#switching-fields-on-and-off), the chosen title and
subtitle, and the picture column. Empty fields are left out, as on screen. Any
[note](#notes) on a record goes with it, last. Two things about the look of a card do
not travel: its [color](#card-colors), and [badges](#badges) on scalar values — with
their colors — and [dot scales](#dot-scales), which print as plain values — a nested badge field is printed as the nested field it is.

**The records come out in the order the page is sorted** — one rule, whether or not
a record is on screen at the moment you press the button. Change the sort and the
next copy follows it. A selected record that the current filters hide takes its
place in that order too, rather than being tacked on at the end, so narrowing the
view to find the next record to tick never disturbs the order of what you already
have.

**The selection follows its records, not their positions.** Filter, sort, page or
search all you like: what you ticked stays ticked, and a record hidden by a filter
stays in the basket until you untick it or clear. Changing the *main record array*
empties it — those records are gone. Selections are **not** written into the URL: a
shared link carries a view, not a basket.

**S, as text** — a block per record, blank line between, the title (and subtitle) on
top and the fields indented beneath. Values print in full, since text cannot hold a
link: a URL shown on screen as `open homepage` arrives as the address itself, and an
identifier as the identifier. Arrays of scalars stay on one line, arrays of objects
get a line each. Newlines inside a value become spaces — the page does not show
them as breaks, so neither does the copy.

```
Ada Lovelace — Analyst
  orcid: 0000-0002-1825-0097
  homepage: https://example.org/people/ada-lovelace/profile/page
  works (2):
    Note G — Memoirs, 1843
    Sketch of the Analytical Engine
```

### Choosing what the short copy prints

The metadata panel carries a **short copy fields** row directly under the display
toggles, marked with a small copy of the **S** glyph and working the same way: a
checkbox per field, **all** / **none** / **⧉** to set them in one go, and a count of
what is currently left out. Everything starts ticked.

Unticking a field removes it from the **S** copy only — the page is unchanged, and
so is the **F** copy, which always prints everything shown. A field switched off in
the rows above is in no copy at all, so its chip here is greyed out.

**⧉** — the copy glyph, as on the button that
[copies the filters in words](#copying-the-filters-in-words) — mirrors the page's own
field switches into this row: every field the cards show is ticked, every field
switched off above is unticked. The short copy then carries exactly what
the cards carry. It differs from **all** in what happens next — a field you switch
back on later stays out of the copy until you ask for it, rather than quietly
rejoining it.

Unlike the display rows, this one offers **the title and subtitle too**: they cannot
leave the card, but a short copy may well want neither. Untick the subtitle and the
heading is the title alone; untick the title and the subtitle stands by itself,
without its dash. Untick both and the block has no heading, so its fields sit at the
margin rather than indented under nothing — and a record with nothing left to print
contributes no block at all. **none** takes the heading out with everything else.

The choice rides in the URL as `h2`, exactly as the display switches ride in `h`, so
a link you share reproduces it.

**F, as HTML** — the cards, to paste into a mail composer and have them arrive looking
like the page: same borders, headings, key/value rows, chips, thumbnails and links.
Mail clients drop `<style>` blocks and class attributes, so every rule is written
inline and the rows are a table. Two differences from the screen: collapsible
sections are printed open, because an email cannot hold one, and the card layout is
used even in full-width view, because a mail column is narrow.

**F carries a text version too**, alongside the HTML, so a plain-text field pasted
into still gets something readable. That text is the *full* record — the short
copy's field choice belongs to **S** alone, and applying it here would let a paste
into a plain editor arrive narrowed, or empty.

The modern clipboard API needs a **secure context** — `https://`, the `127.0.0.1`
that `serve-json.sh` gives you, and, as it happens, `file://`, which browsers also
count as trustworthy. Over plain `http://` to another host it is unavailable and the
viewer falls back to the older copy path, which reaches the same two flavors; if even
that is refused the button flashes red instead of green. Either way the result is
also announced in words — "Copied 2 records as text" — through a live region, since
a colour is no use to a screen reader and green against red is the pair colourblind
readers most often cannot separate.

---

## Notes

The **✎** button at the right-hand end of the header — last, so the selection bar
appearing does not move it — puts a note box on every record. It runs the full width
of the card, below every field and above the select box, which keeps its corner
however tall the note grows. One line to start with, growing as you fill it. No
caption: the box is the whole of it.

The button is green throughout — it is the notes' button, and green is the notes'
colour — and reads as the toggle it is: **outlined while the boxes are hidden, filled
while they are up**. The icon says what a click will do:

| Button | Meaning | What clicking does |
|---|---|---|
| outlined green, **✎** pencil and sheet | the boxes are hidden | shows them |
| filled green, **✎** | the boxes are up, nothing unsaved | hides them again |
| filled green, **↓** arrow | notes edited — or [badge](#changing-a-badge-by-hand) or [dot-scale](#dot-scales) values changed — since the last save | [downloads the JSON](#the-two-ways-out) with them written in |

The arrow means there is something to save, so an unsaved note — or a value changed
by hand — is visible from the header and the way to deal with it is the same button.
Its tooltip says how many notes and changed values the download would write. Once the file is written the
arrow goes back to being the toggle, and stays that way until the next edit. The
darker green is only ever a hover, in every state, so it is never mistaken for one.

**A green N appears beside it** as soon as a note is written — the **S** and **F**
copies' own button, filled and white-on-colour like them, in the notes' green — and
copies the noted records as text, confirming itself with the same flash they use.
It is there only while the boxes are up and only while there is something to copy,
and copying never counts as saving: the arrow stays on the green button until the
file itself is written.

### A file that already keeps notes

Load one whose records carry a `notes` field of their own and the page opens **already
in note-writing**: the boxes are up, filled with what the file holds, and both actions
are on offer at once. That column is *adopted* rather than duplicated — the box is
that field, so it is not drawn as a row as well, and the JSON you download writes your
edits back into it. Clearing a note removes the field from that record.

The column stays a field of the data in every other respect: it keeps its filter
panel and its place in sorting, both reading the file **as loaded** rather than the
edits in the boxes, which is what unsaved means.

A `notes` field holding objects or arrays is data of another kind and is left alone —
it keeps its row on the card, and notes you write go beside it under the name
`notes (added)`, in the copies and in the JSON alike.

The card you are writing on is **washed in pale green** while the cursor is in its
box, so it is clear which note you are typing into on a wide grid of cards.

**While the boxes are up, Tab walks them and nothing else** — down the page from one
note to the next, wrapping at the end, shift-Tab back the other way. Writing notes is
the job at hand, and every link and control in between would otherwise take a turn.
**Escape** steps out; everything is still reachable by pointer; and hiding the boxes
gives ordinary tabbing back.

### One colour, one meaning

**Green is notes, blue is the selection, and orange is loading**, and none of the
three borrows another's colour. The notes button is green, its boxes are bordered in
the same green, and a card wears it while you type into that card. Selected cards,
their checkboxes and the two copy buttons are blue, and a copy confirms itself with a
lighter shade of that blue rather than a green tick. The **⧉** button that copies the
[filter description](#copying-the-filters-in-words) is neither a selection nor a
note, so it takes neither colour: a plain button whose confirmation is its glyph
darkening against a pale grey, not a colour it has no business wearing.

**The two ways in wear two shades of the one orange** — the deeper for the file,
the amber for the URL — so the pair is told apart by hue before the labels are read.
They wear them in both places that load: on the empty screen and in the
**load JSON** row of the metadata panel. Orange is loading and nothing else, which is
why neither button takes the selection's blue any more.

### The two ways out

**N copies the notes as text.** It is the [short copy](#choosing-what-the-short-copy-prints)
of every record that carries a note — in the order the page is sorted, like every
other copy — with the note added as a final `notes` field. A note's own line breaks
are kept, indented to hang under the value; every other field is formatted exactly as
the **S** button formats it.

```
Ada Lovelace — Analyst
  orcid: 0000-0002-1825-0097
  notes: check the 1843 date against the Menabrea
         translation
```

**The green arrow downloads the file itself**, as JSON, **under the file's own
name** (`econ_departments.json`) — what comes down is what went up, ready to be put
back where it came from; the browser adds its own `(1)` if the original is still in
the download folder. It is the file you loaded and nothing else: every
wrapper key, every sibling array, and every record whether or not the filters show
it. The only differences are what you changed. The notes are written into the
records of the array on screen, and **only where a note was actually written**: a
record with no note has no `notes` field added; a note cleared on an
[adopted column](#a-file-that-already-keeps-notes) takes the field away again. Any
[badge value changed by hand](#changing-a-badge-by-hand) is in its record as it now
stands. The file is re-serialized with two-space indentation, so its whitespace may
differ from the original's. Downloading is what marks the notes and changes saved.

**Ctrl+S / Cmd+S does the same.** The browser's own *Save* would write out the viewer
page, which holds none of the data; the key is taken instead and downloads the JSON
file, notes and all, exactly as the green arrow does — from anywhere on the page, a
note box included, and whether or not anything is unsaved (with no notes it is simply
the file as loaded). Notes and hand-changed badge and dot-scale values are the only
things the viewer changes in the data; filters, sorting and display settings live in the URL,
not in the file. The browser's
*File → Save Page As* menu item cannot be intercepted by a page and still saves the
HTML.

**Both record-copy buttons carry the notes too**, without being asked. Untick `notes`
in the short-copy field row to keep them out of **S**; the **F** copy prints
everything, notes included, with the line breaks preserved. Where a `notes` field of
the data cannot be adopted, the added one is labelled `notes (added)`, so the two
never merge.

Notes are **not** written to the URL, and they do not survive a reload — they are the
reader's own marks on a view, not data. The same goes for badge values changed by
hand. Consequently:

- Leaving the page with unsaved notes or changes raises the browser's own "leave site?" prompt.
  That dialog belongs to the browser: a page cannot put *download* and *discard*
  buttons in it, so all it can do is give you the chance to stay.
- The actions this page performs itself **can** offer the choice, and do. Loading
  another file, dropping one on the window, or changing the main record array asks
  first — saying how many notes and changed values are at stake — and offers to
  download the JSON, discard the changes, or cancel.

---

## Shareable URLs

Every filter, sort and display change is written back into the address bar via
`history.replaceState`. **Copy the URL at any moment and it reproduces the view.**
What it does not carry is deliberate: the selection, notes and hand-changed values
(they belong to the records, not the view), and the panel's fold and width (they
belong to your screen).

| Parameter | Meaning |
|-----------|---------|
| `file` | Path or URL of the JSON to load |
| `rec` | Record-array key (only when the file has more than one array) |
| `q` | Global search query, [quotes and all](#search) |
| `qm` | The search box's [matching mode](#search): `terms` for any-word, `whole` for whole-field (omitted in the default exact-text mode) |
| `sa` / `sd` | A sort level, ascending or descending. Repeatable — levels apply in the order they appear |
| `sla` / `sld` | The same, by [last word](#sorting) |
| `ps` | Records per page; omitted when `100` |
| `view` | `cards2` / `cards3` for cards in at most two / three columns, `full` for full-width records |
| `links` | `0` disables identifier auto-linking |
| `t` / `st` | Card title / subtitle field |
| `img` | Card image field; empty (`img=`) means explicitly none |
| `cf` | [Card color](#card-colors) field |
| `cc=<color>~<value>,…` | Colors that differ from the defaults: a palette position (`0`–`b`), `-` for none, or 3-/6-digit hex without `#` |
| `badges` | `0` turns [value badges](#badges) off |
| `sc=<fields>` | Fields drawn as [dot scales](#dot-scales) |
| `page` | 1-based page number |
| `f.<field>=a,b,c` | Selected values for `<field>` |
| `p=<fields>` / `m=<fields>` | Fields whose "not missing" / "missing" box is set |
| `f<n>.<field>`, `p<n>`, `m<n>` | The same, for [saved filter set](#combining-sets-of-filters-with-or) `<n>` |
| `h=<fields>` | [Switched-off fields](#switching-fields-on-and-off) |
| `h2=<fields>` | Fields left out of the [short copy](#choosing-what-the-short-copy-prints) |

Anything repeatable is **packed into one parameter**: the field name appears once
however many values are selected, and flags name their fields instead of repeating
`=1`. A comma inside a value is percent-encoded (`Ecole%2C+Paris`), so the separator
can never be confused with the data. Only sort levels stay one per parameter —
packing them would lose their order.

Links written before August 2026 used a longer spelling (a repeated `f.<field>` per
value, `p.<field>=1`, `title`, `sub`, `sort`/`desc`/`last`, `__none__`). Those are
still understood; opening one rewrites it in the short form.

```
?file=authors.json&q=harvard&ps=all&m=phd_year&f.status=verified,student
```

→ load `authors.json`, show all matches for "harvard" among verified-or-student
authors whose `phd_year` is missing.

---

## Self-contained & private

One HTML file; no external scripts, fonts or stylesheets. All processing is
client-side — the only requests are the JSON you choose and, if the dataset has an
image column, the thumbnails. Files opened via the picker or drag-and-drop never
leave the browser. The only thing kept between visits is the panel width, in the
browser's local storage. Copy the file anywhere and it works offline. Copying records to
the clipboard is likewise local: the two buttons build both flavors in the page and
hand them to the browser.

## Notes & limits

- Built for "browse and slice", and comfortable well past the tens of thousands.
  Filtering and faceting are roughly `O(records × active filters)` per change (plus
  the values held in nested fields — see below), and
  the search box waits for a pause in typing on large datasets. Work is only redone
  when its inputs change: paging, and any other change that alters neither what
  matches nor the order, reuse what is already computed. Measured on 100,000 records
  × 10 fields: a page turn ~3 ms, a filter change 35–235 ms, changing the sort
  ~150–180 ms. A million records is another matter — sorting one is seconds.
- The per-field value list shows at most 1000 entries — narrow with the type-ahead.
  Only the drawing is capped: **all** / **none** still take the whole list.
- A "scalar" field must be scalar in **every** record, or it is treated as nested:
  filterable on its values, but not sortable and not offered as a title or subtitle.
- A nested field's values are walked once per record, at load, and kept. Counting
  them is still work per change, growing with the number of distinct values a record
  holds rather than with the number of records alone. Measured with one nested field
  of 4-property objects: 5,000 records × 100 objects each loads in ~140 ms and a
  filter change takes 5–25 ms; 100,000 records × 5 objects, ~270 ms and 20–70 ms.
  Switching a heavy nested field off stops its values being counted at all.
- Identifier, image and long-text detection are heuristics keyed on value shape and
  English-language field names; each has an escape hatch (a `LINKERS` row, the image
  picker, the field switches).
- Field order follows JavaScript key order, so purely numeric field names sort ahead
  of the rest regardless of their position in the file.
- For `file://` use, only the picker and drag-and-drop work.
- A copied selection is a snapshot of the display, not of the data: it holds what
  the cards show, not the fields you switched off, and no JSON structure. The short
  copy narrows that further, to the fields ticked for it.
- [Notes](#notes) and values changed by hand ([badges](#changing-a-badge-by-hand),
  [dot scales](#dot-scales)) live
  in the page, not in the file or the link. Download the JSON (the green arrow, or
  Ctrl/Cmd+S) before you close the tab; nothing else will keep them.
- Badge detection is a heuristic like the others, with fixed thresholds; **Value
  badges** = `off` is its escape hatch. The card-color palette is fixed at twelve
  colors, and a link names them by position.

## Files

- `json-browser.html` — the viewer; everything is inside it.
- `serve-json.sh` — serves the viewer with a given JSON file and opens it.
- `example.sh` — sample invocation with a preset view.
- `readme.md` — this document.
- `tests/` — the test suites; `tests/run.sh` runs all of them. Needs node and
  python3, plus Chrome for the ones that drive the real page. See
  [tests/readme.md](tests/readme.md).

Fixtures, each exercising one rule and its near-misses:
`link-test.json` (identifier schemes), `image-test.json` (thumbnails, crop, picker),
`sort-test.json` (surnames, one-word names, missing values),
`text-test.json` (long text, embedded newlines, wrapper metadata),
`messy-test.json` (hostile shapes: a primitive among the records, a `__proto__`
field name, an empty field name, mixed arrays),
`copy-test.json` (everything the two copy buttons have to render: subtitle,
identifier, collapsed URL, thumbnail, long text, empty field, nested arrays),
`notes-test.json` (a file that arrives with a `notes` column of its own, to be
adopted),
`many-test.json` (1100 distinct values in one field — one more than a filter panel
draws, so **all** has something to reach past),
`nested-test.json` (filtering on nested fields: arrays of scalars and of objects, an
object holding an array, a repeated value, the several ways of being empty, a field
that is a scalar in one record and an array in the next),
`color-test.json` (card colors and badges: a field to color by with one record
missing it, scalar and nested badge fields and their near-misses — a two-word value,
values that never repeat, an array of objects — a whole-number field for the dot
scale, and a second record array).
