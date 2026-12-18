package cz.aron.search.lucene;

import java.io.IOException;
import java.io.UncheckedIOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.LocalDateTime;
import java.time.ZoneOffset;
import java.time.format.DateTimeParseException;
import java.util.ArrayList;
import java.util.Collection;
import java.util.Comparator;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;

import org.apache.lucene.analysis.Analyzer;
import org.apache.lucene.analysis.LowerCaseFilter;
import org.apache.lucene.analysis.TokenStream;
import org.apache.lucene.analysis.miscellaneous.ASCIIFoldingFilter;
import org.apache.lucene.analysis.miscellaneous.PerFieldAnalyzerWrapper;
import org.apache.lucene.analysis.ngram.NGramTokenFilter;
import org.apache.lucene.analysis.standard.StandardTokenizer;
import org.apache.lucene.analysis.tokenattributes.CharTermAttribute;
import org.apache.lucene.document.Document;
import org.apache.lucene.document.Field;
import org.apache.lucene.document.LongPoint;
import org.apache.lucene.document.LongRange;
import org.apache.lucene.document.SortedDocValuesField;
import org.apache.lucene.document.SortedNumericDocValuesField;
import org.apache.lucene.document.StringField;
import org.apache.lucene.document.TextField;
import org.apache.lucene.index.DirectoryReader;
import org.apache.lucene.index.IndexNotFoundException;
import org.apache.lucene.index.IndexWriter;
import org.apache.lucene.index.IndexWriterConfig;
import org.apache.lucene.index.MultiTerms;
import org.apache.lucene.index.Term;
import org.apache.lucene.index.Terms;
import org.apache.lucene.index.TermsEnum;
import org.apache.lucene.search.BooleanClause.Occur;
import org.apache.lucene.search.BooleanQuery;
import org.apache.lucene.search.BoostQuery;
import org.apache.lucene.search.FieldDoc;
import org.apache.lucene.search.IndexSearcher;
import org.apache.lucene.search.MatchAllDocsQuery;
import org.apache.lucene.search.PhraseQuery;
import org.apache.lucene.search.PrefixQuery;
import org.apache.lucene.search.Query;
import org.apache.lucene.search.SearcherManager;
import org.apache.lucene.search.Sort;
import org.apache.lucene.search.SortField;
import org.apache.lucene.search.SortedNumericSortField;
import org.apache.lucene.search.TermInSetQuery;
import org.apache.lucene.search.TermQuery;
import org.apache.lucene.search.TopDocs;
import org.apache.lucene.store.AlreadyClosedException;
import org.apache.lucene.store.ByteBuffersDirectory;
import org.apache.lucene.store.Directory;
import org.apache.lucene.store.FSDirectory;
import org.apache.lucene.util.BytesRef;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.stereotype.Component;

import cz.aron.domain.DataType;
import cz.aron.domain.types.TypesHolder;
import cz.aron.domain.types.dto.ItemType;
import cz.aron.search.ApuDocument;
import cz.aron.search.ContentLocale;
import cz.aron.search.Stemmers;
import cz.aron.search.ApuSearchQuery;
import cz.aron.search.ApuSearchResult;
import cz.aron.search.FieldFilter;
import cz.aron.search.RejectedDocument;
import cz.aron.search.RelationDocument;
import cz.aron.search.SearchIndex;
import cz.aron.search.SearchIndexUnavailableException;
import cz.aron.search.relevance.RelevancePlan;
import jakarta.annotation.PreDestroy;

/**
 * Embedded Lucene adapter of the search port (doc-design/search-port.md): a supported
 * engine for small/ES-less deployments, and the engine of tests and dev mode.
 * Elasticsearch is Lucene inside, so analysis behavior (tokenization, lowercase,
 * ASCII folding) matches the production ES adapter by construction rather than
 * by imitation. Serves the new API fully; the old API's search endpoints run on
 * this index too, dev/test-grade, via {@link LuceneOldApiSearch}.
 * <p>
 * Storage: {@code search.lucene.path} set = persisted index under that directory
 * ({@code apu/}, {@code rels/} subdirectories); unset = in-memory (tests, dev
 * mode - rebuilt on startup by {@link cz.aron.search.SearchIndexManager}).
 * <p>
 * Layout: mirrors the ES mapping semantics per types.yaml - STRING item fields
 * are analyzed text, ENUM/APU_REF/LINK/INTEGER values are exact terms, UNITDATE
 * {@code ~L}/{@code ~H} bounds become long points (epoch millis) for interval
 * filters. Facet buckets are counted by term enumeration per field - suited to
 * the embedded scale this adapter targets. The indexed-fields CRC lives in the
 * Lucene commit user data (the analog of the ES index {@code _meta}).
 */
@ConditionalOnProperty(name = "search.engine", havingValue = "lucene")
@Component
public class LuceneSearchIndex implements SearchIndex {

	private static final String SCHEMA_CRC_KEY = "schemaCrc";

	private static final String LAYOUT_VERSION_KEY = "layoutVersion";

	/**
	 * Version of the Lucene document layout produced by this code. Bump on any
	 * layout change (new doc-values, changed field types): a persisted index
	 * committed under a different version reports no stored CRC, so the startup
	 * bootstrap rebuilds and reindexes it.
	 */
	private static final String LAYOUT_VERSION = "9";

