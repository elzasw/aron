==========
Operations
==========

Search index lifecycle
======================

The search index is **derived data** — it can always be rebuilt from the
database, and it needs no backup. At every startup the application compares
the current indexing configuration (the indexed fields of ``types.yaml``, the
content locale ``search.content-locale`` and the internal document layout
version) with the values stored in the index's own metadata:

- unchanged → the index is reused as-is;
- changed → the schema is dropped, recreated and **all APUs are reindexed
  automatically**.

No manual full-reindex procedure exists or is needed (selected records can be
re-indexed through the dirty set, see below); to force a rebuild of a persisted
embedded-Lucene index, delete its directory
(``search.lucene.path``) and restart.

Index synchronization after an import
-------------------------------------

An import writes the database first and the search index afterwards, from the
database, so a failed import leaves the index as it was. Inside its transaction
the import fills the **dirty set** (table ``index_dirty``) with the identifiers
of every record whose document must be re-derived; right after the import — and,
should the application stop in between, at the next start — the set is worked
off: a record that exists is (re)indexed, a record that is gone has its document
deleted. A log line ``Search index synchronized: …`` reports each run that had
work. A withdrawal of published data is followed by a run too; an import of
digital objects alone is not.

Writing the index can fail on its own — typically while Elasticsearch is
unavailable. The import is then still reported to Transfagent as successful,
because its data is in the database; the log says ``Search index
synchronization failed``, the changed records stay in the dirty set, and the
set is retried every minute until writing succeeds (``Search index
synchronization succeeded again``). Meanwhile search shows the previous state
of those records; ``aron_index_dirty_oldest_age_seconds`` (see `Metrics`_)
shows how far the index is behind.

Because every set is worked off, inserting rows by hand is the
supported way to re-index selected records without a full rebuild — for
example after correcting data directly in the database::

   INSERT INTO index_dirty(apu_uuid, requested_at)
   SELECT uuid, now() FROM apu WHERE apu_source_id = 42;

The records are written to the index within a minute.
An orphaned search document — one no database record backs — is removed the
same way: insert its uuid.

.. _index-rejected:

A record the search index rejects
---------------------------------

The search engine can refuse a single record for good — a value its mapping
cannot take, a term too long to index — and a record's document can fail to be
built from damaged data. Such a record does not hold up the others: the rest of
the import is written, and the record is set aside in the table
``index_rejected`` with the reason, the number of attempts and the time of the
next one. The log names it once, in a warning ``The search index rejected
record …``, and ``aron_index_rejected_count`` (see `Metrics`_) counts these
records. Until it is written, search shows what the index held for the record
before, or nothing for a new record; the record's own page is served from the
database as usual. To list them::

   SELECT apu_uuid, attempts, first_rejected_at, next_attempt_at, reason
   FROM index_rejected ORDER BY first_rejected_at;

A rejected record is retried after a delay that doubles from one minute up to a
day, at every start of the application, and at once when it is delivered again
or inserted into ``index_dirty`` as above. Once it is written, its row is
deleted and the log says ``The search index took record …``. A rejection that
persists needs a correction: of the data in the source system, delivered again,
or of the configuration — for example the type of an item in ``types.yaml``
that the delivered values do not fit.

While the search engine itself is unavailable, no record is set aside: the
whole synchronization waits and is retried every minute, as described above.

Data ingest
===========

Transfagent (SOAP file transfer)
--------------------------------

The regular ingest path: the separate **Transfagent** application collects
data from source systems (Elza, PEvA, …) and pushes APUX packages and files
over the SOAP file-transfer interface at ``/cxf/ft``. This endpoint is
internal — see the proxy rules in :doc:`install`.

Input-directory import
----------------------

A file-based alternative for supported data inputs, enabled by
``import.input-dir``. Each subdirectory of the input directory is one
transfer (``apusrc-*.xml`` or ``dao-*.xml``, optionally a ``files/``
directory). The directory is scanned at startup; transfers whose content has
not changed are skipped using a content-hash journal stored in the database
(``import_journal`` table), so leaving processed transfers in place is
harmless.

.. _entity-requests:

Requests for referenced entities
--------------------------------

A delivered record may reference an archival entity — an access point or an
originator (``AP_REF``, ``ORIGINATOR_REF``) — that the portal does not hold.
The import then records a request for it (table ``queued_apu``), and every
minute the portal sends the requests that are due to Transfagent at
``transformation-agent-url``. Transfagent delivers the entity as an ordinary
import, and that import deletes the request. An entity the portal holds is
never requested, and a failed import neither records nor deletes a request.

A request Transfagent accepts but does not answer — it does not know the
entity, or preparing it failed — is sent again after
``transfagent.request.retry-interval`` (default ``24h``), until
``transfagent.request.max-attempts`` requests (default ``7``) have been sent.
Then the portal gives up: the log says ``Sent the last of 7 requests for …
referenced entities; they are not requested again`` and lists them, and their
rows stay in the table with an empty ``next_request_at``, so later references
do not request them again. To request them again — for example once
Transfagent can serve them::

   UPDATE queued_apu SET request_count = 0, next_request_at = now()
   WHERE next_request_at IS NULL;

