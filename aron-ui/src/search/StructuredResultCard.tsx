import { makeStyles, mergeClasses, tokens } from "@fluentui/react-components";
import { type CSSProperties, Fragment } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import type { ResultField, ResultValue, StructuredResult } from "../api/generated";
import { STACK_MAX_WIDTH } from "../layout/breakpoints";
import { PRIMARY_MAIN } from "../layout/palette";
import type { ResultLayoutLookup } from "./useResultLayout";

type Styles = ReturnType<typeof useStyles>;

const NARROW = `@media (max-width: ${STACK_MAX_WIDTH}px)`;
/** Where the card's text begins, clear of the icon; set on the card, as the icon's size is the deployment's. */
const TEXT_INSET = "--result-text-inset";
const INSET = `var(${TEXT_INSET}, ${tokens.spacingHorizontalL})`;

const useStyles = makeStyles({
  // Two rows and two columns: the bar with the record's name, the fields under
  // it, and at the right the thumbnail across both rows. The second row takes
  // what the thumbnail needs, so the bar stays as tall as the name.
  root: {
    display: "grid",
    gridTemplateColumns: "minmax(0, 1fr) auto",
    gridTemplateRows: "auto 1fr",
    flexGrow: 1,
    minWidth: 0,
    [NARROW]: {
      gridTemplateColumns: "minmax(0, 1fr)",
      gridTemplateRows: "auto auto auto",
    },
  },
  // the bar across the card's top: the primary color one shade lighter than
  // the header. An element of its own under the name's cell, so it runs the
  // card's whole width while the name stops short of the thumbnail.
  bar: {
    gridArea: "1 / 1 / 2 / -1",
    backgroundColor: PRIMARY_MAIN,
  },
  head: {
    gridArea: "1 / 1",
    position: "relative",
    display: "flex",
    alignItems: "center",
    minWidth: 0,
    padding: `${tokens.spacingVerticalS} ${tokens.spacingHorizontalL} ${tokens.spacingVerticalS} ${INSET}`,
  },
  // the record's icon, half on the bar and half on the card under it; its
  // size, and with it how far it hangs down, is the deployment's
  icon: {
    position: "absolute",
    left: tokens.spacingHorizontalL,
    zIndex: 1,
  },
  body: {
    gridArea: "2 / 1",
    display: "flex",
    flexDirection: "column",
    gap: tokens.spacingVerticalXXS,
    minWidth: 0,
    padding: `${tokens.spacingVerticalS} ${tokens.spacingHorizontalL} ${tokens.spacingVerticalM} ${INSET}`,
    // a phone cannot spare the strip under the icon: only the first row, level
    // with the half of the icon that hangs down, keeps clear of it, and the
    // rows after it begin at the card's edge
    [NARROW]: {
      paddingLeft: tokens.spacingHorizontalL,
      "> :first-child": {
        paddingLeft: `calc(${INSET} - ${tokens.spacingHorizontalL})`,
      },
    },
  },
  heading: {
    margin: "0",
    minWidth: 0,
    fontSize: tokens.fontSizeBase400,
    fontWeight: tokens.fontWeightSemibold,
    overflowWrap: "anywhere",
  },
  // on the bar, so in its ink
  headingLink: {
    color: "#ffffff",
    textDecorationLine: "none",
    ":hover": {
      textDecorationLine: "underline",
    },
  },
  row: {
    display: "flex",
    flexWrap: "wrap",
    alignItems: "center",
    columnGap: tokens.spacingHorizontalXXS,
    rowGap: tokens.spacingVerticalXXS,
    // on a phone a row's fields stand one under another, as the rows themselves
    // do: beside each other they wrap wherever the narrow card cuts them
    [NARROW]: {
      flexDirection: "column",
      flexWrap: "nowrap",
      alignItems: "flex-start",
    },
    fontSize: tokens.fontSizeBase300,
    color: tokens.colorNeutralForeground2,
  },
  // one line a field: the icon stays with the start of its text, and a text
  // longer than the card is cut short (the whole of it is the field's title)
  field: {
    display: "flex",
    alignItems: "center",
    columnGap: tokens.spacingHorizontalXXS,
    maxWidth: "100%",
    minWidth: 0,
  },
  fieldIcon: {
    flexShrink: 0,
    height: "1.2em",
    width: "auto",
  },
  fieldText: {
    minWidth: 0,
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
  },
  // deployment text that belongs to the values, e.g. "Inv. č.: "
  prefix: {
    whiteSpace: "pre",
  },
  separator: {
    whiteSpace: "pre",
    color: tokens.colorNeutralForeground4,
  },
  // between a row's fields; nothing to separate once they are stacked
  fieldSeparator: {
    [NARROW]: {
      display: "none",
    },
  },
  valueLink: {
    color: "currentcolor",
    textDecorationLine: "underline",
    ":hover": {
      color: tokens.colorBrandForegroundLink,
    },
  },
  // at the right across both rows, beginning on the bar and reaching down past it
  thumbnail: {
    gridArea: "1 / 2 / 3 / 3",
    alignSelf: "start",
    zIndex: 1,
    display: "flex",
    margin: `${tokens.spacingVerticalS} ${tokens.spacingHorizontalM} ${tokens.spacingVerticalM} 0`,
    // a phone has no room for it beside the text: it goes under the fields, in
    // line with them, and the name and the fields keep the card's whole width
    [NARROW]: {
      gridArea: "3 / 1",
      margin: `0 ${tokens.spacingHorizontalL} ${tokens.spacingVerticalM}`,
    },
  },
  // an edge of the card's own colour, which parts the picture from the bar
  thumbnailImage: {
    display: "block",
    maxHeight: "120px",
    maxWidth: "192px",
    borderRadius: tokens.borderRadiusMedium,
    border: `${tokens.strokeWidthThick} solid ${tokens.colorNeutralBackground1}`,
    backgroundColor: tokens.colorNeutralBackground1,
    boxShadow: tokens.shadow4,
  },
  /** Text carried for assistive technology only (the field's own name). */
  srOnly: {
    position: "absolute",
    width: "1px",
    height: "1px",
    overflow: "hidden",
    clip: "rect(0 0 0 0)",
    clipPath: "inset(50%)",
    whiteSpace: "nowrap",
  },
});

