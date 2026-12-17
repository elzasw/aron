package cz.aron.commons;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.regex.Pattern;

import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.http.ContentDisposition;

/**
 * Unit tests of the {@code Content-Disposition} a downloaded file is named by: a client reading
 * {@code filename*} gets the name exactly, one reading only {@code filename} a readable ASCII
 * form, and the header stays valid whatever the source system called the file.
 */
class HttpUtilsTest {

	private static final Pattern PLAIN_FILENAME = Pattern.compile("; filename=\"([^\"]*)\";");

	@ParameterizedTest
	@ValueSource(strings = {
			"scan-001.jpg",
			"a;b.pdf",
			"sken (1).jpg",
			"x,y=z.txt",
			"Žádost č. 5.pdf",
			"say \"hi\".txt",
			"back\\slash.txt",
			"it's 100%.txt",
			"日本語.png" })
	void theNameRoundTripsInAnAsciiHeader(String name) {
		String header = HttpUtils.contentDisposition("attachment", name);

		assertThat(header).matches("[\\x20-\\x7E]*");
		var parsed = ContentDisposition.parse(header);
		assertThat(parsed.isAttachment()).isTrue();
		assertThat(parsed.getFilename()).isEqualTo(name);
	}

	@ParameterizedTest
	@CsvSource(delimiter = '|', quoteCharacter = '`', value = {
			"scan-001.jpg    | scan-001.jpg",
			"a;b.pdf         | a;b.pdf",
			"Žádost č. 5.pdf | Zadost c. 5.pdf",
			"say \"hi\".txt  | say _hi_.txt",
			"back\\slash.txt | back_slash.txt",
			"日本語.png       | ___.png" })
	void thePlainFilenameIsAReadableAsciiForm(String name, String expected) {
		var matcher = PLAIN_FILENAME.matcher(HttpUtils.contentDisposition("inline", name));

		assertThat(matcher.find()).isTrue();
		assertThat(matcher.group(1)).isEqualTo(expected);
	}

	@ParameterizedTest
	@ValueSource(strings = { "inline", "attachment" })
	void theDispositionTypeLeads(String type) {
		assertThat(HttpUtils.contentDisposition(type, "page-1.png")).startsWith(type + "; ");
	}
}
