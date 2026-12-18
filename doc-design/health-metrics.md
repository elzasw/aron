# Health and metrics

Status: **implemented** (2026-12-17) in `cz.aron.monitoring`, the bundle's
`csc-metrics.json` and the deployment profile. Actuator has its own port, the
Elza way (§5.1). Still open: §8.

## 1. Goal

A handful of numbers that answer three questions about a running portal, each
alertable by one threshold:

1. **Is the database responsive?**
2. **Is the search index working, and is it up to date with the database?**
3. **Is the channel to Transfagent working and not stuck?** ARON has two:
   the *ingest* (Transfagent pushes APUX over `/cxf/ft`, ARON imports inside
   that call) and the *back channel* (ARON asks Transfagent for referenced
   entities: `queued_apu` → `RequestApus` on `transformation-agent-url`, sent
   every 60 s by `ApuProcessor.sendRequests`).

Out of scope: dashboards, request latency, usage statistics, business counts.

## 2. How the numbers are consumed

ARON needs no reporting code of its own. The deployment engine's
`aron-health` timer already does what CAM, Elza and PEvA Connector use:

```
ARON  /actuator/health/...    --(HEALTH_URL)-->       status up | degraded | down
      /actuator/prometheus    --(CSC_METRICS_URL +    selected values, renamed
                                 csc-metrics.json)-->  by the profile
                                     |
                               heartbeat to CSC: stores the values, alerts on a
                               threshold (with hysteresis), emails the subscribers
```

- `HEALTH_URL` also gates a deploy: `aron-deploy` waits for it before it reports
  success.
- `csc-metrics.json`, shipped by the application, declares each value's key,
  name and description (en + cs), unit and default threshold. CSC imports it
  per product; the engine builds its scrape map from the same file.
- Anything not selected is still available on demand: the remote command
  `metrics` returns the whole Prometheus text.

## 3. Health and metrics answer different questions

**Health** answers "can the portal serve a reader right now?" It is binary,
it degrades the heartbeat, and it fails a deploy. It covers only what readers
need: the database, the search index, disk, and the startup having finished.

**Transfagent is never part of health.** When the feed is down, readers are
still served. A health check that depends on another system turns that
system's outage into a "failed" ARON deploy.

**Metrics** answer "is anything stuck or getting worse?" They are ages and
counts, and the thresholds live in CSC, where an instance can override them.

## 4. Design rules (taken from CAM and Elza)

1. **Reading a gauge never touches the database or the search engine.** A
   sampler on its own thread (every 30 s) runs the probes and queries, and the
   gauges read what it stored. The engine's scrape has a 5 s budget and drops
   *all* metrics when it runs out, so a gauge that waits on a hanging database
   would hide everything at the moment it matters (`CamMonitoringMetrics`).
2. **Ages are in seconds. `-1` means there is nothing to measure, or the value
   is not known yet**, so no "above" threshold fires on it.
3. **The name carries the unit, and no Micrometer base unit is declared.**
   Otherwise the Prometheus registry appends the unit again
   (`..._seconds_seconds`) and the series no longer matches `csc-metrics.json`.
4. **One series per meaning, and no labels that vary per host**, so one
   threshold works on every instance.
5. **Measure the age of the oldest stuck item, not the time since the last
   success**, when the flow can be legitimately idle. PEvA learned this:
   `elza.last_success_age_seconds` reads high whenever there is nothing to send.
   Time since the last success is kept only as context.
6. **Actuator moves to its own port, separate from the one serving the portal
   and the REST APIs, and bound to loopback** (§5.1). Today it is served on
   the public port at `/actuator/**`, and `install.rst` asks the administrator
   to restrict it at the proxy. Adding `prometheus` to a public port would
   publish operational data. A separate port also ignores
   `server.servlet.context-path`, so the URLs are the same on every
   deployment, and the profile can ship them as product defaults instead of
   per-host settings.

## 5. Health endpoint

### 5.1 Management port: taken over from Elza

Elza's `ManagementPortListener` and `actuatorDefaults()` (`ElzaWebApp`), with
one ARON addition for the SOAP port.

