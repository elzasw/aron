package cz.aron.web.v1;

import java.io.IOException;
import java.io.UncheckedIOException;
import java.util.EnumMap;
import java.util.EnumSet;
import java.util.Map;
import java.util.Set;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Component;

import cz.aron.api.v1.model.ApuType;
import cz.aron.domain.facets.FacetsLoader;
import cz.aron.search.ApuSearchQuery.SortMode;
import jakarta.annotation.PostConstruct;

/**
 * The order of a section's results when the reader has entered no query - the
 * optional {@code defaultSort:} map of searchConfig.yaml, APU type to sort mode.
 * Its {@code DEFAULT} key orders the general search and every section the map
 * leaves out; without that key they list the oldest records first. With a
 * query the results are ranked by relevance whatever this says.
 */
@Component
public class DefaultSorts {

	static final String DEFAULT_KEY = "DEFAULT";

	/** Oldest first, undated last. */
	static final SortMode BUILT_IN = SortMode.DATE_ASC;

	/**
	 * Relevance is no choice here: without a query nothing is scored, so it
	 * would be the name order under another name.
	 */
	private static final Set<SortMode> ALLOWED = EnumSet.of(SortMode.NAME, SortMode.NAME_DESC,
			SortMode.DATE_ASC, SortMode.DATE_DESC);

	private final FacetsLoader facetsLoader;

	private Map<ApuType, SortMode> byType;

	private SortMode otherwise = BUILT_IN;

	@Autowired
	DefaultSorts(FacetsLoader facetsLoader) {
		this.facetsLoader = facetsLoader;
	}

	/** A fixed configuration - for unit tests, which have no configuration file. */
	DefaultSorts(Map<?, ?> configured) {
		this.facetsLoader = null;
		read(configured);
	}

	@PostConstruct
	void load() {
		if (byType != null) {
			return;
		}
		try {
			read(facetsLoader.loadConfig().getDefaultSort());
		} catch (IOException e) {
			throw new UncheckedIOException("Fail to load search configuration", e);
		}
	}

	/** The order without a query; a null type is the general search. */
	public SortMode forType(ApuType apuType) {
		return apuType != null ? byType.getOrDefault(apuType, otherwise) : otherwise;
	}

	/** Read untyped: YAML may hand over a value that is not a string, and the error should name it. */
	private void read(Map<?, ?> configured) {
		var result = new EnumMap<ApuType, SortMode>(ApuType.class);
		if (configured != null) {
			for (Map.Entry<?, ?> entry : configured.entrySet()) {
				String key = String.valueOf(entry.getKey());
				SortMode mode = sortMode(key, String.valueOf(entry.getValue()));
				if (DEFAULT_KEY.equals(key)) {
					otherwise = mode;
				} else {
					result.put(apuType(key), mode);
				}
			}
		}
		byType = result;
	}

	private static ApuType apuType(String value) {
		try {
			return ApuType.fromValue(value);
		} catch (IllegalArgumentException e) {
			throw new IllegalStateException("searchConfig defaultSort: '" + value
					+ "' is neither " + DEFAULT_KEY + " nor an APU type", e);
		}
	}

	private static SortMode sortMode(String key, String value) {
		for (SortMode mode : ALLOWED) {
			if (mode.name().equals(value)) {
				return mode;
			}
		}
		throw new IllegalStateException("searchConfig defaultSort " + key
				+ ": must be NAME, NAME_DESC, DATE_ASC or DATE_DESC, not '" + value + "'");
	}
}
