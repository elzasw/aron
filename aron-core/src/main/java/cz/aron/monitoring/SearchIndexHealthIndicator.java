package cz.aron.monitoring;

import org.springframework.boot.actuate.health.Health;
import org.springframework.boot.actuate.health.HealthIndicator;
import org.springframework.stereotype.Component;

/**
 * Health contributor {@code searchIndex}: whether the search index answers a search,
 * through the search port, so the same check serves every engine. Replaces Spring's
 * {@code elasticsearch} indicator, which checks the cluster rather than the index and
 * reports DOWN under the embedded engine. Reports the sampler's last probe
 * ({@link AronMonitoringMetrics#searchHealth()}), never a search of its own.
 */
@Component
public class SearchIndexHealthIndicator implements HealthIndicator {

	private final AronMonitoringMetrics metrics;

	public SearchIndexHealthIndicator(AronMonitoringMetrics metrics) {
		this.metrics = metrics;
	}

	@Override
	public Health health() {
		return metrics.searchHealth();
	}

}
