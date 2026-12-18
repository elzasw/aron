package cz.aron.integration;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.availability.ApplicationAvailability;
import org.springframework.boot.availability.ReadinessState;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;

import cz.aron.ft.handling.TransferType;
import cz.aron.monitoring.ImportActivity;
import cz.aron.search.IndexSynchronizer;
import cz.aron.service.IdService;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.locks.ReentrantLock;
import java.util.stream.Collectors;

@Service
public class ImportDataProcessingService {

    private static final Logger log = LoggerFactory.getLogger(ImportDataProcessingService.class);

    /** How often the dirty set is looked at for what a failed synchronization left in it. */
    static final long INDEX_SYNC_RETRY_MS = 60_000;
    
    private final ReentrantLock apuLock = new ReentrantLock();
    
    private final ReentrantLock daoLock = new ReentrantLock();
    
    private final ApuProcessor apuProcessor;
    private final DaoInputProcessor daoInputProcessor;
    private final IdService idService;
    private final IndexSynchronizer indexSynchronizer;
    private final ImportActivity importActivity;
    private final ApplicationAvailability availability;

    /** Whether the last index synchronization failed; guarded by {@link #apuLock}. */
    private boolean indexSyncFailing = false;

    public ImportDataProcessingService(ApuProcessor apuProcessor, DaoInputProcessor daoInputProcessor, IdService idService,
            IndexSynchronizer indexSynchronizer, ImportActivity importActivity, ApplicationAvailability availability) {
    	this.apuProcessor = apuProcessor;
    	this.daoInputProcessor = daoInputProcessor;
		this.idService = idService;
		this.indexSynchronizer = indexSynchronizer;
		this.importActivity = importActivity;
		this.availability = availability;
    }

    public void processData(Path path, TransferType transferType) {
        Map<String, Path> filesMap = loadFilesMap(path);
        if (transferType == TransferType.APUSRC) {
            try (var stream = Files.list(path)) {
                Path apuFilePath = stream.filter(child -> child.getFileName().toString().startsWith("apusrc-")).findFirst().orElseThrow();                
                if (!apuLock.tryLock()) {
                    throw new RuntimeException("Concurrent apu upload is running");
                }
                try (var run = importActivity.start()) {
                    idService.initMetadataIds();
                    apuProcessor.processApuAndFiles(apuFilePath, filesMap);
                    // the import committed on the line above; the index follows it, under the same lock
                    synchronizeIndex();
                    run.succeeded();
                } finally {
                    apuLock.unlock();
                }                
            } catch (IOException e) {
                throw new RuntimeException(e);
            }
            return;
        }
        if (transferType == TransferType.DAO) {
            try (var stream = Files.list(path)) {
                String metadata;
                Path apuFilePath = stream.filter(child -> child.getFileName().toString().startsWith("dao-")).findFirst().orElseThrow();
                metadata = Files.readString(apuFilePath, StandardCharsets.UTF_8);
                if (!daoLock.tryLock()) {
                    throw new RuntimeException("Concurrent dao upload is running");
                }
                try (var run = importActivity.start()) {
                    daoInputProcessor.processDaoAndFiles(metadata, filesMap);
                    run.succeeded();
                } finally {
                    daoLock.unlock();
                }
            } catch (IOException e) {
                throw new RuntimeException(e);
            }
        }
    }

    /**
     * Deletes the given ApuSources (identified by the uuid of their APUX package)
     * under the same lock as an APUSRC import, so a delete can never interleave with
     * an import of the same data.
     *
     * @return number of sources that existed and were deleted
     */
    public int deleteApuSources(List<UUID> apuSourceUuids) {
        if (!apuLock.tryLock()) {
            throw new RuntimeException("Concurrent apu upload is running");
        }
        try (var run = importActivity.start()) {
            int deleted = 0;
            for (UUID uuid : apuSourceUuids) {
                if (apuProcessor.deleteApuSource(uuid)) {
                    deleted++;
                }
            }
            if (deleted > 0) {
                synchronizeIndex();
            }
            run.succeeded();
            return deleted;
        } finally {
            apuLock.unlock();
        }
    }

    /**
     * Works off what a failed synchronization left in the dirty set, or what an
     * operator inserted there. Waits until the portal accepts traffic: before that
     * the startup bootstrap works the set off itself and may be rebuilding the
     * schema. Skipped while an import or a withdrawal holds the lock, which
     * synchronizes when it is done.
     */
    @Scheduled(initialDelay = INDEX_SYNC_RETRY_MS, fixedDelay = INDEX_SYNC_RETRY_MS)
    public void retryIndexSynchronization() {
        if (availability.getReadinessState() != ReadinessState.ACCEPTING_TRAFFIC) {
            return;
        }
        // looked at before the lock is taken: a delivery arriving while it is held is refused
        if (!indexSynchronizer.hasPendingWork() || !apuLock.tryLock()) {
            return;
        }
        try {
            synchronizeIndex();
        } finally {
            apuLock.unlock();
        }
    }

    /**
     * Brings the search index up to date after a committed import or withdrawal.
     * A failure is not the import's: its data is committed, and Transfagent reads
     * the outcome of a transfer as whether the portal holds the data. What stays in
     * the dirty set is retried ({@link #retryIndexSynchronization()}) and the
     * monitoring shows the index's lag. Call under {@link #apuLock}.
     */
    private void synchronizeIndex() {
        try {
            indexSynchronizer.synchronize();
            if (indexSyncFailing) {
                log.info("Search index synchronization succeeded again");
                indexSyncFailing = false;
            }
        } catch (RuntimeException e) {
            if (indexSyncFailing) {
                log.debug("Search index synchronization is still failing", e);
            } else {
                log.error("Search index synchronization failed, retried every minute;"
                        + " search serves the previous state of the changed records meanwhile", e);
                indexSyncFailing = true;
            }
        }
    }

    private Map<String, Path> loadFilesMap(Path basePath) {
        List<Path> files;
        if (!Files.exists(basePath.resolve("files"))) {
            return new HashMap<>();
        }
        try (var stream = Files.list(basePath.resolve("files"))) {
            files = stream.collect(Collectors.toList());
        } catch (IOException e) {
            throw new RuntimeException(e);
        }
        Map<String, Path> filesMap = new HashMap<>();
        for (Path file : files) {
            String fileName = file.getFileName().toString();
            String fileUuid = fileName.replace("file-", "");
            filesMap.put(fileUuid, file);
        }
        return filesMap;
    }

}
