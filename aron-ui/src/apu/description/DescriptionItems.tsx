import { Subtitle2, makeStyles, tokens } from "@fluentui/react-components";
import { useId, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import {
  type DetailItem,
  DetailItemKind,
  JsonItem,
  LinkItem,
  RefItem,
  TextItem,
  UnitDateItem,
  type DetailPart,
  PartViewType,
} from "../../api/generated";
import {
  ARCHDESC_ROOT_REF,
  DESCRIPTION_CONTAINER,
  FUND_INSTITUTION_REF,
  FUND_REF,
  WIDE_DESCRIPTION_MIN,
} from "./descriptionLayout";
import JsonValue from "./JsonValue";

/** References the page shows on their own, so the parts leave them out. */
const LIFTED_REFS = new Set([ARCHDESC_ROOT_REF, FUND_REF, FUND_INSTITUTION_REF]);

/**
 * How many values of one item code a part shows before the rest sits behind a
 * "show all" toggle. A fund's originators or an entity's relations can run to
 * hundreds; the old portal capped the visible list at ten and fetched the
 * rest on demand. The names now arrive with the detail, so only the display
 * is windowed - expanding costs no request.
 */
const INITIAL_ITEM_LIMIT = 10;

const WIDE_DESCRIPTION = `@container ${DESCRIPTION_CONTAINER} (min-width: ${WIDE_DESCRIPTION_MIN}px)`;
const LABEL_COLUMNS = "minmax(160px, 240px) 1fr";
/** The described material's own text, set apart from the portal's labels; system fonts only, each with Czech glyphs. */
const VALUE_FONT = `Charter, "Bitstream Charter", "Sitka Text", Cambria, Georgia, "Noto Serif", serif`;

const useStyles = makeStyles({
  link: {
    color: tokens.colorBrandForegroundLink,
    textDecorationLine: "none",
    ":hover": { textDecorationLine: "underline" },
  },
  part: {
    display: "flex",
    flexDirection: "column",
    gap: tokens.spacingVerticalS,
    paddingTop: tokens.spacingVerticalM,
    borderTop: `1px solid ${tokens.colorNeutralStroke2}`,
  },
  // While the description is narrow each label sits above its values, which
  // take the full width, where two rigid columns would squeeze them into a
  // sliver. Wide enough, labels and values align into two columns. Decided by
  // the description's own width, so every layout and every width the reader
  // drags follows one rule.
  items: {
    display: "flex",
    flexDirection: "column",
    rowGap: tokens.spacingVerticalL,
    margin: 0,
    [WIDE_DESCRIPTION]: {
      display: "grid",
      gridTemplateColumns: LABEL_COLUMNS,
      columnGap: tokens.spacingHorizontalL,
      rowGap: tokens.spacingVerticalS,
    },
  },
  // one label and its values; in the grid the row steps aside, so its label
  // and values are the grid's cells
  itemRow: {
    display: "flex",
    flexDirection: "column",
    rowGap: tokens.spacingVerticalXXS,
    [WIDE_DESCRIPTION]: {
      display: "contents",
    },
  },
  // collapsed GROUPED part: one line of part label + item-value summary,
  // aligned with the item grid so labels form one column
  groupedHeader: {
    display: "grid",
    gridTemplateColumns: "1fr",
    columnGap: tokens.spacingHorizontalL,
    [WIDE_DESCRIPTION]: {
      gridTemplateColumns: LABEL_COLUMNS,
    },
    alignItems: "baseline",
    background: "none",
    border: "none",
    padding: 0,
    cursor: "pointer",
    textAlign: "left",
    fontSize: tokens.fontSizeBase300,
  },
  groupedSummary: {
    fontFamily: VALUE_FONT,
    fontWeight: tokens.fontWeightSemibold,
    overflowWrap: "anywhere",
  },
  groupedChevron: {
    marginLeft: tokens.spacingHorizontalS,
    color: tokens.colorNeutralForeground3,
  },
  // in the label column, labels end against their values
  itemLabel: {
    color: tokens.colorNeutralForeground3,
    margin: 0,
    [WIDE_DESCRIPTION]: {
      textAlign: "end",
    },
  },
  itemValue: {
    margin: 0,
    fontFamily: VALUE_FONT,
    minWidth: 0,
    overflowWrap: "anywhere",
  },
  // several values of one code: a list under one label rather than the label
  // repeated per value
  valueList: {
    listStyleType: "none",
    margin: 0,
    padding: 0,
    display: "flex",
    flexDirection: "column",
    rowGap: tokens.spacingVerticalXXS,
  },
  // the "show all" toggle reads as a link in the value column, but it changes
  // what is on the page rather than where the reader is - so a button
  showAll: {
    background: "none",
    border: "none",
    padding: 0,
    marginTop: tokens.spacingVerticalXXS,
    cursor: "pointer",
    fontFamily: "inherit",
    fontSize: tokens.fontSizeBase300,
    color: tokens.colorBrandForegroundLink,
    ":hover": { textDecorationLine: "underline" },
  },
});

/**
 * The contract discriminates items by `kind`, each kind being its own model.
 * The generated subtypes inherit `kind` from the base (it is the discriminator,
 * not a field of theirs), so these predicates are what lets TypeScript narrow -
 * after them every branch sees only the fields its kind actually has.
 */
const isText = (item: DetailItem): item is TextItem => item.kind === DetailItemKind.Text;
const isUnitDate = (item: DetailItem): item is UnitDateItem => item.kind === DetailItemKind.Unitdate;
const isLink = (item: DetailItem): item is LinkItem => item.kind === DetailItemKind.Link;
export const isRef = (item: DetailItem): item is RefItem => item.kind === DetailItemKind.Ref;
const isJson = (item: DetailItem): item is JsonItem => item.kind === DetailItemKind.Json;

/** Plain display text of an item - what a summary or a tooltip shows. */
function itemText(item: DetailItem): string {
  if (isText(item) || isUnitDate(item)) {
    return item.value;
  }
  if (isLink(item)) {
    return item.caption;
  }
  if (isRef(item)) {
    return item.ref.name;
  }
  // a structured (JSON) value has no one-line form; a summary leaves it out
  return "";
}

function ItemValue({ item }: { item: DetailItem }) {
  const styles = useStyles();
  if (isRef(item)) {
    return (
      <Link to={`/apu/${item.ref.uuid}`} className={styles.link}>
        {item.ref.name}
      </Link>
    );
  }
  if (isLink(item)) {
    return (
      <a href={item.href} target="_blank" rel="noreferrer" className={styles.link}>
        {item.caption}
      </a>
    );
  }
  if (isJson(item)) {
    return <JsonValue item={item} />;
  }
  if (isUnitDate(item)) {
    // a single-valued dating carries its machine-readable form into the markup;
    // <time> has no range form, so an interval stays plain text
    return item.from !== undefined && (item.to === undefined || item.to === item.from) ? (
      <time dateTime={item.from}>{item.value}</time>
    ) : (
      <>{item.value}</>
    );
  }
  return <>{itemText(item)}</>;
}

/** The items of one code within a part, in the order the first of them appeared. */
interface ItemGroup {
  code: string;
  label: string;
  items: DetailItem[];
}

/**
 * Items of one code become one row - the old portal grouped by code too. The
 * server keeps items of a code together in practice (same view order), but
 * grouping here does not rely on it.
 */
function groupByCode(items: DetailItem[]): ItemGroup[] {
  const groups: ItemGroup[] = [];
  const byCode = new Map<string, ItemGroup>();
  for (const item of items) {
    let group = byCode.get(item.code);
    if (!group) {
      group = { code: item.code, label: item.label, items: [] };
      byCode.set(item.code, group);
      groups.push(group);
    }
    group.items.push(item);
  }
  return groups;
}

/**
 * The value cell of one group: a single value plain, several as a list, and
 * past the limit the rest behind a toggle - "show all (N)" / "hide", as the old
 * portal worded it. The toggle is a disclosure over the list it extends.
 */
function GroupValues({ group }: { group: ItemGroup }) {
  const styles = useStyles();
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const listId = useId();
  if (group.items.length === 1) {
    return <ItemValue item={group.items[0]} />;
  }
  const windowed = group.items.length > INITIAL_ITEM_LIMIT;
  const visible = open || !windowed ? group.items : group.items.slice(0, INITIAL_ITEM_LIMIT);
  return (
    <>
      <ul id={listId} className={styles.valueList}>
        {visible.map((item, index) => (
          <li key={index}>
            <ItemValue item={item} />
          </li>
        ))}
      </ul>
      {windowed && (
        <button
          type="button"
          className={styles.showAll}
          aria-expanded={open}
          aria-controls={listId}
          onClick={() => setOpen(!open)}
        >
          {open ? t("apu.hide") : t("apu.showAll", { count: group.items.length })}
        </button>
      )}
    </>
  );
}

function ItemRows({ groups }: { groups: ItemGroup[] }) {
  const styles = useStyles();
  return (
    <dl className={styles.items}>
      {groups.map((group) => (
        <div key={group.code} className={styles.itemRow}>
          <dt className={styles.itemLabel}>{group.label}</dt>
          <dd className={styles.itemValue}>
            <GroupValues group={group} />
          </dd>
        </div>
      ))}
    </dl>
  );
}

/**
 * One part of the detail. Follows the old portal's display rules: the part's
 * own textual value is never rendered (it only duplicates the items); items
 * of one code form one row; a GROUPED part collapses to one line - part label
 * plus a summary of its item values (references and structured values
 * excluded) - expandable to the full rows; a STANDALONE part with a single row
 * collapses to that label/value row without the part header.
 */
export function Part({ part }: { part: DetailPart }) {
  const styles = useStyles();
  const [open, setOpen] = useState(false);
  const items = part.items.filter((item) => !LIFTED_REFS.has(item.code));
  if (items.length === 0) {
    return null;
  }
  const groups = groupByCode(items);

  if (part.viewType === PartViewType.Grouped) {
    const summary = items
      .filter((item) => item.kind !== DetailItemKind.Ref && item.kind !== DetailItemKind.Json)
      .map(itemText)
      .join(" ");
    return (
      <section className={styles.part} aria-label={part.label}>
        <button
          type="button"
          className={styles.groupedHeader}
          aria-expanded={open}
          onClick={() => setOpen(!open)}
        >
          <span className={styles.itemLabel}>{part.label}</span>
          <span className={styles.groupedSummary}>
            {summary}
            <span aria-hidden="true" className={styles.groupedChevron}>
              {open ? "▾" : "▸"}
            </span>
          </span>
        </button>
        {open && <ItemRows groups={groups} />}
      </section>
    );
  }

  const single = groups.length === 1;
  return (
    <section className={styles.part} aria-label={single ? groups[0].label : part.label}>
      {!single && <Subtitle2 as="h2">{part.label}</Subtitle2>}
      <ItemRows groups={groups} />
    </section>
  );
}
