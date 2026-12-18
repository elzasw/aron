=========
Upgrading
=========

An upgrade replaces the jar and keeps everything else: the configuration and
the data live outside the installation, the database schema is migrated
automatically at startup, and the search index is rebuilt automatically when the
indexed-fields configuration changed. This chapter describes the procedure that
applies to every release, and the steps individual releases add to it.

.. _upgrading-procedure:

General procedure
=================

#. **Read the release notes.** Go through the changelog entries of every version
   between the installed one and the target one (:doc:`../release-notes/changelog`)
   and note the entries marked **config**, **reindex**, **api** and **upgrade**.
   Those are the ones that need something from you; everything else takes effect
   with the new jar.

#. **Check the prerequisites.** A release may raise the minimum versions of
   Java, PostgreSQL and Elasticsearch (:doc:`install`, "Supported versions");
   an **upgrade** entry says so. Upgrade those first, each by its vendor's
   procedure. Elasticsearch needs no data migration: the index is derived data,
   and a portal that finds an empty server builds the index anew at its first
   start.

#. **Back up the database.** PostgreSQL is the only component that needs a
   backup; the search index is derived data and the stored files are not
   changed by an upgrade.

#. **Stop the application.**

#. **Unpack the new bundle** into a new directory, next to the installed one,
   rather than over it. A layout of one directory per release with a ``current``
   link pointing at the one in use makes a rollback a matter of moving the link:

   .. code-block:: text

      /opt/aron/
        releases/aron-2.0.0/      aron.jar + the config/ the bundle ships
        releases/aron-2.0.1/
        current -> releases/aron-2.0.1
        config/application.yml    this deployment's own configuration
        data/                     stored files, tiles, embedded index

   Your own ``application.yml`` stays where it is and is pointed at, or linked
   into, the new release; your data directories are addressed by absolute paths
   so nothing of yours ever lives inside a release directory.

#. **Compare the shipped configuration** with your copies. The bundle's
   ``config/`` is the default configuration of the new version; where you have
   taken a file over and edited it (the display model, the facets, the result
   layout), compare it with the shipped one and carry over what changed. A
   ``diff -r`` between the previous release's ``config/`` and the new one lists
   every difference, record icons included. New keys of ``application.yml``
   are documented in the shipped ``application.yml.template``.

#. **Apply the changes the changelog lists** for the versions you are moving
   across.

#. **Start the application** and watch the log of the first start:

   - Liquibase applies the schema changes of the new version before the
     application accepts requests.
   - ``SearchIndexManager`` compares the indexing configuration with the
     one stored in the index. When they differ — after a **reindex** entry, or
     after you changed ``types.yaml`` or ``search.content-locale`` — it logs ``Search configuration changed
     … rebuilding the search schema.``, drops the schema and reindexes every
     record from the database. This runs after the application has started,
     so the portal answers meanwhile, with incomplete search results until
     ``Search index bootstrap completed.`` is logged; its readiness check
     (:ref:`monitoring`) reports it not ready until then.
   - A dirty set left behind by an interrupted synchronization is worked off
     (``Search index synchronized: …``).

#. **Verify**: the readiness check answers ``UP`` (by default
   ``http://127.0.0.1:8081/actuator/health/readiness`` on the server, see
   :ref:`monitoring`), the portal opens, a search
   returns results, a record with digitized material shows its scan. Where the
   deployment discloses the version (``system.expose-version``),
   ``/api/v1/system/info`` names the one now running.

Rolling back
============

Point ``current`` back at the previous release and restart. Two things do not
roll back by themselves:

- **The database schema.** Liquibase migrations are forward-only. A release
  whose changelog carries a schema change is rolled back by restoring the
  backup taken before the upgrade; a release without one runs on the migrated
  schema unchanged.
- **The search index.** The previous version finds an index written by a newer
  configuration and rebuilds it, exactly as the upgrade did. Expect the same
  first-start cost.

Steps of individual releases
============================

A release that needs more than the general procedure has a section here, and
the changelog entry marked **upgrade** links to it.

.. _upgrading-minimum-versions:

From 2.0.0-RC-1: PostgreSQL 15 and Elasticsearch 8.19 at least
--------------------------------------------------------------

2.0.0 states the versions it requires: **PostgreSQL 15** or newer and, where
the deployment uses Elasticsearch, **8.19 or 9.x** — the oldest versions their
vendors still support (:doc:`install`, "Supported versions"). An installation
on older versions upgrades them before it starts 2.0.0:

- PostgreSQL by its own procedure, ``pg_upgrade`` or a dump restored into the
  new server, after the database backup of the general procedure;
- Elasticsearch preferably straight to 9.x, whose support lasts longer. An
  empty new server is enough: the portal builds the index at its first start.

.. _upgrading-monitoring-port:

From 2.0.0-RC-1: monitoring on a port of its own
------------------------------------------------

The monitoring endpoints leave the portal's port: instead of ``/actuator/**``
next to the portal, they listen on a port of their own bound to ``127.0.0.1``
— by default the first free port after ``server.port``, so ``8081``
(:ref:`monitoring`).

- Point health probes and monitoring tools at the new address, for a probe
  ``http://127.0.0.1:8081/actuator/health/readiness``, or set
  ``management.server.port`` to the port they already use.
- A ``soap.port`` from ``server.port + 1`` to ``server.port + 10`` pushes the
  monitoring port to the next free one. Move the SOAP port out of that range,
  or set ``management.server.port``.
