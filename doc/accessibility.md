# Accessibility (přístupnost)

ARON is deployed by public-sector bodies (state and regional archives). Those
deployments are legally required to make the portal accessible and to publish an
accessibility statement about it. This chapter documents what the platform does
technically, what it does not do yet, how conformance is verified and kept, and
what remains the deployment's own responsibility — so a customer can write a
truthful statement instead of guessing.

**This document is evidence, not a conformance certificate.** It records the
current state and the method; the legally binding statement is published by the
deployment (see §7), and its wording should be reviewed by the customer's legal
department.

## 1. Legal frame

| What | Reference |
|---|---|
| Czech act on the accessibility of public-sector websites and mobile applications | zákon č. 99/2019 Sb. |
| EU directive it transposes | (EU) 2016/2102 |
| Technical standard | EN 301 549, whose web chapter references **WCAG 2.1 level AA** |
| Statement model | Commission Implementing Decision (EU) 2018/1523 |

Practical consequences for ARON:

- **Target conformance level: WCAG 2.1 AA.** Newer EN 301 549 revisions align
  with WCAG 2.2 AA; new work targets 2.2 where it costs nothing extra, so the
  platform does not have to be reworked when a deployment's obligations move.
- The deployment must **publish an accessibility statement** listing the parts
  that are not accessible, with reasons (§7 and the appendix).
- The statement must be **reviewed regularly** — treat "at least annually and
  after every significant UI change" as the internal rule.

## 2. Scope

| In scope (this repository) | Out of scope (deployment / other systems) |
|---|---|
| `aron-ui` — the new portal UI (`/api/v1` client) | Deployment-configured content: portal name, page template texts, news, help pages, logo |
| The SPA shell served by `IndexController` (language, deployment prefix) | Digitized archival objects (scans, PDFs) — see §6 |
| API-provided texts that reach the UI (facet labels, section labels) | The old portal UI (`aron.git`, frozen — bugfixes only; not brought to AA) |

The **old API and the old UI are not part of the conformance target**: they are
frozen, and a deployment that still runs the old portal must state that
separately.

## 3. What the platform does today

Architectural properties that carry most of the accessibility weight:

- **Fluent UI v9 as the component base** — its interactive components (buttons,
  checkboxes, selects, dropdowns, message bars) ship with keyboard operation,
  focus handling and ARIA roles, so the portal does not re-implement widgets.
  Custom widgets are built from native elements wherever possible: the dating
  slider is two native `range` inputs, so it is keyboard-operable by
  construction.
- **Document language is real and dynamic** — the shell carries `<html lang>`
  and `src/i18n/index.ts` updates `document.documentElement.lang` when the user
  switches language (pinned by `language.test.ts`). Language names inside the
  switcher carry their own `lang` attribute (WCAG 3.1.1, 3.1.2).
- **Landmark structure on every page** — `<header>`, labelled `<nav>` regions
  (main menu, breadcrumbs, pagination, type counts), `<main>`, `<footer>`. The
  pager stands above and below the search results as two landmarks with
  different names, so the landmark list tells them apart.
- **Semantic relationships instead of visual-only cues** — the archival
  description tree uses `role="tree"`/`treeitem` with `aria-level`,
  `aria-expanded` and `aria-selected`; the breadcrumb strip is one labelled
  `<nav>` around an ordered list whose last step carries `aria-current="page"`
  (a record continues that same trail rather than opening a second one, so a
  screen-reader user hears one location); pagination marks the current page with
  `aria-current="page"`; the language menu offers `menuitemradio` options with
  `aria-checked`, each naming its language in that language (`lang`), so the
  choice is readable rather than guessed from a flag.
- **All search state lives in the URL** (query, filters, page, size, sort).
  Results are reachable by a shareable link, survive reload, and nothing depends
  on a timed interaction (WCAG 2.2.1).
- **No function needs a drag** (WCAG 2.5.7) — the only draggable controls, the
  splitters between the record page's panes (`layout/Splitter.tsx`), are
  focusable `separator`s carrying their pane's width as a value that the arrow
  keys and Home/End move, so a pane can be resized from the keyboard alone
  (2.1.1). The widths are remembered, so nobody has to set them twice.
