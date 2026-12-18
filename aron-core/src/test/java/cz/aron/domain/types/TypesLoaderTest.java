package cz.aron.domain.types;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;

import cz.aron.domain.DataType;
import cz.aron.domain.types.dto.ItemType;

/**
 * Unit tests of an item type's contribution to the schema fingerprint (no
 * Spring): every flag that changes the index has to change it, so the startup
 * bootstrap rebuilds, and a default has to leave it as it is, so a deployment
 * that does not set the flag is not rebuilt for nothing.
 */
class TypesLoaderTest {

	@ParameterizedTest(name = "{0}")
	@CsvSource(delimiter = '|', textBlock = """
			default STRING is folded                  | STRING |       |       | NOTESTRING
			explicit folding is the default           | STRING | true  |       | NOTESTRING
			caseInsensitive does not affect a folded  | STRING |       | true  | NOTESTRING
			unfolded is case-sensitive by default     | STRING | false |       | NOTESTRING~NOFOLD
			explicit case-sensitive is the default    | STRING | false | false | NOTESTRING~NOFOLD
			unfolded case-insensitive                 | STRING | false | true  | NOTESTRING~NOFOLD~CI
			a non-STRING item has no analyzer to pick | ENUM   | false | true  | NOTEENUM
			""")
	void analysisFlagsArePartOfTheSignature(String description, DataType type, Boolean indexFolding,
			Boolean caseInsensitive, String expected) {
		var itemType = itemType(type);
		itemType.setIndexFolding(indexFolding);
		itemType.setCaseInsensitive(caseInsensitive);
		assertThat(TypesLoader.indexedFieldSignature(itemType)).isEqualTo(expected);
	}

	@Test
	void contentFlagsKeepTheirSignature() {
		var itemType = itemType(DataType.STRING);
		itemType.setFulltext(false);
		itemType.setNameVariant(true);
		assertThat(TypesLoader.indexedFieldSignature(itemType)).isEqualTo("NOTESTRING~NOFT~NVAR");
		itemType.setIndexFolding(false);
		itemType.setCaseInsensitive(true);
		assertThat(TypesLoader.indexedFieldSignature(itemType)).isEqualTo("NOTESTRING~NOFT~NVAR~NOFOLD~CI");
	}

	private static ItemType itemType(DataType type) {
		var itemType = new ItemType();
		itemType.setCode("NOTE");
		itemType.setType(type);
		return itemType;
	}

}