- Remove ``management.health.elasticsearch.enabled: false`` if you set it for
  the embedded engine: the health check now asks the search index itself, on
  either engine.
- A reverse-proxy rule restricting ``/actuator/**`` has nothing left to guard.

.. _upgrading-from-old-portal:

Coming from the old portal
==========================

The first generation of the portal (now called *G1*) and ARON 2.0 share the
APUX packages in which Transfagent delivers the records, the configuration
files and the public URLs, but not the database: 2.0 has a schema of its own
and does not start on G1's. A deployment moves over by installing 2.0 as
described in :doc:`install` **with a new, empty database** and taking the
following into account.

**Data.** Nothing is taken over from G1's database, search index or file
store. 2.0 receives its records, digital objects included, the way G1 did:
Transfagent delivers them. Moving over therefore means pointing Transfagent at
the new portal (see *URLs* below) and having it deliver again everything it
has published; agree on how with whoever runs Transfagent. The new portal is
empty until that delivery has arrived, so a public deployment keeps G1 serving
its readers meanwhile and switches the reverse proxy afterwards. G1's database
is also the way back: 2.0 never touches it.

**URLs.** The application no longer runs under a servlet context path. The old
API stays at ``/api/aron/**`` unchanged, the new one is at ``/api/v1/**``, the
web interface at the root, and the actuator leaves the public URLs: it moves
from under ``/api/aron`` to a port of its own on ``127.0.0.1``
(:ref:`monitoring`). **Remove** ``server.servlet.context-path: /api/aron`` from
the ``application.yml`` you carry over: the portal adds that prefix to the old
API itself, so keeping the setting would move it to ``/api/aron/api/aron``.
Transfagent's ingest address changes from ``/api/aron/cxf/ft`` to
``/cxf/ft``, and the management interface it withdraws data through is at
``/cxf/management``. A deployment that served the portal under a subpath sets
``server.servlet.context-path`` or has the reverse proxy send
``X-Forwarded-Prefix``. The proxy must not forward ``/cxf/**``, the internal
SOAP interfaces Transfagent uses; Transfagent addresses the ingest endpoint by
URL, so check its configuration after the move.

**The web interface is served by the jar.** The old portal's separately
deployed frontend and its ``configuration.js`` and ``app/config.json`` have no
successor. What they configured moves into server-side files:

.. list-table::
   :widths: 40 60
   :header-rows: 1

   * - Old portal
     - ARON 2.0
   * - menu, footer, home page (``configuration.js``, ``homepage.*``)
     - ``pageTemplate.yaml`` — typed ``menu:``, ``footer:`` and ``homepage:``
       sections; see :doc:`configuration`
   * - ``homepage.footerCenter`` / ``footerRight`` (raw HTML)
     - the home page's footer band: prose with named links, no markup. The
       old keys stop the startup; remove them from ``pageTemplate.yaml``
   * - ``daoFooter``
     - ``webResources.daoFooter``, a file of its own (see
       :doc:`configuration`)
   * - ``primaryColor``
     - ``primaryColor:`` in ``pageTemplate.yaml``
   * - ``helpUrl``
     - ``help-url`` in ``application.yml``, or the ``url`` of the menu's HELP
       item
   * - ``useStructuredResults`` + ``app/config.json``
     - ``resultLayout.yaml``; the switch is gone, a record card is shown
       whenever the record carries one
   * - ``showCitationFor`` + ``citation.groovy`` in the working directory
     - ``citation.yaml`` naming the script and the record types
   * - ``showOrders``, ``orderItemTypes``, ``orderRules`` +
       ``order-item-info.groovy`` in the working directory
     - ``order.yaml`` naming the script, the record types and the required
       items (``itemTypes``, ``rules``); the order service stays published
       at ``/api/orders``
       (:ref:`orders`)
   * - ``treeHorizontalScroll``
     - no successor: the tree pane is resizable, and a name too long for it
       ends in an ellipsis, with the whole name in its tooltip

**Search configuration is validated at startup.** A facet condition the portal
cannot read, the facet type ``MULTI_TYPE_REF`` and an ``orderBy`` value other
than ``FREQ`` or ``ASC`` stop the startup with a message naming the file and
the value. The old portal accepted such entries silently and
behaved unpredictably. Start the new version once against a test database and
read the log before the production start. The ``intervals`` key of a facet is
no longer accepted and stops the startup too; remove it. ``MULTI_REF_EXT``
facets are served to the old API only.

**Database and search server.** The old portal ran on Elasticsearch 7, and its
example installation on PostgreSQL 11; 2.0 needs PostgreSQL 15 or newer and
Elasticsearch 8.19 or 9.x (:doc:`install`, "Supported versions"). Create
2.0's database on a server of a supported version; G1's database is neither
upgraded nor needed.

**Elasticsearch.** The index no longer needs the ICU analysis plugin; built-in
analyzers only. 2.0 builds its index from its own database as the records
arrive and has no use for G1's indices, so a new, empty Elasticsearch 9.x
server is all the move needs. A deployment may instead
run without Elasticsearch on the embedded engine (``search.engine: lucene``),
at the price of a reduced old-API search; see :doc:`search`.

**Referenced files.** A digital object file the source system referenced by a
local path is served only from the directories listed in
``files.referenced-dirs``. Unset, such files answer 404. The old portal served
any path it was given; list the directories your source systems reference.
