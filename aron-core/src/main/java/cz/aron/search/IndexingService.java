package cz.aron.search;

import java.util.ArrayList;
import java.util.Collection;
import java.util.List;
import java.util.Map;

import org.springframework.stereotype.Service;

import com.esotericsoftware.kryo.Kryo;

import cz.aron.domain.ApuEntity;
import cz.aron.domain.Relation;
import cz.aron.domain.dto.IdLabelDto;
import cz.aron.search.ApuSearchQuery.SortMode;

/**
 * Engine-neutral indexing facade: converts domain entities to search documents
 * (via {@link ApuDocumentBuilder}) and hands them to the configured
 * {@link SearchIndex} adapter. The import pipeline and the startup bootstrap
 * talk only to this service - never to an engine adapter directly.
 */
@Service
public class IndexingService {

	/** The cheapest search the port accepts: every record, one hit, the total counted up to one. */
	private static final ApuSearchQuery PROBE = new ApuSearchQuery(null, null, List.of(), List.of(), List.of(), 0, 1,
			SortMode.RELEVANCE, 1);

	private final SearchIndex searchIndex;

	private final ApuDocumentBuilder documentBuilder;

	public IndexingService(SearchIndex searchIndex, ApuDocumentBuilder documentBuilder) {
		this.searchIndex = searchIndex;
		this.documentBuilder = documentBuilder;
	}

	/**
	 * Indexes the given APUs (those flagged as indexed). The parts blob of each one
	 * is deserialized with the supplied {@link Kryo}, so a caller indexing a whole
	 * batch borrows a single instance (see {@code KryoSerializer.doWithKryo})
	 * instead of one per APU.
	 *
	 * @return the documents the engine refused (see {@link SearchIndex#indexApus})
	 */
	public List<RejectedDocument> indexApus(Kryo kryo, Collection<ApuEntity> apus,
			Map<String, IdLabelDto> apuRefLabels) {
		var documents = new ArrayList<ApuDocument>(apus.size());
		for (var apu : apus) {
			if (apu.isIndexed()) {
				documents.add(documentBuilder.build(kryo, apu, apuRefLabels));
			}
		}
		if (documents.isEmpty()) {
			return List.of();
		}
		return searchIndex.indexApus(documents);
	}

	public void indexRels(Collection<Relation> rels) {
		var documents = new ArrayList<RelationDocument>(rels.size());
		for (var rel : rels) {
			if (rel.isRemove()) {
				continue;
			}
			documents.add(new RelationDocument(rel.getSource().toString(), rel.getRelation(),
					rel.getTarget().toString()));
		}
		if (!documents.isEmpty()) {
			searchIndex.indexRelations(documents);
		}
	}

	public void deleteApus(Collection<String> uuids) {
		searchIndex.deleteApus(uuids);
	}

	/** Read side of the port - the only search entry point of the new API. */
	public ApuSearchResult search(ApuSearchQuery query) {
		return searchIndex.search(query);
	}

	/** Runs the cheapest search there is; throws when the engine does not answer it. */
	public void probe() {
		searchIndex.search(PROBE);
	}

	public void createSchema() {
		searchIndex.createSchema();
	}

	public void dropSchema() {
		searchIndex.dropSchema();
	}

	public Long storedSchemaCrc() {
		return searchIndex.storedSchemaCrc();
	}

	public void storeSchemaCrc(long crc) {
		searchIndex.storeSchemaCrc(crc);
	}

}
