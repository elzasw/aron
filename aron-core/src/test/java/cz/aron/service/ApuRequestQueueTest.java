package cz.aron.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.io.IOException;
import java.nio.file.Path;
import java.time.Duration;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import java.util.stream.Stream;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.Arguments;
import org.junit.jupiter.params.provider.MethodSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

import cz.aron.AbstractTest;
import cz.aron.integration.ApuxTransfers;
import cz.aron.integration.ImportDataProcessingService;
import cz.aron.repository.ApuEntityRepository;
import cz.aron.repository.QueuedApuRepository;
import cz.aron.service.transformagent.TransformAgentClient;

/**
 * The life of a request to Transfagent for a referenced entity: an import makes it
 * when it references an entity the portal does not hold, the delivery of that
 * entity answers it, and an unanswered one is sent again until the attempts are
 * spent. The sender runs over the real table with a Transfagent of the test's own;
 * the context's points where nothing listens, so its scheduled sends fail and
 * change nothing.
 */
class ApuRequestQueueTest extends AbstractTest {

	private static final Duration RETRY_INTERVAL = Duration.ofHours(1);

	private static final int MAX_ATTEMPTS = 2;

	@Autowired
	private ImportDataProcessingService importDataProcessingService;

	@Autowired
	private QueuedApuRepository queuedApuRepository;

	@Autowired
	private ApuEntityRepository apuEntityRepository;

	@Autowired
	private JdbcTemplate jdbcTemplate;

	@Autowired
	private PlatformTransactionManager transactionManager;

	/** Every request a test may leave behind: a due one would be sent by the next test's sender. */
	private final List<UUID> entities = new ArrayList<>();

	@AfterEach
	void forgetRequests() {
		entities.forEach(entity -> jdbcTemplate.update("DELETE FROM queued_apu WHERE apu_id = ?", entity));
	}

	@Test
	void aMissingEntityIsRequestedUntilItsDeliveryAnswersTheRequest(@TempDir Path folder) throws IOException {
		var entity = entity();
		var originator = entity();
		var otherReference = entity();
		var referrer = new ApuxTransfers.Transfer(UUID.randomUUID())
				.apu(UUID.randomUUID(), "Institution", "Odkazujici zaznam", null)
				.ref("AP_REF", entity.toString())
				.ref("ORIGINATOR_REF", originator.toString())
				.ref("REL_ENTITY", otherReference.toString());

		referrer.importInto(importDataProcessingService, folder.resolve("v1"));
		// only archival entities are requested
		assertThat(requested(entity, originator, otherReference)).containsExactlyInAnyOrder(entity, originator);
		var request = row(entity);
		assertThat(request.requestCount()).isZero();
		assertThat(request.nextRequestAt()).isEqualTo(request.created());

		// a re-delivery of the referrer keeps the request instead of making another
		referrer.importInto(importDataProcessingService, folder.resolve("v2"));
		assertThat(row(entity)).isEqualTo(request);

		ApuxTransfers.writeAndImport(importDataProcessingService, folder.resolve("entity"), UUID.randomUUID(), entity,
				"Pozadovana entita");
		assertThat(requested(entity, originator)).containsExactly(originator);
	}

	@Test
	void anEntityThePortalHoldsIsNotRequested(@TempDir Path folder) throws IOException {
		var entity = entity();
		ApuxTransfers.writeAndImport(importDataProcessingService, folder.resolve("entity"), UUID.randomUUID(), entity,
				"Drzena entita");

		new ApuxTransfers.Transfer(UUID.randomUUID()).apu(UUID.randomUUID(), "Institution", "Odkazujici zaznam", null)
				.ref("AP_REF", entity.toString()).importInto(importDataProcessingService, folder.resolve("referrer"));

		assertThat(requested(entity)).isEmpty();
	}

	@Test
	void anEntityDeliveredAfterItsReferrerInOneTransferIsNotRequested(@TempDir Path folder) throws IOException {
		var entity = entity();

		new ApuxTransfers.Transfer(UUID.randomUUID()).apu(UUID.randomUUID(), "Institution", "Odkazujici zaznam", null)
				.ref("AP_REF", entity.toString())
				.apu(entity, "Institution", "Entita ze stejne dodavky", null)
				.importInto(importDataProcessingService, folder);

		assertThat(requested(entity)).isEmpty();
	}

	@Test
	void aFailedImportNeitherMakesNorAnswersARequest(@TempDir Path folder) throws IOException {
		var requestedBefore = entity();
		var referencedByTheFailure = entity();
		new ApuxTransfers.Transfer(UUID.randomUUID()).apu(UUID.randomUUID(), "Institution", "Odkazujici zaznam", null)
				.ref("AP_REF", requestedBefore.toString()).importInto(importDataProcessingService, folder.resolve("v1"));

		// a malformed reference value fails the import once the first APU is already processed
		var broken = new ApuxTransfers.Transfer(UUID.randomUUID())
				.apu(requestedBefore, "Institution", "Pozadovana entita", null)
				.ref("ORIGINATOR_REF", referencedByTheFailure.toString())
				.apu(UUID.randomUUID(), "Institution", "S vadnym odkazem", null).ref("REL_ENTITY", "not-a-uuid");
		assertThatThrownBy(() -> broken.importInto(importDataProcessingService, folder.resolve("broken")))
				.isInstanceOf(RuntimeException.class);

		assertThat(requested(requestedBefore, referencedByTheFailure)).containsExactly(requestedBefore);
	}