	private final Analyzer foldingAnalyzer = new FoldingAnalyzer();

	/** Stemming chain of the content locale ({@code Stemmers.analyzer}); {@code null} = no stemmer. */
	private final Analyzer stemmingAnalyzer;

	private final TypesHolder typesHolder;

	private final Directory apuDirectory;

	private final Directory relsDirectory;

	private final IndexWriter apuWriter;

	private final IndexWriter relsWriter;

	private final SearcherManager apuSearchers;

	/** Mirrors the ES analysis chain used for analyzed fields: standard tokenizer + lowercase + ASCII folding. */
	private static final class FoldingAnalyzer extends Analyzer {
		@Override
		protected TokenStreamComponents createComponents(String fieldName) {
			var tokenizer = new StandardTokenizer();
			TokenStream stream = new LowerCaseFilter(tokenizer);
			stream = new ASCIIFoldingFilter(stream);
			return new TokenStreamComponents(tokenizer, stream);
		}

		@Override
		public int getPositionIncrementGap(String fieldName) {
			// ES's default gap for multi-valued text: phrases never match across
			// two values of allText (doc-design/search-relevance.md §4.1)
			return 100;
		}
	}

	/**
	 * The folding chain plus fixed trigrams - the substring-match companions
	 * ({@code *Grams} fields, R-15). Mirrors the ES {@code folding_and_ngram}
	 * analyzer; tokens shorter than the gram size yield nothing on both engines.
	 */
	private static final class GramAnalyzer extends Analyzer {
		@Override
		protected TokenStreamComponents createComponents(String fieldName) {
			var tokenizer = new StandardTokenizer();
			TokenStream stream = new LowerCaseFilter(tokenizer);
			stream = new ASCIIFoldingFilter(stream);
			stream = new NGramTokenFilter(stream, 3, 3, false);
			return new TokenStreamComponents(tokenizer, stream);
		}

		@Override
		public int getPositionIncrementGap(String fieldName) {
			return 100;
		}
	}

	/** Fields of the stemming chain - the inflection-aware companions (R-17). */
	private static final Set<String> STEMMED_FIELDS = Set.of("allTextStemmed", "nameStemmed", "nameVariantsStemmed");

	/** Per-field routing: gram fields run the trigram chain, stemmed fields the stemming one, the rest folding. */
	private final Analyzer fieldAnalyzer;

	public LuceneSearchIndex(TypesHolder typesHolder, ContentLocale contentLocale,
			@Value("${search.lucene.path:}") String path) {
		this.typesHolder = typesHolder;
		this.stemmingAnalyzer = Stemmers.analyzer(contentLocale.getLocale());
		var perField = new HashMap<String, Analyzer>(Map.of(
				"allTextGrams", new GramAnalyzer(),
				"nameGrams", new GramAnalyzer(),
				"nameVariantsGrams", new GramAnalyzer()));
		if (stemmingAnalyzer != null) {
			STEMMED_FIELDS.forEach(field -> perField.put(field, stemmingAnalyzer));
		}
		this.fieldAnalyzer = new PerFieldAnalyzerWrapper(foldingAnalyzer, perField);
		try {
			if (path == null || path.isBlank()) {
				apuDirectory = new ByteBuffersDirectory();
				relsDirectory = new ByteBuffersDirectory();
			} else {
				Path root = Path.of(path);
				Files.createDirectories(root.resolve("apu"));
				Files.createDirectories(root.resolve("rels"));
				apuDirectory = FSDirectory.open(root.resolve("apu"));
				relsDirectory = FSDirectory.open(root.resolve("rels"));
			}
			apuWriter = new IndexWriter(apuDirectory, new IndexWriterConfig(fieldAnalyzer));
			relsWriter = new IndexWriter(relsDirectory, new IndexWriterConfig(fieldAnalyzer));
			apuSearchers = new SearcherManager(apuWriter, null);
		} catch (IOException e) {
			throw new UncheckedIOException("Fail to open Lucene search index", e);
		}
	}

	@PreDestroy
	public void close() throws IOException {
		apuSearchers.close();
		apuWriter.close();
		relsWriter.close();
		apuDirectory.close();
		relsDirectory.close();
	}

	// --- schema lifecycle ---------------------------------------------------

	@Override
	public void createSchema() {
		// the "schema" (analyzers, field handling) lives in code - materialize an
		// initial commit so a persisted index directory is valid after startup
		commitAndRefresh();
	}

	@Override
	public void dropSchema() {
		try {
			apuWriter.deleteAll();
			apuWriter.setLiveCommitData(Set.of());
			relsWriter.deleteAll();
			relsWriter.setLiveCommitData(Set.of());
		} catch (IOException e) {
			throw new UncheckedIOException(e);
		}
		commitAndRefresh();
	}

	@Override
	public Long storedSchemaCrc() {
		try (var reader = DirectoryReader.open(apuDirectory)) {
			var userData = reader.getIndexCommit().getUserData();
			if (!LAYOUT_VERSION.equals(userData.get(LAYOUT_VERSION_KEY))) {
				// index written by another layout version = treat as no schema
				return null;
			}
			String crc = userData.get(SCHEMA_CRC_KEY);
			return crc != null ? Long.valueOf(crc) : null;
		} catch (IndexNotFoundException e) {
			// no commit yet = schema does not exist
			return null;
		} catch (IOException e) {
			throw new UncheckedIOException(e);
		}
	}

