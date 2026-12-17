package cz.aron.search;

/**
 * A document the search engine refused for what it contains - a value its
 * mapping cannot take, a term too long to index - with the engine's reason.
 * Writing it again changes nothing until the document or the engine's
 * configuration changes; the other documents of the same call were written.
 */
public record RejectedDocument(String uuid, String reason) {
}
