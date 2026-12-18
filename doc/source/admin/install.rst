============
Installation
============

Prerequisites
=============

.. list-table::
   :widths: 25 75
   :header-rows: 1

   * - Component
     - Notes
   * - Java 21 or newer (JRE or JDK)
     - The application is a single executable jar.
   * - PostgreSQL 15 or newer
     - Primary data store (APUs, imported packages, import journal).
   * - Elasticsearch 8.19 or 9.x (optional)
     - Default search engine. Deployments may instead run the **embedded
       Lucene** engine (``search.engine: lucene``), which needs no external
       search server; Elasticsearch remains the recommended production
       engine. No Elasticsearch analysis plugins are required — the index
       uses built-in analyzers only. A new installation should start on 9.x:
       Elastic's support of 8.x ends on 15 July 2027, and the portal's own
       tests run against 9.x.

Supported versions
------------------

The portal requires at least the **oldest version its vendor still supports**
when a release is made: a database or search server past its end of life gets
no security fixes. At the release of 2.0.0 that is:

- **PostgreSQL 15**, supported by the PostgreSQL project until November 2027;
- **Elasticsearch 8.19**, the last 8.x version, supported by Elastic until
  15 July 2027.

A later release raises the minimum once a version reaches its end of life, and
its changelog announces it with an **upgrade** entry. Plan the upgrades of the
database and the search server by the vendors' dates:
https://www.postgresql.org/support/versioning/ and
https://www.elastic.co/support/eol.

Artifact and layout
===================

A deployment consists of one executable jar (``aron.jar``) containing the
backend **and** the web UI, plus an external configuration directory. The
release bundle ``aron-<version>.zip`` unpacks into this layout, with the
complete default configuration of a Czech archive in ``config/``:

.. code-block:: text

   /opt/aron/
     aron.jar
     README.txt, LICENSE
     config/
       application.yml.template   # copy to application.yml and edit
       types.yaml                 # display / indexing model of description items
       searchConfig.yaml          # facet (and search relevance) configuration
       pageTemplate.yaml          # portal name, localization, menu, home page
       resultLayout.yaml          # structured search results
       citation.yaml              # citation forms; citation.groovy beside it
       order.yaml                 # orders (optional); order-item-info.groovy beside it
       *_localization.yaml        # translations of the configured texts
       news.yaml, favoriteQueries.yaml, topImage.png   # old interface only
       logo.svg                   # the header's logo
       images/                    # record icons, home-page tile pictures

``config/application.yml`` is resolved relative to the working directory;
create it from ``config/application.yml.template``.

Running
=======

.. code-block:: shell

   java -jar aron.jar

The application creates and migrates its database schema automatically
(Liquibase) and bootstraps the search index at startup (see
:doc:`operations`).

URL layout
==========

.. list-table::
   :widths: 30 70
   :header-rows: 1

   * - Path
     - Purpose
   * - ``/``
     - Public portal (single-page application).
   * - ``/api/v1/**``
     - Current REST API.
   * - ``/api/aron/**``
     - Legacy REST API (kept for compatibility, frozen).
   * - ``/api/orders/**``
     - Not the portal's: the deployment's order service, published here by
       the reverse proxy where the portal offers orders (see below).
   * - ``/cxf/**``
     - **Internal** SOAP interfaces used by Transfagent: ``/cxf/ft`` for data
       ingest (file transfer) and ``/cxf/management`` for withdrawing data it
       has published. Never expose them publicly; they can also be moved to a
       separate port, see below.

The monitoring endpoints (health and metrics) are not on this port at all: they
listen on a port of their own, reachable only from the server itself
(:ref:`monitoring`).

Reverse proxy and subpath deployment
====================================

The same jar works at the URL root and under any subpath **without
rebuilding**:

- Standalone under a subpath: set ``server.servlet.context-path`` (for
  example ``/aron``) in ``application.yml``.
- Behind a reverse proxy: forward the prefix in the ``X-Forwarded-Prefix``
  header; the application folds it into the effective context path.

Separate port for the internal interfaces
=========================================

By default the internal SOAP interfaces share the main server port and are kept
private by the proxy rules below. A deployment can instead give them their own
listener::

   soap:
     port: 9081
     address: 10.0.0.5   # optional: bind to the internal interface only

The split is then strict: ``/cxf/**`` is served **only** on ``soap.port``, and
that port serves **only** ``/cxf/**`` — no portal, no REST API, no actuator. With
``soap.address`` the interfaces are not even reachable from the public network,
so a mistake in the proxy configuration cannot expose them. Unset ``soap.port``
keeps the current behaviour, which is also what development uses.

The endpoints keep their paths — ``http://host:9081/cxf/ft`` and
``http://host:9081/cxf/management``. The one exception is a standalone subpath
deployment (``server.servlet.context-path``): the paths carry that prefix on
every port, exactly as they do today on the main one
(``http://host:9081/aron/cxf/ft``).

Choose the SOAP port outside ``server.port + 1`` to ``server.port + 10``: that
is where the monitoring endpoints look for their own port. They skip the SOAP
port, but the deployment scripts expect them on the first port of that range
(:ref:`monitoring`).

Proxy rules for a public deployment:

- **Block** ``/cxf/**`` — these are service-to-service interfaces for
  Transfagent (ingest and data withdrawal), not part of the public API. With
  ``soap.port`` configured the proxy has nothing to block: the paths do not
  exist on the public port.
- Where the portal offers orders (``webResources.order``, set in the shipped
  template), publish the deployment's order service at ``/api/orders``,
  ahead of the rule forwarding the rest of ``/api`` to the portal (see
  :ref:`orders`). A deployment without an order service comments the key out
  instead.
- Limit the requests for digital objects. The portal applies no limits of its
  own, so one client downloading in bulk can crowd out the readers;
  :doc:`bulk-downloading` describes the possibilities.
- Serve the portal over **HTTPS**. Browsers give some features only to a
  secure page; copying a citation to the clipboard is one of them, and over
  plain HTTP its button only reports a failure.

Embedding in a frame
====================

A host site that shows the portal in an ``<iframe>`` must allow it to write to
the clipboard, otherwise the browser refuses to copy a citation or the
viewer's link to a scan, and to go full screen, otherwise the viewer offers no
full-screen button:

.. code-block:: html

   <iframe src="https://archive.example.org/" allow="clipboard-write; fullscreen"></iframe>
