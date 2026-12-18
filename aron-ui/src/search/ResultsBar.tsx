import {
  Button,
  makeStyles,
  Popover,
  PopoverSurface,
  PopoverTrigger,
  Select,
  tokens,
  useId,
} from "@fluentui/react-components";
import {
  ChevronLeft20Regular,
  ChevronRight20Regular,
  Settings20Regular,
} from "@fluentui/react-icons";
import { useTranslation } from "react-i18next";
import { PAGE_SIZES } from "./Pagination";

const SELECT_ARROW_ROOM = "36px";

const useStyles = makeStyles({
  // in line with the page's text, as the record's bar of actions
  bar: {
    flexGrow: 1,
    display: "flex",
    alignItems: "center",
    columnGap: tokens.spacingHorizontalXS,
    padding: `0 ${tokens.spacingHorizontalM}`,
    minWidth: 0,
  },
  // one cell for both, so the select is as wide as the label over it needs
  pageSelectWrapper: {
    display: "inline-grid",
  },
  pageSelect: {
    gridArea: "1 / 1",
    minWidth: "88px",
  },
  pageSelectNative: {
    color: "transparent",
    // a desktop browser's list takes the select's colour
    "> option": {
      color: tokens.colorNeutralForeground1,
    },
  },
  pageSelectLabel: {
    gridArea: "1 / 1",
    // above the select, which is positioned
    position: "relative",
    display: "flex",
    alignItems: "center",
    // the select's own padding, and the room its arrow takes
    padding: `0 ${SELECT_ARROW_ROOM} 0 ${tokens.spacingHorizontalM}`,
    pointerEvents: "none",
    whiteSpace: "nowrap",
  },
  // apart at the bar's right
  settings: {
    marginLeft: "auto",
  },
  settingsSurface: {
    display: "grid",
    gridTemplateColumns: "auto minmax(0, 1fr)",
    alignItems: "center",
    columnGap: tokens.spacingHorizontalM,
    rowGap: tokens.spacingVerticalM,
  },
});

interface Props {
  page: number; // 1-based
  size: number;
  total: number;
  onPage: (page: number) => void;
  onSize: (size: number) => void;
  /** The order the results are shown in, and those the reader can pick. */
  sort: string | undefined;
  sortOptions: readonly string[];
  onSort: (sort: string) => void;
}

/**
 * The results' controls for a phone, in the bar above the phone's bar
 * (AppBarActions): they stay in reach however far the reader has gone down
 * the list. A step to either side and a select of every page stand for the
 * desktop pager's row of buttons; the settings that are changed once in a
 * while - the order and the page size - wait behind one button.
 */
export default function ResultsBar({
  page,
  size,
  total,
  onPage,
  onSize,
  sort,
  sortOptions,
  onSort,
}: Props) {
  const styles = useStyles();
  const { t } = useTranslation();
  const sortId = useId("results-sort-");
  const sizeId = useId("results-size-");
  const pageCount = Math.max(1, Math.ceil(total / size));
  const isFirstPage = page <= 1;
  const isLastPage = page >= pageCount;
  const shownPage = Math.min(page, pageCount);
  const pages = Array.from({ length: pageCount }, (_, index) => index + 1);
  return (
    <nav className={styles.bar} aria-label={t("search.pagination")}>
      <Button
        icon={<ChevronLeft20Regular />}
        aria-label={t("search.prevPage")}
        disabled={isFirstPage}
        onClick={() => onPage(page - 1)}
      />
      {/* a native select shows its chosen option's own text, so the number of
          pages cannot stand in the closed select without standing in the list
          too: the select's own text is hidden and the label lies over it */}
      <span className={styles.pageSelectWrapper}>
        <Select
          className={styles.pageSelect}
          select={{ className: styles.pageSelectNative }}
          aria-label={t("search.pageSelect")}
          value={String(shownPage)}
          onChange={(_, data) => onPage(Number(data.value))}
        >
          {pages.map((option) => (
            <option key={option} value={option}>
              {option}
            </option>
          ))}
        </Select>
        <span className={styles.pageSelectLabel} aria-hidden="true">
          {t("search.pageOfTotal", { page: shownPage, total: pageCount })}
        </span>
      </span>
      <Button
        icon={<ChevronRight20Regular />}
        aria-label={t("search.nextPage")}
        disabled={isLastPage}
        onClick={() => onPage(page + 1)}
      />
      <Popover positioning="above-end" trapFocus>
        <PopoverTrigger disableButtonEnhancement>
          <Button
            className={styles.settings}
            icon={<Settings20Regular />}
            aria-label={t("search.resultSettings")}
          />
        </PopoverTrigger>
        <PopoverSurface aria-label={t("search.resultSettings")} className={styles.settingsSurface}>
          <label htmlFor={sortId}>{t("search.sortLabel")}</label>
          <Select id={sortId} value={sort} onChange={(_, data) => onSort(data.value)}>
            {sortOptions.map((option) => (
              <option key={option} value={option}>
                {t(`search.sort.${option}`)}
              </option>
            ))}
          </Select>
          <label htmlFor={sizeId}>{t("search.pageSize")}</label>
          <Select
            id={sizeId}
            value={String(size)}
            onChange={(_, data) => onSize(Number(data.value))}
          >
            {PAGE_SIZES.map((option) => (
              <option key={option} value={option}>
                {option}
              </option>
            ))}
          </Select>
        </PopoverSurface>
      </Popover>
    </nav>
  );
}
