import { Subtitle2, Text, Title2, Tooltip, makeStyles, tokens } from "@fluentui/react-components";
import { Archive16Regular, BuildingBank16Regular } from "@fluentui/react-icons";
import { type ReactNode, useLayoutEffect, useState } from "react";
import { flushSync } from "react-dom";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import { type ApuDetail, type DigitalObjectInfo, type RefItem } from "../../api/generated";
import DaoGallery from "../../dao/DaoGallery";
import { Part, isRef } from "./DescriptionItems";
import RecordActions from "./RecordActions";
import {
  ARCHDESC_ROOT_REF,
  FUND_INSTITUTION_REF,
  FUND_REF,
  WIDE_DESCRIPTION_MIN,
} from "./descriptionLayout";

const useStyles = makeStyles({
  link: {
    color: tokens.colorBrandForegroundLink,
    textDecorationLine: "none",
    ":hover": { textDecorationLine: "underline" },
  },
  header: {
    display: "flex",
    flexDirection: "column",
    gap: tokens.spacingVerticalXS,
  },
  fundHeader: {
    display: "flex",
    flexWrap: "wrap",
    columnGap: tokens.spacingHorizontalL,
    rowGap: tokens.spacingVerticalXXS,
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
  },
  fundHeaderEntry: {
    display: "inline-flex",
    alignItems: "center",
    columnGap: tokens.spacingHorizontalXS,
    color: tokens.colorNeutralForeground3,
  },
  fundHeaderIcon: {
    flexShrink: 0,
  },
  part: {
    display: "flex",
    flexDirection: "column",
    gap: tokens.spacingVerticalS,
    paddingTop: tokens.spacingVerticalM,
    borderTop: `1px solid ${tokens.colorNeutralStroke2}`,
  },
  fileList: {
    margin: 0,
    paddingLeft: tokens.spacingHorizontalXL,
  },
});

/** The fund first, then the institution keeping it, each a link to its own page. */
function FundHeader({ references }: { references: RefItem[] }) {
  const styles = useStyles();
  return (
    <div className={styles.fundHeader}>
      {references.map((item) => {
        const Icon = item.code === FUND_REF ? Archive16Regular : BuildingBank16Regular;
        return (
          <span key={`${item.code}-${item.ref.uuid}`} className={styles.fundHeaderEntry}>
            <Icon className={styles.fundHeaderIcon} />
            {/* the icon tells a sighted reader which is which; the server's label
                tells everyone else, and shows on hover or focus. Fluent hides a
                tooltip that sticks out of its target's scroller, which the top
                row's would - so it flips below while there is no room above */}
            <Tooltip
              content={item.label}
              relationship="description"
              positioning={{ position: "above", flipBoundary: "clippingParents" }}
            >
              <Link to={`/apu/${item.ref.uuid}`} className={styles.link}>
                {item.ref.name}
              </Link>
            </Tooltip>
          </span>
        );
      })}
    </div>
  );
}

/**
 * Whether the description is wide (WIDE_DESCRIPTION), for what lies outside it
 * and so cannot ask the container query. A hidden description has no width and
 * keeps its last answer.
 */
export function useWideDescription(body: HTMLDivElement | null): boolean {
  const [wide, setWide] = useState(true);
  useLayoutEffect(() => {
    if (body === null) {
      return;
    }
    const measure = () => {
      const style = getComputedStyle(body);
      const padding = (parseFloat(style.paddingLeft) || 0) + (parseFloat(style.paddingRight) || 0);
      // the content box, as the container query measures it
      const width = body.clientWidth - padding;
      if (width > 0) {
        setWide(width >= WIDE_DESCRIPTION_MIN);
      }
    };
    measure();
    // rendered before the browser paints, in the same frame as the container
    // query switches the description - never a frame of the other layout
    const observer = new ResizeObserver(() => flushSync(measure));
    observer.observe(body);
    return () => observer.disconnect();
  }, [body]);
  return wide;
}

/** The record's description: its header and parts. */
export default function DescriptionBody({
  data,
  galleryDaos,
  withActions,
  scanTeaser,
  className,
  bodyRef,
}: {
  /** The way to the record's scan where it is not beside the description (ScanTeaser). */
  scanTeaser?: ReactNode;
  data: ApuDetail;
  /** The digital objects not embedded in the viewer, offered as links. */
  galleryDaos: DigitalObjectInfo[];
  /** Whether the record's actions go under its name - unless its pane's header row has them. */
  withActions: boolean;
  className: string;
  /** Receives the description's element, the container its width rules follow. */
  bodyRef?: (element: HTMLDivElement | null) => void;
}) {
  const styles = useStyles();
  const { t } = useTranslation();
  const references = data.parts.flatMap((part) => part.items).filter(isRef);
  const archdescRoot = references.find((item) => item.code === ARCHDESC_ROOT_REF);
  const holding = [
    ...references.filter((item) => item.code === FUND_REF),
    ...references.filter((item) => item.code === FUND_INSTITUTION_REF),
  ];

  return (
    <div ref={bodyRef} className={className}>
      <header className={styles.header}>
        {holding.length > 0 && <FundHeader references={holding} />}
        <Title2 as="h1">{data.name}</Title2>
        {data.description && <Text size={400}>{data.description}</Text>}
        {scanTeaser}
        {withActions && <RecordActions data={data} />}
        {archdescRoot && (
          <Link to={`/apu/${archdescRoot.ref.uuid}`} className={styles.link}>
            {archdescRoot.label}
          </Link>
        )}
      </header>
      {data.parts.map((part, index) => (
        <Part key={`${part.code}-${index}`} part={part} />
      ))}
      {data.attachments.length > 0 && (
        <section className={styles.part} aria-label={t("apu.attachments")}>
          <Subtitle2 as="h2">{t("apu.attachments")}</Subtitle2>
          <ul className={styles.fileList}>
            {data.attachments.map((attachment, index) => (
              <li key={index}>
                {/* the server built the URL (or withheld it); ?download=true asks for attachment disposition */}
                {attachment.file?.url !== undefined ? (
                  <a
                    href={`${attachment.file.url}?download=true`}
                    download={attachment.name}
                    className={styles.link}
                  >
                    {attachment.name}
                  </a>
                ) : (
                  <Text>{attachment.name}</Text>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}
      {galleryDaos.length > 0 && (
        <section className={styles.part} aria-label={t("apu.digitalObjects")}>
          <Subtitle2 as="h2">{t("apu.digitalObjects")}</Subtitle2>
          <DaoGallery apuUuid={data.uuid} objects={galleryDaos} />
        </section>
      )}
    </div>
  );
}
