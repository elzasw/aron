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
import org.springframework.transaction.annotation.Transactional;

import cz.aron.domain.IndexRejected;

/** The records the search index rejected (see {@link IndexRejected}). */
@Repository
public interface IndexRejectedRepository extends JpaRepository<IndexRejected, UUID> {

	@Query("SELECT r.apuUuid FROM IndexRejected r WHERE r.nextAttemptAt <= :now ORDER BY r.nextAttemptAt, r.apuUuid LIMIT :numItems")
	List<UUID> findDue(@Param("now") LocalDateTime now, @Param("numItems") int numItems);

	boolean existsByNextAttemptAtLessThanEqual(LocalDateTime now);

	/** Makes every rejected record due at {@code now}. */
	@Transactional
	@Modifying(flushAutomatically = true)
	@Query("UPDATE IndexRejected r SET r.nextAttemptAt = :now")
	int makeAllDue(@Param("now") LocalDateTime now);

	@Modifying(flushAutomatically = true)
	@Query("DELETE FROM IndexRejected r WHERE r.apuUuid IN (:uuids)")
	int deleteByUuids(@Param("uuids") Collection<UUID> uuids);

}
