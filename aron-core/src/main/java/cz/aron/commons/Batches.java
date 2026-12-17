package cz.aron.commons;

import java.util.ArrayList;
import java.util.Collection;
import java.util.List;

/**
 * Splits a collection into consecutive batches - to keep an SQL {@code IN} list or a search
 * engine's terms query within its limits.
 */
public final class Batches {

    private Batches() {
    }

    /**
     * The items in iteration order, in lists of {@code size} items each; the last list holds the
     * rest. An empty collection gives no batch.
     *
     * @throws IllegalArgumentException when {@code size} is not positive
     */
    public static <T> List<List<T>> of(Collection<? extends T> items, int size) {
        if (size < 1) {
            throw new IllegalArgumentException("Batch size must be positive: " + size);
        }
        List<List<T>> batches = new ArrayList<>(items.size() / size + 1);
        List<T> batch = new ArrayList<>(Math.min(size, items.size()));
        for (T item : items) {
            batch.add(item);
            if (batch.size() == size) {
                batches.add(batch);
                batch = new ArrayList<>(size);
            }
        }
        if (!batch.isEmpty()) {
            batches.add(batch);
        }
        return batches;
    }
}
