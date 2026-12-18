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

- Fixed **upgrade**: moving from the old portal needs a new, empty database.
  The 2.0.0 documentation said the old portal's database is migrated in
  place; 2.0 cannot start on it, and its records arrive by Transfagent
  delivering them again. :ref:`upgrading-from-old-portal` describes the move.

2.0.0 (2026-12-18)
------------------

- New: the first release of the second generation of the portal.
  :doc:`whatsnew-2.0` describes what it brings compared to the old portal,
  :ref:`upgrading-from-old-portal` what a deployment of the old portal has to
  change. The entries below are the changes since the release candidate
  2.0.0-RC-1.
- New **upgrade**: required versions - PostgreSQL 15 or newer and
  Elasticsearch 8.19 or 9.x, the oldest versions their vendors still support;
  a later release raises them as versions reach their end of life. An
  installation on older versions upgrades them first; see
  :ref:`upgrading-minimum-versions`.
- New **config** **api**: orders of archival records, as in the old portal -
  "Order" on a record's page, a basket and an order form per archive. Off
  unless ``webResources.order`` names an ``order.yaml``; the shipped
  ``application.yml.template`` does, an existing ``application.yml`` has to be
  given the key. The order itself is taken by the deployment's order service,
  which the reverse proxy must publish at ``/api/orders``. ``order.yaml`` says
  which records offer "Order" (``itemTypes``, ``rules``) and may hand a sent
  order over to another application (``commitUrl``); see :ref:`orders`.
- New: monitoring - a readiness check of the database and of the search index
  on either engine, and metrics at ``/actuator/prometheus``: how long since
  the database and the search index last answered, how far the index is
  behind the database, the oldest request Transfagent has not accepted, and
  the state of the imports. The bundle ships their definitions and default
  thresholds as ``csc-metrics.json``; see :ref:`monitoring`.
