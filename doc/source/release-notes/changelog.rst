=========
Changelog
=========

The changes of every released build of the 2.0 line, newest first. Each entry
is one change an administrator or an integrator can notice; the categories and
the markers (**config**, **reindex**, **api**, **upgrade**) are explained in
:doc:`release-notes`. The version in a heading is the bundle a deployment
installs, the date is its release date.

Unreleased
----------

- Changed: browsing without a query lists the oldest records first, records
  without a dating last; it used to be alphabetical. A section, or with its
  ``DEFAULT`` key all of them, can keep another order with the new
  ``defaultSort:`` map of ``searchConfig.yaml`` (:doc:`../admin/search`,
  "Result ordering"). A query is still ranked by
  relevance. The search response names the order applied as ``sort``.
  **config** **api**
- Changed: links, buttons, highlights and focus take shades of the
  deployment's ``primaryColor`` (its ``main``) instead of the UI library's
  blue, so a light primary colour also weakens the contrast of link text
  (:doc:`../admin/configuration`, "pageTemplate.yaml").
- Changed: the record page's panes - tree, description, scan - run to the
  window's edges, and the tree and the description fold away from their own
  header rows. On a phone the description and the scan are shown one at a
  time, picked in a bar at the bottom, and the tree opens over them. The
  description of a record with a scan shows its first page's thumbnail and
  how many more pages there are; a tap on it opens the scan.
- Changed: a fund's link to its records is a button among the record's
  actions, "Seznam archiválií", so a phone has it in its bar of actions.
  The actions stand at the right end of their row; beside a scan they have
  a row of their own above the description, under the fold button's.
- New: the record page's address names the page of the scan being shown
  (``?file=``), so a link to a record can open its scan at a given page, on
  a phone in the scan's view. A phone's address names the page while the
  scan's view is open and no page in the description; opening the scan is
  a step in the history, so Back returns to the description.
- Changed: on a phone the header is the logo alone. The sections and the
  language are in a menu, a sidebar opened from the right end of a bar at
  the window's bottom,
  the order basket beside it once it holds something. A record's actions -
  find related, cite, order - are in a bar of their own above it, with steps
  to the previous and the next record of the same level. The search
  filters open from the bar in a sidebar instead of standing above the
  results, and the pages, the order and the page size of the results are in
  a bar above it. A swipe to the left opens the menu and a swipe to the
  right the tree or the filters, each closed by the swipe back; not over a
  scan, which the finger moves.
- Changed: the viewer's controls float over the scan, and a record of several
  pages is turned in its page list. The page is shown on its own blurred
  colours instead of a flat grey, zooms deeper and turns with two fingers.
  On a phone the controls are at the viewer's bottom.
- New: the description tree keeps the rows above the open branch at its top
  while the branch scrolls, ends a long name in an ellipsis instead of
  scrolling sideways, and has a button that brings the open record back into
  view.
- New: a record's fund and the institution keeping it are named above the
  record's name, as links, rather than among its description items.
- New: orders of archival records, as in the old portal - "Order" on a
  record's page, a basket in the header and an order form per archive. Off
  unless ``webResources.order`` names an ``order.yaml`` - the shipped
  ``application.yml.template`` does, an existing ``application.yml`` has to
  be given the key; the order itself is taken by the deployment's order
  service, which the reverse proxy must publish at ``/api/orders``
  (:ref:`orders`). Which records offer "Order" is set in ``order.yaml`` by
  ``itemTypes`` and by ``rules`` of items a record must and must not carry,
  the successors of the old portal's ``orderItemTypes`` and ``orderRules``.
  **config** **api**
- New: ``commitUrl`` in ``order.yaml`` names an address where a sent order is
  completed in another application; the portal opens it in a new tab with the
  order number appended (:ref:`orders`), and its order form asks for no name,
  e-mail or phone. The UI configuration carries it as ``orderCommitUrl``.
  **config** **api**
- New: the pager of the search results can skip ten pages back and forward,
  as in the old portal.
- New: the pager is repeated below the search results, as in the old portal;
  using it there returns to the top of the list.
- New: a "Clear filters" button in the search sidebar removes every active
  filter at once, as the old portal's did.
- New: the first release of the second generation of the portal.
  :doc:`whatsnew-2.0` describes what it brings compared to the old portal,
  :ref:`upgrading-from-old-portal` what a deployment of the old portal has to
  change.