	@Override
	public void storeSchemaCrc(long crc) {
		apuWriter.setLiveCommitData(Set.of(Map.entry(SCHEMA_CRC_KEY, Long.toString(crc)),
				Map.entry(LAYOUT_VERSION_KEY, LAYOUT_VERSION)));
		commitAndRefresh();
	}

	// --- write side ---------------------------------------------------------

	@Override
	public List<RejectedDocument> indexApus(Collection<ApuDocument> documents) {
		var rejected = new ArrayList<RejectedDocument>();
		try {
			for (var document : documents) {
				try {
					apuWriter.updateDocument(new Term("uuid", document.getUuid()), toLuceneDocument(document));
				} catch (IllegalArgumentException e) {
					// the document's own fault (an immense term, an inconsistent field): Lucene drops
					// that document, keeps the one it replaced, and the writer goes on
					rejected.add(new RejectedDocument(document.getUuid(), e.getMessage()));
				}
			}
			commitAndRefresh();
		} catch (IOException | UncheckedIOException | AlreadyClosedException e) {
			// the writer's own trouble - a full disk, a writer closed by an earlier fatal error
			throw new SearchIndexUnavailableException("The embedded index cannot be written: " + e.getMessage(), e);
		}
		return rejected;
	}

	@Override
	public void indexRelations(Collection<RelationDocument> relations) {
		try {
			for (var relation : relations) {
				var doc = new Document();
				doc.add(new StringField("source", relation.source(), Field.Store.YES));
				doc.add(new StringField("relation", relation.relation(), Field.Store.YES));
				doc.add(new StringField("target", relation.target(), Field.Store.YES));
				relsWriter.addDocument(doc);
			}
			relsWriter.commit();
		} catch (IOException e) {
			throw new UncheckedIOException(e);
		}
	}

	@Override
	public void deleteApus(Collection<String> uuids) {
		if (uuids.isEmpty()) {
			return;
		}
		try {
			apuWriter.deleteDocuments(uuids.stream().map(uuid -> new Term("uuid", uuid)).toArray(Term[]::new));
		} catch (IOException e) {
			throw new UncheckedIOException(e);
		}
		commitAndRefresh();
	}

	// --- read side ----------------------------------------------------------

	@Override
	public ApuSearchResult search(ApuSearchQuery query) {
		try {
			IndexSearcher searcher = apuSearchers.acquire();
			try {
				// mainQuery excludes the apuType restriction, so the typeCounts
				// enumeration can ignore it; hits/buckets/bounds add it back
				Query mainQuery = buildMainQuery(query);
				Query fullQuery = withApuType(withFacetFilters(mainQuery, query.filters(), List.of()), query.apuType());
				long exactTotal = searcher.count(fullQuery);
				var hits = new ArrayList<ApuSearchResult.Hit>();
				if (exactTotal > query.from() && query.size() > 0) {
					int wanted = query.from() + query.size();
					// doDocScores: the RELEVANCE chain leads with the score field
					TopDocs top = searcher.search(fullQuery, wanted, sortFor(query.sort()), true);
					var storedFields = searcher.storedFields();
					for (int i = query.from(); i < top.scoreDocs.length; i++) {
						var doc = storedFields.document(top.scoreDocs[i].doc);
						hits.add(new ApuSearchResult.Hit(doc.get("uuid"), doc.get("name"), doc.get("description"),
								doc.get("type"), Boolean.parseBoolean(doc.get("containsDigitalObjects"))));
					}
				}
				// the count is exact either way (cheap on an embedded index); the
				// report mirrors the ES adapter's contract: capped = (totalUpTo, GTE)
				boolean capped = query.totalUpTo() != null && exactTotal > query.totalUpTo();
				return new ApuSearchResult(capped ? query.totalUpTo() : exactTotal,
						capped ? ApuSearchResult.TotalRelation.GTE : ApuSearchResult.TotalRelation.EQ,
						hits, countBuckets(searcher, query, mainQuery),
						computeBounds(searcher, query, mainQuery), countTypes(searcher, query, mainQuery));
			} finally {
				apuSearchers.release(searcher);
			}
		} catch (IOException e) {
			throw new UncheckedIOException(e);
		}
	}

	/**
	 * Full deterministic sort chain of a mode: primary key, then nameSort, then
	 * the uuid tie-break; documents without the sorted value (no name, no
	 * dating) sort last in either direction (doc-design/search-relevance.md §4.4).
	 */
	private static Sort sortFor(ApuSearchQuery.SortMode mode) {
		var uuid = new SortField("uuid", SortField.Type.STRING);
		return switch (mode) {
			case RELEVANCE -> new Sort(SortField.FIELD_SCORE, nameSortField(false), uuid);
			case NAME -> new Sort(nameSortField(false), uuid);
			case NAME_DESC -> new Sort(nameSortField(true), uuid);
			case DATE_ASC -> new Sort(dateSortField("dateL", false), nameSortField(false), uuid);
			case DATE_DESC -> new Sort(dateSortField("dateH", true), nameSortField(false), uuid);
		};
	}

	private static SortField nameSortField(boolean reverse) {
		var field = new SortField("nameSort", SortField.Type.STRING, reverse);
		// missing-last must flip with the direction (STRING_LAST = "greater than
		// everything", which a reversed sort would file FIRST)
		field.setMissingValue(reverse ? SortField.STRING_FIRST : SortField.STRING_LAST);
		return field;
	}

