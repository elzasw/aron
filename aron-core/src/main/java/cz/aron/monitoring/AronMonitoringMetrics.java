package cz.aron.monitoring;

import java.sql.Connection;
import java.sql.SQLException;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDateTime;
import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.TimeUnit;
import java.util.function.ToDoubleFunction;

import javax.sql.DataSource;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.actuate.health.Health;
import org.springframework.boot.availability.AvailabilityChangeEvent;
import org.springframework.boot.availability.ReadinessState;
import org.springframework.context.event.EventListener;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;

import cz.aron.search.IndexingService;
import io.micrometer.core.instrument.Gauge;
import io.micrometer.core.instrument.MeterRegistry;
import io.micrometer.core.instrument.binder.MeterBinder;
import jakarta.annotation.PostConstruct;
import jakarta.annotation.PreDestroy;

/**
 * The portal's health gauges, published by Actuator's Prometheus endpoint and
 * reported to CSC by the deployment scripts; the bundle's {@code csc-metrics.json}
 * declares their meaning and default thresholds (doc-design/health-metrics.md).
 * <p>
 * Reading a gauge never touches the database or the search engine. A sampler on its
 * own thread probes both and reads the backlogs every 30 s, and the gauges read what
 * it stored, so a scrape stays fast while either hangs - and can report it.
 * <p>
 * Ages are in seconds; -1 means there is nothing to measure or the value is not
 * known yet, which no "above" threshold fires on. A name carries its unit and
 * declares no Micrometer base unit: the Prometheus registry would append it again
 * and the series would no longer match the profile.
 */
@Component
public class AronMonitoringMetrics implements MeterBinder {

	private static final Logger log = LoggerFactory.getLogger(AronMonitoringMetrics.class);

	/** Reported when there is nothing to measure. */
	static final double NOT_APPLICABLE = -1d;

	private static final long SAMPLE_INTERVAL_MS = 30_000;

	/** A search probe that has not succeeded for this long is taken as hanging. */
	private static final long SEARCH_STALE_MS = 3 * SAMPLE_INTERVAL_MS;

	private static final int DB_PROBE_TIMEOUT_SECONDS = 5;

	private final DataSource dataSource;

	private final IndexingService indexingService;

	private final ImportActivity importActivity;

	/** The index lagging behind the database (doc-design/search-port.md §12). */
	private final BacklogSampler dirtySet;

	/** Records whose document the index refused, set aside from the dirty set (bug 10409). */
	private final BacklogSampler rejected;

	/** Requests for referenced entities due to be sent and not yet accepted by Transfagent. */
	private final BacklogSampler pendingRequests;

	/** Epoch millis of the last good database probe; the creation time until then. */
	private volatile long dbLastSuccessMillis = System.currentTimeMillis();

	private boolean dbProbeFailing = false;

	/**
	 * Epoch millis since the search probe runs - from when the portal accepts traffic,
	 * which is after the index bootstrap; 0 before.
	 */
	private volatile long searchActiveSinceMillis = 0;

	/** Epoch millis of the last good search probe; 0 before the first. */
	private volatile long searchLastSuccessMillis = 0;

	/** Why the last search probe failed; {@code null} when it succeeded. */
	private volatile String searchFailure;

	private ScheduledExecutorService sampler;

	public AronMonitoringMetrics(DataSource dataSource, JdbcTemplate jdbcTemplate, IndexingService indexingService,
			ImportActivity importActivity) {
		this.dataSource = dataSource;
		this.indexingService = indexingService;
		this.importActivity = importActivity;
		// both ages are computed by the database against its own clock, the one the rows were written with
		this.dirtySet = new BacklogSampler("index dirty set", jdbcTemplate,
				"SELECT COUNT(*), MIN(requested_at), LOCALTIMESTAMP FROM index_dirty");
		this.rejected = new BacklogSampler("records the index rejected", jdbcTemplate,
				"SELECT COUNT(*), MIN(first_rejected_at), LOCALTIMESTAMP FROM index_rejected");
		// a request waits from when it became due: a new one at once, a repetition after the retry interval
		this.pendingRequests = new BacklogSampler("Transfagent request queue", jdbcTemplate,
				"SELECT COUNT(*), MIN(next_request_at), LOCALTIMESTAMP FROM queued_apu WHERE next_request_at <= LOCALTIMESTAMP");
	}

