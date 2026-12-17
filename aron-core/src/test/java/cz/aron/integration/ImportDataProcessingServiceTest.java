package cz.aron.integration;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.doAnswer;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.boot.availability.ApplicationAvailability;
import org.springframework.boot.availability.ReadinessState;

import cz.aron.ft.handling.TransferType;
import cz.aron.monitoring.ImportActivity;
import cz.aron.search.IndexSynchronizer;
import cz.aron.service.IdService;

/**
 * What a transfer reports when the search index cannot follow the commit, and
 * when the retry works the dirty set off. Plain, with the collaborators mocked:
 * an index that fails to be written is a state the shared context cannot produce.
 */
class ImportDataProcessingServiceTest {

	@TempDir
	Path transfer;

	private final ApuProcessor apuProcessor = mock(ApuProcessor.class);

	private final IndexSynchronizer indexSynchronizer = mock(IndexSynchronizer.class);

	private final ApplicationAvailability availability = mock(ApplicationAvailability.class);

	private final ImportActivity importActivity = new ImportActivity();

	private final ImportDataProcessingService service = new ImportDataProcessingService(apuProcessor,
			mock(DaoInputProcessor.class), mock(IdService.class), indexSynchronizer, importActivity, availability);

	@BeforeEach
	void portalAcceptsTraffic() throws IOException {
		when(availability.getReadinessState()).thenReturn(ReadinessState.ACCEPTING_TRAFFIC);
		Files.createFile(transfer.resolve("apusrc-" + UUID.randomUUID() + ".xml"));
	}

	@Test
	void anImportSucceedsWhenOnlyTheIndexFails() {
		doThrow(new IllegalStateException("search engine unreachable")).when(indexSynchronizer).synchronize();

		service.processData(transfer, TransferType.APUSRC);

		verify(apuProcessor).processApuAndFiles(any(), any());
		assertThat(importActivity.failingAgeSeconds()).isEqualTo(-1);
		assertThat(importActivity.lastSuccessAgeSeconds()).isNotNegative();
	}

	@Test
	void aWithdrawalSucceedsWhenOnlyTheIndexFails() {
		when(apuProcessor.deleteApuSource(any())).thenReturn(true);
		doThrow(new IllegalStateException("search engine unreachable")).when(indexSynchronizer).synchronize();

		assertThat(service.deleteApuSources(List.of(UUID.randomUUID()))).isEqualTo(1);
		assertThat(importActivity.failingAgeSeconds()).isEqualTo(-1);
	}

	@Test
	void theRetryWorksOffWhatIsPendingUntilItSucceeds() {
		when(indexSynchronizer.hasPendingWork()).thenReturn(true);
		doThrow(new IllegalStateException("search engine unreachable")).doNothing().when(indexSynchronizer)
				.synchronize();

		service.retryIndexSynchronization();
		service.retryIndexSynchronization();

		verify(indexSynchronizer, times(2)).synchronize();
	}

	@Test
	void theRetryDoesNothingWhileTheSetIsEmpty() {
		when(indexSynchronizer.hasPendingWork()).thenReturn(false);

		service.retryIndexSynchronization();

		verify(indexSynchronizer, never()).synchronize();
	}

	/** Before the portal accepts traffic, the startup bootstrap owns the index. */
	@Test
	void theRetryWaitsForTheStartup() {
		when(availability.getReadinessState()).thenReturn(ReadinessState.REFUSING_TRAFFIC);
		when(indexSynchronizer.hasPendingWork()).thenReturn(true);

		service.retryIndexSynchronization();

		verify(indexSynchronizer, never()).synchronize();
	}

	/** A running import holds the lock and synchronizes when it is done. */
	@Test
	void theRetryLeavesARunningImportAlone() throws Exception {
		var importing = new CountDownLatch(1);
		var finish = new CountDownLatch(1);
		doAnswer(invocation -> {
			importing.countDown();
			assertThat(finish.await(10, TimeUnit.SECONDS)).isTrue();
			return null;
		}).when(apuProcessor).processApuAndFiles(any(), any());
		when(indexSynchronizer.hasPendingWork()).thenReturn(true);
		var running = CompletableFuture.runAsync(() -> service.processData(transfer, TransferType.APUSRC));
		assertThat(importing.await(10, TimeUnit.SECONDS)).isTrue();

		service.retryIndexSynchronization();
		verify(indexSynchronizer, never()).synchronize();

		finish.countDown();
		running.get(10, TimeUnit.SECONDS);
		verify(indexSynchronizer, times(1)).synchronize();
	}

}
