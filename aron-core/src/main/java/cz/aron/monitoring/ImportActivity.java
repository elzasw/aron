package cz.aron.monitoring;

import java.util.Map;
import java.util.OptionalLong;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.atomic.AtomicLong;
import java.util.function.LongSupplier;

import org.springframework.stereotype.Component;

/**
 * What the import is doing, kept in memory for the monitoring gauges: which runs
 * hold an import lock and since when, when the last run succeeded, and since when
 * runs keep failing. A run is one APUSRC import, DAO import or withdrawal - the work
 * done under the locks of {@link cz.aron.integration.ImportDataProcessingService}.
 * <p>
 * Usage: {@code try (var run = importActivity.start()) { ...; run.succeeded(); }} -
 * a run closed without {@link Run#succeeded()} counts as failed.
 */
@Component
public class ImportActivity {

	/** A time that never was. */
	private static final long NEVER = Long.MIN_VALUE;

	private final LongSupplier clock;

	private final AtomicLong runIds = new AtomicLong();

	/** Run id -> epoch millis the run started. */
	private final Map<Long, Long> running = new ConcurrentHashMap<>();

	private final AtomicLong lastSuccessMillis = new AtomicLong(NEVER);

	/** Start of the current failure streak; {@link #NEVER} when the last run succeeded. */
	private final AtomicLong failingSinceMillis = new AtomicLong(NEVER);

	public ImportActivity() {
		this(System::currentTimeMillis);
	}

	ImportActivity(LongSupplier clock) {
		this.clock = clock;
	}

	/** Records the start of a run; close the returned run when it is over. */
	public Run start() {
		long id = runIds.incrementAndGet();
		running.put(id, clock.getAsLong());
		return new Run(id);
	}

	/** Seconds the longest current run has been going; -1 when none runs. */
	public double runningSeconds() {
		OptionalLong oldestStart = running.values().stream().mapToLong(Long::longValue).min();
		return oldestStart.isPresent() ? ageSeconds(clock.getAsLong(), oldestStart.getAsLong())
				: AronMonitoringMetrics.NOT_APPLICABLE;
	}

	/** Seconds since the current failure streak began; -1 when the last run succeeded or none ran. */
	public double failingAgeSeconds() {
		return ageOrNotApplicable(failingSinceMillis.get());
	}

	/** Seconds since a run last succeeded; -1 when none has since the start. */
	public double lastSuccessAgeSeconds() {
		return ageOrNotApplicable(lastSuccessMillis.get());
	}

	private double ageOrNotApplicable(long sinceMillis) {
		return sinceMillis == NEVER ? AronMonitoringMetrics.NOT_APPLICABLE : ageSeconds(clock.getAsLong(), sinceMillis);
	}

	private static double ageSeconds(long now, long sinceMillis) {
		return Math.max(0, (now - sinceMillis) / 1000);
	}

	/** One run; closing it ends the run, as failed unless {@link #succeeded()} was called. */
	public final class Run implements AutoCloseable {

		private final long id;

		private boolean succeeded;

		private Run(long id) {
			this.id = id;
		}

		public void succeeded() {
			succeeded = true;
		}

		@Override
		public void close() {
			if (running.remove(id) == null) {
				return; // closed already
			}
			long now = clock.getAsLong();
			if (succeeded) {
				lastSuccessMillis.set(now);
				failingSinceMillis.set(NEVER);
			} else {
				// a streak keeps the time it began
				failingSinceMillis.compareAndSet(NEVER, now);
			}
		}
	}

}