/**
 * One search hit that the source system delivered as a structured presentation:
 * rows of coded fields, laid out by the deployment's configuration.
 *
 * The card is deliberately **not** one big link. The old portal wrapped the
 * whole card in a link and nested the referenced values' links inside it - which
 * is invalid markup and unusable by keyboard. Here the heading is the link into
 * the record, referenced values are their own links, and the thumbnail is a
 * third, separately named one.
 */
export default function StructuredResultCard({
  uuid,
  name,
  structured,
  layout,
}: {
  uuid: string;
  name: string;
  structured: StructuredResult;
  layout: ResultLayoutLookup;
}) {
  const styles = useStyles();
  const { t } = useTranslation();

  const icon = layout.iconOf(structured.code);
  // the heading is the field the deployment marked, else the first field of the
  // first row (the source systems put the record's name there); its text becomes
  // the link into the record
  const headingCode =
    layout.headingCode ?? structured.rows[0]?.fields[0]?.code;
  const headingField = structured.rows
    .flatMap((row) => row.fields)
    .find((field) => field.code === headingCode);
  const headingText = headingField ? plainText(headingField) : "";

  // the name and the fields begin at one edge, clear of the icon where there is one
  const textInset = icon
    ? `calc(${tokens.spacingHorizontalL} + ${icon.size}px + ${tokens.spacingHorizontalM})`
    : undefined;

  return (
    <div className={styles.root} style={{ [TEXT_INSET]: textInset } as CSSProperties}>
      <div className={styles.bar} />
      <div className={styles.head}>
        {icon && (
          // the heading names the card; a record-shape icon adds no information a
          // reader could act on
          <img
            src={icon.url}
            alt=""
            width={icon.size}
            className={styles.icon}
            style={{ bottom: -icon.size / 2 }}
          />
        )}
        <h3 className={styles.heading}>
          <Link to={`/apu/${uuid}`} className={styles.headingLink}>
            {headingText || name}
          </Link>
        </h3>
      </div>
      {/* at least as tall as the half of the icon that hangs into it */}
      <div
        className={styles.body}
        style={{ minHeight: icon ? icon.size / 2 : undefined }}
      >
        {structured.rows.map((row, rowIndex) => {
          // the heading is rendered above; its row keeps the remaining fields
          const fields = row.fields.filter((field) => field !== headingField);
          if (fields.length === 0) {
            return null;
          }
          return (
            <div key={rowIndex} className={styles.row}>
              {fields.map((field, fieldIndex) => (
                <Fragment key={`${field.code}-${fieldIndex}`}>
                  {fieldIndex > 0 && (
                    <span
                      className={mergeClasses(styles.separator, styles.fieldSeparator)}
                      aria-hidden="true"
                    >
                      {layout.fieldSeparator}
                    </span>
                  )}
                  <Field field={field} layout={layout} styles={styles} />
                </Fragment>
              ))}
            </div>
          );
        })}
      </div>
      {structured.thumbnailUrl && (
        <div className={styles.thumbnail}>
          {/* the link carries the name, so the image adds no duplicate text; the
              target is the source system's own when it gave one, else the
              record opened at its scan (the record alone where it has none) */}
          {structured.thumbnailLinkUrl ? (
            <a
              href={structured.thumbnailLinkUrl}
              aria-label={t("search.thumbnailLink", { name: headingText || name })}
            >
              <img src={structured.thumbnailUrl} alt="" className={styles.thumbnailImage} />
            </a>
          ) : (
            <Link
              to={`/apu/${uuid}/scan`}
              aria-label={t("search.thumbnailLink", { name: headingText || name })}
            >
              <img src={structured.thumbnailUrl} alt="" className={styles.thumbnailImage} />
            </Link>
          )}
        </div>
      )}
    </div>
  );
}

