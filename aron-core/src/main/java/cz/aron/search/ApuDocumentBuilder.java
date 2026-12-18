package cz.aron.search;

import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Component;

import com.esotericsoftware.kryo.Kryo;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;

import cz.aron.api.rest.model.ApuPart;
import cz.aron.api.rest.model.ApuPartItem;
import cz.aron.domain.ApuEntity;
import cz.aron.domain.DataType;
import cz.aron.domain.UniversalDate;
import cz.aron.domain.dto.IdLabelDto;
import cz.aron.domain.types.TypesHolder;
import cz.aron.domain.types.dto.ItemType;
import cz.aron.mapper.ApuSerializer;

/**
 * Builds the engine-neutral {@link ApuDocument} from an {@link ApuEntity}: walks
 * the Kryo-serialized parts and types every value according to the types.yaml
 * display model. This is the single conversion shared by all search-engine
 * adapters (see doc-design/search-port.md).
 */
@Component
public class ApuDocumentBuilder {

	private static final Logger log = LoggerFactory.getLogger(ApuDocumentBuilder.class);

	/** Item-type code whose STRING value overrides the indexed name of the APU. */
	public static final String INDEXED_NAME_OVERRIDE_TYPE = "INT~NAME~INDEX";

	/** Length cap of the exact-name keywords (matches the text_long_keyword truncation). */
	private static final int NAME_EXACT_MAX_LENGTH = 200;

	private final TypesHolder typesHolder;

	private final ObjectMapper objectMapper;

	private final ContentLocale contentLocale;

	public ApuDocumentBuilder(TypesHolder typesHolder, ObjectMapper objectMapper, ContentLocale contentLocale) {
		this.typesHolder = typesHolder;
		this.objectMapper = objectMapper;
		this.contentLocale = contentLocale;
	}

	/**
	 * The parts blob is deserialized with the supplied {@link Kryo}, so a caller
	 * converting a whole batch borrows a single instance (see
	 * {@code KryoSerializer.doWithKryo}) instead of one per APU.
	 */
	public ApuDocument build(Kryo kryo, ApuEntity apu, Map<String, IdLabelDto> apuRefLabels) {
		var document = new ApuDocument();
		document.setUuid(apu.getUuid().toString());
		document.setApuSourceId(apu.getSource().getId());
		Map<String, List<Object>> values = document.getValues();

		var indexedName = apu.getIndexedName();
		if (indexedName == null) {
			indexedName = apu.getName();
		}

		for (ApuPart part : ApuSerializer.deserialize(kryo, apu.getData())) {
			for (ApuPartItem item : part.getItems()) {
				String value = item.getValue();
				ItemType itemType = typesHolder.getItemTypeForCode(item.getType());
				if (itemType == null) {
					log.warn("Item type not recognized: " + item.getType());
					continue;
				}
				if (!itemType.isIndexed()) {
					continue;
				}
				boolean fulltext = itemType.isFulltextEnabled();
				Object data;
				switch (itemType.getType()) {
					case STRING:
						if (INDEXED_NAME_OVERRIDE_TYPE.equals(item.getType())) {
							// alternativni hodnota pro indexovani "name"
							indexedName = value;
							continue;
						} else {
							data = value;
							addAllText(document, fulltext, value);
							addNameVariant(document, itemType, value);
						}
						break;
					case ENUM:
						data = value;
						addAllText(document, fulltext, value);
						addNameVariant(document, itemType, value);
						break;
					case INTEGER:
						data = Integer.valueOf(value);
						// integers are text-searchable too ("kronika 1945" must work)
						addAllText(document, fulltext, value);
						break;
					case APU_REF:
						data = value;
						break;
					case UNITDATE:
						try {
							UniversalDate universalDate = objectMapper.readValue(value, UniversalDate.class);
							var fromYear = universalDate.getFrom();
							var toYear = universalDate.getTo();
							var r = new LinkedHashMap<String, String>();
							r.put("gte", fromYear);
							r.put("lte", toYear);
							data = r;
							var origL = values.get(itemType.getCode() + "~L");
							if (origL == null || UniversalDate.isLower(fromYear, (String) origL.get(0))) {
								values.put(itemType.getCode() + "~L", Collections.singletonList(fromYear));
							}
							var origH = values.get(itemType.getCode() + "~H");
							if (origH == null || UniversalDate.isHigher(toYear, (String) origH.get(0))) {
								values.put(itemType.getCode() + "~H", Collections.singletonList(toYear));
							}
							// boundary years as plain text - the only text-searchable part
							// of a dating (doc-design/search-relevance.md, B13)
							addAllText(document, fulltext, yearOf(fromYear));
							addAllText(document, fulltext, yearOf(toYear));
						} catch (JsonProcessingException e) {
							throw new RuntimeException(e);
						}
						break;
					case LINK:
						data = value;
						addAllText(document, fulltext, value);
						break;
					default:
						throw new RuntimeException("Unknown type");
				}
				values.computeIfAbsent(itemType.getCode(), k -> new java.util.ArrayList<>()).add(data);
				if (itemType.getType() == DataType.APU_REF) {
					IdLabelDto refLabel = apuRefLabels.get(value);
					if (refLabel != null && refLabel.name() != null) {
						List<String> itemTypeGroups = typesHolder.getItemGroupsForItemType(item.getType());
						var targetLabel = refLabel.name();
						var indexedLabel = refLabel.indexedName() != null ? refLabel.indexedName() : targetLabel;
						document.getRels().add(new ApuDocument.Rel((String) data, item.getType(), itemTypeGroups,
								indexedLabel, data + "|" + targetLabel));
						values.computeIfAbsent(itemType.getCode() + "~LABEL", k -> new java.util.ArrayList<>())
								.add(indexedLabel);
						values.computeIfAbsent(itemType.getCode() + "~ID~LABEL", k -> new java.util.ArrayList<>())
								.add(data + "|" + targetLabel);
						// references are text-searchable by their display label...
						addAllText(document, fulltext, indexedLabel);
						// ...and score on the combined reference-labels field
						document.getRefLabels().add(indexedLabel);
					}
				}
			}
		}

		document.setContainsDigitalObjects(!apu.getDigitalObjects().isEmpty());
		document.setDescription(apu.getDescription());
		document.setName(indexedName);
		document.setNameSort(contentLocale.sortKey(indexedName));
		document.setNameExact(normalize(indexedName));
		document.setNameExactFolded(normalizeFolded(indexedName));
		document.setType(apu.getType().toString());
		// the gate field spans everything searchable, name and description included
		addAllText(document, true, indexedName);
		addAllText(document, true, apu.getDescription());
		computeDateBounds(document);
		return document;
	}

