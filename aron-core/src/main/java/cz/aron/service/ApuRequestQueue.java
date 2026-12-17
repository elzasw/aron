package cz.aron.service;

import java.time.Duration;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.Collection;
import java.util.HashSet;
import java.util.List;
import java.util.UUID;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

import com.google.common.collect.Iterables;

import cz.aron.domain.QueuedApu;
import cz.aron.repository.ApuEntityRepository;
import cz.aron.repository.QueuedApuRepository;
import cz.aron.service.transformagent.TransformAgentClient;

/**
 * Requests to Transfagent for the entities that delivered records reference but
 * the portal does not hold. An import records them and deletes the ones its own
 * records answer, both in its transaction, so a failed import changes neither. A
 * request Transfagent accepts and does not answer is repeated after the retry
 * interval until it has been sent {@code max-attempts} times; then the portal gives
 * up and keeps the row, so later references do not request the entity again.
 * <p>
 * All times are the database's: the monitoring measures them against its clock.
 */
@Service
public class ApuRequestQueue {

	private static final Logger log = LoggerFactory.getLogger(ApuRequestQueue.class);

	private static final int BATCH_SIZE = 1000;

	private final QueuedApuRepository queuedApuRepository;
	private final ApuEntityRepository apuEntityRepository;
	private final TransformAgentClient transformAgentClient;
	private final JdbcTemplate jdbcTemplate;
	private final Duration retryInterval;
	private final int maxAttempts;

	public ApuRequestQueue(QueuedApuRepository queuedApuRepository, ApuEntityRepository apuEntityRepository,
			TransformAgentClient transformAgentClient, JdbcTemplate jdbcTemplate,
			@Value("${transfagent.request.retry-interval:24h}") Duration retryInterval,
			@Value("${transfagent.request.max-attempts:7}") int maxAttempts) {
		if (retryInterval == null || retryInterval.isNegative() || retryInterval.isZero()) {
			throw new IllegalStateException("transfagent.request.retry-interval must be positive: " + retryInterval);
		}
		if (maxAttempts < 1) {
			throw new IllegalStateException("transfagent.request.max-attempts must be at least 1: " + maxAttempts);
		}
		this.queuedApuRepository = queuedApuRepository;
		this.apuEntityRepository = apuEntityRepository;
		this.transformAgentClient = transformAgentClient;
		this.jdbcTemplate = jdbcTemplate;
		this.retryInterval = retryInterval;
		this.maxAttempts = maxAttempts;
	}

	/**
	 * Requests the given entities, except those the portal holds or has requested
	 * already. Called by an import, in its transaction, after its records are written.
	 *
	 * @return the number of new requests
	 */
	public int requestMissing(Collection<UUID> apuIds) {
		if (apuIds.isEmpty()) {
			return 0;
		}
		LocalDateTime now = databaseTime();
		List<QueuedApu> requests = new ArrayList<>();
		for (List<UUID> part : Iterables.partition(new HashSet<>(apuIds), 1000)) {
			var known = new HashSet<>(apuEntityRepository.findExistingUuids(part));
			known.addAll(queuedApuRepository.findApuIds(part));
			for (UUID apuId : part) {
				if (!known.contains(apuId)) {
					var request = new QueuedApu();
					request.setApuId(apuId);
					request.setCreated(now);
					request.setNextRequestAt(now);
					requests.add(request);
				}
			}
		}
		queuedApuRepository.saveAll(requests);
		return requests.size();
	}

	/**
	 * Deletes the requests the records of the source answer. Called by an import, in
	 * its transaction, after its records are written.
	 */
	public int deleteAnswered(long apuSourceId) {
		return queuedApuRepository.deleteAnsweredBySource(apuSourceId);
	}

	/**
	 * Sends a batch of the requests that are due. A failure rolls the batch back, so
	 * the requests stay due and are sent at the next run.
	 *
	 * @return whether a batch was sent; the caller repeats until nothing is due
	 */
	@Transactional(propagation = Propagation.REQUIRES_NEW)
	public boolean sendRequestsBatch() {
		LocalDateTime now = databaseTime();
		List<QueuedApu> due = queuedApuRepository.findDue(now, BATCH_SIZE);
		if (due.isEmpty()) {
			return false;
		}
		transformAgentClient.requestApus(due.stream().map(request -> request.getApuId().toString()).toList());

		List<Long> repeated = new ArrayList<>();
		List<Long> last = new ArrayList<>();
		List<UUID> givenUp = new ArrayList<>();
		for (QueuedApu request : due) {
			if (request.getRequestCount() + 1 < maxAttempts) {
				repeated.add(request.getId());
			} else {
				last.add(request.getId());
				givenUp.add(request.getApuId());
			}
		}
		// bulk updates: a request answered meanwhile is gone, and that is no conflict
		if (!repeated.isEmpty()) {
			queuedApuRepository.markRequested(repeated, now, now.plus(retryInterval));
		}
		if (!last.isEmpty()) {
			queuedApuRepository.markRequested(last, now, null);
			log.warn("Sent the last of {} requests for {} referenced entities; they are not requested again: {}",
					maxAttempts, givenUp.size(), givenUp);
		}
		return true;
	}

	private LocalDateTime databaseTime() {
		return jdbcTemplate.queryForObject("SELECT LOCALTIMESTAMP", LocalDateTime.class);
	}
}