	@Override
	public void bindTo(MeterRegistry registry) {
		gauge(registry, "aron.db.last_success_age_seconds", AronMonitoringMetrics::dbLastSuccessAgeSeconds,
				"Seconds since a pool connection last passed the database check; grows while the database"
						+ " is unreachable or the pool has no free connection");
		gauge(registry, "aron.search.last_success_age_seconds", AronMonitoringMetrics::searchLastSuccessAgeSeconds,
				"Seconds since the search index last answered a search; -1 until the portal accepts traffic");
		gauge(registry, "aron.index.dirty_oldest_age_seconds", m -> m.dirtySet.oldestAgeSeconds(),
				"Age of the oldest record whose search document still has to be re-derived; grows while the"
						+ " index synchronization keeps failing; -1 when the index is up to date");
		gauge(registry, "aron.index.dirty_count", m -> m.dirtySet.count(),
				"Entries of the index dirty set (a record may be listed more than once)");
		gauge(registry, "aron.index.rejected_count", m -> m.rejected.count(),
				"Records whose search document the index refused or that could not be built; their search state"
						+ " is out of date, they are listed with the reason in index_rejected and retried with a"
						+ " growing delay");
		gauge(registry, "aron.transfagent.request_pending_oldest_age_seconds",
				m -> m.pendingRequests.oldestAgeSeconds(),
				"Age of the oldest request for a referenced entity that is due and not yet accepted by Transfagent,"
						+ " counted from when it became due; grows while Transfagent cannot be reached; -1 when none"
						+ " waits");
		gauge(registry, "aron.transfagent.request_pending_count", m -> m.pendingRequests.count(),
				"Requests for referenced entities that are due and not yet accepted by Transfagent");
		gauge(registry, "aron.import.running_seconds", m -> m.importActivity.runningSeconds(),
				"Seconds the longest current import or withdrawal has held its lock; -1 when idle");
		gauge(registry, "aron.import.failing_age_seconds", m -> m.importActivity.failingAgeSeconds(),
				"Seconds since imports began to fail; -1 when the last one succeeded");
		gauge(registry, "aron.import.last_success_age_seconds", m -> m.importActivity.lastSuccessAgeSeconds(),
				"Seconds since an import last succeeded; -1 when none has since the start");
	}

	private void gauge(MeterRegistry registry, String name, ToDoubleFunction<AronMonitoringMetrics> value,
			String description) {
		Gauge.builder(name, this, value).description(description).register(registry);
	}

	/**
	 * State of the search index for its health contributor: the outcome of the last
	 * probe, so a hanging engine cannot hang the health request.
	 */
	Health searchHealth() {
		long activeSince = searchActiveSinceMillis;
		if (activeSince == 0) {
			return Health.unknown().withDetail("reason", "starting; probed once the portal accepts traffic").build();
		}
		long lastSuccess = searchLastSuccessMillis;
		String failure = searchFailure;
		long silentMillis = System.currentTimeMillis() - (lastSuccess != 0 ? lastSuccess : activeSince);
		Health.Builder health;
		if (failure != null) {
			health = Health.down().withDetail("error", failure);
		} else if (silentMillis > SEARCH_STALE_MS) {
			health = Health.down().withDetail("error", "no search probe completed for " + silentMillis / 1000 + " s");
		} else if (lastSuccess == 0) {
			return Health.unknown().withDetail("reason", "not probed yet").build();
		} else {
			health = Health.up();
		}
		if (lastSuccess != 0) {
			health.withDetail("lastSuccess", Instant.ofEpochMilli(lastSuccess).toString());
		}
		return health.build();
	}

	/** The search probe starts once the portal accepts traffic, i.e. after the index bootstrap. */
	@EventListener
	public void onReadiness(AvailabilityChangeEvent<ReadinessState> event) {
		if (event.getState() == ReadinessState.ACCEPTING_TRAFFIC) {
			if (searchActiveSinceMillis == 0) {
				searchActiveSinceMillis = System.currentTimeMillis();
			}
			// health is accurate at once, not only after the next tick
			sampler.execute(this::sampleSafely);
		} else {
			searchActiveSinceMillis = 0;
		}
	}

	/** The sampler has its own thread: a blocked shared scheduler must not stop the probes. */
	@PostConstruct
	void startSampler() {
		sampler = Executors.newSingleThreadScheduledExecutor(runnable -> {
			Thread thread = new Thread(runnable, "AronMonitoringSampler");
			thread.setDaemon(true);
			return thread;
		});
		sampler.scheduleWithFixedDelay(this::sampleSafely, 0, SAMPLE_INTERVAL_MS, TimeUnit.MILLISECONDS);
	}