They are sent within a minute. A request Transfagent does not accept at all —
it is not running, or ``transformation-agent-url`` is wrong — does not count:
it stays due, is retried every minute, and
``aron_transfagent_request_pending_oldest_age_seconds`` (see `Metrics`_) grows.

Withdrawing published data
--------------------------

Data is deleted the same way it arrives — on request of the publishing system.
Transfagent calls the internal management interface at ``/cxf/management``
(SOAP, contract ``wsdl/aron_core.wsdl``, operation ``DeleteApuSources``) with
the uuids of the APUX packages to withdraw. For each package the portal deletes
its APUs, their attachments and relations, and removes them from the search
index; digital objects are only detached, because they are transferred
separately and are reattached if the package is imported again. Uuids that are
not present are ignored, so a repeated request is harmless.

Two consequences worth knowing:

- Binary files of deleted attachments stay in the file storage
  (``files.storage``) — as they do after a reimport.
- Withdrawal does not touch the input-directory journal. A package deleted
  this way and still present as a transfer folder is **not** reimported at the
  next startup unless its content changes; delete the folder, or its
  ``import_journal`` row, if the data should come back.

Database
========

PostgreSQL is the primary store and the only component that requires backup.
Schema changes are applied automatically at startup via Liquibase; the upgrade
procedure — what to back up, what to compare, what the first start does — is in
:doc:`upgrading`.

.. _monitoring:

Monitoring
==========

The portal reports its health and a few metrics through
`Spring Boot Actuator <https://docs.spring.io/spring-boot/reference/actuator/index.html>`_,
for a monitoring tool or the deployment scripts on the same server. The
endpoints listen on a port of their own, bound to ``127.0.0.1``: they are never
reachable through the portal's port or the reverse proxy.

Management port
---------------

``management.server.port`` decides where the endpoints listen:

- Not set (default): the first free port after the portal's
  (``server.port`` + 1, + 2, … up to + 10), skipping ``soap.port``. With the
  default ``8080`` it is ``8081``. The port in use is logged at start
  (``Management (actuator) port is not configured …, using 8081 on
  127.0.0.1``). When no port in the range is free, the portal does not start.
- Set: exactly that port. The portal does not start when the port equals
  ``server.port`` or ``soap.port``, or another process already listens on it;
  the log names the port.
- ``-1``: the endpoints are switched off.

Set the port explicitly when a monitoring tool needs a fixed address, for
example when ``server.port`` is not ``8080`` or several portals run on one
server:

.. code-block:: yaml

   management:
     server:
       port: 8081

The URLs do not depend on ``server.servlet.context-path``: they are the same
whether the portal runs at the root or under a subpath.

.. warning::

   The endpoints require no authentication; they are protected by being
   reachable only from the server itself. To let a remote monitoring server
   read them, change ``management.server.address`` and restrict access to the
   port by other means (a firewall). Never publish the port to a public
   network.

Endpoints
---------

``http://127.0.0.1:8081/actuator/health/readiness``
   Whether the portal can serve readers: the startup has finished — including
   the search-index bootstrap, which may rebuild the index after an upgrade —
   the database answers, the search index answers a search (on either engine)
   and the disk is not full. HTTP 200 with ``UP``, otherwise 503; the body
   names the state of each part. This is the address for a health probe.
``http://127.0.0.1:8081/actuator/health``
   The overall state, the parts above plus liveness.
``http://127.0.0.1:8081/actuator/prometheus``
   Metrics in the Prometheus format.

Transfagent is deliberately not part of the health check: readers are served
while the data feed is down. Its state is in the metrics below.

Metrics
-------

Besides the standard metrics of the JVM, the HTTP server and the database
connection pool, the portal publishes the values below. Ages are in seconds;
``-1`` means there is nothing to measure or the value is not known yet. Values
that need the database or the search engine are taken every 30 seconds in the
background, so reading the metrics stays fast while either is unreachable —
and the metrics show it. The suggested thresholds are the defaults of the
monitoring profile; adjust them to the deployment.