	private static SortField dateSortField(String field, boolean reverse) {
		var sortField = new SortedNumericSortField(field, SortField.Type.LONG, reverse);
		sortField.setMissingValue(reverse ? Long.MIN_VALUE : Long.MAX_VALUE);
		return sortField;
	}

	/**
	 * Bucket counting by term enumeration: for each requested bucket field, every
	 * term of the field is counted against the query without the paired filter
	 * field's own facet filters (multi-select semantics). Buckets are ordered by
	 * count descending (ties by value) and capped by the requested size. Cost
	 * grows with term cardinality - fine for the embedded scale this adapter
	 * targets.
	 *
	 * <p>A label condition ({@link ApuSearchQuery.BucketRequest#labelQuery}) is
	 * tested on the label half of each {@code uuid|label} term BEFORE the term
	 * is counted - the order {@link LuceneOldApiSearch#relScope} uses for the old
	 * UI's nested autocomplete: only the matching terms cost a count query, and
	 * the match decides per relation (per term), never per record.
	 */
	private Map<String, List<ApuSearchResult.Bucket>> countBuckets(IndexSearcher searcher, ApuSearchQuery query,
			Query mainQuery) throws IOException {
		if (query.buckets().isEmpty()) {
			return Map.of();
		}
		var result = new HashMap<String, List<ApuSearchResult.Bucket>>();
		for (ApuSearchQuery.BucketRequest bucket : query.buckets()) {
			Query base = withApuType(withFacetFilters(mainQuery, query.filters(), List.of(bucket.filterField())),
					query.apuType());
			List<String> labelTokens = bucket.labelQuery() != null ? analyze(bucket.labelQuery()) : null;
			var buckets = new ArrayList<ApuSearchResult.Bucket>();
			Terms terms = MultiTerms.getTerms(searcher.getIndexReader(), bucket.bucketField());
			if (terms != null) {
				TermsEnum iterator = terms.iterator();
				BytesRef term;
				while ((term = iterator.next()) != null) {
					String value = term.utf8ToString();
					if (labelTokens != null && !labelMatches(labelTokens, value)) {
						continue;
					}
					long count = searcher.count(new BooleanQuery.Builder()
							.add(base, Occur.MUST)
							.add(new TermQuery(new Term(bucket.bucketField(), value)), Occur.FILTER)
							.build());
					if (count > 0) {
						buckets.add(new ApuSearchResult.Bucket(value, count));
					}
				}
			}
			buckets.sort(Comparator.comparingLong(ApuSearchResult.Bucket::count).reversed()
					.thenComparing(ApuSearchResult.Bucket::value));
			result.put(bucket.bucketField(), buckets.size() > bucket.size()
					? new ArrayList<>(buckets.subList(0, bucket.size()))
					: buckets);
		}
		return result;
	}

	/**
	 * Lower/upper bound field of a dating field: the document-level hull for
	 * {@link FieldFilter#ANY_DATING}, the item type's own {@code ~L}/{@code ~H}
	 * otherwise. The ES adapter maps the same two names, so a Range filter and a
	 * bounds request mean the same thing on both engines.
	 */
	private static String boundField(String field, boolean upper) {
		if (FieldFilter.ANY_DATING.equals(field)) {
			return upper ? "dateH" : "dateL";
		}
		return field + (upper ? "~H" : "~L");
	}

	/**
	 * Matches the documents carrying a dating of that item type. Asked of the
	 * bound field rather than of the intervals, so that "undated" means the same
	 * here as in the count the reader is shown beside the slider.
	 */
	private static Query datedQuery(String field) {
		return LongPoint.newRangeQuery(boundField(field, false), Long.MIN_VALUE, Long.MAX_VALUE);
	}

	/**
	 * Dating bounds per requested UNITDATE field: min of the lower bound, max of
	 * the upper one (doc-values), plus how many of the same documents carry no
	 * such dating - two more counts, cheap on an embedded index.
	 */
	private Map<String, ApuSearchResult.Bounds> computeBounds(IndexSearcher searcher, ApuSearchQuery query,
			Query mainQuery) throws IOException {
		if (query.bounds().isEmpty()) {
			return Map.of();
		}
		var result = new HashMap<String, ApuSearchResult.Bounds>();
		for (var request : query.bounds()) {
			String field = request.boundsField();
			Query base = withApuType(withFacetFilters(mainQuery, query.filters(), request.filterFields()),
					query.apuType());
			Long min = minMaxMillis(searcher, base, boundField(field, false), false);
			Long max = minMaxMillis(searcher, base, boundField(field, true), true);
			if (min != null && max != null) {
				long undated = searcher.count(base) - searcher.count(new BooleanQuery.Builder()
						.add(base, Occur.MUST)
						.add(datedQuery(field), Occur.FILTER)
						.build());
				result.put(field, new ApuSearchResult.Bounds(min, max, undated));
			}
		}
		return result;
	}