- **The description tree positions itself without stealing focus** — a record
  opened by its own URL sits anywhere inside its fund, so the tree scrolls its
  own pane to put the open record in the middle. It scrolls the pane, never the
  document, which would take the header out of view, and it moves no focus: the
  route change has already parked focus on the main region. A "Show the open
  record" button in the tree's header row does the same on demand. While a
  branch scrolls, the rows of its ancestors stay pinned at the top of the pane
  (CSS `sticky`: the document order, and so the reading order, is unchanged).
  A row is one line: a long name ends in an ellipsis, but the full text stays
  in the document, so it is the tree item's accessible name; the pointer gets
  it as a tooltip, and a sighted keyboard user widens the pane with its
  splitter.
- **No CAPTCHA, no session timeout, no auto-playing media** in the public
  portal, so the whole family of criteria around those does not arise.
- **Responsive layout** — on a small screen (narrower than 861 px **or shorter
  than 601 px** — a phone held sideways; `src/layout/breakpoints.ts` is the
  single definition) the search page keeps its search box above the results
  and has its filters in a sidebar opened from the bar's "Filters" button
  (`aria-expanded`, its name giving the number of filters applied; the same
  button closes it, as do Escape and the sidebar's "Show N results" button,
  and the focus returns to it; the page under the sidebar is `inert`). Held
  upright, a phone has the results' controls in a bar above that one, a
  `navigation` landmark in place of both pagers: a step to either side, a
  native select of every page ("3 / 343", named "Page"), and one button that
  opens the order and the page size in a popover, which takes the focus and
  gives it back. After a change the list is shown from its head, the focus
  left on the bar. Besides,
  the header is the logo alone, so that a row of wrapped tabs does not take a
  phone screen's height from the content (WCAG 1.4.10 reflow; verification
  pending, see §4). The sections, the language and the order basket move to a
  bar fixed at the window's bottom, within the thumb's reach: "Menu" at its
  right end, a button inside the main-navigation landmark ("Main menu")
  (`aria-expanded`) opening a sidebar over the page, a dialog of the same
  name with a menu of the section links (the current one marked
  `aria-current` and highlighted; each section's colour is a stripe at its
  row's edge, never behind the name) and, under it, a "Language" group of
  buttons: the code alone to read, the name the language in full with the
  code ("Čeština (CS)", WCAG 2.5.3), the one in effect `aria-pressed`. The
  sidebar has the header's colours and is as tall as its content. The page
  under it
  is `inert`; the same button closes it, as do Escape and a tap on the
  dimmed page, and the focus returns to the button. A swipe to the left
  opens the menu too, and a swipe to the right the page's own sidebar (the
  tree, the filters), each closed by the swipe back (`layout/swipe.ts`) -
  only a shortcut: every sidebar has its button in the bar (WCAG 2.5.1),
  and the swipe is left alone where the drag belongs to what is under the
  finger - the scan, a text field, anything that scrolls sideways. The
  touch is only observed, so scrolling and the browser's own gestures work
  as before. The basket is left of
  it once it holds something. A page puts its own items at the bar's left,
  as the record page does its views (`AppBar`), in a group named apart from
  the navigation. The record page's panes each scroll on their
  own so the page itself does not, but **only on large screens**: on a small
  one the page shows one view at a time (see "Record page" in §4), and in the
  description the document scrolls again, because a viewport-tall frame at
  400 % zoom (or on a phone, in either orientation) leaves the content almost
  no room. The frame never becomes one big inner scroller for that reason.
- **Errors are surfaced, never swallowed** — failed API requests appear in a
  visible error bar with the server's message, and a render crash produces a
  readable error page instead of a blank one. The error bar is a live region
  that stays mounted while empty, so a later failure is announced rather than
  only drawn.
- **The repeated header can be bypassed** — a skip link (first Tab stop) moves
  focus to the main region, which is also where focus lands after an in-app
  route change, so a screen reader reads the new page instead of staying in the
  old context (WCAG 2.4.1).
