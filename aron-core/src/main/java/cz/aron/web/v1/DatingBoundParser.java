package cz.aron.web.v1;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.Year;
import java.time.format.DateTimeParseException;

/**
 * The one reader of a dating filter's bound. The search endpoint and the home
 * page's tiles share it, so a tile that passes the startup check is a filter
 * the search can read.
 */
final class DatingBoundParser {

	private DatingBoundParser() {
	}

	/**
	 * Accepts a year (1190), a date (1190-05-01) or a full ISO date-time; expands
	 * to the interval edge. Returns {@code null} for a blank value.
	 *
	 * @throws DateTimeParseException when the value is none of the three
	 */
	static LocalDateTime parse(String value, boolean upper) {
		if (value == null || value.isBlank()) {
			return null;
		}
		if (value.matches("\\d{1,4}")) {
			Year year = Year.of(Integer.parseInt(value));
			return upper ? year.atMonth(12).atEndOfMonth().atTime(23, 59, 59) : year.atDay(1).atStartOfDay();
		}
		if (value.matches("\\d{4}-\\d{2}-\\d{2}")) {
			LocalDate date = LocalDate.parse(value);
			return upper ? date.atTime(23, 59, 59) : date.atStartOfDay();
		}
		return LocalDateTime.parse(value);
	}

}
