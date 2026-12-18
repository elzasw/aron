package cz.aron.commons;

import java.nio.charset.StandardCharsets;
import java.text.Normalizer;
import java.time.LocalDateTime;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.time.format.DateTimeParseException;
import java.time.temporal.ChronoField;
import java.util.regex.Pattern;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.web.util.UriUtils;

public final class HttpUtils {

    private static final Logger log = LoggerFactory.getLogger(HttpUtils.class);

    private static final Pattern COMBINING_MARKS = Pattern.compile("\\p{M}");

    /** What the plain {@code filename} parameter cannot carry: non-ASCII, controls, quote, backslash. */
    private static final Pattern NOT_PLAIN_FILENAME = Pattern.compile("[^\\x20-\\x7E]|[\"\\\\]");

    private HttpUtils() {
    }

    /**
     * A {@code Content-Disposition} value naming a file (RFC 6266). {@code filename*} carries the
     * name exactly, UTF-8 percent-encoded (RFC 5987); {@code filename} carries an ASCII form of it
     * for clients that read only that parameter - diacritics dropped, any other non-ASCII
     * character, control character, quote or backslash replaced by {@code _}.
     *
     * <p>Not Spring's {@code ContentDisposition}: given a charset, it writes {@code filename} as an
     * RFC 2047 encoded word, which RFC 6266 rules out and such clients take literally.
     *
     * @param type     {@code attachment} or {@code inline}
     * @param fileName the name the client should give the file
     */
    public static String contentDisposition(String type, String fileName) {
        String withoutMarks = COMBINING_MARKS.matcher(Normalizer.normalize(fileName, Normalizer.Form.NFD))
                .replaceAll("");
        String plain = NOT_PLAIN_FILENAME.matcher(withoutMarks).replaceAll("_");
        // UriUtils leaves only RFC 3986 unreserved characters as they are - all of them RFC 5987
        // attr-chars, so the encoded value is valid whatever the name contains
        return type + "; filename=\"" + plain + "\"; filename*=UTF-8''"
                + UriUtils.encode(fileName, StandardCharsets.UTF_8);
    }

    /**
     * Result of a conditional-request evaluation.
     *
     * @param expired      {@code true} when the client's cached copy is stale and the full
     *                     representation should be sent (200 OK); {@code false} when it is still
     *                     valid and a 304 Not Modified may be returned
     * @param eTag         the (quoted) entity tag of the current representation
     * @param lastModified last-modified timestamp of the representation, in epoch milliseconds
     */
    public record ExpireStatus(boolean expired, String eTag, long lastModified) {
    }

    /**
     * Evaluates the {@code If-None-Match} / {@code If-Modified-Since} conditional request headers
     * against a representation last changed at {@code published}.
     *
     * <p>Per RFC 7232, {@code If-None-Match} takes precedence; when it is present,
     * {@code If-Modified-Since} is ignored.
     *
     * @param published       time the representation was last changed
     * @param ifNoneMatch     value of the {@code If-None-Match} header (may be {@code null})
     * @param ifModifiedSince value of the {@code If-Modified-Since} header (may be {@code null})
     */
    public static ExpireStatus computeExpired(LocalDateTime published, String ifNoneMatch, String ifModifiedSince) {
        return computeExpired(published, ifNoneMatch, ifModifiedSince, null);
    }

    /**
     * As {@link #computeExpired(LocalDateTime, String, String)}, for a representation that also
     * depends on something other than time - the presentation language, say. The variant becomes
     * part of the entity tag, so a client switching variants gets the new representation instead
     * of a 304 for the one it already holds.
     *
     * @param variant discriminator of the representation ({@code null} = time alone decides)
     */
    public static ExpireStatus computeExpired(LocalDateTime published, String ifNoneMatch, String ifModifiedSince,
            String variant) {
        long lastModified = published
                .atZone(ZoneId.systemDefault())
                .toInstant()
                .toEpochMilli();
        // ETag is quoted so it round-trips with the value the client echoes back in If-None-Match
        String eTag = variant != null ? "\"" + lastModified + "-" + variant + "\"" : "\"" + lastModified + "\"";

        boolean expired = true;
        if (ifNoneMatch != null) {
            if (eTag.equals(ifNoneMatch.trim())) {
                expired = false;
            }
        } else if (ifModifiedSince != null) {
            try {
                var ifModifiedSinceDate = DateTimeFormatter.RFC_1123_DATE_TIME.parse(ifModifiedSince);
                long ifModifiedSinceSeconds = ifModifiedSinceDate.getLong(ChronoField.INSTANT_SECONDS);
                // not modified when the resource's last change is not newer than the client's copy
                // (If-Modified-Since has second precision, so compare in seconds)
                if (Math.floorDiv(lastModified, 1000L) <= ifModifiedSinceSeconds) {
                    expired = false;
                }
            } catch (DateTimeParseException ignore) {
                log.warn("Fail to parse if-modified-since {}", ifModifiedSince, ignore);
            }
        }
        return new ExpireStatus(expired, eTag, lastModified);
    }
}