- **Real headings and named controls** — each page owns one `<h1>`, facets are
  `<h2>`-headed groups, and every input carries an accessible name independent
  of its placeholder (the dating fields and slider thumbs name their facet and
  which end of the range they set).
- **Asynchronous outcomes are announced** — filters and paging apply without a
  navigation, so the search page keeps one polite live region reporting the
  result count, the wait and any failure (WCAG 4.1.3). A page turn in the pager
  below the results brings the head of the results into view and moves the
  focus to the page heading with it, so the next Tab continues from where the
  view is rather than pulling it back down. The same holds for an
  action whose result is invisible: copying a citation, or a viewer link,
  reports itself in a live region rather than only changing a colour.
- **Footer links are deployment configuration, not code** — the accessibility
  statement, privacy information or contacts a deployment publishes come typed
  from `/api/v1/ui/config` (see §6).

## 4. Known gaps and the plan

Honest current state. Each gap names the criterion it belongs to, so the
statement can cite it (or so it disappears from the statement once fixed).

### Phase A — structural fixes — **done**

| Fixed | Criterion |
|---|---|
| Skip link past the repeated header, focusing the main region | 2.4.1 Bypass Blocks (A) |
| One real `<h1>` per page, `<h2>` per facet and per record section (Fluent typography renders `<span>` unless `as` is given, which is what hid this) | 1.3.1 (A), 2.4.6 (AA) |
| Accessible names on every input — search boxes, facet text filters, type-ahead, year fields and both slider thumbs (which name their facet and range end) | 3.3.2 (A), 4.1.2 (A) |
| One polite live region on the search page reporting count, wait and failure; the API error bar stays mounted so later errors are announced | 4.1.3 Status Messages (AA) |
| Focus moves to the main region on an in-app route change | 2.4.3 (A, practice) |
| Focus ring restored on the slider thumbs (`:focus-visible`) | 2.4.7 (AA) |

The slider needs no `aria-valuetext`: its value *is* the year, which is what a
reader should hear.

**Structured search results** (added with the feature, same criteria): a record
delivered as a structured presentation is a list item with a real `<h3>` whose
link leads into the record; referenced values are their own links, and the
thumbnail is a third, separately named one. The old portal wrapped the entire
card in one link and nested the value links inside it (invalid markup, 4.1.2,
and unreachable targets by keyboard) — the new card deliberately is not a link.
Field codes carry no meaning, so a field whose prefix is not shown announces the
deployment's configured `label` instead (1.3.1); the `" | "` separators between
fields are `aria-hidden`, being visual chrome rather than content. Record and
field icons are decorative (`alt=""`) — the heading already names the card.
Still the deployment's own responsibility: the **contrast** of the colours it
configures in `resultLayout.yaml` (1.4.3), which is Phase C territory, and
giving every styled field either a `prefix` or a `label`.

**Advanced search** (added with the feature): the "All filters" dialog is a
real modal (Fluent `Dialog`: focus trapped, Escape closes, focus returns to the
opening button), titled, with every facet a labelled `group` under its own
heading and the deployment's description as visible text rather than a
tooltip (3.3.2). Its draft is searched as it changes and the outcome - count,
wait, failure - is announced in a polite live region inside the dialog, where
the reader is (4.1.3); the Apply button names the count too, so the outcome of
the action is in its name. The test renders the view without the frame, so it
checks the whole document with axe's page-landmark rule off.