	/**
	 * Min/max of a date-bound field's doc-values over the matching documents,
	 * resolved as a top-1 search sorted by the field; {@code null} when no
	 * matching document carries the field. Shared with {@link LuceneOldApiSearch}
	 * (the old API's MIN/MAX metric aggregations).
	 */
	Long minMaxMillis(IndexSearcher searcher, Query query, String field, boolean max) throws IOException {
		long missingMarker = max ? Long.MIN_VALUE : Long.MAX_VALUE;
		var sortField = new SortedNumericSortField(field, SortField.Type.LONG, max);
		sortField.setMissingValue(missingMarker);
		var top = searcher.search(query, 1, new Sort(sortField));
		if (top.scoreDocs.length > 0 && top.scoreDocs[0] instanceof FieldDoc fieldDoc) {
			long value = ((Number) fieldDoc.fields[0]).longValue();
			if (value != missingMarker) {
				return value;
			}
		}
		return null;
	}

	private Query buildMainQuery(ApuSearchQuery query) throws IOException {
		var root = new BooleanQuery.Builder();
		if (query.fulltext() != null) {
			RelevancePlan plan = query.fulltext();
			// the gate decides WHAT matches - filter context, no score pollution;
			// scores come exclusively from the weighted tiers (R-9)
			var gate = new BooleanQuery.Builder();
			for (RelevancePlan.GateClause slot : plan.gate()) {
				gate.add(gateSlotQuery(slot), Occur.SHOULD);
			}
			gate.setMinimumNumberShouldMatch(plan.minimumShouldMatch());
			root.add(gate.build(), Occur.FILTER);
			for (RelevancePlan.Clause clause : plan.scoring()) {
				root.add(clauseQuery(clause, true), Occur.SHOULD);
			}
		} else {
			root.add(new MatchAllDocsQuery(), Occur.MUST);
		}
		// the apuType restriction is added by the caller (see search()), so the
		// typeCounts enumeration can ignore it
		for (FieldFilter filter : query.filters()) {
			if (filter instanceof FieldFilter.Text text) {
				root.add(textFieldQuery(text), Occur.FILTER);
			}
			if (filter instanceof FieldFilter.Related related) {
				root.add(relatedQuery(related), Occur.FILTER);
			}
		}
		return root.build();
	}

	/**
	 * Relation query: the reference fields matching any named target, ORed with
	 * the document's own uuid being one of the pre-resolved ones. Part of the
	 * main query (not of the per-facet filters), so bucket counts respect it.
	 * A query with no clause matches nothing, which is what an empty relation
	 * should do.
	 */
	private static Query relatedQuery(FieldFilter.Related related) {
		var or = new BooleanQuery.Builder();
		// one set query per field rather than a clause per (field, target) pair:
		// the built-in relation facet spans every reference field, so the pairwise
		// form would hit Lucene's clause limit on a handful of targets
		if (!related.targets().isEmpty()) {
			var targets = related.targets().stream().map(BytesRef::new).toList();
			for (String field : related.refFields()) {
				or.add(new TermInSetQuery(field, targets), Occur.SHOULD);
			}
		}
		if (!related.uuids().isEmpty()) {
			or.add(new TermInSetQuery("uuid", related.uuids().stream().map(BytesRef::new).toList()),
					Occur.SHOULD);
		}
		or.setMinimumNumberShouldMatch(1);
		return or.build();
	}

	/** ANDs the apuType restriction onto a query ({@code null} type = unchanged). */
	private static Query withApuType(Query base, String apuType) {
		if (apuType == null) {
			return base;
		}
		return new BooleanQuery.Builder()
				.add(base, Occur.MUST)
				.add(new TermQuery(new Term("type", apuType)), Occur.FILTER)
				.build();
	}

	/**
	 * Matching documents per APU type - fulltext and the other facet filters
	 * apply; neither the query's own apuType restriction (the user can switch
	 * sections) nor a filter on the type field itself does, so the built-in type
	 * facet is offered under the same multi-select rule as every other facet:
	 * a selected type never hides the alternatives to it.
	 * Ordered by count descending, ties by type.
	 */
	private List<ApuSearchResult.Bucket> countTypes(IndexSearcher searcher, ApuSearchQuery query, Query mainQuery)
			throws IOException {
		if (!query.typeCounts()) {
			return List.of();
		}
		Query base = withFacetFilters(mainQuery, query.filters(), List.of("type"));
		var counts = new ArrayList<ApuSearchResult.Bucket>();
		Terms terms = MultiTerms.getTerms(searcher.getIndexReader(), "type");
		if (terms != null) {
			TermsEnum iterator = terms.iterator();
			BytesRef term;
			while ((term = iterator.next()) != null) {
				String value = term.utf8ToString();
				long count = searcher.count(new BooleanQuery.Builder()
						.add(base, Occur.MUST)
						.add(new TermQuery(new Term("type", value)), Occur.FILTER)
						.build());
				if (count > 0) {
					counts.add(new ApuSearchResult.Bucket(value, count));
				}
			}
		}
		counts.sort(Comparator.comparingLong(ApuSearchResult.Bucket::count).reversed()
				.thenComparing(ApuSearchResult.Bucket::value));
		return counts;
	}

	/** One gate slot: its only alternative directly, several as an any-of query. */
	private Query gateSlotQuery(RelevancePlan.GateClause slot) throws IOException {
		if (slot.anyOf().size() == 1) {
			return clauseQuery(slot.anyOf().get(0), false);
		}
		var any = new BooleanQuery.Builder();
		for (RelevancePlan.Clause clause : slot.anyOf()) {
			any.add(clauseQuery(clause, false), Occur.SHOULD);
		}
		any.setMinimumNumberShouldMatch(1);
		return any.build();
	}