- **Settings**: exposure `health,prometheus`, probes on, `show-details:
  always`, the readiness group below and the `elasticsearch` indicator off live
  in the classpath `application.yml`, so the test suite runs on them too. The
  listener adds the port and `management.server.address: 127.0.0.1` as the
  lowest-precedence property source (Elza sets the address as a default
  property): Spring refuses an address without a port of its own, so the two
  belong together. A deployment's `application.yml` or an environment variable
  overrides any of them.
- **`management.server.port`**:
  - not set (default): the first free port from `server.port + 1` to
    `server.port + 10`, written to the log at start. With the default 8080 it
    is **8081**. If none is free, the startup fails;
  - set: exactly that port. The startup fails when it equals `server.port`,
    equals `soap.port`, or is already in use, and the message names the port;
  - `-1`: the endpoints are switched off;
  - `server.port: 0` (random) gives a random management port.
- **ARON addition: the scan skips `soap.port`.** The SOAP connector binds
  later in the startup than the listener runs, so the scan would find the SOAP
  port free and pick it. `install.rst`'s example uses `soap.port: 8081`, which
  is exactly the default management port, so that example moves outside the
  `server.port + 1…10` range.
- The management server does not take `server.servlet.context-path`. The URLs
  are therefore `http://127.0.0.1:<port>/actuator/...` on every deployment,
  whether at the root or under a subpath.
- `SoapPortFilter` is unaffected: it rejects only `/cxf/**` away from the SOAP
  port, and everything else on the SOAP port. The management port is neither.
- The listener is registered in `Application.main` only. `@SpringBootTest`
  does not run `main`, so the shared test context keeps Actuator on its main
  port, where the metric-name test (§7) reads it, and no new test context is
  needed. The port resolution itself is pure logic and gets a plain unit test.
- The profile's defaults (§7) assume the default ports. An instance with
  another `server.port`, or several instances on one host, sets
  `management.server.port` explicitly and the matching URLs in `aron-env`,
  which is Elza's documented rule.

### 5.2 Readiness group

`HEALTH_URL` points at the **readiness group**, composed explicitly in the
shipped defaults:

| Contributor | Source | DOWN when |
|---|---|---|
| `readinessState` | Spring (probes enabled) | startup not finished, which includes the search bootstrap (`SearchIndexManager`) |
| `db` | Spring `DataSourceHealthIndicator` (exists today) | no valid connection |
| `searchIndex` | **new**: the sampler's last search probe, through the port | the engine does not answer a search |
| `diskSpace` | Spring (exists today) | working directory almost full |

- The `searchIndex` contributor is engine-neutral: the same probe serves
  Elasticsearch and Lucene. It reports the sampler's result, so a hanging
  engine cannot hang the health request.
- **Spring's `elasticsearch` indicator is turned off by default.** It checks
  the cluster, not our index, and under Lucene it reports DOWN. That is why
  `application-dev.yml` and `application-test.yml` carry
  `management.health.elasticsearch.enabled: false` today, and the config
  template tells every Lucene deployment to add it. That step disappears.
- Readiness switches to `ACCEPTING_TRAFFIC` only after the
  `ApplicationReadyEvent` listeners return. So a deploy that triggers a full
  reindex waits for it, which is correct. A large corpus may then need a
  longer `HEALTH_WAIT_RETRIES` (CAM uses 120 × 5 s). *Verify during
  implementation.*
- Details shown always (`show-details: always`). This is safe on a loopback
  port, and it lets an operator see *which* contributor failed.

## 6. Proposed metrics

### 6.1 Alerted by default (`monitored: true`)

