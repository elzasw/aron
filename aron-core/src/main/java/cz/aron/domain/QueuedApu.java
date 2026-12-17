package cz.aron.domain;

import java.time.LocalDateTime;
import java.util.UUID;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

/**
 * A request to Transfagent for a referenced entity the portal does not hold (see
 * {@code ApuRequestQueue}). Its times come from the database's clock.
 */
@Entity
@Table(name="queued_apu")
public class QueuedApu {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    @Column(name="queued_apu_id")
	private long id;

	private LocalDateTime created;

    private UUID apuId;

    /** How many times Transfagent accepted the request. */
    private int requestCount;

    private LocalDateTime lastRequestedAt;

    /** When the request is due to be sent (again); {@code null} once the portal gave up. */
    private LocalDateTime nextRequestAt;

	public long getId() {
		return id;
	}

	public void setId(long id) {
		this.id = id;
	}

	public LocalDateTime getCreated() {
		return created;
	}

	public void setCreated(LocalDateTime created) {
		this.created = created;
	}

	public UUID getApuId() {
		return apuId;
	}

	public void setApuId(UUID apuId) {
		this.apuId = apuId;
	}

	public int getRequestCount() {
		return requestCount;
	}

	public void setRequestCount(int requestCount) {
		this.requestCount = requestCount;
	}

	public LocalDateTime getLastRequestedAt() {
		return lastRequestedAt;
	}

	public void setLastRequestedAt(LocalDateTime lastRequestedAt) {
		this.lastRequestedAt = lastRequestedAt;
	}

	public LocalDateTime getNextRequestAt() {
		return nextRequestAt;
	}

	public void setNextRequestAt(LocalDateTime nextRequestAt) {
		this.nextRequestAt = nextRequestAt;
	}

}