	/** Mechanical translation of one planned clause (doc-design/search-relevance.md §4.7). */
	private Query clauseQuery(RelevancePlan.Clause clause, boolean boosted) throws IOException {
		Query query = switch (clause.kind()) {
			case TERM -> new TermQuery(new Term(clause.field(), clause.text()));
			case PREFIX -> new PrefixQuery(new Term(clause.field(), clause.text()));
			case PHRASE -> phraseQuery(clause.field(), clause.text());
			case ALL_TERMS -> termsQuery(clause.field(), clause.text(), Occur.MUST);
			case ANY_TERM -> termsQuery(clause.field(), clause.text(), Occur.SHOULD);
		};
		return boosted && clause.weight() != 1.0f ? new BoostQuery(query, clause.weight()) : query;
	}

	/** Consecutive analyzed tokens; the analyzer matches the indexed chain. */
	private Query phraseQuery(String field, String text) throws IOException {
		var builder = new PhraseQuery.Builder();
		for (String token : analyze(field, text)) {
			builder.add(new Term(field, token));
		}
		return builder.build();
	}

	// gram-field clauses arrive PRE-SPLIT into trigrams from the planner, so the
	// plain folding chain is right for their query side; stemmed fields analyze
	// with their own chain (the ES analog: the field's search analyzer)
	private Query termsQuery(String field, String text, Occur occur) throws IOException {
		var bool = new BooleanQuery.Builder();
		for (String token : analyze(field, text)) {
			bool.add(new TermQuery(new Term(field, token)), occur);
		}
		return bool.build();
	}

	private Query textFieldQuery(FieldFilter.Text filter) throws IOException {
		return allWordsLastPrefixQuery(filter.field(), filter.text());
	}

	/**
	 * All analyzed words must match, the last one as a prefix (ES matchPhrasePrefix
	 * analog). Shared with {@link LuceneOldApiSearch} (the old API's FTXF filter).
	 */
	Query allWordsLastPrefixQuery(String field, String text) throws IOException {
		List<String> tokens = analyze(text);
		var bool = new BooleanQuery.Builder();
		for (int i = 0; i < tokens.size(); i++) {
			Query tokenQuery = i == tokens.size() - 1
					? new PrefixQuery(new Term(field, tokens.get(i)))
					: new TermQuery(new Term(field, tokens.get(i)));
			bool.add(tokenQuery, Occur.MUST);
		}
		return bool.build();
	}

	/**
	 * Adds the facet filters (Values, Range) except those on the excluded field
	 * (multi-select semantics); a Values filter is an OR over its values, a Range
	 * filter an interval intersection over the field's bound fields
	 * (engine-shared logic).
	 */
	private static Query withFacetFilters(Query base, List<FieldFilter> filters, List<String> excludedFields) {
		var root = new BooleanQuery.Builder().add(base, Occur.MUST);
		boolean any = false;
		for (FieldFilter filter : filters) {
			if (filter instanceof FieldFilter.Values values && !excludedFields.contains(values.field())) {
				var or = new BooleanQuery.Builder();
				values.values().forEach(v -> or.add(new TermQuery(new Term(values.field(), v)), Occur.SHOULD));
				or.setMinimumNumberShouldMatch(1);
				root.add(or.build(), Occur.FILTER);
				any = true;
			} else if (filter instanceof FieldFilter.Range range
					&& excludedFields.stream().noneMatch(range.fields()::contains)) {
				Query intersection = intersectionQuery(range);
				if (intersection != null) {
					root.add(range.includeUndated() ? orUndated(range.fields(), intersection) : intersection,
							Occur.FILTER);
					any = true;
				}
			}
		}
		return any ? root.build() : base;
	}

	/**
	 * A dating of any of the fields overlapping the range; {@code null} when both
	 * bounds are open and there is nothing to ask.
	 */
	private static Query intersectionQuery(FieldFilter.Range range) {
		if (range.from() == null && range.to() == null) {
			return null;
		}
		long from = range.from() != null ? toEpochMillis(range.from()) : Long.MIN_VALUE;
		long to = range.to() != null ? toEpochMillis(range.to()) : Long.MAX_VALUE;
		return anyOf(range.fields(), field -> intervalQuery(field, from, to));
	}

	/** A dating of that item type overlapping [from, to] - see {@code addInterval}. */
	static Query intervalQuery(String field, long from, long to) {
		return LongRange.newIntersectsQuery(field, new long[] { from }, new long[] { to });
	}

	/**
	 * The intersection, or a document carrying no such dating at all - what
	 * {@code includeUndated} asks for.
	 */
	private static Query orUndated(List<String> fields, Query intersection) {
		return new BooleanQuery.Builder()
				.add(intersection, Occur.SHOULD)
				.add(new BooleanQuery.Builder()
						.add(new MatchAllDocsQuery(), Occur.MUST)
						.add(anyOf(fields, LuceneSearchIndex::datedQuery), Occur.MUST_NOT)
						.build(), Occur.SHOULD)
				.setMinimumNumberShouldMatch(1)
				.build();
	}

	/** OR over the fields, so one facet can span several dating item types. */
	private static Query anyOf(List<String> fields, java.util.function.Function<String, Query> of) {
		if (fields.size() == 1) {
			return of.apply(fields.get(0));
		}
		var bool = new BooleanQuery.Builder().setMinimumNumberShouldMatch(1);
		fields.forEach(field -> bool.add(of.apply(field), Occur.SHOULD));
		return bool.build();
	}

