=============
Configuration
=============

All configuration is supplied at runtime — nothing deployment-specific is
packaged into the jar. The main file is ``config/application.yml``; it points
to the other configuration files.

application.yml
===============

.. list-table::
   :widths: 32 68
   :header-rows: 1

   * - Key
     - Meaning
   * - ``spring.datasource.*``
     - PostgreSQL connection (URL, username, password).
   * - ``spring.elasticsearch.*``
     - Elasticsearch connection (default ``localhost:9200``); relevant only
       with the Elasticsearch engine.
   * - ``search.engine``
     - Search engine: ``elasticsearch`` (default) or ``lucene`` (embedded,
       no external server).
   * - ``search.lucene.path``
     - Directory of the persisted embedded index; unset = in-memory
       (rebuilt on every start).
   * - ``search.content-locale``
     - Language of the described material, as an IETF language tag (default
       ``cs-CZ``); its alphabet orders name-sorted results for every visitor
       and its stop words are the ones searching ignores (see :doc:`search`)
       — this is not the visitor's own locale. Changing it reindexes at the
       next startup (see :doc:`operations`); an invalid tag stops the
       startup.
   * - ``types-config``
     - Path to ``types.yaml`` (see below).
   * - ``webResources.pageTemplate``
     - Portal name, localizations and optional menu definition
       (``pageTemplate.yaml``).
   * - ``webResources.news``, ``webResources.favoriteQueries``,
       ``webResources.topImage``
     - News (``news.yaml``), favourite queries (``favoriteQueries.yaml``) and
       the home page's top image of the **old** portal's interface, served
       through the old API only; the new interface shows none of them. The
       keys are still required: without them the application does not start.
   * - ``webResources.facets``
     - Facet — and search relevance — configuration
       (``searchConfig.yaml``, see :doc:`search`).
   * - ``webResources.logo``
     - The logo in the portal's header.
   * - ``webResources.resultLayout``
     - Optional layout of the structured search results
       (``resultLayout.yaml``, see below). Unset = the built-in defaults.
   * - ``webResources.citation``
     - Optional citation forms and their scripts (``citation.yaml``, see
       below). Unset = the portal offers no citations.
   * - ``webResources.order``
     - Optional orders of archival records (``order.yaml``, see
       :ref:`orders`). Unset = the portal offers no orders.
   * - ``webResources.images``
     - Optional directory of the images the portal serves by name: the record
       and field icons of the structured results, the pictures of the home
       page's tiles, and thumbnails delivered by name. Several directories may
       be listed, separated by commas — a name is looked up in the order given,
       the first hit wins. Only plain file names are served, never paths: a
       name may contain the letters ``A``–``Z`` and ``a``–``z``, digits,
       ``.``, ``_`` and ``-``, at most 128 characters. A home-page or footer
       image named otherwise stops the startup; a result icon named
       otherwise is simply not shown.
   * - ``search.structured-results``
     - ``AUTO`` (default) attaches the structured presentation to every record
       that has one; ``OFF`` disables the feature for the whole deployment.
   * - ``system.expose-version``
     - ``false`` (default) keeps the running version out of the footer and out
       of ``/api/v1/system/info`` — a reader can do nothing with it. ``true``
       publishes it, which is what a test server or a support case wants.
   * - ``server.error.include-message``
     - ``never`` (Spring's default) keeps the reason of a failed request out
       of the response body; see :doc:`operations` for which reasons are
       logged. ``always``
       sends it as ``message`` — the wanted behaviour on a test server, not
       on a public portal (see :doc:`operations`).
   * - ``help-url``
     - Required. The help page: the target of the default menu's HELP item
       and of a configured HELP item without its own ``url``.
   * - ``management.server.port``, ``management.server.address``
     - Optional. The port of the monitoring endpoints and the address they
       listen on: by default the first free port after ``server.port`` on
       ``127.0.0.1``; ``-1`` switches them off (see :ref:`monitoring`).
   * - ``import.input-dir``
     - Optional input-directory import — a file-based alternative to the
       Transfagent upload (see :doc:`operations`). Unset = off.
   * - ``files.storage``, ``files.transfer.path``
     - File storage of attachments and the working directory of the SOAP
       file transfer.
   * - ``tile.folder``, ``tile.format``
     - Deep-zoom tile storage for large images: Transfagent generates the tile
       pyramids, the portal unpacks them here on import and serves them at
       ``/api/v1/daofile/{id}/tiles/…``. Both keys are required; the format
       must match what Transfagent delivers (the shipped template sets
       ``jpg``).
   * - ``webResources.daoFooter``
     - Optional attribution of digital objects, shown as an overlay in the
       viewer: a standing dedication line and license statements matched by the
       object's license code (``default`` is the fallback). Sentences are
       written with ``{placeholders}`` over a link map, exactly like the home
       page's footer band — the portal renders the anchors, configured markup
       never reaches a page — and every text may carry per-language variants.
       A license entry may name an ``image`` (a file of
       ``webResources.images``) shown as its mark. Everything the file can get
       wrong fails the startup. Without the key no attribution is shown; the
       bundle ships no such file, see `Attribution of digital objects`_.
   * - ``files.referenced-dirs``
     - Directories the portal may serve *referenced* digital-object files from
       (files delivered as a path on a local/shared disk instead of being
       transferred). One directory or a comma-separated list; a referenced file
       outside them gets no URL and is never served. Unset (default) = local
       referenced files are not served at all. Externally hosted files (URL
       references) are unaffected — their URLs pass through to the client and
       the portal never touches the bytes.
   * - ``transformation-agent-url``
     - SOAP endpoint of Transfagent at which the portal requests the
       referenced entities it does not hold (see :ref:`entity-requests`).
   * - ``transfagent.request.retry-interval``,
       ``transfagent.request.max-attempts``
     - How long the portal waits before it sends again a request Transfagent
       has not answered (default ``24h``), and how many requests for one
       entity it sends before it gives up (default ``7``). An interval that is
       not positive, or fewer than one request, stops the startup.
   * - ``server.servlet.context-path``
     - Optional subpath for standalone subpath deployments (see
       :doc:`install`).
   * - ``soap.port``
     - Optional separate port for the internal SOAP interfaces
       (``/cxf/**``). Unset = they share the main server port. When set, the
       split is strict: ``/cxf/**`` is served only on this port and this port
       serves nothing else (see :doc:`install`).
   * - ``soap.address``
     - Optional network interface the ``soap.port`` listener binds to (for
       example an internal address). Unset = all interfaces. An unusable
       address stops the startup.

types.yaml
==========

The display and indexing model of description items ("item types"). For each
item type it defines the data type (``STRING``, ``ENUM``, ``APU_REF``,
``INTEGER``, ``UNITDATE``, ``LINK``, ``JSON``, …), the Czech display label and
the indexing flags:

- ``indexed`` — whether the item is written to the search index at all;
- ``fulltext`` — whether the item's value participates in the general
  fulltext search (default: yes; see :doc:`search`);
- ``nameVariant`` — marks the item as a variant name form of the record
  (the other names of an access point); its values rank just below the
  primary name (default: no; see :doc:`search`);
- ``indexFolding``, ``caseInsensitive`` — Elasticsearch only, kept from the
  old portal: ``indexFolding: false`` indexes a ``STRING`` item as one
  untokenized value, matched case-sensitively unless ``caseInsensitive:
  true``. The default (folded) splits the value into words and ignores case
  and diacritics. The embedded engine ignores both flags.

.. note::

   Values of ``ENUM`` items are **not** configured here and are not translated
   by the portal: Transfagent delivers them as the text to display. Like record
   names and descriptions they are content, so their language is the language
   the source system recorded them in.

A ``JSON`` item is shown on the record page as a **table** when its value is
the table structure Transfagent produces — the evidence units of a fund, in the
shipped model ``EVIDENCE_UNIT`` — and as its plain text otherwise.

.. important::

   ``types.yaml`` describes **what the search index contains**. A change of
   the indexed item types — added, removed, their data type, ``indexed``,
   ``fulltext`` or ``nameVariant`` — is detected at startup and triggers an
   automatic rebuild and reindex (see :doc:`operations`). A change of
   ``indexFolding`` or ``caseInsensitive`` is **not** detected: after one,
   delete the Elasticsearch index ``apu`` and restart, which creates it anew
   and reindexes every record. Weight tuning does *not* belong here — see the
   ``relevance`` section of ``searchConfig.yaml``.

Translating configured text
===========================

Text a deployment writes into its configuration — item labels, the portal name,
facet titles — is translated in a **sibling file**: next to ``<config>.yaml``
put ``<config>_localization.yaml``. The configured file keeps one language, the
source language, which stays the fallback; further languages are added without
touching it. Every such file is optional, so a deployment that adds none behaves
exactly as before.

.. list-table::
   :widths: 40 60
   :header-rows: 1

   * - Sibling file
     - Translates
   * - ``types_localization.yaml``
     - Labels of part types and item types (``types.yaml``).
   * - ``searchConfig_localization.yaml``
     - Facet ``title``, ``tooltip`` and ``description``, and the per-option
       explanations of ``tooltips`` (``searchConfig.yaml``, see
       :doc:`search`).
   * - ``pageTemplate_localization.yaml``
     - Portal name (``pageTemplate.yaml``).
   * - ``resultLayout_localization.yaml``
     - ``prefix`` and ``label`` of the structured search results
       (``resultLayout.yaml``, see `Structured search results`_).
   * - ``citation_localization.yaml``
     - Names of the citation forms (``citation.yaml``, see `Citations`_).

Text that has no code to key on is written **inline** instead, as one string
or a mapping of language to text (``label: {cs: …, en: …}``): the footer
links, which are identified by their URL, the home page's groups, tiles and
footer band, and the attribution of digital objects.

types_localization.yaml
-----------------------

Translations of the display labels in ``types.yaml``.

.. code-block:: yaml

   partTypes:
     en:
       PT_TITLE: Title
   itemTypes:
     en:
       TITLE_MAIN: Main title

Codes are written in the underscore form used in ``types.yaml``. The language
keys should match the ``localizations`` declared in ``pageTemplate.yaml`` —
those are the languages clients may ask for.

The same file may also carry ``viewOrders``, kept from the old portal: the
order of the items on a record's page, as a number per item type, lower
first. Item types it does not list follow in the order of ``types.yaml``.

.. code-block:: yaml

   viewOrders:
     TITLE_MAIN: 1
     UNIT_DATE: 2

searchConfig_localization.yaml
------------------------------

Display texts of the facets, keyed by the facet's ``source`` code exactly as
written in ``searchConfig.yaml``. Any of the three texts may be omitted; an
omitted one falls back to ``searchConfig.yaml``.

.. code-block:: yaml

   facets:
     en:
       LANG_CODE:
         title: Language
         tooltip: Language of the described material

A facet without an explicit ``title`` is labelled by its item type instead, so
translating it belongs in ``types_localization.yaml``.

pageTemplate_localization.yaml
------------------------------

The portal name; a single field, so no codes are involved.

.. code-block:: yaml

   name:
     en: Archives online

.. note::

   Which language a response is rendered in comes from the request's ``lang``
   parameter (an IETF tag such as ``en`` or ``cs-CZ``), matched against the
   configured ``localizations``; absent or unmatched, the first configured
   localization applies. This is the **reader's** language and affects display
   text only — never which records match, nor their order, which follows
   ``search.content-locale``.

Dating vocabulary
=================

Datings are rendered by the server, because presenting one means applying the
archival grammar — granularity (century, year, month, date), estimated bounds
in brackets, intervals whose sides collapse when equal — and not merely
formatting a date. The dates themselves come from the JDK's CLDR data, so
month names and date order are correct in any language without configuration.

The words around them — how a century reads, the interval separator — are not
in CLDR and ship as resource bundles in the application
(``cz/aron/web/v1/unitdate*.properties``): English as the base, plus one file
per further language (Czech ships). Supporting a new language therefore means adding one
properties file, not writing date patterns.

Alongside the rendered string (``value``), the API also carries the dating in
machine form (``from``/``to``, ``fromPrecision``/``toPrecision``,
``fromEstimated``/``toEstimated``) — for semantic markup and for consumers that
process datings rather than display them.

searchConfig.yaml
=================

Three concerns, all deployment-specific:

- ``facets:`` — which search filters each portal section offers, their type
  (``FULLTEXT``, ``ENUM``, ``MULTI_REF``, ``UNITDATE``, …), labels, ordering
  and display rules;
- ``relevance:`` — the fulltext ranking weights (see :doc:`search`);
- ``defaultSort:`` — a section's order, or that of all of them, when browsing
  without a query (see
  :doc:`search`, "Result ordering").

Changes take effect after a restart; **no reindex is required**.

pageTemplate.yaml
=================

Portal name, available localizations and optionally the main menu (section
codes, colors, external URLs). Without a ``menu:`` block the default menu is
used (funds, archival description, entities + help from ``help-url``).
Clients never receive raw server configuration files — the UI reads a typed
``/api/v1/ui/config`` endpoint.

The menu also decides what the home page's search box can be limited to: under
the box, a button for each of the menu's sections that search one record type
(archives, fonds, finding aids, archival records, access points).

.. code-block:: yaml

   name: Archiv online
   localizations:
     - cs_CZ
     - en

``localizations`` declares which languages the portal offers; the first is the
default. The portal ships UI strings for **Czech and English**, so those are
the languages a deployment can list today — the language switcher shows only
the ones declared here *and* present in the build, and a single declared
language shows no switcher at all.

Declaring a language covers the interface strings and the datings. The labels
of the description items follow only if ``types_localization.yaml`` translates
them; untranslated ones fall back to the ``types.yaml`` names.

``primaryColor`` gives the portal its own colour in two shades, ``dark`` and
``main``, each a colour name, a hex code or an ``rgb()``, ``rgba()``,
``hsl()`` or ``hsla()`` value; anything else, or one shade without the other,
stops the startup. Without it the default palette applies, which matches the
old portal. The dark shade carries the header and the record
selected in the description tree, the main one the active menu item and the
ground under a record's icon in the results; links, buttons, highlights and
focus rings take shades of ``main``. The portal puts white text on both, so
their contrast is the deployment's to keep - see "Deployment
responsibilities" in ``doc/accessibility.md``.

.. code-block:: yaml

   primaryColor:
     dark: hsl(272, 14%, 21%)
     main: hsl(272, 14%, 31%)

Footer links
------------

``footer.links`` lists the pages a deployment publishes on every page of the
portal: the accessibility statement above all, privacy, terms of use,
contacts. A link has a ``url`` and either a well-known ``code`` —
``ACCESSIBILITY``, ``PRIVACY``, ``TERMS`` or ``CONTACT``, labelled by the
portal itself in the reader's language — or its own ``label``. An optional
``image: {name: …}`` (a file of ``webResources.images``) adds a mark beside
the label. An unknown key or code stops the startup. Without the block the
footer carries no links, which suits a portal embedded in a site that renders
its own footer.

.. code-block:: yaml

   footer:
     links:
       - code: ACCESSIBILITY
         url: https://example.org/pristupnost
       - url: https://example.org/kontakt
         label: { cs: Kontakt, en: Contact }

Home page
=========

The optional ``homepage:`` block of ``pageTemplate.yaml`` fills the portal's
home page below the search box: groups of prepared entry points, and the
deployment's own footer band. Without the block the home page is the search box
alone, which is a legitimate configuration.

Every value a reader sees can be written either as one string (the source
language) or as a mapping of language to text.

.. code-block:: yaml

   homepage:
     groups:
       - label: { cs: Mohlo by vás zajímat, en: You might be interested in }
         style: GRID            # GRID = picture tiles, LIST = rows of links (default)
         tiles:
           - label: { cs: Matriky, en: Parish registers }
             note: { cs: církevní i civilní, en: church and civil }
             image: { name: matriky.jpg, positionY: top }
             columnSpan: 2      # 1 or 2 grid cells; GRID only
             rowSpan: 2
             apuType: ARCH_DESC
             filters:
               - facet: UNIT_TYPE
                 values: [matrika]
           - label: Porta fontium
             url: https://www.portafontium.eu
     footer:
       columns:
         - heading: { cs: Základní informace, en: About }
           paragraphs:
             - text:
                 cs: "Portál je aplikace {archiv} a zpřístupňuje popis archiválií."
                 en: "The portal is an application of the {archiv}."
               links:
                 archiv:
                   label: { cs: Státního oblastního archivu, en: State Regional Archives }
                   url: https://archiv.example
         - heading: { cs: Kontakt, en: Contact }
           links:
             - label: badatelna@archiv.example
               url: "mailto:badatelna@archiv.example"

Tiles
-----

A tile leads **either** out of the portal or into one section's search, never
both and never neither:

- ``url`` — an absolute ``http``/``https``/``mailto`` address. In-app
  destinations are the other kind; a bare path is refused.
- ``apuType`` plus optional ``query`` and ``filters`` — the section's search
  with those constraints already applied. The reader sees them in the search
  sidebar and can remove them, so a tile is a starting point rather than a
  locked scope.

Filters are written with the same vocabulary as ``searchConfig.yaml``: ``facet``
is the description item's code with underscores, exactly as written there. The
kind of filter is **not** written — the facet's configured type decides it, so
the two files cannot disagree:

- ``ENUM`` / ``MULTI_REF`` facet — ``values: [...]``
- ``FULLTEXT`` facet — ``q: text``
- ``UNITDATE`` facet — ``from:`` and/or ``to:`` (a year, a date, or a full
  timestamp). Quote a date or a timestamp (``from: "1850-05-01"``): YAML reads
  an unquoted one as a date of its own, and the tile's search then fails.

``image`` names a file of ``webResources.images`` (see above);
``positionX``/``positionY`` move the crop of a picture whose subject is not in
the middle, and take a percentage or a CSS keyword. In a ``GRID`` group the
picture fills the tile; in a ``LIST`` group it is a small mark beside the label.
A ``GRID`` tile with no picture keeps the portal's primary colour.

The **startup fails** on a mistake rather than serving a tile that cannot work:
an unknown facet for that section, a filter whose shape does not fit the
facet's type, a filter on a facet that waits for another facet's selection
(see :doc:`search`) when the tile does not select that value too, ``apuType:
COLLECTION`` (the one record type with no section of its own), a span outside
1–2, an image that is not a readable file, a group without a label or without
tiles, a tile without a label, an unknown key. Filter *values* cannot be checked — they are data, so a tile may
legitimately find nothing in a given deployment.

Footer band
-----------

Columns of an optional ``heading``, prose ``paragraphs`` and a list of
``links``; prose comes first. A link takes ``label`` (or a well-known ``code``,
which the portal labels itself), ``url``, and an optional ``image`` — the small
mark a reader recognises the link by, again a file of
``webResources.images``. Marks are files rather than names the portal
knows, so a service that renames itself is a file the deployment swaps.

Prose carries its links **inside** the sentence. The deployment writes a named
``{placeholder}`` and defines it in that paragraph's ``links`` mapping; the
portal resolves it into a real link. There is deliberately no way to put markup
in configuration.

Because a link's position in a sentence follows the target language's grammar,
the placeholder travels with the text. Every placeholder must resolve **and**
every defined link must be used **in each language variant** — a link the
English sentence forgets is one the English reader never gets, so either
mistake stops the startup. A stray brace does too; there is no escape for a
literal one.

The columns are shown inside the portal's own page footer, and only on the home
page: every row of footer takes height from the content above it, and the record
detail — one screen tall, with its own scrolling panes — cannot spare it. The
links a deployment is required to publish (the accessibility statement above
all) belong in ``footer.links``; they sit in the same footer on every page.

Citations
=========

A reader who wants to quote a record needs a citation: the archive, the
fonds it belongs to, the reference codes the description carries. What such a
citation says - which identifiers appear, in which order, with which
abbreviations - is the archive's own agreement with its archivists and differs
per citation norm, so the portal does not compose one. It runs the
deployment's **citation script** and publishes what that produced.

``citation.yaml`` (``webResources.citation``) lists the citation forms the
portal offers:

.. code-block:: yaml

   forms:
     - code: DEFAULT              # stable identity of the form, used by the API
       label: Citace              # its name; translations in the sibling file
       script: citation.groovy    # resolved next to this file
       apuTypes: [ARCH_DESC, FUND]

``apuTypes`` decides where a citation is **offered**: the portal shows the
action only for those record types, so a reader is never offered a citation
that cannot be produced. Without the ``webResources.citation`` key the portal
offers none at all.

A second citation norm is another entry in the list, with a script of its own;
the API and the UI carry several forms without any change. The old portal's UI
shows one citation and gets the first form whose script is the file it asks
for (``citation.groovy``).

The shipped ``citation.groovy`` is the default Czech citation and is what most
deployments should start from - copy it and adjust the wording with your
archivists rather than writing one from scratch.

Everything the portal can check, it checks at **startup**: an unknown key, a
duplicate ``code``, an unknown record type, a missing script, a script that
does not compile. A citation is reached by a reader's click, so a mistake
found then would be found by the reader.

What a script receives
----------------------

A script is Groovy and is given four variables:

.. list-table::
   :widths: 25 75
   :header-rows: 1

   * - Variable
     - Meaning
   * - ``id``
     - ``UUID`` of the record to cite.
   * - ``apuRepository``
     - Read access to the records: ``findByUuid(uuid)`` returns one, which is
       how a script reaches the fonds and its institution.
   * - ``objectMapper``
     - Jackson mapper, used to write the result.
   * - ``lang``
     - The reader's language tag, for a deployment whose citation differs
       per language. The shipped script ignores it: a citation is written in
       the language of the archive.

The script returns JSON with either ``citation`` (the text) or ``error`` (a
diagnostic naming the piece of description that was missing):

.. code-block:: groovy

   objectMapper.writeValueAsString([citation: text])
   objectMapper.writeValueAsString([error: "Fund part not exist"])

Scripts are compiled once at startup and cached, so a citation costs one run.

.. note::

   A script may read description items marked invisible - invisible means
   "not displayed on the record's page", and a source system may prepare a
   value for the citation without showing it. A script only ever reads the
   item types it names, so nothing reaches a citation by accident. Keep
   genuinely non-public data out of the description instead.

.. important::

   A record the script cannot cite answers HTTP 422 and the reason is written
   to the log. In the shipped script that happens when an archival
   description names no fonds, which is a data error: every archival
   description belongs to one.

Coming from the old portal
--------------------------

The old portal ran the same kind of script, but the endpoint read
``citation.groovy`` from the application's working directory and the old UI
was told where to offer the action with ``showCitationFor`` in
``configuration.js``. The script now belongs beside ``citation.yaml`` and the
record types come from ``apuTypes`` there, so both halves are one piece of
configuration; a script name that no form declares is refused. An existing
script keeps working: it is given the same variables and returns the same
JSON.

.. _orders:

Orders
======

A reader can collect archival records into a **basket** and send an order to
the archive that keeps them: the record page offers "Order", the header shows
the basket with the number of records, and from the basket one order is sent
per archive (and per reading room, where the deployment distinguishes them)
through a form asking for the reader's name, e-mail, phone number, a subject,
the reservation date and a message.
The basket lives in the reader's browser; the portal stores nothing.

Two things take part besides the portal's own pages:

- the **order script** of the deployment, which says what an order states
  about a record - the fonds number, the identifiers, the storage unit, the
  institution the order is addressed to. It is configured here;
- the **order service**, a separate application that takes the order and
  mails it to the reading room or hands it to the archive's own system. The
  portal does not contain it and does not talk to it: the reader's browser
  sends the order to ``<portal address>/api/orders/orders``.

.. important::

   The reverse proxy in front of the portal must publish the order service
   under the portal's own address at ``/api/orders`` - the same origin, and
   under the same prefix when the portal runs on a subpath. For Apache:

   .. code-block:: apache

      ProxyPass        "/api/orders" "http://orders.internal:8078/api/orders"
      ProxyPassReverse "/api/orders" "http://orders.internal:8078/api/orders"

   The rule has to precede the one forwarding the rest of ``/api`` to the
   portal. Without it the basket works and every order fails on sending.

``order.yaml`` (``webResources.order``) turns the feature on:

.. code-block:: yaml

   script: order-item-info.groovy   # resolved next to this file
   apuTypes: [ARCH_DESC]            # record types that can be ordered
   rules:                           # optional
     - exists: [STORAGE]
       notExists: [DIGITAL]
   commitUrl: https://orders.example.org/commit?order=   # optional

``apuTypes``, ``itemTypes`` and ``rules`` decide where "Order" is
**offered**. With ``itemTypes`` only a record whose description carries at
least one of the listed items can be ordered - ``[STORAGE]`` limits orders to
records with a storage unit; the codes are written as in ``types.yaml``.

``rules`` say the same more precisely, by the items a record carries and the
items it must not carry. A rule is satisfied by a record that carries **all**
the items of its ``exists`` and **none** of its ``notExists`` (either key may
be left out, not both); the rules are alternatives, so one satisfied rule is
enough. The example offers "Order" on records that have a storage unit and no
digital copy. Every entry of ``itemTypes`` counts as one more rule of its own,
so combining the two keys **widens** the selection: with ``itemTypes:
[STORAGE]`` added, the example would offer every record with a storage unit,
digitized or not.

An item marked invisible counts, as present and as absent alike: invisible
means "not displayed", not "absent". Without both keys every record of the
listed types can be ordered. Without
``webResources.order`` the portal offers no orders at all, and a basket a
reader filled earlier is not shown. The shipped ``application.yml.template``
sets the key, so a deployment that has no order service comments it out.

``commitUrl`` is for a deployment whose orders are **completed in another
application** - one where the reader signs in, confirms or pays. Once the
order service has taken an order, the portal opens that address in a new
browser tab with the order number the service answered appended:
``https://orders.example.org/commit?order=`` and the number ``2026/123`` give
``https://orders.example.org/commit?order=2026%2F123``. The number is
percent-encoded and nothing else is added, so the address has to end the way
its target expects (``?order=``, ``/``). It must be an absolute ``http`` or
``https`` address. A browser may block a tab opened this way, so the basket's
confirmation of the sent order also shows a link to the same address. Every
order - one per archive and reading room - opens its own tab. The reader
says who they are in that application, so with the key the order form asks
for no name, e-mail or phone and the order is sent without them. Without the
key a sent order is only confirmed in the basket.

Everything the portal can check, it checks at **startup**: an unknown key, an
unknown record or item type, a rule that names no item, a missing script, a
script that does not compile, a ``commitUrl`` that is not a web address.

The order script
----------------

The script is Groovy and receives the same four variables as a citation
script (``id``, ``apuRepository``, ``objectMapper``, ``lang``). It returns
JSON describing the record, in the vocabulary of the order service, which
receives it unchanged:

.. code-block:: groovy

   objectMapper.writeValueAsString([
       archivalie : [cisloNad: 4711, dilciList: null,
                     nazevArchivnihoSouboru: "Farní úřad Testov",
                     ukladaciJednotka: "kart. 5",
                     archivniIdentifikator: "ref. ozn. I/7, inv. č. 3",
                     jineOznaceni: "sign. A 12",
                     popis: "Kronika obce", uplnyPopis: "... / Kronika obce",
                     datace: "1850 - 1900"],
       institution: [name: "Státní okresní archiv Testov", code: "226101010"],
   ])
   objectMapper.writeValueAsString([error: "Fund part not exist"])

``archivalie.cisloNad`` (a number, not a string) and the institution's
``name`` and ``code`` (strings) are required; without them the record cannot
be ordered - the reading room finds the material by the number and the order
service routes the order by the code. ``archivalie.url`` is filled in by the
portal's UI with the record's public address.

An archive with several reading rooms adds ``badatelna: [name: ..., code:
...]`` for the records that belong to one; the basket then keeps a separate
order per reading room and the order carries its code. The shipped script
names none.

The shipped ``order-item-info.groovy`` describes an archival description
through its fonds and that fonds' institution, and is what a deployment should
start from.

.. important::

   A record the script cannot describe answers HTTP 422 and the reason is
   written to the log; the reader is told that the record could not be added
   and the basket stays as it was. In the shipped script that happens when an
   archival description names no fonds, the fonds has no NAD number, or the
   institution has no code (``INST_CODE``).

Coming from the old portal
--------------------------

The old UI was switched with ``showOrders``, ``orderItemTypes`` and
``orderRules`` in ``configuration.js`` and asked the old script endpoint for
``order-item-info.groovy`` in the application's working directory. The
settings are now ``order.yaml`` - ``orderItemTypes`` is ``itemTypes``,
``orderRules`` is ``rules`` with the same ``exists`` / ``notExists``, the
codes written as in ``types.yaml`` - the script belongs beside it, and the
endpoint that ran a script named in the URL no longer does. The rules are now
evaluated by the server over the whole description, so an item that is not
displayed, or sits in a nested part, counts too. An existing script
keeps working with two changes: an error must be returned as ``error``
(it always was - but the old UI put such an answer into the basket, the new
portal refuses it), and the hard-coded reading room some deployments carried
for testing should go. The order service and its address are unchanged.

Attribution of digital objects
==============================

The file named by ``webResources.daoFooter`` holds what is shown over a scan:
a standing ``dedication`` and ``licenses`` matched by the license code the
digital object carries, ``default`` being the fallback. The file needs at
least one of the two; the bundle ships none, so a deployment writes its own.
Texts follow the home page's footer band: a sentence with ``{placeholders}``
over a map of ``links``, each text one string or one per language. A
license's ``image`` is a plain file name of ``webResources.images``.

.. code-block:: yaml

   dedication:
     text:
       cs: "Digitalizace proběhla s podporou programu {donor}."
       en: "Digitized with the support of the {donor} programme."
     links:
       donor:
         label: NAKI
         url: https://example.org/naki
   licenses:
     - code: default
       text: { cs: "Licence: {terms}", en: "License: {terms}" }
       links:
         terms:
           label: { cs: Podmínky užití, en: Terms of use }
           url: https://example.org/podminky
     - code: CC-BY-4.0
       text: "{license}"
       image: cc-by.svg
       links:
         license:
           label: CC BY 4.0
           url: https://creativecommons.org/licenses/by/4.0/

Structured search results
=========================

A source system can deliver, alongside a record, a **pre-rendered structured
presentation** of it: rows of coded fields, optionally a thumbnail. Transfagent
carries it in the APUX ``result`` element and the portal stores it with the
record. A search hit that has one is presented with it; a hit that has none is
presented by its name and description as usual.

There is no switch to turn this on. Whether a record has a structured
presentation is a property of the data, so the portal simply uses it when it is
there — a deployment whose source system delivers none never sees the feature,
and a partially reimported one stays readable. ``search.structured-results:
OFF`` exists for the opposite case: a deployment that *has* the data but prefers
the plain presentation.

The codes in the data (``A_IB``, ``N``, ``J_S``, …) are the source system's own,
so the portal cannot know what they mean. ``resultLayout.yaml`` says how to
present them; without it the rows still render, only without icons, prefixes
and an emphasised heading.

.. code-block:: yaml

   fieldSeparator: " | "     # between fields of one row (default " | ")
   iconSize: 35              # default record-icon width in pixels
   icons:                    # keyed by the record code
     - code: A_IB
       image: archival-item-book.svg
     - code: A_IM
       image: archival-item-matrika.svg
       size: 28
   fields:                   # keyed by the field code
     - code: N
       heading: true         # this field's text links to the record
       scale: 1.2            # font size, 1 = base text
       bold: true
     - code: J_IC
       prefix: "Inv. č.: "   # visible text before the values
       image: J_IC.svg
     - code: J_S
       valueSeparator: ", "  # between the field's own values (default a space)
       color: "#666666"
       label: "Signatura"    # field name for screen readers, when no prefix shows

Field keys: ``code``, ``heading``, ``prefix``, ``label``, ``valueSeparator``,
``color``, ``scale``, ``bold``, ``image``. Icon keys: ``code``, ``image``,
``size``. An unknown key stops the startup rather than being ignored, and so
does an ``image`` reference when ``webResources.images`` is not
configured.

Notes on the individual keys:

- **heading** marks the one field whose text becomes the link into the record.
  Mark exactly one. With none marked, the first field of the first row is used;
  if that yields no text, the record's own name is.
- **label** is what a screen reader announces before the values. A field with a
  ``prefix`` needs none — the prefix is already its name. A field with neither
  is announced as bare values, which is why giving every styled field one of
  the two is part of meeting the accessibility obligation (see
  ``doc/accessibility.md``).
- **color** is applied to text only, never as a background. The contrast against
  the card background is the deployment's responsibility (WCAG 2.1 AA requires
  4.5:1 for body text).
- **image** is a plain file name inside ``webResources.images`` — no
  subdirectories, no paths. The portal serves those files at
  ``/api/v1/ui/images/<name>`` (``svg``, ``png``, ``jpeg``) and builds the
  URLs itself, so nothing has to be hosted next to the application. When the
  setting lists several directories, the name is looked up in each in turn.

``prefix`` and ``label`` are display text, so they are translated in the sibling
``resultLayout_localization.yaml``:

.. code-block:: yaml

   fields:
     en:
       J_IC:
         prefix: "Inv. no.: "
       J_S:
         label: "Reference code"

The **values** are never translated: they arrive already rendered from the
source system, like record names and descriptions.

Coming from the old portal
--------------------------

The old portal read the same information from a static ``app/config.json``
served next to the application, switched on with ``useStructuredResults: true``
in ``configuration.js``. Both are gone: the layout is server configuration now
and the switch is unnecessary. The keys map as follows.

.. list-table::
   :widths: 40 60
   :header-rows: 1

   * - ``config.json``
     - ``resultLayout.yaml``
   * - ``itemProperties[].type``
     - ``fields[].code``
   * - ``class: header``
     - ``heading: true``
   * - ``size: N``
     - ``scale`` — the old value was ``1 + (N-1)/10`` em, so ``size: 3`` becomes
       ``scale: 1.2``
   * - ``separator``
     - ``valueSeparator``
   * - ``icon``
     - ``image`` (the file moves into ``webResources.images``)
   * - ``itemSeparator``
     - ``fieldSeparator``
   * - ``typeIcons[].type`` / ``.icon``
     - ``icons[].code`` / ``.image``
   * - ``typeIconSize``
     - ``iconSize``
   * - ``typeIcon``
     - dropped — configuring ``icons`` is what enables them
   * - ``useStructuredResults``
     - dropped — see above; the opposite case is
       ``search.structured-results: OFF``

``color``, ``bold`` and ``prefix`` keep their names and meaning. Prefixes that
were Czech-only in ``config.json`` can now be translated in the sibling file.
