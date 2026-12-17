package cz.aron.monitoring;

import static org.assertj.core.api.Assertions.assertThat;

import java.io.IOException;
import java.io.UncheckedIOException;
import java.nio.file.Path;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.TreeMap;
import java.util.UUID;
import java.util.stream.Stream;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.Arguments;
import org.junit.jupiter.params.provider.MethodSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.JdbcTemplate;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;

import cz.aron.AbstractTest;
import io.micrometer.core.instrument.MeterRegistry;

/**
 * What the deployment scripts read (doc-design/health-metrics.md): the readiness group
 * behind their HEALTH_URL, and the Prometheus series the shipped
 * {@code csc-metrics.json} selects. In the suite Actuator stays on the server port -
 * {@link ManagementPortListener} is registered by {@code Application.main} only.
 */
class MonitoringTest extends AbstractTest {

	/** The profile the bundle ships; its series names are the contract with CSC. */
	private static final Path METRICS_PROFILE = Path.of("../bundle/src/assembly/content/csc-metrics.json");

	private static final ObjectMapper objectMapper = new ObjectMapper();

	@Autowired
	private AronMonitoringMetrics metrics;

	@Autowired
	private MeterRegistry meterRegistry;

	@Autowired
	private JdbcTemplate jdbcTemplate;

	@Test
	void readinessCoversTheStartupTheDatabaseAndTheSearchIndex() throws Exception {
		metrics.sample();

		var response = get("/actuator/health/readiness");

		assertThat(response.statusCode()).isEqualTo(200);
		JsonNode components = objectMapper.readTree(response.body()).path("components");
		assertThat(components.fieldNames()).toIterable()
				.containsExactlyInAnyOrder("readinessState", "db", "searchIndex", "diskSpace");
		assertThat(components.findValuesAsText("status")).containsOnly("UP");
	}

	@Test
	void healthAsksTheIndexNotTheElasticsearchCluster() throws Exception {
		// the embedded engine runs here; Spring's cluster check would report DOWN
		JsonNode components = objectMapper.readTree(get("/actuator/health").body()).path("components");

		assertThat(components.has("searchIndex")).isTrue();
		assertThat(components.has("elasticsearch")).isFalse();
	}

	static Stream<Arguments> profileMetrics() {
		List<Arguments> metrics = new ArrayList<>();
		for (JsonNode metric : readProfile().path("metrics")) {
			JsonNode source = metric.path("source");
			Map<String, String> labels = new TreeMap<>();
			source.path("labels").fields().forEachRemaining(label -> labels.put(label.getKey(), label.getValue().asText()));
			metrics.add(Arguments.of(metric.path("key").asText(), source.path("metric").asText(), labels));
		}
		return metrics.stream();
	}

	@ParameterizedTest(name = "{0}")
	@MethodSource("profileMetrics")
	void everyMetricOfTheProfileIsPublished(String key, String series, Map<String, String> labels) throws Exception {
		String scrape = get("/actuator/prometheus").body();

		assertThat(scrape.lines()
				.filter(line -> line.startsWith(series + "{") || line.startsWith(series + " "))
				.filter(line -> labels.entrySet().stream()
						.allMatch(label -> line.contains(label.getKey() + "=\"" + label.getValue() + "\""))))
				.as("a sample of %s%s for %s", series, labels, key)
				.isNotEmpty();
	}

	@Test
	void profileKeysAreUniqueAndEveryMonitoredMetricHasAThreshold() {
		List<String> keys = new ArrayList<>();
		for (JsonNode metric : readProfile().path("metrics")) {
			keys.add(metric.path("key").asText());
			if (metric.path("monitored").asBoolean()) {
				assertThat(metric.has("threshold")).as(metric.path("key").asText()).isTrue();
			}
		}
		assertThat(keys).doesNotHaveDuplicates();
	}

	@Test
	void indexLagIsTheAgeOfTheOldestDirtyEntry() {
		UUID uuid = UUID.randomUUID();
		jdbcTemplate.update("INSERT INTO index_dirty(apu_uuid, requested_at) VALUES (?, ?)", uuid,
				LocalDateTime.now().minusHours(2));
		try {
			metrics.sample();

			assertThat(gauge("aron.index.dirty_oldest_age_seconds")).isGreaterThanOrEqualTo(7199);
			assertThat(gauge("aron.index.dirty_count")).isGreaterThanOrEqualTo(1);
		} finally {
			jdbcTemplate.update("DELETE FROM index_dirty WHERE apu_uuid = ?", uuid);
		}
	}

	@Test
	void recordsTheIndexRejectedAreCounted() {
		UUID uuid = UUID.randomUUID();
		LocalDateTime now = LocalDateTime.now();
		jdbcTemplate.update("INSERT INTO index_rejected(apu_uuid, reason, attempts, first_rejected_at, last_rejected_at,"
				+ " next_attempt_at) VALUES (?, 'refused', 3, ?, ?, ?)", uuid, now.minusHours(2), now, now.plusHours(1));
		try {
			metrics.sample();

			assertThat(gauge("aron.index.rejected_count")).isGreaterThanOrEqualTo(1);
		} finally {
			jdbcTemplate.update("DELETE FROM index_rejected WHERE apu_uuid = ?", uuid);
		}
	}

	@Test
	void transfagentBacklogIsTheAgeOfTheOldestDueRequest() {
		UUID due = UUID.randomUUID();
		UUID repeatedLater = UUID.randomUUID();
		LocalDateTime now = LocalDateTime.now();
		jdbcTemplate.update("INSERT INTO queued_apu(created, apu_id, next_request_at) VALUES (?, ?, ?)",
				now.minusHours(2), due, now.minusHours(2));
		// sent long ago and not due again yet: waits for its retry, not for Transfagent
		jdbcTemplate.update("INSERT INTO queued_apu(created, apu_id, request_count, next_request_at) VALUES (?, ?, 1, ?)",
				now.minusDays(3), repeatedLater, now.plusHours(1));
		try {
			metrics.sample();

			assertThat(gauge("aron.transfagent.request_pending_oldest_age_seconds")).isBetween(7199d, 86400d);
			assertThat(gauge("aron.transfagent.request_pending_count")).isGreaterThanOrEqualTo(1);
		} finally {
			jdbcTemplate.update("DELETE FROM queued_apu WHERE apu_id IN (?, ?)", due, repeatedLater);
		}
	}

	@Test
	void importsReportToTheGauges() {
		// the startup imported the test transfer through ImportDataProcessingService
		assertThat(gauge("aron.import.last_success_age_seconds")).isGreaterThanOrEqualTo(0);
		assertThat(gauge("aron.import.running_seconds")).isEqualTo(-1);
	}

	private double gauge(String name) {
		return meterRegistry.get(name).gauge().value();
	}

	private static JsonNode readProfile() {
		try {
			return objectMapper.readTree(METRICS_PROFILE.toFile());
		} catch (IOException e) {
			throw new UncheckedIOException(e);
		}
	}

}