	/**
	 * The label condition of a bucket request on one {@code uuid|label} term: the
	 * half after the separator, matched like {@link #allWordsLastPrefixQuery}. A
	 * term without a separator carries no label and never matches - the same
	 * answer Elasticsearch gives, where such a value has no nested relation.
	 */
	private boolean labelMatches(List<String> labelTokens, String idLabel) throws IOException {
		int separator = idLabel.indexOf('|');
		return separator >= 0 && matchesAllWordsLastPrefix(labelTokens, idLabel.substring(separator + 1));
	}

	/**
	 * The Java side of {@link #allWordsLastPrefixQuery}: every analyzed word of
	 * the query present in the analyzed value, the last one as a prefix. No word
	 * matches nothing, as an empty query does on either engine - which is why a
	 * reference facet's autocomplete offers its options only once the reader
	 * types. Shared with {@link LuceneOldApiSearch} (the old API's FTXF filter
	 * on a reconstructed relation).
	 */
	boolean matchesAllWordsLastPrefix(List<String> tokens, String value) throws IOException {
		if (tokens.isEmpty()) {
			return false;
		}
		List<String> valueTokens = analyze(value);
		for (int i = 0; i < tokens.size(); i++) {
			String token = tokens.get(i);
			boolean found = i == tokens.size() - 1
					? valueTokens.stream().anyMatch(valueToken -> valueToken.startsWith(token))
					: valueTokens.contains(token);
			if (!found) {
				return false;
			}
		}
		return true;
	}

	/** Runs the folding analysis chain; shared with {@link LuceneOldApiSearch}. */
	List<String> analyze(String text) throws IOException {
		return analyze(foldingAnalyzer, "name", text);
	}

	/** Query-side analysis for one field: stemmed fields run their own chain. */
	private List<String> analyze(String field, String text) throws IOException {
		Analyzer analyzer = stemmingAnalyzer != null && STEMMED_FIELDS.contains(field)
				? stemmingAnalyzer
				: foldingAnalyzer;
		return analyze(analyzer, field, text);
	}

	private static List<String> analyze(Analyzer analyzer, String field, String text) throws IOException {
		var tokens = new ArrayList<String>();
		try (TokenStream stream = analyzer.tokenStream(field, text)) {
			var term = stream.addAttribute(CharTermAttribute.class);
			stream.reset();
			while (stream.incrementToken()) {
				tokens.add(term.toString());
			}
			stream.end();
		}
		return tokens;
	}

	private Document toLuceneDocument(ApuDocument apuDocument) {
		var doc = new Document();
		doc.add(new StringField("uuid", apuDocument.getUuid(), Field.Store.YES));
		// sortable uuid - the final tie-break of every sort mode
		doc.add(new SortedDocValuesField("uuid", new BytesRef(apuDocument.getUuid())));
		doc.add(new LongPoint("apuSourceId", apuDocument.getApuSourceId()));
		doc.add(new StringField("containsDigitalObjects", Boolean.toString(apuDocument.isContainsDigitalObjects()),
				Field.Store.YES));
		if (apuDocument.getName() != null) {
			doc.add(new TextField("name", apuDocument.getName(), Field.Store.YES));
		}
		if (apuDocument.getDescription() != null) {
			doc.add(new TextField("description", apuDocument.getDescription(), Field.Store.YES));
		}
		if (apuDocument.getType() != null) {
			doc.add(new StringField("type", apuDocument.getType(), Field.Store.YES));
		}
		if (apuDocument.getNameSort() != null) {
			// index-time Czech collation key computed by ApuDocumentBuilder
			doc.add(new SortedDocValuesField("nameSort", new BytesRef(apuDocument.getNameSort())));
		}
		if (apuDocument.getNameExact() != null) {
			doc.add(new StringField("nameExact", apuDocument.getNameExact(), Field.Store.NO));
		}
		if (apuDocument.getNameExactFolded() != null) {
			doc.add(new StringField("nameExactFolded", apuDocument.getNameExactFolded(), Field.Store.NO));
		}
		// multi-valued: the analyzer's position gap keeps phrases inside one value
		for (String text : apuDocument.getAllText()) {
			doc.add(new TextField("allText", text, Field.Store.NO));
		}
		// variant name forms with their normalized exact companions (§4.2)
		for (String variant : apuDocument.getNameVariants()) {
			doc.add(new TextField("nameVariants", variant, Field.Store.NO));
		}
		// combined reference-labels scoring field: one field for every ~LABEL value
		for (String label : apuDocument.getRefLabels()) {
			doc.add(new TextField("refLabels", label, Field.Store.NO));
		}
		// inflection-aware companions (R-17): same sources, the stemming chain
		if (stemmingAnalyzer != null) {
			for (String text : apuDocument.getAllText()) {
				doc.add(new TextField("allTextStemmed", text, Field.Store.NO));
			}
			if (apuDocument.getName() != null) {
				doc.add(new TextField("nameStemmed", apuDocument.getName(), Field.Store.NO));
			}
			for (String variant : apuDocument.getNameVariants()) {
				doc.add(new TextField("nameVariantsStemmed", variant, Field.Store.NO));
			}
		}
		// substring-match companions: same sources, the trigram analyzer (R-15)
		for (String text : apuDocument.getAllText()) {
			doc.add(new TextField("allTextGrams", text, Field.Store.NO));
		}
		if (apuDocument.getName() != null) {
			doc.add(new TextField("nameGrams", apuDocument.getName(), Field.Store.NO));
		}
		for (String variant : apuDocument.getNameVariants()) {
			doc.add(new TextField("nameVariantsGrams", variant, Field.Store.NO));
		}
		for (String variant : apuDocument.getNameVariantsExact()) {
			doc.add(new StringField("nameVariantsExact", variant, Field.Store.NO));
		}
		for (String variant : apuDocument.getNameVariantsExactFolded()) {
			doc.add(new StringField("nameVariantsExactFolded", variant, Field.Store.NO));
		}
		addDateBound(doc, "dateL", apuDocument.getDateL());
		addDateBound(doc, "dateH", apuDocument.getDateH());
		for (var entry : apuDocument.getValues().entrySet()) {
			for (Object value : entry.getValue()) {
				if (value instanceof String || value instanceof Number) {
					addValueField(doc, entry.getKey(), String.valueOf(value));
				} else if (value instanceof Map<?, ?> interval) {
					addInterval(doc, entry.getKey(), interval);
				}
			}
		}
		return doc;
	}