- Changed **config** **upgrade**: monitoring - the actuator endpoints moved
  from ``/actuator/**`` on the portal's port to a port of their own bound to
  ``127.0.0.1``: ``management.server.port``, by default the first free port
  after ``server.port`` (``8081``). Health probes and monitoring tools need
  the new address; ``management.health.elasticsearch.enabled`` is no longer
  needed. See :ref:`upgrading-monitoring-port`.
- Changed: imports - an import or a withdrawal whose data reached the database
  is reported to Transfagent as successful even when writing the search index
  fails, for example while Elasticsearch is unavailable. Writing the index is
  retried every minute until it succeeds, and
  ``aron_index_dirty_oldest_age_seconds`` shows how far the index is behind.
  Rows inserted into ``index_dirty`` by hand are written within a minute too,
  no longer at the next import or start (10403).
- Fixed: search index - a record the search engine refuses, or whose search
  document cannot be built, stopped every later record from reaching the
  search, its own import's and all further deliveries'. Such a record is now
  set aside in the new table ``index_rejected`` with the reason, the log names
  it, and the new metric ``aron_index_rejected_count`` counts these records;
  everything else is written as usual. A rejected record is retried with a
  growing delay up to a day, at every start, and at once when it is delivered
  again. See :ref:`index-rejected` (10409).
- Fixed **config**: requests for referenced entities - the portal asks
  Transfagent for an access point or originator that a delivered record
  references and the portal does not hold. Such a request used to be sent once
  and never again, and the table holding them only grew. Now the delivery of
  the entity deletes its request, and a request Transfagent does not answer is
  sent again after ``transfagent.request.retry-interval`` (default ``24h``)
  until ``transfagent.request.max-attempts`` requests (default ``7``) have
  been sent. An entity the portal already holds is no longer requested. The
  first start after the upgrade requests once more every entity that was
  requested before and has not arrived. See :ref:`entity-requests` (10404).
- Fixed **reindex**: search index - a change of ``indexFolding`` or
  ``caseInsensitive`` of a ``STRING`` item in ``types.yaml`` now rebuilds the
  index at the next start, like a change of the other indexing flags; until
  now Elasticsearch kept the previous analysis until the index ``apu`` was
  deleted by hand. The first start after the upgrade rebuilds the index once
  where an item sets ``indexFolding: false``, which the shipped ``types.yaml``
  does (10407).
- Fixed: home page tiles - a dating filter whose ``from:`` or ``to:`` was an
  unquoted date or timestamp (``from: 1850-05-01``) passed the startup check,
  and the tile then led the reader to an error page. Such a bound now works as
  written, quoted or not, and a bound that is not a year, a date or a
  timestamp stops the startup (10406).
- Fixed: logging - the reason of a refused request (``404`` "No such APU.",
  ``400`` for a filter the section does not have) was written to the log only
  for citations, so with ``server.error.include-message`` off, as on a public
  portal, nothing said why a request failed. Every refused request now logs
  its reason as a ``WARN``; :doc:`../admin/operations` ("Why a request
  failed") names the loggers to quiet (10405).
- Fixed: Transfagent interface - the bundled Apache CXF moved from 4.0.0 to
  4.1.10, a line that still receives security fixes. 4.0.0 was affected by
  CVE-2025-23184, among others: a denial of service through the temporary
  files of large messages, which is how deliveries arrive. The portal also no
  longer contains a second logging library (reload4j) and an unused Jetty
  server, both brought in by the file-transfer library. Nothing to configure.
- Fixed: the bundled Spring Boot moved to 3.5.16, the last release of its line
  with public security fixes, which brings the fixes of Spring Framework,
  Tomcat, Hibernate, Jackson and the PostgreSQL driver released up to June
  2026. Apache Commons Lang moved to 3.22.0 (CVE-2025-48924). Nothing to
  configure.
- Fixed: file downloads - the ``Content-Disposition`` header that names a
  downloaded file was malformed when the name contained a semicolon, a comma,
  an equals sign or parentheses, which its ``filename*`` left unencoded. It is
  now valid for any name, and its plain ``filename`` carries an ASCII form of
  the name for clients that read only that one. The portal also no longer
  contains the Guava library, which vulnerability scanners flagged
  (CVE-2023-2976, CVE-2020-8908). Nothing to configure.
- Changed **config** **api**: result ordering - browsing without a query lists
  the oldest records first, undated ones last; it used to be alphabetical. The
  new ``defaultSort:`` map of ``searchConfig.yaml`` sets another order per
  section or for all of them (:doc:`../admin/search`, "Result ordering"). A
  query is still ranked by relevance. The search response names the order
  applied as ``sort``.
- Changed **api**: search paging - a request may ask for the results alone
  (``facets: false``) when it turns the pages of an unchanged search; the
  response then carries no ``facets`` and no ``typeCounts``, so a client must
  not expect them in every response.
- Fixed **reindex**: indexing of long names - a record with a very long name
  failed the indexing of the whole batch it came in. Names are now ordered by
  their first 200 characters.
- Fixed: reference facets - the type-ahead no longer misses a matching value
  that few records reference, and a selected value keeps its name instead of
  turning into an identifier, as it did when opened from a shared link.
- Changed: search page - the applied filters are listed above the results,
  each removable, and "Clear filters" removes them all; the pager is repeated
  below the results and also skips ten pages. On a desktop the filters and the
  results scroll separately. A click anywhere on a result opens the record, a
  click on its thumbnail opens the record's scan.
- Changed: home page - the search box can be limited to one of the menu's
  sections (:doc:`../admin/configuration`, "pageTemplate.yaml").
- Changed: record page - the panes run to the window's edges and fold away
  from their own header rows. The tree keeps the rows above the open branch at
  its top and ends a long name in an ellipsis instead of scrolling sideways.
  The record's fund and archive are named above its name, and its actions - a
  fund's list of records among them - stand in one row. A long list of
  originators shows ten and a "Show all" button, and a ``JSON`` item holding a
  table is shown as one. The address names the page of the scan shown
  (``?file=``), so a link can open a record at a given page.
- Changed: viewer - its controls float over the scan, the pages are turned in
  the page list, and the page is shown on its own blurred colours, zooms
  deeper and turns with two fingers.
- Changed: phones - the header is the logo alone; the sections, the language
  and the basket are in a bar at the window's bottom, and the search filters
  and the description tree open as sidebars, also by a swipe. A record's
  description and scan are shown one at a time, and its actions, with steps to
  the previous and the next record, in a bar of their own.
- Changed: colours - links, buttons, highlights and focus take shades of the
  deployment's ``primaryColor`` (its ``main``) instead of the UI library's
  blue, so a light primary colour also weakens the contrast of link text
  (:doc:`../admin/configuration`, "pageTemplate.yaml").
