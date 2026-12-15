import { makeStyles, tokens } from "@fluentui/react-components";
import { Dismiss12Regular } from "@fluentui/react-icons";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { apuNameQuery } from "../apu/apuName";
import {
  type FacetDef,
  type FacetResult,
  FacetType,
  FilterKind,
  type RangeFilter,
  type RelatedFilter,
  type SearchFilter,
  type TextFilter,
  type ValuesFilter,
} from "../api/generated";
import {
  bucketLabel,
  removeRelated,
  setRange,
  setText,
  toggleValue,
  TYPE_FACET,
} from "./filters";

const useStyles = makeStyles({
  list: {
    display: "flex",
    flexWrap: "wrap",
    gap: tokens.spacingHorizontalS,
    margin: 0,
    padding: 0,
    listStyleType: "none",
  },
  // white on the page's grey, as the cards and the type chips are
  chip: {
    display: "flex",
    alignItems: "center",
    columnGap: tokens.spacingHorizontalXS,
    maxWidth: "100%",
    padding: `${tokens.spacingVerticalXXS} ${tokens.spacingHorizontalXS} ${tokens.spacingVerticalXXS} ${tokens.spacingHorizontalM}`,
    borderRadius: tokens.borderRadiusCircular,
    backgroundColor: tokens.colorNeutralBackground1,
    border: `${tokens.strokeWidthThin} solid ${tokens.colorNeutralStroke2}`,
    fontSize: tokens.fontSizeBase200,
  },
  text: {
    minWidth: 0,
    overflowWrap: "anywhere",
  },
  facet: {
    color: tokens.colorNeutralForeground3,
  },
  remove: {
    flexShrink: 0,
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    width: "20px",
    height: "20px",
    padding: 0,
    border: "none",
    borderRadius: tokens.borderRadiusCircular,
    backgroundColor: "transparent",
    color: tokens.colorNeutralForeground2,
    cursor: "pointer",
    ":hover": {
      backgroundColor: tokens.colorNeutralBackground3,
      color: tokens.colorNeutralForeground1,
    },
  },
});

interface Props {
  filters: SearchFilter[];
  /** Every facet of the scope, shown in the sidebar or not: a filter names its facet by code alone. */
  defs: FacetDef[];
  resultOf: (code: string) => FacetResult | undefined;
  onFilters: (next: SearchFilter[]) => void;
}

/**
 * What narrows the results, summed up above them: one chip for each value,
 * text, range or related record, each removable by itself. The sidebar shows
 * the same filters where they are set; this is for the reader who is looking
 * at the results - on a phone the sidebar is closed, and on a desktop a
 * selected value may be far down a long panel.
 */
export default function AppliedFilters({ filters, defs, resultOf, onFilters }: Props) {
  const styles = useStyles();
  const { t } = useTranslation();

  if (filters.length === 0) {
    return null;
  }
  const defOf = (code: string) => defs.find((def) => def.code === code);
  const chips = filters.flatMap((filter) => {
    const def = defOf(filter.facet);
    const facetLabel = def?.label ?? filter.facet;
    switch (filter.kind) {
      case FilterKind.Values:
        return (filter as ValuesFilter).values.map((value) => (
          <FilterChip
            key={`${filter.facet}=${value}`}
            facetLabel={facetLabel}
            valueLabel={
              // the built-in type facet's values are record types, named by the UI
              filter.facet === TYPE_FACET
                ? t(`sections.${value}`)
                : bucketLabel(resultOf(filter.facet), value)
            }
            // a reference's value is a record's uuid; any other is what it says
            record={def?.type === FacetType.Ref ? value : undefined}
            fallback={value}
            onRemove={() => onFilters(toggleValue(filters, filter.facet, value))}
          />
        ));
      case FilterKind.Text:
        return [
          <FilterChip
            key={`${filter.facet}~text`}
            facetLabel={facetLabel}
            valueLabel={t("search.filterText", { text: (filter as TextFilter).q })}
            onRemove={() => onFilters(setText(filters, filter.facet, ""))}
          />,
        ];
      case FilterKind.Range: {
        const { from, to, includeUndated } = filter as RangeFilter;
        const bounds =
          from && to
            ? t("search.filterRange", { from, to })
            : from
              ? t("search.filterRangeFrom", { from })
              : t("search.filterRangeTo", { to });
        return [
          <FilterChip
            key={`${filter.facet}~range`}
            facetLabel={facetLabel}
            valueLabel={includeUndated ? t("search.filterRangeUndated", { range: bounds }) : bounds}
            onRemove={() => onFilters(setRange(filters, filter.facet, "", ""))}
          />,
        ];
      }
      case FilterKind.Related:
        return (filter as RelatedFilter).apus.map((apu) => (
          <FilterChip
            key={`${filter.facet}=${apu}`}
            facetLabel={def?.label ?? t("search.relatedTo")}
            record={apu}
            fallback={apu}
            onRemove={() => onFilters(removeRelated(filters, apu))}
          />
        ));
      default:
        return [];
    }
  });

  return (
    <ul className={styles.list} aria-label={t("search.appliedFilters")}>
      {chips}
    </ul>
  );
}

/**
 * One filter. A record's name is asked of the record itself where no list on
 * the page names it (see apuName); until it arrives, and if the record is
 * gone, the value stands for itself.
 */
function FilterChip({
  facetLabel,
  valueLabel,
  record,
  fallback,
  onRemove,
}: {
  facetLabel: string;
  valueLabel?: string;
  record?: string;
  fallback?: string;
  onRemove: () => void;
}) {
  const styles = useStyles();
  const { t } = useTranslation();
  const nameIsMissing = valueLabel === undefined && record !== undefined;
  const { data: recordName } = useQuery({
    ...apuNameQuery(record ?? ""),
    enabled: nameIsMissing,
  });
  const value = valueLabel ?? recordName ?? fallback ?? "";

  return (
    <li className={styles.chip}>
      <span className={styles.text}>
        <span className={styles.facet}>{facetLabel}: </span>
        {value}
      </span>
      <button
        type="button"
        className={styles.remove}
        onClick={onRemove}
        aria-label={t("search.filterRemove", { filter: `${facetLabel}: ${value}` })}
        title={t("search.filterRemove", { filter: `${facetLabel}: ${value}` })}
      >
        <Dismiss12Regular />
      </button>
    </li>
  );
}
