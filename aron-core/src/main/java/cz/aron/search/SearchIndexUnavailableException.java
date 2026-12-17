package cz.aron.search;

/**
 * The search engine refused a write for a reason of its own - unreachable,
 * overloaded, not accepting writes (a full disk). Nothing about the documents is
 * to blame: the remedy is a later retry of the same call, never splitting it up.
 */
public class SearchIndexUnavailableException extends RuntimeException {

	private static final long serialVersionUID = 1L;

	public SearchIndexUnavailableException(String message, Throwable cause) {
		super(message, cause);
	}

}
