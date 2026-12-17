package cz.aron.search;

import java.time.Duration;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.UUID;
import java.util.function.BiConsumer;
import java.util.function.BooleanSupplier;
import java.util.function.Consumer;
import java.util.function.Function;
import java.util.stream.Collectors;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.annotation.Lazy;
import org.springframework.core.NestedExceptionUtils;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

import cz.aron.domain.ApuEntity;
import cz.aron.domain.IndexRejected;
import cz.aron.mapper.KryoSerializer;
import cz.aron.repository.ApuEntityRepository;
import cz.aron.repository.IndexDirtyRepository;
import cz.aron.repository.IndexRejectedRepository;
import cz.aron.service.ApuService;

/**
 * Brings the search index up to date with the database after an import or a
 * withdrawal committed. The import itself never writes the index: inside its
 * transaction it fills the <b>dirty set</b> ({@code index_dirty}) with the uuids
 * of every document that must be re-derived - its own records, the previous
 * delivery's records, and every record whose document carries a label this
 * import changed. A rolled-back import therefore leaves nothing behind, and a
 * crash after the commit leaves exactly the work still to do, which the next
 * start picks up ({@link SearchIndexManager}).
 * <p>
 * One rule consumes the set: load the rows for a batch of distinct uuids,
 * <b>index those that exist</b> (and are flagged {@code indexed}), <b>delete the
 * documents of those that do not</b>. Existence is read from the database at
 * consume time, so "written then omitted", duplicates and ordering all coalesce
 * away, and each document is consistent on its own at every moment - a
 * re-delivered source stays searchable throughout.
 * <p>
 * A record whose document the engine refuses, or whose document cannot be built,
 * is <b>set aside</b> into {@code index_rejected} (bug 10409): the rest of its
 * batch is written, and it no longer holds up the records behind it. It is
 * retried after a delay that doubles up to a day, at once when it is marked dirty
 * again, and at every start. A batch that fails as a whole is halved until the
 * record at fault stands alone - but only while the engine still answers: an
 * outage fails every part alike, and then the whole pass stops and is retried.
 */
@Component
public class IndexSynchronizer {

	private static final Logger log = LoggerFactory.getLogger(IndexSynchronizer.class);

	private static final int BATCH_SIZE = 1000;

	/** Delay of the first retry of a rejected record; it doubles with every further rejection. */
	static final Duration FIRST_RETRY_DELAY = Duration.ofMinutes(1);

	/** The longest delay between two attempts at a rejected record. */
	static final Duration MAX_RETRY_DELAY = Duration.ofDays(1);

	/** Size of the {@code index_rejected.reason} column. */
	private static final int REASON_LENGTH = 2000;

	private final IndexingService indexingService;

	private final ApuEntityRepository apuEntityRepository;

	private final IndexDirtyRepository indexDirtyRepository;

	private final IndexRejectedRepository indexRejectedRepository;

	private final ApuService apuService;

	private final JdbcTemplate jdbcTemplate;

	// self-reference through the Spring proxy so @Transactional on the batch methods is honored
	@Lazy
	@Autowired
	private IndexSynchronizer self;

	public IndexSynchronizer(IndexingService indexingService, ApuEntityRepository apuEntityRepository,
			IndexDirtyRepository indexDirtyRepository, IndexRejectedRepository indexRejectedRepository,
			ApuService apuService, JdbcTemplate jdbcTemplate) {
		this.indexingService = indexingService;
		this.apuEntityRepository = apuEntityRepository;
		this.indexDirtyRepository = indexDirtyRepository;
		this.indexRejectedRepository = indexRejectedRepository;
		this.apuService = apuService;
		this.jdbcTemplate = jdbcTemplate;
	}

	/**
	 * Whether anything is pending - a dirty record, or a rejected one due for its
	 * retry. Lets the startup skip the log line and the scheduled retry the lock
	 * when there is nothing to do.
	 */
	public boolean hasPendingWork() {
		return indexDirtyRepository.count() > 0
				|| indexRejectedRepository.existsByNextAttemptAtLessThanEqual(databaseTime());
	}

	/**
	 * Makes every rejected record due, so the next synchronization tries them all:
	 * the startup calls it, because a restart is how a fixed configuration or an
	 * upgraded engine arrives.
	 *
	 * @return the number of rejected records
	 */
	public int retryRejected() {
		return indexRejectedRepository.makeAllDue(databaseTime());
	}