.. list-table::
   :header-rows: 1
   :widths: 38 47 15

   * - Metric (Prometheus)
     - Meaning
     - Alert
   * - ``aron_db_last_success_age_seconds``
     - Seconds since a connection from the pool last passed the database
       check. Grows while the database is unreachable or the pool has no free
       connection.
     - > 300
   * - ``aron_search_last_success_age_seconds``
     - Seconds since the search index last answered a search. Grows while the
       index cannot be searched (Elasticsearch down, for example).
     - > 300
   * - ``aron_index_dirty_oldest_age_seconds``
     - How far the search index is behind the database: the age of the oldest
       record still waiting to be written to it, counted from the start of the
       import that delivered it - right after a long import the value is
       already that import's duration. Writing is retried every minute, so the
       value keeps growing only while it fails, typically while Elasticsearch
       is unavailable; search then shows outdated records ("Index
       synchronization after an import" above).
     - > 21600
   * - ``aron_index_dirty_count``
     - Entries waiting to be written to the search index.
     -
   * - ``aron_index_rejected_count``
     - Records the search index rejected and set aside ("A record the search
       index rejects" above). Their search results are missing or outdated
       until the data or the configuration is corrected.
     - > 0
   * - ``aron_transfagent_request_pending_oldest_age_seconds``
     - How long the oldest request for a referenced entity has been due
       without Transfagent accepting it — a new request or a repeated one
       ("Requests for referenced entities" above). The portal sends them every
       minute, so a growing value means Transfagent is not running or
       ``transformation-agent-url`` does not point at it; the log shows
       ``Fail to send apu requests batch``.
     - > 3600
   * - ``aron_transfagent_request_pending_count``
     - Requests due to be sent to Transfagent.
     -
   * - ``aron_import_running_seconds``
     - How long the current import or withdrawal of data has been running.
       While an import holds its lock, every further delivery fails with
       ``Concurrent apu upload is running``; a restart releases it.
     - > 21600
   * - ``aron_import_failing_age_seconds``
     - Seconds since imports began to fail; ``-1`` when the last one
       succeeded. The log names the reason of each failed import. A failure
       to write the search index is not a failed import; it shows in
       ``aron_index_dirty_oldest_age_seconds``.
     - > 3600
   * - ``aron_import_last_success_age_seconds``
     - Seconds since an import last succeeded. Informational: days without a
       delivery are normal.
     -
   * - ``disk_free_bytes``
     - Free space on the file system of the working directory.
     - < 10 GB
   * - ``jvm_memory_usage_after_gc``
     - Share of the long-lived heap still used after the last garbage
       collection (``area="heap"``, ``pool="long-lived"``), 0 to 1.
     - > 0.9

The bundle ships the same list as ``csc-metrics.json`` — names, descriptions
and default thresholds in the form the Lightcomp deployment scripts and the
Customer Service Center read.

Why a request failed
====================

When a request fails, the portal answers with a status and a reason: which
record was not found, which filter the section does not have, which piece of a
description a citation could not be built from. The reason of every refused
request is written to the log as a ``WARN``:

.. code-block:: text

   WARN … .w.s.m.a.ResponseStatusExceptionResolver : Resolved [org.springframework.web.server.ResponseStatusException: 404 NOT_FOUND "No such APU."]

The line names the reason, not the request; the request is in the reverse
proxy's access log at the same time. A public portal writes such a line for
every robot asking for a page or a file that does not exist. The lines come
from three loggers, and a deployment that does not want one of them raises its
level, for example to ``error``:

- ``org.springframework.web.servlet.mvc.annotation.ResponseStatusExceptionResolver``
  — the portal's own reasons: a record not found, a filter refused, a
  citation not built;
- ``org.springframework.web.servlet.mvc.support.DefaultHandlerExceptionResolver``
  — requests refused before they reach the portal: a path that names no page
  or file, a wrong method, a parameter of the wrong type;
- ``org.springframework.web.servlet.mvc.method.annotation.ExceptionHandlerExceptionResolver``
  — requests the old interface (``/api/aron``) cannot serve, such as a bound
  out of range or more than 100 identifiers at once.

.. code-block:: yaml

   logging:
     level:
       org.springframework.web.servlet.mvc.support.DefaultHandlerExceptionResolver: error

The reason is **not** in the response body by default: Spring's
``server.error.include-message`` is ``never``, so a client sees only

.. code-block:: json

   {"timestamp":"…","status":422,"error":"Unprocessable Entity","path":"/api/v1/apu/…/citations"}

That is deliberate. Setting ``server.error.include-message: always`` adds the
reason to **every** error response. For the errors the portal reports on
purpose that is exactly what someone debugging needs ("No such APU.", the
missing part of a citation). For an unexpected error — status 500 — the same
field carries the exception's own message, which in this stack can name a
database column, a file path on the server or an internal component. Stack
traces are a separate setting and stay off either way.

Hence the recommendation:

- **public portal** — leave it off and read the reason in the log. The reader
  is shown the portal's own message anyway; the portal's reasons are
  English diagnostics written for whoever debugs, not text a reader could act
  on.
- **test or evaluation server** — turn it on. It is the same reasoning as
  ``system.expose-version``: such a server exists to be inspected, and having
  the reason in the response saves a trip to the log. The commented block is
  in ``application.yml.template``.

Failed requests are never silent in the UI either: they appear in a visible
error bar, with the server's message when the deployment sends one.

.. todo::

   Describe the recommended logging configuration and log locations once the
   deployment packaging (service unit, log rotation) is settled.
