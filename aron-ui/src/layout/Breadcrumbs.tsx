import {
  Button,
  Menu,
  MenuItem,
  MenuList,
  MenuPopover,
  MenuTrigger,
  makeStyles,
  mergeClasses,
  tokens,
} from "@fluentui/react-components";
import { MoreHorizontal20Regular } from "@fluentui/react-icons";
import { type RefObject, useLayoutEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { useTranslation } from "react-i18next";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { useApuDetail } from "../apu/useApuDetail";
import { SECTION_OF_APU_TYPE, SECTIONS } from "../sections";

/**
 * Narrowest an ancestor may be clipped to (px) before it folds into the menu
 * instead - about a dozen characters, enough to recognise a level by. A label
 * shorter than this is never clipped at all.
 */
const CRUMB_MIN_WIDTH = 96;

/** Marks a crumb's label, the element whose clipping the fit measures. */
const LABEL_ATTRIBUTE = "data-crumb-label";

const useStyles = makeStyles({
  bar: {
    padding: `${tokens.spacingVerticalM} ${tokens.spacingHorizontalXXL}`,
    backgroundColor: tokens.colorNeutralBackground1,
    borderBottom: `1px solid ${tokens.colorNeutralStroke2}`,
    fontSize: tokens.fontSizeBase300,
    "@media (max-width: 860px)": {
      padding: `${tokens.spacingVerticalS} ${tokens.spacingHorizontalM}`,
    },
  },
  // one line always: an archival description is deep and its names are long,
  // so the trail clips its crumbs instead of wrapping into a second row. Grid
  // columns that grow up to their crumb's full width share the free space
  // evenly, so short labels show whole and only the long ones are clipped.
  trail: {
    listStyleType: "none",
    margin: 0,
    padding: 0,
    display: "grid",
    gridAutoFlow: "column",
    gridAutoColumns: "minmax(auto, max-content)",
    justifyContent: "start",
    alignItems: "center",
    columnGap: tokens.spacingHorizontalS,
    overflow: "hidden",
  },
  crumb: {
    display: "flex",
    alignItems: "center",
    gap: tokens.spacingHorizontalS,
    color: tokens.colorNeutralForeground2,
  },
  // without it a crumb keeps its full width: home, the menu, and the current
  // page while any ancestor is still shown beside it
  clippable: {
    minWidth: 0,
  },
  label: {
    display: "inline-block",
    minWidth: 0,
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
  },
  // as tall as a line of the trail, or the strip - and the page under it - would
  // move down when the levels fold into the menu (a small icon button is 24px)
  more: {
    height: tokens.lineHeightBase300,
    paddingTop: 0,
    paddingBottom: 0,
  },
  link: {
    color: tokens.colorBrandForegroundLink,
    textDecorationLine: "none",
    ":hover": {
      textDecorationLine: "underline",
    },
  },
});

/** One step of the trail; without a route it is where the reader stands. */
interface Crumb {
  label: string;
  to?: string;
}

/**
 * Whether the trail does not fit its strip: wider than the strip, or a crumb
 * clipped past recognition. One pixel of slack on both, because the browser
 * rounds the widths and a label that fits can measure a pixel short.
 */
function isCrowded(trail: HTMLElement): boolean {
  if (trail.scrollWidth > trail.clientWidth + 1) {
    return true;
  }
  return Array.from(trail.querySelectorAll<HTMLElement>(`[${LABEL_ATTRIBUTE}]`)).some(
    (label) => label.clientWidth + 1 < Math.min(label.scrollWidth, CRUMB_MIN_WIDTH),
  );
}

/**
 * How many ancestors of the current page fit inline beside it, nearest first.
 * Every new trail and every new strip width starts from all of them; each
 * layout pass that finds the trail crowded folds the furthest one into the
 * menu. It all happens before the browser paints, so the reader only ever sees
 * the trail that fits.
 */
function useInlineAncestors(
  trailRef: RefObject<HTMLOListElement | null>,
  trailKey: string,
  ancestorCount: number,
  shown: boolean,
): number {
  const [fit, setFit] = useState({ trailKey, width: 0, inline: Number.POSITIVE_INFINITY });
  const inline = Math.min(
    fit.trailKey === trailKey ? fit.inline : Number.POSITIVE_INFINITY,
    ancestorCount,
  );
  const { width } = fit;

  useLayoutEffect(() => {
    const trail = trailRef.current;
    if (trail !== null && inline > 0 && isCrowded(trail)) {
      setFit({ trailKey, width, inline: inline - 1 });
    }
  }, [trailRef, trailKey, width, inline]);

  useLayoutEffect(() => {
    const trail = trailRef.current;
    if (trail === null) {
      return undefined;
    }
    const observer = new ResizeObserver(() => {
      const measured = trail.clientWidth;
      // synchronously, so the fit is done before this frame is painted
      flushSync(() =>
        setFit((previous) =>
          previous.width === measured
            ? previous
            : { ...previous, width: measured, inline: Number.POSITIVE_INFINITY },
        ),
      );
    });
    observer.observe(trail);
    return () => observer.disconnect();
  }, [trailRef, shown]);

  return inline;
}

/**
 * The portal's single breadcrumb strip, under the header. On a section page it
 * is "home / section"; on a record it continues into the record's own place in
 * the archival description - because a reader has one location, not two, and
 * the old portal showed it as one trail. Hidden on the home page.
 *
 * The trail stays on ONE line and uses the strip's whole width. The current
 * page comes first: it is shown whole, and only what is left goes to its
 * ancestors - long ones clipped (full text in the title), and those that no
 * longer fit even clipped to {@link CRUMB_MIN_WIDTH} fold, furthest first,
 * into a "⋯" menu of links, so hidden levels stay one click away instead of
 * disappearing. Only a current page too long for the strip on its own is
 * clipped itself.
 *
 * The record comes from the same query as the page below it (useApuDetail), so
 * the strip costs no extra request and can never disagree with the page.
 */
export default function Breadcrumbs() {
  const styles = useStyles();
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const trailRef = useRef<HTMLOListElement>(null);
  // a record, or a digital object opened in its viewer under the record's route
  const recordMatch = /^\/apu\/([^/]+)(?:\/dao\/([^/]+))?$/.exec(pathname);
  const recordUuid = recordMatch?.[1];
  const daoUuid = recordMatch?.[2];
  // the trail stays as it was until the next record arrives, like the page below it
  const { data: record } = useApuDetail(recordUuid, { keepPrevious: true });
  const isHome = pathname === "/";

  const crumbs: Crumb[] = [];
  if (record !== undefined) {
    const sectionCode = SECTION_OF_APU_TYPE[record.apuType];
    const section = sectionCode === undefined ? undefined : SECTIONS[sectionCode];
    if (section?.route !== undefined) {
      crumbs.push({ label: t(section.labelKey), to: section.route });
    }
    // the path includes the record itself as its last element
    for (const ancestor of record.treePath.slice(0, -1)) {
      crumbs.push({ label: ancestor.name, to: `/apu/${ancestor.uuid}` });
    }
    if (daoUuid !== undefined) {
      // in the viewer the record becomes a link and the digital object the terminal crumb
      crumbs.push({ label: record.name, to: `/apu/${record.uuid}` });
      const dao = record.digitalObjects.find((candidate) => candidate.uuid === daoUuid);
      crumbs.push({ label: dao?.name ?? t("apu.digitalObjects") });
    } else {
      crumbs.push({ label: record.name });
    }
  } else if (recordUuid === undefined) {
    // a section or search page: the route names itself
    const firstSegment = "/" + pathname.split("/")[1];
    const section = Object.values(SECTIONS).find((candidate) => candidate.route === firstSegment);
    crumbs.push({
      label: t(section?.labelKey ?? (firstSegment === "/apu" ? "nav.search" : "notFound.heading")),
    });
  }

  const ancestors = crumbs.slice(0, -1);
  const trailKey = crumbs.map((crumb) => `${crumb.to ?? ""} ${crumb.label}`).join("\n");
  const inlineAncestors = useInlineAncestors(trailRef, trailKey, ancestors.length, !isHome);

  if (isHome) {
    return null;
  }

  const collapsed = ancestors.slice(0, ancestors.length - inlineAncestors);
  const inline = crumbs.slice(collapsed.length);
  const currentAlone = inlineAncestors === 0;

  return (
    <nav aria-label={t("nav.breadcrumbs")} className={styles.bar}>
      <ol ref={trailRef} className={styles.trail}>
        <li className={styles.crumb}>
          <Link to="/" className={styles.link}>
            {t("nav.home")}
          </Link>
        </li>
        {collapsed.length > 0 && (
          <li className={styles.crumb}>
            <span aria-hidden="true">/</span>
            <Menu>
              <MenuTrigger disableButtonEnhancement>
                {/* icon-only: a button with text keeps Fluent's minimum width */}
                <Button
                  appearance="subtle"
                  size="small"
                  className={styles.more}
                  icon={<MoreHorizontal20Regular />}
                  aria-label={t("nav.breadcrumbsMore")}
                />
              </MenuTrigger>
              <MenuPopover>
                <MenuList>
                  {collapsed.map((crumb, index) => (
                    <MenuItem
                      key={`${crumb.to ?? ""}-${index}`}
                      onClick={() => crumb.to !== undefined && navigate(crumb.to)}
                    >
                      {crumb.label}
                    </MenuItem>
                  ))}
                </MenuList>
              </MenuPopover>
            </Menu>
          </li>
        )}
        {inline.map((crumb, index) => {
          const isCurrent = index === inline.length - 1;
          const isClippable = !isCurrent || currentAlone;
          const labelProps = { title: crumb.label, [LABEL_ATTRIBUTE]: "" };
          return (
            <li
              key={`${crumb.to ?? ""}-${index}`}
              className={mergeClasses(styles.crumb, isClippable && styles.clippable)}
            >
              <span aria-hidden="true">/</span>
              {crumb.to === undefined ? (
                <span aria-current="page" className={styles.label} {...labelProps}>
                  {crumb.label}
                </span>
              ) : (
                <Link
                  to={crumb.to}
                  className={mergeClasses(styles.link, styles.label)}
                  {...labelProps}
                >
                  {crumb.label}
                </Link>
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