	/**
	 * Works the dirty set off, batch by batch, and then the rejected records due
	 * for a retry. Idempotent. Throws when the engine fails as a whole; what is
	 * left stays pending.
	 */
	public void synchronize() {
		long start = System.currentTimeMillis();
		// what is due when the pass starts: a record rejected during the pass waits for a later one
		LocalDateTime now = databaseTime();
		int processed = 0;
		while (true) {
			var uuids = nextBatch(now);
			if (uuids.isEmpty()) {
				break;
			}
			syncIsolating(uuids, self::syncBatch, this::engineAnswers, self::setAside);
			processed += uuids.size();
		}
		if (processed > 0) {
			log.info("Search index synchronized: {} records, {} ms", processed, System.currentTimeMillis() - start);
		}
	}

	private List<UUID> nextBatch(LocalDateTime now) {
		var batch = new LinkedHashSet<>(indexDirtyRepository.findDistinctUuids(BATCH_SIZE));
		if (batch.size() < BATCH_SIZE) {
			// the rejected records are retried after everything that is merely dirty
			batch.addAll(indexRejectedRepository.findDue(now, BATCH_SIZE - batch.size()));
		}
		return List.copyOf(batch);
	}

	/**
	 * Syncs the batch. When it fails as a whole while the engine still answers a
	 * search, the batch's content is to blame: it is halved until each record at
	 * fault stands alone, and that one is set aside. A failure the engine reports
	 * as its own, or one while it does not answer, is rethrown at once - every
	 * part would fail alike, and splitting would only multiply the attempts.
	 */
	static void syncIsolating(List<UUID> uuids, Consumer<List<UUID>> sync, BooleanSupplier engineAnswers,
			BiConsumer<UUID, RuntimeException> setAside) {
		try {
			sync.accept(uuids);
		} catch (SearchIndexUnavailableException e) {
			throw e;
		} catch (RuntimeException e) {
			if (!engineAnswers.getAsBoolean()) {
				throw e;
			}
			if (uuids.size() == 1) {
				setAside.accept(uuids.getFirst(), e);
				return;
			}
			int half = uuids.size() / 2;
			syncIsolating(uuids.subList(0, half), sync, engineAnswers, setAside);
			syncIsolating(uuids.subList(half, uuids.size()), sync, engineAnswers, setAside);
		}
	}

	private boolean engineAnswers() {
		try {
			indexingService.probe();
			return true;
		} catch (RuntimeException e) {
			log.debug("The search index does not answer a search: {}", e.toString());
			return false;
		}
	}

	/**
	 * Re-derives the index state of one batch and removes its dirty rows in the
	 * same transaction, so an entry goes only with a write that succeeded; a
	 * document the engine refused is set aside instead. The transaction also gives
	 * the lazy associations {@link ApuDocumentBuilder} reads a session
	 * ({@code spring.jpa.open-in-view=false}). Invoke through the proxy.
	 */
	@Transactional
	public void syncBatch(List<UUID> uuids) {
		var entities = apuEntityRepository.findAllByUuidIn(uuids);
		List<RejectedDocument> rejected = List.of();
		if (!entities.isEmpty()) {
			var apuRefLabels = apuService.resolveApuRefLabels(entities);
			rejected = KryoSerializer.doWithKryo(kryo -> indexingService.indexApus(kryo, entities, apuRefLabels));
		}
		// a uuid with no row - or with an indexed=false row, which gets no document - is deleted;
		// deleting an id the index does not hold is a no-op, so no lookup is needed
		var written = entities.stream().filter(ApuEntity::isIndexed).map(ApuEntity::getUuid).toList();
		var gone = new ArrayList<>(uuids);
		gone.removeAll(written);
		indexingService.deleteApus(gone.stream().map(UUID::toString).toList());
		indexDirtyRepository.deleteByUuids(uuids);

		var rejectedUuids = rejected.stream().map(document -> UUID.fromString(document.uuid()))
				.collect(Collectors.toSet());
		clearRejections(uuids.stream().filter(uuid -> !rejectedUuids.contains(uuid)).toList());
		recordRejections(rejected, null);
	}

	/**
	 * Sets a record aside whose batch failed for its sake alone - the engine
	 * answers, and the record fails on its own too - with what it failed with.
	 * Invoke through the proxy.
	 */
	@Transactional
	public void setAside(UUID uuid, RuntimeException failure) {
		indexDirtyRepository.deleteByUuids(List.of(uuid));
		Throwable cause = NestedExceptionUtils.getMostSpecificCause(failure);
		String reason = cause == failure ? failure.toString() : failure + "; caused by " + cause;
		recordRejections(List.of(new RejectedDocument(uuid.toString(), reason)), failure);
	}

