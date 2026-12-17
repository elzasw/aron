package cz.aron.monitoring;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.concurrent.atomic.AtomicLong;

import org.junit.jupiter.api.Test;

/** The import's state as the monitoring gauges read it. */
class ImportActivityTest {

	private final AtomicLong now = new AtomicLong(1_000_000);

	private final ImportActivity activity = new ImportActivity(now::get);

	private void advanceSeconds(long seconds) {
		now.addAndGet(seconds * 1000);
	}

	@Test
	void nothingIsKnownBeforeTheFirstRun() {
		assertThat(activity.runningSeconds()).isEqualTo(-1);
		assertThat(activity.failingAgeSeconds()).isEqualTo(-1);
		assertThat(activity.lastSuccessAgeSeconds()).isEqualTo(-1);
	}

	@Test
	void aRunCountsWhileItHoldsItsLock() {
		try (var run = activity.start()) {
			advanceSeconds(90);
			assertThat(activity.runningSeconds()).isEqualTo(90);
			run.succeeded();
		}
		assertThat(activity.runningSeconds()).isEqualTo(-1);
		advanceSeconds(10);
		assertThat(activity.lastSuccessAgeSeconds()).isEqualTo(10);
	}

	@Test
	void theLongestOfConcurrentRunsCounts() {
		// an APUSRC and a DAO import hold different locks
		try (var apuRun = activity.start()) {
			advanceSeconds(60);
			try (var daoRun = activity.start()) {
				advanceSeconds(5);
				assertThat(activity.runningSeconds()).isEqualTo(65);
				daoRun.succeeded();
			}
			apuRun.succeeded();
		}
	}

	@Test
	void aRunClosedWithoutSuccessStartsAFailureStreakThatKeepsItsStart() {
		try (var run = activity.start()) {
			// an exception leaves the block before succeeded()
		}
		advanceSeconds(100);
		try (var run = activity.start()) {
			// fails again
		}
		advanceSeconds(20);

		assertThat(activity.failingAgeSeconds()).isEqualTo(120);
		assertThat(activity.lastSuccessAgeSeconds()).isEqualTo(-1);
	}

	@Test
	void aSuccessEndsTheStreak() {
		try (var run = activity.start()) {
			// fails
		}
		try (var run = activity.start()) {
			run.succeeded();
		}

		assertThat(activity.failingAgeSeconds()).isEqualTo(-1);
		assertThat(activity.lastSuccessAgeSeconds()).isZero();
	}

}
