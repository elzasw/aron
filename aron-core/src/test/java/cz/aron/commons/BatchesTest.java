package cz.aron.commons;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.util.LinkedHashSet;
import java.util.List;
import java.util.stream.IntStream;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.ValueSource;

/**
 * Unit tests of the batching that keeps SQL {@code IN} lists and terms queries within their
 * limits: every item lands in exactly one batch, in order, and no batch is empty.
 */
class BatchesTest {

	@ParameterizedTest
	@CsvSource({
			"0, 3, ''",
			"1, 3, 1",
			"3, 3, 3",
			"7, 3, 3 3 1",
			"2500, 1000, 1000 1000 500" })
	void everyItemLandsInOneBatchOfAtMostTheSize(int items, int size, String expectedSizes) {
		List<Integer> input = IntStream.range(0, items).boxed().toList();

		var batches = Batches.of(input, size);

		assertThat(batches).map(List::size).map(String::valueOf)
				.containsExactly(expectedSizes.isEmpty() ? new String[0] : expectedSizes.split(" "));
		assertThat(batches.stream().flatMap(List::stream)).containsExactlyElementsOf(input);
	}

	@Test
	void aSetIsBatchedInItsIterationOrder() {
		var set = new LinkedHashSet<>(List.of("c", "a", "b"));

		assertThat(Batches.of(set, 2)).containsExactly(List.of("c", "a"), List.of("b"));
	}

	@ParameterizedTest
	@ValueSource(ints = { 0, -1 })
	void aBatchSizeBelowOneIsRejected(int size) {
		assertThatThrownBy(() -> Batches.of(List.of(1), size))
				.isInstanceOf(IllegalArgumentException.class)
				.hasMessageContaining(String.valueOf(size));
	}
}
