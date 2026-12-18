package cz.aron.repository;

import java.time.LocalDateTime;
import java.util.Collection;
import java.util.List;
import java.util.UUID;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import cz.aron.domain.QueuedApu;

/** Requests to Transfagent for referenced entities (see {@code ApuRequestQueue}). */
@Repository
public interface QueuedApuRepository extends JpaRepository<QueuedApu, Long>  {

	/** The requests due at {@code now}, the longest waiting first. */
	@Query("SELECT q FROM QueuedApu q WHERE q.nextRequestAt <= :now ORDER BY q.nextRequestAt, q.id LIMIT :numItems")
	List<QueuedApu> findDue(@Param("now") LocalDateTime now, @Param("numItems") int numItems);

	@Query("SELECT q.apuId FROM QueuedApu q WHERE q.apuId IN (:apuIds)")
	List<UUID> findApuIds(@Param("apuIds") Collection<UUID> apuIds);

	/**
	 * Records that Transfagent accepted the requests; {@code next} is when they are
	 * repeated, {@code null} when they are not.
	 */
	@Modifying(flushAutomatically = true)
	@Query("UPDATE QueuedApu q SET q.requestCount = q.requestCount + 1, q.lastRequestedAt = :now, q.nextRequestAt = :next WHERE q.id IN (:ids)")
	int markRequested(@Param("ids") Collection<Long> ids, @Param("now") LocalDateTime now,
			@Param("next") LocalDateTime next);

	/** Deletes the requests the records of the source answer. */
	@Modifying(flushAutomatically = true)
	@Query("DELETE FROM QueuedApu q WHERE q.apuId IN (SELECT a.uuid FROM ApuEntity a WHERE a.source.id = :apuSourceId)")
	int deleteAnsweredBySource(@Param("apuSourceId") long apuSourceId);

}