**Digital object viewer** (added with the feature): scans are content images
whose accessible name is the page's label — the pixel content itself is
inherently visual, and the download of the original is the equivalent-access
path (1.1.1 scoped honestly; the portal cannot transcribe archival scans).
Every control is a real button or link with a name — the viewer uses none of
OpenSeadragon's chrome (its tooltips are English-only and its buttons unnamed
images). The names double as tooltips, but a tooltip needs a hover or a keyboard
focus and a finger has neither, so the toolbar also carries a pinned "What the
controls do" button opening a popover that lists every command with its icon
and name plus the keyboard hint — the explanation is on every device, not only
where a pointer hovers (3.3.2 / 2.5.x in spirit). Panning and zooming have keyboard equivalents (2.1.1): OpenSeadragon's
own arrow/plus/minus keys while the canvas region has focus, and page turns on
the rest of the page (arrows, PageUp/Down, Home/End) — a visually hidden
paragraph tied to the canvas by `aria-describedby` explains the split. Page
turns keep the pathname (the current file is a `?file=` search parameter), so
the route-change focus move never steals focus from the button under the
reader's finger; a polite live region announces "Page n of m", copy-link
confirmation and load failures (4.1.3). The controls float over the scan in
bubbles whose ground is the viewer's grey at 85 % opacity, blurred, so their
contrast barely depends on the scan beneath (1.4.11; to be verified in Phase
C). A record of several pages has a page list at the right edge, headed by the
page controls - a group named "Turning pages" - while the toolbar keeps the
rest; a single page has no page list, and on a narrow screen, where the list
would take the scan's width, the toolbar turns the pages itself. On a small
screen the toolbar sits at the viewer's bottom, within the thumb's reach; it
stays first in the document, so the tab order there runs toolbar, then scan,
against the visual one. The current
thumbnail carries `aria-current`; thumbnails are decorative (`alt=""`) with
the visible page number as the row's name. Gallery thumbnails on the record
page are links named "Page n: object" (2.4.4). A corner of the canvas carries
the attribution (dedication + license) on a translucent overlay whose own dark
ground keeps its contrast independent of the scan beneath (1.4.3); its links
are ordinary anchors in the tab order. Around the page, a blurred copy of its
thumbnail replaces a flat grey; it is decoration, `aria-hidden`. Two fingers
turn the page as well as zoom it (only once they have twisted past a
threshold, so an unsteady pinch does not); the toolbar's rotate buttons do the
same with a single pointer (2.5.1). The record page
embeds the same viewer beside the
description when a record is digitized — beside it from 1280 px up, and on
medium viewports (861–1279 px) above it in one scrolling right column, since
three side-by-side panes would squeeze the viewer into an unusable sliver
with overlapping controls (1.4.10 reflow); on a small screen (narrow, or
shorter than 601 px) it is a view of its own (see "Record page" below). The
viewer's own page takes the whole viewport above the bar at the bottom on a
short screen, so that a phone
held sideways shows the scan on every row once the header is scrolled away.
Page-turn keys are scoped to the
viewer itself when embedded (arrow keys must keep scrolling the description and
walking the tree beside it), while the viewer's own page — whose whole surface
is the viewer — handles them document-wide. Where the browser has a Fullscreen
API the toolbar also offers a real fullscreen toggle (`aria-pressed`, its name
changing to "Exit full screen"; Escape leaves it, which the browser announces
itself) that takes the whole viewer — toolbar, rail and canvas — so the scan
gets the screen and the controls stay reachable; iPhone Safari has no such
API, so no control appears there and the short-viewport layout above is what
serves that reader. The two commands are named apart: "Open on its own page"
routes to the viewer page, "Full screen" is the browser's.