	/**
	 * Field typing mirrors the ES mapping built from types.yaml: STRING item
	 * fields and APU_REF {@code ~LABEL} fields are analyzed text, UNITDATE
	 * {@code ~L}/{@code ~H} bounds are long points, everything else is an exact
	 * term (keyword semantics for Values filters and bucket counting).
	 */
	private void addValueField(Document doc, String field, String value) {
		if (field.endsWith("~L") || field.endsWith("~H")) {
			try {
				long millis = toEpochMillis(LocalDateTime.parse(value));
				doc.add(new LongPoint(field, millis));
				// doc-values enable per-document access: min/max metric aggregations
				// of the old API (and future sort/searchAfter slices)
				doc.add(new SortedNumericDocValuesField(field, millis));
				return;
			} catch (DateTimeParseException e) {
				// not a date bound - fall through to the exact term
			}
		}
		if (isAnalyzedField(field)) {
			doc.add(new TextField(field, value, Field.Store.NO));
		} else {
			doc.add(new StringField(field, value, Field.Store.NO));
		}
	}

	/**
	 * Whether a field holds analyzed text - STRING item fields, the APU_REF
	 * {@code ~LABEL} companions and the fixed textual fields - rather than one
	 * exact term. A query whose meaning depends on it (the old API's CONTAINS
	 * pattern, which is matched against terms) reads it here, so the index and
	 * the query side cannot disagree about what a term is.
	 */
	boolean isAnalyzedField(String field) {
		if ("name".equals(field) || "description".equals(field)) {
			return true;
		}
		ItemType itemType = typesHolder.getItemTypeForCode(field);
		return (itemType != null && itemType.getType() == DataType.STRING)
				|| (field.endsWith("~LABEL") && !field.endsWith("~ID~LABEL"));
	}

	/**
	 * One dating of a UNITDATE item, as the interval it is. Several of them may
	 * carry the same field name - a Lucene range field is multi-valued and
	 * {@code newIntersectsQuery} matches when ANY of them overlaps, which is
	 * exactly "one of this record's datings falls in the period".
	 *
	 * <p>An open bound reaches to the end of time in that direction: a dating
	 * recorded as "from 1850" is not over.
	 */
	private static void addInterval(Document doc, String field, Map<?, ?> interval) {
		Long from = boundMillis(interval.get("gte"), Long.MIN_VALUE);
		Long to = boundMillis(interval.get("lte"), Long.MAX_VALUE);
		if (from == null || to == null || from > to) {
			// an unparseable or inverted dating is no interval; the ~L/~H bounds
			// (and the fulltext years) keep whatever could be read of it
			return;
		}
		doc.add(new LongRange(field, new long[] { from }, new long[] { to }));
	}

	/** A stored bound as epoch millis; {@code open} when the bound is absent. */
	private static Long boundMillis(Object bound, long open) {
		if (bound == null) {
			return open;
		}
		try {
			return toEpochMillis(LocalDateTime.parse(String.valueOf(bound)));
		} catch (DateTimeParseException e) {
			return null;
		}
	}

	/** Derived global dating bound: range-filterable point + sortable doc-values. */
	private static void addDateBound(Document doc, String field, String bound) {
		if (bound == null) {
			return;
		}
		try {
			long millis = toEpochMillis(LocalDateTime.parse(bound));
			doc.add(new LongPoint(field, millis));
			doc.add(new SortedNumericDocValuesField(field, millis));
		} catch (DateTimeParseException e) {
			// unparseable bound - the document simply has no derived dating
		}
	}

	private static long toEpochMillis(LocalDateTime dateTime) {
		return dateTime.toInstant(ZoneOffset.UTC).toEpochMilli();
	}

	private void commitAndRefresh() {
		try {
			apuWriter.commit();
			apuSearchers.maybeRefreshBlocking();
		} catch (IOException e) {
			throw new UncheckedIOException(e);
		}
	}

	/** Searcher pool of the apu index; shared with {@link LuceneOldApiSearch}. */
	SearcherManager apuSearchers() {
		return apuSearchers;
	}

}