	/**
	 * Loads, label-fills and indexes one batch of APUs by id inside a transaction -
	 * the full-rebuild path of {@link SearchIndexManager}, which iterates every row
	 * and needs no dirty set. A document the engine refuses is set aside as the
	 * synchronization's are. Invoke through the proxy.
	 */
	@Transactional
	public void reindexBatch(List<Long> ids) {
		var entities = apuEntityRepository.findAllByIdIn(ids);
		if (!entities.isEmpty()) {
			var apuRefLabels = apuService.resolveApuRefLabels(entities);
			recordRejections(KryoSerializer.doWithKryo(kryo -> indexingService.indexApus(kryo, entities, apuRefLabels)),
					null);
		}
	}

	/** Deletes the rejections of the records whose index state is right now. */
	private void clearRejections(List<UUID> done) {
		var cleared = indexRejectedRepository.findAllById(done);
		if (cleared.isEmpty()) {
			return;
		}
		indexRejectedRepository.deleteByUuids(cleared.stream().map(IndexRejected::getApuUuid).toList());
		if (cleared.size() == 1) {
			log.info("The search index took record {}, rejected {} times before", cleared.getFirst().getApuUuid(),
					cleared.getFirst().getAttempts());
		} else {
			log.info("The search index took {} records it had rejected before", cleared.size());
		}
	}

	/**
	 * Records the rejections with the next attempt's time. A record rejected for
	 * the first time is logged as a warning, with {@code failure}'s stack trace
	 * when there is one; a repeated rejection only at debug level.
	 */
	private void recordRejections(List<RejectedDocument> rejected, RuntimeException failure) {
		if (rejected.isEmpty()) {
			return;
		}
		LocalDateTime now = databaseTime();
		var known = indexRejectedRepository
				.findAllById(rejected.stream().map(document -> UUID.fromString(document.uuid())).toList())
				.stream().collect(Collectors.toMap(IndexRejected::getApuUuid, Function.identity()));
		var rows = new ArrayList<IndexRejected>(rejected.size());
		var firstTime = new ArrayList<RejectedDocument>();
		var seen = new HashSet<UUID>();
		for (var document : rejected) {
			UUID uuid = UUID.fromString(document.uuid());
			if (!seen.add(uuid)) {
				continue;
			}
			var row = known.get(uuid);
			if (row == null) {
				row = new IndexRejected();
				row.setApuUuid(uuid);
				row.setFirstRejectedAt(now);
				firstTime.add(document);
			}
			row.setAttempts(row.getAttempts() + 1);
			row.setReason(truncate(document.reason()));
			row.setLastRejectedAt(now);
			row.setNextAttemptAt(now.plus(retryDelay(row.getAttempts())));
			rows.add(row);
		}
		indexRejectedRepository.saveAll(rows);

		if (firstTime.size() == 1) {
			log.warn("The search index rejected record {}; it is set aside (table index_rejected) and retried with"
					+ " a growing delay: {}", firstTime.getFirst().uuid(), firstTime.getFirst().reason(), failure);
		} else if (firstTime.size() > 1) {
			log.warn("The search index rejected {} records; they are set aside (table index_rejected) and retried"
					+ " with a growing delay. Record {}: {}", firstTime.size(), firstTime.getFirst().uuid(),
					firstTime.getFirst().reason(), failure);
		}
		if (log.isDebugEnabled() && rows.size() > firstTime.size()) {
			log.debug("The search index rejected {} records again", rows.size() - firstTime.size());
		}
	}

	/** The delay before the attempt after the given number of rejections: 1, 2, 4 ... minutes, a day at most. */
	static Duration retryDelay(int attempts) {
		Duration delay = FIRST_RETRY_DELAY;
		for (int i = 1; i < attempts && delay.compareTo(MAX_RETRY_DELAY) < 0; i++) {
			delay = delay.multipliedBy(2);
		}
		return delay.compareTo(MAX_RETRY_DELAY) > 0 ? MAX_RETRY_DELAY : delay;
	}

	private static String truncate(String reason) {
		if (reason == null) {
			return "no reason given";
		}
		return reason.length() <= REASON_LENGTH ? reason : reason.substring(0, REASON_LENGTH - 1) + "…";
	}

	private LocalDateTime databaseTime() {
		return jdbcTemplate.queryForObject("SELECT LOCALTIMESTAMP", LocalDateTime.class);
	}

}