| Key (CSC) | Meaning | Default threshold |
|---|---|---|
| `aron.db.last_success_age_seconds` | Seconds since a pool connection last passed `isValid(5 s)` in the sampler. Grows while the database is unreachable or the pool has no free connection. | > 300 |
| `aron.search.last_success_age_seconds` | Seconds since the smallest search the port accepts (one hit, no facets, through `IndexingService`) last succeeded. Works the same for both engines. | > 300 |
| `aron.index.dirty_oldest_age_seconds` | Age of the oldest `index_dirty` row; `-1` when the set is empty. The index is behind the database: the synchronization after a committed import keeps failing (for example, Elasticsearch is down). The import itself succeeded, and the set is retried every minute (bug 10403), so only a lasting failure lets the age grow. Search meanwhile quietly serves stale records. The marks are written in the import's transaction with `CURRENT_TIMESTAMP`, which PostgreSQL fixes at the transaction's start, so they become visible already as old as the import: the threshold must not be shorter than the running import's. An Elasticsearch outage needs no short one here, the search probe reports it within minutes. | > 21600 |
| `aron.index.rejected_count` | Rows of `index_rejected`: records whose document the engine refused for its content, or that could not be built (bug 10409). They no longer hold up the dirty set, so the lag gauge stays quiet about them, and this is what names them. Each is retried with a delay doubling up to a day, at every start, and at once when marked again. A count above zero needs a person: the data or the configuration has to change. | > 0 |
| `aron.transfagent.request_pending_oldest_age_seconds` | How long the oldest due `queued_apu` row (`next_request_at` in the past) has been due; `-1` when none. A new request is due at once, an unanswered one again after the retry interval (bug 10404), so a repetition does not count its earlier wait. The sender runs every 60 s, and a failed send rolls back, so anything older than a few minutes means Transfagent does not accept requests (down, wrong URL, contract error). The sender is a `@Scheduled` task, so a dead scheduler shows here too (and, with work waiting, in the dirty set's age, whose retry runs on the same scheduler). | > 3600 |
| `aron.import.running_seconds` | How long the current import or withdrawal has held its lock (APUSRC or DAO, whichever is longer); `-1` when idle. Catches a hung import: while it holds the lock, every further delivery fails with "Concurrent apu upload is running". | > 21600 (*calibrate*) |
| `aron.import.failing_age_seconds` | Seconds since the current failure streak of imports began; `-1` when the last import succeeded. A single bad package followed by good ones does not alert; deliveries that keep failing do. A failed index synchronization is not a failed import: it shows in the dirty set's age. | > 3600 |
| `disk.free_bytes` | Micrometer `disk_free_bytes`: the filesystem of the working directory, which holds `./data` (tiles, files, Lucene) in the default layout. | < 10 GiB |
| `jvm.memory.usage_after_gc` | Micrometer `jvm_memory_usage_after_gc{area=heap,pool=long-lived}`. | > 0.9 |

The import values are in memory, recorded by `ImportDataProcessingService` as
it takes and releases the lock. The database and index values come from the
sampler.

### 6.2 Context, stored but not alerted

| Key | Why not alerted |
|---|---|
| `aron.index.dirty_count` | Size matters less than age; shows how far behind the index is. |
| `aron.transfagent.request_pending_count` | Same reason. |
| `aron.import.last_success_age_seconds` | Idle periods are legitimate (rule 5). |

### 6.3 Deliberately left out

- **Requests Transfagent did not answer.** Since bug 10404 the delivery of an
  entity deletes its request, so the rows with `request_count > 0` are exactly
  the unanswered ones, and a given-up request has `next_request_at` null. Still
  not a metric: an entity Transfagent cannot serve stays given up for good, so
  a count would carry a permanent residue no threshold fits. The log names
  each request the portal gives up on.
- Request rates and latencies (`http_server_requests`), connection-pool
  details, Elasticsearch cluster status: available through the `metrics`
  command when someone is diagnosing, not needed to know the instance is
  healthy.

## 7. What changed where

**aron2.git**
- Dependency `micrometer-registry-prometheus` (version from the Spring Boot BOM).
- `cz.aron.monitoring`: `AronMonitoringMetrics` (a `MeterBinder` + sampler),
  `SearchIndexHealthIndicator`, `ImportActivity` (recorded by
  `ImportDataProcessingService` around each run it locks) and
  `ManagementPortListener` (registered in `Application.main`, §5.1). No new
  table, no Liquibase change, and no configuration key of our own.
- Backlog ages are computed by the database
  (`SELECT COUNT(*), MIN(…), LOCALTIMESTAMP`): the rows are written with the
  database's clock, so comparing against the JVM's would add any difference
  between the two and the time-zone handling of `timestamp` columns.
- `csc-metrics.json` in the bundle root (`bundle/src/assembly/content/`): the
  single source of keys, names (en + cs), units and thresholds.
- Tests: `ManagementPortListenerTest` and `ImportActivityTest` (plain unit
  tests), and `MonitoringTest` in the shared context: the readiness group's
  members, no `elasticsearch` contributor, both backlog ages, the import wiring,
  and one case per profile metric asserting that its series appears in
  `/actuator/prometheus` - which pins the names against rule 3 and stops the
  profile and the code from drifting apart. `@SpringBootTest` turns metrics
  export off; the test overlay turns Prometheus back on by property, since
  `@AutoConfigureObservability` would fork a context.
- Docs: `operations.rst` gets a Monitoring section with the endpoints and the
  metrics table (Elza's `09-monitoring.rst` model); `install.rst`'s URL table
  (actuator leaves the public port) and its `soap.port` example (§5.1);
  changelog `New` + `Changed` `config`;
  `upgrading.rst` for whoever probes `/actuator/health` on the main port today;
  a short invariants bullet in `CLAUDE.md`.

**deployment.git (profile)**
- `product-defaults.sh`:
  `HEALTH_URL=http://127.0.0.1:8081/actuator/health/readiness`,
  `CSC_METRICS_URL=http://127.0.0.1:8081/actuator/prometheus`,
  `CSC_METRICS_PROFILE=$APP_HOME/current/csc-metrics.json`. Because the
  management port follows from the default server port and ignores the
  context path, these become product defaults instead of per-host settings;
  only an instance with non-default ports overrides them in `aron-env`.
  `HEALTH_WAIT_RETRIES=120` (10 min): readiness includes the search
  bootstrap, which a configuration change turns into a full reindex.
- Snapshots: a snapshot deploy stages `aron.jar` alone, so the snapshot job
  publishes `csc-metrics.json` beside it and the profile's deploy hook
  (`aron-check-config.sh`) downloads it into the staged release on
  `--snapshot` - CAM's way. Elza carries a hand-written `CSC_METRICS_MAP` in
  its profile instead, which a snapshot needs no file for but which has to be
  kept in step with the shipped profile by hand.
- `jq` becomes a host prerequisite.

**CSC**: upload the profile to the ARON product ("Import profile") whenever it
changes.

## 8. Still open

- **Thresholds**: there is no data on how long a real delivery takes, so a
  running import alerts after a deliberately long 6 h, and the dirty set's age
  after the same 6 h (its age includes the import, §6). Shorten both once
  real deliveries have been measured.

## 9. Found on the way (separate issues, not part of this change)

- **The dirty set had no retry** (bug 10403, fixed): a synchronization that
  failed after the commit waited for the next import or a restart, and failed
  the transfer although the import was committed. It is now retried every
  minute under the import lock, the transfer succeeds, and
  `aron.index.dirty_oldest_age_seconds` is what reports a lasting failure
  (doc-design/search-port.md §12).
- **One record the engine rejects for good blocked the dirty set** (bug 10409,
  fixed). A failed batch stayed whole and batches go in uuid order, so the retry
  hit the same batch forever and nothing after it was written; the lag gauge
  alerted, but nothing named the record. Now the engine's per-document refusals
  are written aside, a batch failing as a whole is halved while the engine
  answers, and the record moves to `index_rejected`, counted by
  `aron.index.rejected_count` (doc-design/search-port.md §12).
- **`queued_apu` was never cleaned** (bug 10404, fixed): the table only grew,
  the sender's 60-second query had no index, and each entity was requested
  once and never again. Now an import records and deletes requests in its own
  transaction (only for entities the portal does not hold), an unanswered
  request is repeated after `transfagent.request.retry-interval` until
  `transfagent.request.max-attempts` are spent, and the sender selects by the
  indexed `next_request_at`.