	@Test
	void anUnansweredRequestIsSentAgainUntilTheAttemptsAreSpent() {
		var entity = entity();
		insertDueRequest(entity);
		var transfagent = new RecordingTransfagent();
		var queue = queue(transfagent);

		assertThat(sendBatch(queue)).isTrue();
		assertThat(transfagent.requested).contains(entity.toString());
		var first = row(entity);
		assertThat(first.requestCount()).isEqualTo(1);
		assertThat(first.nextRequestAt()).isEqualTo(first.lastRequestedAt().plus(RETRY_INTERVAL));

		// not again before the interval has passed
		transfagent.requested.clear();
		sendBatch(queue);
		assertThat(transfagent.requested).doesNotContain(entity.toString());

		// it has: the last attempt, after which the portal gives up
		makeDue(entity);
		sendBatch(queue);
		assertThat(transfagent.requested).contains(entity.toString());
		var last = row(entity);
		assertThat(last.requestCount()).isEqualTo(MAX_ATTEMPTS);
		assertThat(last.nextRequestAt()).isNull();

		transfagent.requested.clear();
		sendBatch(queue);
		assertThat(transfagent.requested).doesNotContain(entity.toString());
	}

	@Test
	void aRequestTransfagentDoesNotAcceptStaysDue() {
		var entity = entity();
		insertDueRequest(entity);
		var before = row(entity);
		var transfagent = new RecordingTransfagent();
		transfagent.failing = true;

		assertThatThrownBy(() -> sendBatch(queue(transfagent))).isInstanceOf(IllegalStateException.class);

		assertThat(row(entity)).isEqualTo(before);
	}

	static Stream<Arguments> anUnusableRetrySettingFailsTheStartup() {
		return Stream.of(
				Arguments.of("zero interval", Duration.ZERO, 7, "retry-interval"),
				Arguments.of("negative interval", Duration.ofHours(-1), 7, "retry-interval"),
				Arguments.of("no attempt", Duration.ofHours(24), 0, "max-attempts"));
	}

	@ParameterizedTest(name = "{0}")
	@MethodSource
	void anUnusableRetrySettingFailsTheStartup(String name, Duration retryInterval, int maxAttempts, String key) {
		assertThatThrownBy(() -> new ApuRequestQueue(queuedApuRepository, apuEntityRepository,
				new RecordingTransfagent(), jdbcTemplate, retryInterval, maxAttempts))
				.isInstanceOf(IllegalStateException.class).hasMessageContaining(key);
	}

	private UUID entity() {
		var entity = UUID.randomUUID();
		entities.add(entity);
		return entity;
	}

	private List<UUID> requested(UUID... entities) {
		return queuedApuRepository.findApuIds(List.of(entities));
	}

	private ApuRequestQueue queue(TransformAgentClient transfagent) {
		return new ApuRequestQueue(queuedApuRepository, apuEntityRepository, transfagent, jdbcTemplate,
				RETRY_INTERVAL, MAX_ATTEMPTS);
	}

	/** One batch in a transaction of its own, as the scheduled sender runs it. */
	private boolean sendBatch(ApuRequestQueue queue) {
		return new TransactionTemplate(transactionManager).execute(status -> queue.sendRequestsBatch());
	}

	private void insertDueRequest(UUID entity) {
		var minuteAgo = LocalDateTime.now().minusMinutes(1);
		jdbcTemplate.update("INSERT INTO queued_apu(created, apu_id, next_request_at) VALUES (?, ?, ?)", minuteAgo,
				entity, minuteAgo);
	}

	/** What the retry interval passing looks like to the sender. */
	private void makeDue(UUID entity) {
		jdbcTemplate.update("UPDATE queued_apu SET next_request_at = ? WHERE apu_id = ?",
				LocalDateTime.now().minusMinutes(1), entity);
	}

	private Request row(UUID entity) {
		return jdbcTemplate.queryForObject(
				"SELECT created, request_count, last_requested_at, next_request_at FROM queued_apu WHERE apu_id = ?",
				(rs, rowNum) -> new Request(rs.getObject(1, LocalDateTime.class), rs.getInt(2),
						rs.getObject(3, LocalDateTime.class), rs.getObject(4, LocalDateTime.class)),
				entity);
	}

	private record Request(LocalDateTime created, int requestCount, LocalDateTime lastRequestedAt,
			LocalDateTime nextRequestAt) {
	}

	private static final class RecordingTransfagent extends TransformAgentClient {

		private final List<String> requested = new ArrayList<>();

		private boolean failing = false;

		@Override
		public void requestApus(List<String> apuIds) {
			if (failing) {
				throw new IllegalStateException("Transfagent is not reachable");
			}
			requested.addAll(apuIds);
		}
	}

}
