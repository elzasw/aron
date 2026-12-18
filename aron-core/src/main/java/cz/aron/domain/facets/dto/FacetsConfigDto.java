package cz.aron.domain.facets.dto;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

public class FacetsConfigDto {
    private List<FacetConfigDto> facets = new ArrayList<>();

    /** Optional query-side relevance weights (doc-design/search-relevance.md §4.3). */
    private RelevanceSettingsDto relevance;

    /** Optional order of a section's results without a query: APU type -> sort mode. */
    private Map<String, String> defaultSort = new LinkedHashMap<>();

	public List<FacetConfigDto> getFacets() {
		return facets;
	}

	public void setFacets(List<FacetConfigDto> facets) {
		this.facets = facets;
	}

	public RelevanceSettingsDto getRelevance() {
		return relevance;
	}

	public void setRelevance(RelevanceSettingsDto relevance) {
		this.relevance = relevance;
	}

	public Map<String, String> getDefaultSort() {
		return defaultSort;
	}

	public void setDefaultSort(Map<String, String> defaultSort) {
		this.defaultSort = defaultSort;
	}
}