	private static void addAllText(ApuDocument document, boolean fulltext, String value) {
		if (fulltext && value != null && !value.isBlank()) {
			document.getAllText().add(value);
		}
	}

	/**
	 * Values of {@code nameVariant} item types feed the variant-name tiers: the
	 * analyzed field plus normalized exact companions - the same normalizer as
	 * the primary name, so the planner compares like with like.
	 */
	private static void addNameVariant(ApuDocument document, ItemType itemType, String value) {
		if (!itemType.isNameVariantEnabled() || value == null || value.isBlank()) {
			return;
		}
		document.getNameVariants().add(value);
		document.getNameVariantsExact().add(normalize(value));
		document.getNameVariantsExactFolded().add(normalizeFolded(value));
	}

	/** Boundary year of an ISO local date-time bound ("1850-01-01T00:00:00" - "1850"). */
	private static String yearOf(String bound) {
		if (bound == null || bound.isBlank()) {
			return null;
		}
		try {
			return String.valueOf(java.time.LocalDateTime.parse(bound).getYear());
		} catch (java.time.format.DateTimeParseException e) {
			return null;
		}
	}

	/** Global dating bounds: min of all {@code ~L}, max of all {@code ~H} entries. */
	private static void computeDateBounds(ApuDocument document) {
		String min = null;
		String max = null;
		for (var entry : document.getValues().entrySet()) {
			if (entry.getKey().endsWith("~L")) {
				String bound = (String) entry.getValue().get(0);
				if (min == null || UniversalDate.isLower(bound, min)) {
					min = bound;
				}
			} else if (entry.getKey().endsWith("~H")) {
				String bound = (String) entry.getValue().get(0);
				if (max == null || UniversalDate.isHigher(bound, max)) {
					max = bound;
				}
			}
		}
		document.setDateL(min);
		document.setDateH(max);
	}

	/**
	 * Normalization of the exact-match tiers, diacritics preserved: lowercase,
	 * whitespace collapsed, length-capped. ONE shared implementation for the
	 * index side (here) and the query planner - exact tiers compare like with
	 * like by construction (doc-design/search-relevance.md §4.1).
	 * <p>
	 * Case folding is deliberately locale-independent ({@link Locale#ROOT}): Java
	 * lowercases differently only for tr/az/lt, and keeping the tiers independent
	 * of {@code search.content-locale} lets the query planner stay a pure static utility
	 * that cannot drift from the index side.
	 */
	public static String normalize(String text) {
		if (text == null) {
			return null;
		}
		String normalized = text.trim().replaceAll("\\s+", " ").toLowerCase(Locale.ROOT);
		return normalized.length() > NAME_EXACT_MAX_LENGTH
				? normalized.substring(0, NAME_EXACT_MAX_LENGTH)
				: normalized;
	}

	/** {@link #normalize(String)} plus diacritics folding (the folded exact/prefix tiers). */
	public static String normalizeFolded(String text) {
		String normalized = normalize(text);
		if (normalized == null) {
			return null;
		}
		return java.text.Normalizer.normalize(normalized, java.text.Normalizer.Form.NFD)
				.replaceAll("\\p{M}+", "");
	}

}