	@PreDestroy
	void stopSampler() {
		if (sampler != null) {
			sampler.shutdownNow();
		}
	}

	private void sampleSafely() {
		try {
			sample();
		} catch (Throwable e) {
			// an exception escaping the task would cancel all further runs
			log.error("Monitoring sample failed", e);
		}
	}

	/** Takes one sample of everything that needs the database or the search engine. */
	synchronized void sample() {
		probeDatabase();
		dirtySet.sample();
		rejected.sample();
		pendingRequests.sample();
		if (searchActiveSinceMillis != 0) {
			probeSearch();
		}
	}

	private void probeDatabase() {
		String failure;
		try (Connection connection = dataSource.getConnection()) {
			failure = connection.isValid(DB_PROBE_TIMEOUT_SECONDS) ? null : "connection is not valid";
		} catch (SQLException | RuntimeException e) {
			failure = String.valueOf(e.getMessage());
		}
		if (failure == null) {
			dbLastSuccessMillis = System.currentTimeMillis();
			if (dbProbeFailing) {
				log.info("Database check succeeded again");
				dbProbeFailing = false;
			}
		} else if (!dbProbeFailing) {
			log.warn("Database check failed: {}", failure);
			dbProbeFailing = true;
		}
	}

	private void probeSearch() {
		try {
			indexingService.probe();
			searchLastSuccessMillis = System.currentTimeMillis();
			if (searchFailure != null) {
				log.info("Search index check succeeded again");
				searchFailure = null;
			}
		} catch (RuntimeException e) {
			if (searchFailure == null) {
				log.warn("Search index check failed: {}", e.toString());
			}
			searchFailure = e.getMessage() != null ? e.getMessage() : e.getClass().getName();
		}
	}

	private double dbLastSuccessAgeSeconds() {
		return ageSeconds(dbLastSuccessMillis);
	}

	private double searchLastSuccessAgeSeconds() {
		long activeSince = searchActiveSinceMillis;
		if (activeSince == 0) {
			return NOT_APPLICABLE;
		}
		// until the first success, from activation: an engine that never answers still shows
		long lastSuccess = searchLastSuccessMillis;
		return ageSeconds(lastSuccess != 0 ? lastSuccess : activeSince);
	}

	private static double ageSeconds(long sinceMillis) {
		return Math.max(0, (System.currentTimeMillis() - sinceMillis) / 1000);
	}

	/** A database-held backlog: its size and the age of its oldest entry, sampled. */
	private static final class BacklogSampler {

		private final String name;

		private final JdbcTemplate jdbcTemplate;

		/** Selects the count, the oldest entry's time and the database's current time. */
		private final String sql;

		/** The last good sample; {@code null} before the first. */
		private volatile Backlog value;

		private boolean failing = false;

		BacklogSampler(String name, JdbcTemplate jdbcTemplate, String sql) {
			this.name = name;
			this.jdbcTemplate = jdbcTemplate;
			this.sql = sql;
		}

		void sample() {
			try {
				value = jdbcTemplate.query(sql, rs -> {
					rs.next();
					LocalDateTime oldest = rs.getObject(2, LocalDateTime.class);
					LocalDateTime now = rs.getObject(3, LocalDateTime.class);
					double oldestAge = oldest == null ? NOT_APPLICABLE
							: Math.max(0, Duration.between(oldest, now).toSeconds());
					return new Backlog(rs.getLong(1), oldestAge, System.currentTimeMillis());
				});
				if (failing) {
					log.info("Sampling the {} succeeded again", name);
					failing = false;
				}
			} catch (RuntimeException e) {
				// keeps the previous value; a database outage is reported by the database check
				if (!failing) {
					log.warn("Sampling the {} failed: {}", name, e.toString());
					failing = true;
				}
			}
		}

		double count() {
			Backlog backlog = value;
			return backlog == null ? NOT_APPLICABLE : backlog.count();
		}

		/** The oldest entry's age now: its age when sampled plus the time since. */
		double oldestAgeSeconds() {
			Backlog backlog = value;
			if (backlog == null || backlog.oldestAgeSeconds() < 0) {
				return NOT_APPLICABLE;
			}
			return backlog.oldestAgeSeconds() + ageSeconds(backlog.sampledAtMillis());
		}
	}

	private record Backlog(long count, double oldestAgeSeconds, long sampledAtMillis) {
	}

}