/** One coded field: its icon, the deployment's prefix, then the values. */
function Field({
  field,
  layout,
  styles,
}: {
  field: ResultField;
  layout: ResultLayoutLookup;
  styles: Styles;
}) {
  const style = layout.styleOf(field.code);
  const separator = style?.valueSeparator ?? " ";
  return (
    <span
      className={styles.field}
      style={{
        color: style?.color,
        fontSize: style?.scale ? `${style.scale}em` : undefined,
        fontWeight: style?.bold ? tokens.fontWeightSemibold : undefined,
      }}
    >
      {style?.iconUrl && <img src={style.iconUrl} alt="" className={styles.fieldIcon} />}
      <span
        className={styles.fieldText}
        title={`${style?.prefix ?? ""}${field.values.map((value) => value.text).join(separator)}`}
      >
        {style?.prefix ? (
          <span className={styles.prefix}>{style.prefix}</span>
        ) : (
          // a field code means nothing on its own, so a reader who cannot see the
          // layout gets the field's configured name instead
          style?.label && <span className={styles.srOnly}>{style.label}: </span>
        )}
        {field.values.map((value, index) => (
          <Fragment key={index}>
            {index > 0 && (
              <span className={styles.separator} aria-hidden="true">
                {separator}
              </span>
            )}
            <Value value={value} styles={styles} />
          </Fragment>
        ))}
      </span>
    </span>
  );
}

function Value({ value, styles }: { value: ResultValue; styles: Styles }) {
  if (value.refUuid) {
    return (
      <Link to={`/apu/${value.refUuid}`} className={styles.valueLink}>
        {value.text}
      </Link>
    );
  }
  return <span>{value.text}</span>;
}

/** The field's values as one string - what the heading link reads. */
function plainText(field: ResultField): string {
  return field.values.map((value) => value.text).join(" ").trim();
}
