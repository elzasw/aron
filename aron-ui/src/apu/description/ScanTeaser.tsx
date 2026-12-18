import { makeStyles, mergeClasses, tokens } from "@fluentui/react-components";
import { Image24Regular } from "@fluentui/react-icons";
import { useTranslation } from "react-i18next";
import { type DigitalObjectInfo } from "../../api/generated";
import { buildPages, initialPageIndex } from "../../dao/pages";

const useStyles = makeStyles({
  teaser: {
    alignSelf: "flex-start",
    display: "inline-flex",
    alignItems: "center",
    columnGap: tokens.spacingHorizontalM,
    padding: tokens.spacingHorizontalXS,
    paddingRight: tokens.spacingHorizontalM,
    border: `1px solid ${tokens.colorNeutralStroke2}`,
    borderRadius: tokens.borderRadiusMedium,
    backgroundColor: tokens.colorNeutralBackground1,
    color: tokens.colorNeutralForeground2,
    fontFamily: "inherit",
    fontSize: tokens.fontSizeBase300,
    cursor: "pointer",
    ":hover": { backgroundColor: tokens.colorNeutralBackground1Hover },
    ":focus-visible": {
      outline: `2px solid ${tokens.colorStrokeFocus2}`,
      outlineOffset: "2px",
    },
  },
  // alone, the picture has the same room on each side
  teaserAlone: {
    paddingRight: tokens.spacingHorizontalXS,
  },
  image: {
    display: "block",
    maxHeight: "96px",
    maxWidth: "128px",
    borderRadius: tokens.borderRadiusSmall,
  },
  // a page without a thumbnail: the bar's icon of the scan in its place
  placeholder: {
    width: "72px",
    height: "96px",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: tokens.colorNeutralBackground3,
    borderRadius: tokens.borderRadiusSmall,
  },
});

/**
 * The record's scan seen from its description on a phone, where the two are
 * views of their own: the first page's thumbnail and how many more there
 * are. A second way to the scan beside its tab in the bar, there so that a
 * reader of the description sees the record has one.
 */
export default function ScanTeaser({ dao, onOpen }: { dao: DigitalObjectInfo; onOpen: () => void }) {
  const styles = useStyles();
  const { t } = useTranslation();
  const pages = buildPages(dao.files);
  if (pages.length === 0) {
    return null;
  }
  const first = pages[initialPageIndex(pages, null)];
  const moreCount = pages.length - 1;
  const hasMore = moreCount > 0;
  const label = t("apu.openScan");
  return (
    <button
      type="button"
      className={mergeClasses(styles.teaser, !hasMore && styles.teaserAlone)}
      onClick={onOpen}
    >
      {first.thumbnail?.url !== undefined ? (
        <img src={first.thumbnail.url} alt={label} className={styles.image} />
      ) : (
        <span role="img" aria-label={label} className={styles.placeholder}>
          <Image24Regular aria-hidden="true" />
        </span>
      )}
      {hasMore && <span>{t("apu.scanMore", { count: moreCount })}</span>}
    </button>
  );
}