**Record page** (reworked with the panes): from 861 px up the tree, the
description and the scan are panes running to the window's edges, each with
its own scroll area. The tree and the description fold away from a button in
their own header row ("Hide the archival description tree", "… column"),
separate from the splitter's `separator` widget; a folded pane leaves a narrow
strip whose single button, named "Show …" and carrying the name as a tooltip,
brings it back, so nothing folds beyond reach. In the description's header
row the record's actions drop their visible labels while the description is
narrow; each keeps its accessible name, and the tooltip that shows the label
is not announced a second time. "Order" keeps its label. Above the record's
name, its fund and the institution keeping it are links; an icon tells a
sighted reader which is which, and the server's label ("Fund",
"Institution") is the link's accessible description, shown as a tooltip too.
On a phone held upright the record's actions leave the description for a bar
of their own above the bar at the bottom, in the page's colours and as in a
description pane's header row, at the bar's right. A phone has no pointer to
show a bare icon's tooltip to, and no room for three labels: "Order" stays
out with its label, the others wait under their whole labels in a menu
("More actions for …"), the related search a link there too. Focus returns
to the menu's button when the citation dialog closes. A refused order is
reported on the bar's top edge. At the bar's left two links step to the
record before and after this one among its siblings in the tree, each named
with the record it leads to ("Previous record: …"); where there is none the
step is a disabled button that says so. On a short
screen they stay in the description, and the scan view has no such bar.
On a small screen (narrow, or shorter than 601 px) nothing folds and nothing
is dragged: the page shows one view at a time - the description, or the scan
filling the screen above the bar - picked in a tab list ("Record views") the
page puts into the bar at the bottom, before the basket and the menu. The tree
opens from the same bar as a drawer filling
the screen above it but a narrow margin. A modal dialog would take the bar out
of reach too, so the drawer is a dialog that is not modal, and the page holds
the reader instead: while it is open everything but the drawer, the bar and
the error bar is `inert` (header, breadcrumbs, the page beside it, footer -
`AppChrome.inert`), out of reach of focus, the pointer and assistive
technology alike. Focus moves into the drawer as it opens. The button that
opened it says so (`aria-haspopup="dialog"`,
`aria-expanded`) and becomes its Close button, its name changing with its
visible label ("Close the archival description tree"). Escape closes it too, so
does a tap on the dimmed page, and it closes by itself once a record or a
view is picked.
The description keeps where the reader was in it while they look at the scan.

**Home page entry points and footer band** (added with the feature, same
criteria): each configured group is a `<section>` named by its own `<h2>`, so a
reader is told what a set of links is for (1.3.1, 2.4.6). A tile *is* one link
and contains no other interactive element — the opposite of a result card, whose
own links would end up nested inside it — so the whole tile is the target, which
only helps 2.5.5/2.5.8. A tile's second line is visible text, not the old
portal's hover-only `title` (invisible to touch and to the keyboard); tile
pictures and link marks are decorative (CSS background, or `alt=""`), the label
being the accessible name (1.1.1). The deployment's footer columns sit **inside
the frame's one `<footer>`** - the page's single `contentinfo` - so there is one
footer landmark and the columns need no label of their own; that is also where
the links a deployment must publish live. Prose links inside a sentence are real
anchors built from server-resolved runs — configured markup never reaches the
page, so this gate keeps covering the whole of it (4.1.2). Still the
deployment's own responsibility, and Phase C territory: the **contrast** of
white label text over the `primaryColor` band and over any photograph it
supplies (1.4.3).

**Orders** (added with the feature): "Order" on the record page is a real
button whose name carries the record's; adding and removing are announced in a
polite live region (4.1.3), a refusal as an alert beside the button. The
basket button in the header names the number of records it shows (2.5.3) and
is present on a small screen too, in the bar at the bottom, where its name
("Order basket: 1 record") also holds its visible word "Basket". Basket, order form and the confirmations
are Fluent dialogs (focus trapped, Escape closes; the confirmations are alert
dialogs). The focus is returned by hand where Fluent cannot do it: to the
control that opened a nested dialog, or - when that control removed itself, as
a sent or emptied group does - to the basket's Close button, because a focus
that falls behind the basket makes the focus management hide the basket from
assistive technology (2.4.3). Each basket group is a named region with its own
heading; the access-type select and the remove button of an item name the
record. The form's fields are labelled `Field`s with their purpose declared
(`autocomplete` name, email, tel - 1.3.5); mistakes are shown after the first
attempt to send, as text tied to the field (3.3.1), and the first faulty field
takes the focus; sending is confirmed (3.3.4) and its outcome - sent, refused,
and why - is announced where the reader is. Where the deployment names an
address at which a sent order is completed (`commitUrl`), it is opened in a
new tab - the one place the portal changes the reader's context on its own
(3.2.5 is AAA; the order was confirmed just before, and the basket may still
hold other orders) - and the announcement carries a link to the same address
whose name says that it opens a new tab, for a browser that blocked the tab
and for a reader who did not notice it. While an order is on its way the
buttons stay focusable. The test renders header and record page without the
frame, so it checks with axe's page-landmark rule off; jsdom gives elements no
box, so it supplies one (`src/test/layout.ts`) - otherwise nothing in a dialog
opened from the header is focusable and the test would see less than a reader.

### Phase B — permanent automated gate — **done**

