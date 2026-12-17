package cz.aron.search;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.time.Duration;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.function.Consumer;
import java.util.stream.IntStream;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;

/**
 * How a batch that fails as a whole is taken apart (bug 10409): plain, with the
 * synchronization's steps as functions, because a failing engine is a state the
 * shared context cannot produce. The database side - what is set aside, what
 * leaves the dirty set - is ApuManagementTest's.
 */
class IndexSynchronizerTest {

	private final List<UUID> batch = IntStream.range(0, 10).mapToObj(i -> UUID.randomUUID()).toList();

	/** Every call the synchronization made, and whether it went through. */
	private final List<List<UUID>> calls = new ArrayList<>();

	private final List<UUID> written = new ArrayList<>();

	private final Map<UUID, RuntimeException> setAside = new LinkedHashMap<>();

	private int probes;

	@Test
	void aBatchIsHalvedUntilTheRecordAtFaultStandsAlone() {
		UUID atFault = batch.get(8);

		IndexSynchronizer.syncIsolating(batch, failingFor(Set.of(atFault)), this::engineAnswers, setAside::put);

		assertThat(setAside).containsOnlyKeys(atFault);
		assertThat(setAside.get(atFault)).hasMessage("refused " + atFault);
		assertThat(written)
				.containsExactlyInAnyOrderElementsOf(batch.stream().filter(uuid -> !uuid.equals(atFault)).toList());
		// one failed call per level on the way down: 10, 5, 3, 2, 1 records
		assertThat(calls.stream().filter(call -> call.contains(atFault))).hasSize(5);
	}

	@Test
	void everyRecordAtFaultIsSetAsideAndNothingElse() {
		UUID first = batch.get(0);
		UUID last = batch.get(9);

		IndexSynchronizer.syncIsolating(batch, failingFor(Set.of(first, last)), this::engineAnswers, setAside::put);

		assertThat(setAside).containsOnlyKeys(first, last);
		assertThat(written).hasSize(8).doesNotContain(first, last);
	}

	/** An outage fails every part alike: one attempt, one probe, and the pass stops. */
	@Test
	void whileTheEngineDoesNotAnswerNothingIsSplitOrSetAside() {
		var outage = new IllegalStateException("connection refused");

		assertThatThrownBy(() -> IndexSynchronizer.syncIsolating(batch, uuids -> {
			calls.add(uuids);
			throw outage;
		}, () -> {
			probes++;
			return false;
		}, setAside::put)).isSameAs(outage);

		assertThat(calls).hasSize(1);
		assertThat(probes).isEqualTo(1);
		assertThat(setAside).isEmpty();
	}

	/** What the engine reports as its own state - a blocked or overloaded cluster - is never split. */
	@Test
	void aFailureTheEngineReportsAsItsOwnStopsThePassAtOnce() {
		var blocked = new SearchIndexUnavailableException("index blocked by the disk watermark", null);

		assertThatThrownBy(() -> IndexSynchronizer.syncIsolating(batch, uuids -> {
			calls.add(uuids);
			throw blocked;
		}, this::engineAnswers, setAside::put)).isSameAs(blocked);

		assertThat(calls).hasSize(1);
		assertThat(probes).isZero();
		assertThat(setAside).isEmpty();
	}

	@ParameterizedTest
	@CsvSource({ "1, PT1M", "2, PT2M", "3, PT4M", "11, PT1024M", "12, PT24H", "1000, PT24H" })
	void theRetryDelayDoublesUpToADay(int attempts, Duration delay) {
		assertThat(IndexSynchronizer.retryDelay(attempts)).isEqualTo(delay);
	}

	/** A sync that fails for any call containing one of the given records and writes the rest. */
	private Consumer<List<UUID>> failingFor(Set<UUID> atFault) {
		return uuids -> {
			calls.add(List.copyOf(uuids));
			for (UUID uuid : uuids) {
				if (atFault.contains(uuid)) {
					throw new IllegalArgumentException("refused " + uuid);
				}
			}
			written.addAll(uuids);
		};
	}

	private boolean engineAnswers() {
		probes++;
		return true;
	}

}
