package cz.aron.web.v1;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Map;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.test.util.ReflectionTestUtils;

import cz.aron.api.v1.model.ApuType;
import cz.aron.domain.facets.FacetsLoader;
import cz.aron.search.ApuSearchQuery.SortMode;

/**
 * The order of a section's results without a query - searchConfig.yaml's
 * {@code defaultSort:}. A mistake there stops the startup with the key named,
 * since otherwise the section would quietly keep another order.
 */
class DefaultSortsTest {

	@Test
	void aSectionLeftOutAndTheGeneralSearchListTheOldestFirst() {
		var sorts = new DefaultSorts(Map.of("ENTITY", "NAME"));

		assertThat(sorts.forType(ApuType.FUND)).isEqualTo(SortMode.DATE_ASC);
		assertThat(sorts.forType(null)).isEqualTo(SortMode.DATE_ASC);
		assertThat(new DefaultSorts((Map<?, ?>) null).forType(ApuType.FUND)).isEqualTo(SortMode.DATE_ASC);
	}

	@Test
	void aConfiguredSectionKeepsItsOwnOrder() {
		var sorts = new DefaultSorts(Map.of("ENTITY", "NAME", "FUND", "DATE_DESC"));

		assertThat(sorts.forType(ApuType.ENTITY)).isEqualTo(SortMode.NAME);
		assertThat(sorts.forType(ApuType.FUND)).isEqualTo(SortMode.DATE_DESC);
	}

	@Test
	void theDefaultKeyOrdersTheGeneralSearchAndTheSectionsLeftOut() {
		var sorts = new DefaultSorts(Map.of("DEFAULT", "NAME", "FUND", "DATE_DESC"));

		assertThat(sorts.forType(null)).isEqualTo(SortMode.NAME);
		assertThat(sorts.forType(ApuType.ENTITY)).isEqualTo(SortMode.NAME);
		assertThat(sorts.forType(ApuType.FUND)).isEqualTo(SortMode.DATE_DESC);
	}

	@Test
	void relevanceIsNoDefaultWithoutAQuery() {
		// nothing is scored without a query, so it would be the name order renamed
		assertThatThrownBy(() -> new DefaultSorts(Map.of("FUND", "RELEVANCE")))
				.isInstanceOf(IllegalStateException.class)
				.hasMessageContaining("defaultSort FUND")
				.hasMessageContaining("not 'RELEVANCE'");
	}

	@Test
	void anUnknownTypeStopsTheStartup() {
		assertThatThrownBy(() -> new DefaultSorts(Map.of("FONDS", "NAME")))
				.isInstanceOf(IllegalStateException.class)
				.hasMessageContaining("'FONDS' is neither DEFAULT nor an APU type");
	}

	@Test
	void theDefaultKeyTakesOnlyTheOrdersASectionCan() {
		assertThatThrownBy(() -> new DefaultSorts(Map.of("DEFAULT", "RELEVANCE")))
				.isInstanceOf(IllegalStateException.class)
				.hasMessageContaining("defaultSort DEFAULT");
	}

	@Test
	void theFileItselfIsRead(@TempDir Path directory) throws IOException {
		var sorts = loaded(directory, "defaultSort:\n  DEFAULT: DATE_DESC\n  ENTITY: NAME_DESC\n");

		assertThat(sorts.forType(ApuType.ENTITY)).isEqualTo(SortMode.NAME_DESC);
		assertThat(sorts.forType(ApuType.FUND)).isEqualTo(SortMode.DATE_DESC);
		assertThat(sorts.forType(null)).isEqualTo(SortMode.DATE_DESC);
	}

	@Test
	void aKeyWithNothingUnderItKeepsTheBuiltInOrder(@TempDir Path directory) throws IOException {
		var sorts = loaded(directory, "defaultSort:\n");

		assertThat(sorts.forType(ApuType.ENTITY)).isEqualTo(SortMode.DATE_ASC);
	}

	@Test
	void aMistakeInTheFileStopsTheStartup(@TempDir Path directory) {
		assertThatThrownBy(() -> loaded(directory, "defaultSort:\n  ENTITY: name\n"))
				.isInstanceOf(IllegalStateException.class)
				.hasMessageContaining("defaultSort ENTITY")
				.hasMessageContaining("not 'name'");
	}

	private static DefaultSorts loaded(Path directory, String yaml) throws IOException {
		Path file = directory.resolve("searchConfig.yaml");
		Files.writeString(file, yaml, StandardCharsets.UTF_8);
		var loader = new FacetsLoader(null);
		ReflectionTestUtils.setField(loader, "facetConfig", file.toString());
		var sorts = new DefaultSorts(loader);
		sorts.load();
		return sorts;
	}
}