Two checks run in the Maven `test` phase (so also on CI, and skipped together by
`-DskipTests`):

- **ESLint with `eslint-plugin-jsx-a11y`** (`aron-ui/eslint.config.js`, the
  module had no linting at all before): a missing label, a role misuse or a
  handler on a non-interactive element fails the build. Warnings fail too
  (`--max-warnings=0`), so a suppression has to be written down with its reason
  instead of accumulating silently. Formatting is deliberately not linted — it
  is not what breaks a screen reader.
- **axe-core over rendered markup** in the vitest suite via
  `expectNoA11yViolations` (`src/test/a11y.ts`), asserted for the application
  frame, the home page with its tiles and footer band, and every facet kind. jsdom has no layout engine, so colour contrast
  is explicitly disabled here and belongs to Phase C; what this does catch —
  structure, names, relationships, duplicate ids — is where regressions actually
  appear.

Setting the gate up also surfaced three React state-sync smells the rules flag
as cascading renders (`react-hooks/set-state-in-effect`). They were fixed by
adjusting state during render instead of in an effect, which is the documented
React pattern and removed one redundant render pass from the search box, the
facet filters and the description tree.

### Phase C — browser-verified checks + manual pass (partly done)

- **Browser run done** (Lighthouse 13, mobile 412 px, against the deployed
  `/aron/main/arch-desc`): accessibility 95 → the two findings below fixed;
  what jsdom cannot judge **passed**: colour contrast (1.4.3), target size
  (2.5.8), heading order, one main landmark, document language, link names.
  Findings, both now fixed and pinned by tests:
  - Fluent's `Dropdown` trigger (page size) had no accessible name — the visible
    label is now bound with `aria-labelledby` (Fluent's documented pattern).
  - The language buttons showed `CS`/`EN` but were named "Čeština"/"English",
    which speech input cannot address (2.5.3 Label in Name) — the name now
    contains the visible code.
- **Covered by construction, worth a browser look anyway** — the search
  sidebar's newer controls: the built-in facets' panels, the "include records
  without dating" checkbox (offered only where the count it names is not zero),
  the per-option explanations, and the relation picker. Each ships with an
  accessible name, real checkbox semantics rather than a clickable `div`, and —
  where a list rewrites itself as the reader types — a polite live region
  reporting how many options are offered (WCAG 4.1.3). The option explanations
  are the case worth noting: the old portal put them in a hover-only tooltip on
  a non-focusable element, so they reached neither keyboard nor screen reader;
  here the text is the checkbox's accessible description as well as a tooltip
  shown on hover **and** on focus. Contrast of the tooltip surface and the
  slider grip still needs the browser pass.
- **Still open**: reflow at 320 px / 400 % zoom, focus visibility through a real
  keyboard pass, the record detail page (the run covered a search page), and the
  home page's picture tiles and footer band — both put text on a deployment's
  own colour or photograph, which is exactly what jsdom cannot judge.
  Specifically for the popovers (language menu, page-size dropdown): moving
  focus *inside* them is Fluent's roving focus, which jsdom does not run, so the
  unit tests stop at "opens from the keyboard" — walking and choosing an option
  by keyboard has to be tried in a browser. The record page's splitter belongs
  to the same list: its keyboard resizing is pinned by tests, but the grip's
  contrast and its target size need the browser pass. The digital-object viewer
  too: jsdom has no canvas and the suite mocks OpenSeadragon, so the canvas's
  real keyboard behavior (arrows pan, +/- zoom), the toolbar's contrast over
  the image background, and zooming/rotating with a screen magnifier are
  browser-pass items.
- **Closed** — the search page's heading outline. It used to skip from the page
  title (`h1`) to a result card (`h3`), which axe reports as `heading-order`.
  The missing level was a real one rather than a numbering problem: the results
  are a section of the page and each card a subsection of *that*, and nothing
  said so. `ResultList` now heads the list with an `h2` that names it ("Search
  results") and labels the list itself with it; the heading is read, not seen,
  because the count is already on screen in the status line above and a second
  visible one would only repeat it. Result cards stay `h3`. `SearchView.test.tsx`
  runs axe over the whole page with no rule disabled, and walks the headings to
  assert no level is skipped.
- **Open, and bigger than a browser pass**: the description tree keeps
  `role="tree"` while every node is its own tab stop. An ARIA tree is expected
  to be one tab stop walked with the arrow keys (roving focus), so tabbing
  through a long fund is laborious today. This is a design change, not a fix,
  and is tracked here rather than done in passing.
- A **manual keyboard pass** (tab order, no traps, everything reachable) and a
  **screen-reader pass with NVDA** (the reference reader for Czech public
  administration) on the core journeys: search → filter → open a record →
  browse the tree. Record the result and the date in §5's log; that record is
  what the statement's "assessment method" field refers to.

### Phase D — the deployment's statement needs a home — **done**

The statement must be reachable from the portal, and a deployment publishes more
than one such page (privacy information, operator contacts). Rather than a
single hardcoded field, the UI configuration carries a **list of footer links**
(`pageTemplate.yaml` → `footer.links` → `/api/v1/ui/config`):

```yaml
footer:
  links:
    - code: ACCESSIBILITY                       # well-known role, UI labels it
      url: https://archiv.example/pristupnost
    - url: https://archiv.example/kontakt       # free link, own label
      label:
        cs: Kontakt
        en: Contact
```

A link is either a **well-known role** (`ACCESSIBILITY`, `PRIVACY`, `TERMS`,
`CONTACT`) that the UI labels in the reader's language, or a free link with its
own label — one string, or a per-language mapping the server resolves like every
other display text. A link with neither fails the startup, the way every other
configuration error here does.

Two consequences worth stating:

- ARON is **not always a standalone portal**. When it is embedded in a
  customer's own web presentation that renders its own footer, the deployment
  configures no links and the obligations belong to the host page — an empty
  list is a valid, deliberate configuration.
- The old portal's footer was raw HTML in the page template
  (`homepage.footerCenter`). Typed links replace it: the client never receives
  markup from configuration, so a deployment cannot inject scripts into the
  portal through it.

## 5. How conformance is maintained

Accessibility decays silently, so it is wired into the normal workflow rather
than audited once:

1. **Definition of done for every UI change** (CLAUDE.md, aron-ui invariants):
   the component is keyboard-operable, has an accessible name, uses a real
   heading/landmark where it structures content, and announces asynchronous
   state changes.
2. **Automated gate in the build** — `npm run lint` (ESLint + jsx-a11y) and the
   axe assertions in the vitest suite run in the `test` phase of the `aron-ui`
   module, i.e. in `mvn install` and on CI. A change that regresses structure
   does not build. New page-level tests should call `expectNoA11yViolations`.
3. **Periodic manual audit** — the Phase C keyboard + NVDA pass repeated at
   least annually and before a release that reshapes the UI. Results and dates
   go into the log below.
4. **Statement refresh** — after each audit the deployment updates its published
   statement (the act requires it to stay current).
5. **This chapter is part of the change** — when a gap in §4 is closed or a new
   one appears, it is edited in the same commit, like every other invariant in
   this repository.

### Audit log

| Date | Scope | Method | Result |
|---|---|---|---|
| 2026-08-19 | initial review of the search and record pages | source review (this chapter) | gaps recorded in §4 |
| 2026-08-19 | Phase A + D | implementation + component tests (skip link, footer links, facet naming) | §4 Phase A and D closed; B and C open |
| 2026-08-19 | Phase B | ESLint + jsx-a11y over the whole UI, axe over the frame and every facet kind | no findings left; the gate now runs in every build |
| 2026-08-19 | search page of the DEV deployment (`/aron/main/arch-desc`) | Lighthouse 13, mobile 412 px | score 95; contrast and target size pass; 2 findings (dropdown name, label in name) fixed the same day |
| 2026-08-21 | new surfaces of the relation filter (record-page action, sidebar constraint chips) | component tests by role and accessible name + axe (`related.test.tsx`) | no findings; the action is a real link, each chip has a named remove control |

## 6. Deployment responsibilities

Even a fully conformant platform can be deployed inaccessibly. A customer's
statement must cover these, because the platform cannot decide them:

- **Publishing the statement** — configure it as a footer link with the
  `ACCESSIBILITY` code (§4, Phase D). A deployment embedded in a customer portal
  publishes it on the host page instead.
- **Configured texts and documents** — page template texts, news, help pages and
  any linked PDF are the deployment's content; a non-accessible PDF stays
  non-accessible.
- **Logo** — supplied per deployment. The portal marks it decorative and keeps
  the portal name as a screen-reader heading, so a missing description does not
  break the page; a logo that carries information beyond the name needs that
  information in the configured portal name.
- **Structured-result layout** (`resultLayout.yaml`) — the colours it sets must
  reach 4.5:1 against the card background, and every field it styles needs
  either a visible `prefix` or a `label`: a field code says nothing to a reader
  who cannot see the layout. See the configuration chapter of the administration
  guide.
- **Primary colour** — configurable per deployment (`primaryColor`). The portal
  puts white text and icons on it, so the deployment that changes it owns the
  contrast: 4.5:1 for the header's text, 3:1 for large text and UI components
  (the default palette meets both). Its `main` shade is also the UI theme's
  brand colour: links are drawn in it, slightly darkened, on white, so a light
  primary colour fails the 4.5:1 of link text as well.
- **Section accent colours** — configurable per deployment (`menu` colours).
  They are used as a 4 px underline while the active item is also marked by its
  background, so they are not the sole indicator, but a deployment picking
  extreme values should check contrast.
- **Digitized archival objects** — scans of archival material are images of
  text. They cannot be made fully accessible without transcription, and the
  directive's exemption for **reproductions of items in heritage collections**
  (Art. 1(4)(f) of (EU) 2016/2102) exists precisely for this case. The statement
  should name this exemption explicitly, and, where transcriptions exist, say
  that they are offered.
- **Disproportionate burden** — if a deployment claims it for some part, the
  claim and its justification belong in the statement, not here.

## 7. Appendix: accessibility statement template (Czech)

Text for the deployment to publish (and link via `accessibilityUrl`, Phase D).
Placeholders in `«…»`; the enforcement/complaint route must be verified against
the current wording of zákon č. 99/2019 Sb. before publication.

```markdown
# Prohlášení o přístupnosti

«Název organizace» se zavazuje k zpřístupnění internetových stránek
«adresa portálu» v souladu se zákonem č. 99/2019 Sb., o přístupnosti
internetových stránek a mobilních aplikací.

## Stav souladu s požadavky

Tyto internetové stránky jsou částečně v souladu s normou EN 301 549
(WCAG 2.1 úroveň AA) z důvodu níže uvedených nedostatků.

## Nepřístupný obsah

- **Digitalizované archiválie** (naskenované dokumenty a jejich náhledy)
  nejsou plně přístupné. Jde o reprodukce předmětů z fondů kulturního
  dědictví, které nelze plně zpřístupnit bez pořízení přepisu; tento obsah
  je z působnosti zákona vyňat. Tam, kde je k dispozici přepis, je
  nabízen společně s obrazem.
- «Další zjištěné nedostatky — převezměte z technické dokumentace ARON,
  kapitola Accessibility, §4.»
- «Dokumenty PDF publikované organizací, pokud nejsou přístupné.»

## Vypracování prohlášení

Toto prohlášení bylo vypracováno dne «datum». Metoda: «vlastní posouzení /
posouzení třetí stranou», provedené kombinací automatizovaných kontrol
(axe, ESLint jsx-a11y), ověření v prohlížeči a manuální kontroly klávesnicí
a odečítačem obrazovky NVDA.

Prohlášení bylo naposledy revidováno dne «datum».

## Zpětná vazba a kontaktní údaje

Podněty k přístupnosti tohoto portálu zasílejte na «e-mail / adresa».
Odpovídáme do «lhůta» pracovních dnů.

## Postup pro vymáhání práva

V případě neuspokojivé odpovědi na podnět se můžete obrátit na
«příslušný orgán dozoru podle zákona č. 99/2019 Sb. — ověřte aktuální
znění a kontaktní údaje».
```
