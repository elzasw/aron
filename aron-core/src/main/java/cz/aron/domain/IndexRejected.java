package cz.aron.domain;

import java.time.LocalDateTime;
import java.util.UUID;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

/**
 * A record whose search document could not be written - the engine refused it,
 * or building it failed - set aside from the dirty set ({@link IndexDirty}) so it
 * no longer holds up the records behind it. {@code IndexSynchronizer} retries it
 * at {@link #getNextAttemptAt()}, at once when the record is marked dirty again,
 * and at every start; the row goes once the record's index state is right. Its
 * times come from the database's clock.
 */
@Entity
@Table(name = "index_rejected")
public class IndexRejected {

	@Id
	@Column(name = "apu_uuid")
	private UUID apuUuid;

	/** Why the last attempt failed. */
	private String reason;

	private int attempts;

	private LocalDateTime firstRejectedAt;

	private LocalDateTime lastRejectedAt;

	private LocalDateTime nextAttemptAt;

	public UUID getApuUuid() {
		return apuUuid;
	}

	public void setApuUuid(UUID apuUuid) {
		this.apuUuid = apuUuid;
	}

	public String getReason() {
		return reason;
	}

	public void setReason(String reason) {
		this.reason = reason;
	}

	public int getAttempts() {
		return attempts;
	}

	public void setAttempts(int attempts) {
		this.attempts = attempts;
	}

	public LocalDateTime getFirstRejectedAt() {
		return firstRejectedAt;
	}

	public void setFirstRejectedAt(LocalDateTime firstRejectedAt) {
		this.firstRejectedAt = firstRejectedAt;
	}

	public LocalDateTime getLastRejectedAt() {
		return lastRejectedAt;
	}

	public void setLastRejectedAt(LocalDateTime lastRejectedAt) {
		this.lastRejectedAt = lastRejectedAt;
	}

	public LocalDateTime getNextAttemptAt() {
		return nextAttemptAt;
	}

	public void setNextAttemptAt(LocalDateTime nextAttemptAt) {
		this.nextAttemptAt = nextAttemptAt;
	}

}
