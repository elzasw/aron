import { useQuery } from "@tanstack/react-query";
import { apuApi } from "../api/client";
import { ResponseError } from "../api/generated";
import { useApiLanguage } from "../i18n/useApiLanguage";

/**
 * The record's render model, as one hook so that every part of the page shares
 * a single cache entry: the record page and the breadcrumb strip both need the
 * record, and asking through the same key fetches it once.
 *
 * The language belongs in the key - the server renders the display text, so a
 * switch must not serve the previous language from the cache. A missing record
 * is an answer, not a failure, so 404 is not retried.
 *
 * `keepPrevious` is for what stays on screen from one record to the next: while
 * the next one loads it keeps the one before (`isPlaceholderData` says so)
 * instead of blanking out. Without a record to load - another route - nothing
 * is kept, or a record would linger where none is open.
 */
export function useApuDetail(uuid: string | undefined, { keepPrevious = false } = {}) {
  const lang = useApiLanguage();
  const keepsPrevious = keepPrevious && uuid !== undefined;
  return useQuery({
    queryKey: ["apu-detail", uuid, lang],
    queryFn: () => apuApi.apuGetDetail({ uuid: uuid!, lang }),
    enabled: uuid !== undefined,
    placeholderData: keepsPrevious ? (previous) => previous : undefined,
    staleTime: 5 * 60 * 1000,
    retry: (failureCount, error) =>
      !(error instanceof ResponseError && error.response.status === 404) && failureCount < 2,
  });
}
