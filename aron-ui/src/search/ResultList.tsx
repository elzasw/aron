import { makeStyles, Text, tokens, useId } from "@fluentui/react-components";
import type { MouseEvent } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import { ApuSearchItem } from "../api/generated";
import StructuredResultCard from "./StructuredResultCard";
import { useResultLayout } from "./useResultLayout";

const useStyles = makeStyles({
  // the results are a section of the page and each card a subsection of it; the
  // heading that says so is read, not seen - the count is already on screen in
  // the status line above, and a second visible one would only repeat it
  srOnly: {
    position: "absolute",
    width: "1px",
    height: "1px",
    margin: "-1px",
    padding: 0,
    overflow: "hidden",
    clip: "rect(0 0 0 0)",
    whiteSpace: "nowrap",
    border: 0,
  },
  list: {
    display: "flex",
    flexDirection: "column",
    gap: tokens.spacingVerticalM,
    listStyleType: "none",
    margin: "0",
    padding: "0",
  },
  // one row: the icon strip and, beside it, everything else. It must not wrap -
  // a strip pushed onto a line of its own is only as tall as that line instead
  // of the whole card. What stacks on a narrow screen stacks inside the content.
  card: {
    display: "flex",
    backgroundColor: tokens.colorNeutralBackground1,
    border: `1px solid ${tokens.colorNeutralStroke2}`,
    borderRadius: tokens.borderRadiusXLarge,
    boxShadow: tokens.shadow2,
    overflow: "hidden",
    // the whole of it opens the record
    cursor: "pointer",
    ":hover": {
      boxShadow: tokens.shadow8,
    },
  },
  body: {
    display: "flex",
    flexDirection: "column",
    gap: tokens.spacingVerticalXS,
    padding: `${tokens.spacingVerticalM} ${tokens.spacingHorizontalL}`,
    flexGrow: 1,
    minWidth: "0",
  },
  heading: {
    margin: "0",
    fontSize: tokens.fontSizeBase400,
    fontWeight: tokens.fontWeightSemibold,
  },
  name: {
    color: tokens.colorBrandForegroundLink,
    textDecorationLine: "none",
    ":hover": {
      textDecorationLine: "underline",
    },
  },
  empty: {
    padding: tokens.spacingVerticalXXL,
  },
});

/**
 * The result page as a list of record cards.
 *
 * A record whose source system delivered a structured presentation gets it; a
 * record without one keeps the name-and-description card. That decision is per
 * record and needs no deployment flag - the data already answers it, and a
 * partially reimported corpus stays readable.
 */
export default function ResultList({ items }: { items: ApuSearchItem[] }) {
  const styles = useStyles();
  const { t } = useTranslation();
  const layout = useResultLayout();
  const headingId = useId("search-results-");
  // A click anywhere in the card is passed on to the heading's link, with its
  // button and its modifier keys: what opens the record is the link itself, so
  // another tab opens as the browser opens one from a link - in the
  // background - and a plain click goes through the router.
  const passToHeadingLink = (event: MouseEvent<HTMLLIElement>) => {
    // a link in the card goes its own way (the passed-on click arrives here
    // as one, too), and so does a reader marking its text
    const isOnOwnControl = (event.target as HTMLElement).closest("a, button") !== null;
    const isSelectingText = (window.getSelection()?.toString() ?? "") !== "";
    const isMainOrMiddleButton = event.button === 0 || event.button === 1;
    if (isOnOwnControl || isSelectingText || !isMainOrMiddleButton) {
      return;
    }
    // a browser does not follow a link for a middle click it was only passed;
    // the click with Ctrl (Cmd on a Mac) asks the same of it, and that it does
    const isMiddleButton = event.button === 1;
    const headingLink = event.currentTarget.querySelector("h3 a");
    headingLink?.dispatchEvent(
      new window.MouseEvent("click", {
        bubbles: true,
        cancelable: true,
        view: window,
        ctrlKey: event.ctrlKey || isMiddleButton,
        metaKey: event.metaKey || isMiddleButton,
        shiftKey: event.shiftKey,
        altKey: event.altKey,
      }),
    );
  };
  // the middle button would begin the browser's own scrolling under the pointer
  const keepMiddleButton = (event: MouseEvent<HTMLLIElement>) => {
    const isOnOwnControl = (event.target as HTMLElement).closest("a, button") !== null;
    if (event.button === 1 && !isOnOwnControl) {
      event.preventDefault();
    }
  };

  if (items.length === 0) {
    return (
      <Text className={styles.empty} as="p">
        {t("search.noResults")}
      </Text>
    );
  }
  return (
    <>
      <h2 id={headingId} className={styles.srOnly}>
        {t("search.resultsHeading")}
      </h2>
      <ul className={styles.list} aria-labelledby={headingId}>
        {items.map((item) => (
          // the whole card opens the record for whoever points at it; the
          // heading's link is the same way in for the keyboard and for
          // assistive technology, so the card is no control of its own
          // eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-noninteractive-element-interactions
          <li
            key={item.uuid}
            className={styles.card}
            onClick={passToHeadingLink}
            onAuxClick={passToHeadingLink}
            onMouseDown={keepMiddleButton}
          >
            {item.structured ? (
              <StructuredResultCard
                uuid={item.uuid}
                name={item.name}
                structured={item.structured}
                layout={layout}
              />
            ) : (
              <div className={styles.body}>
                <h3 className={styles.heading}>
                  <Link to={`/apu/${item.uuid}`} className={styles.name}>
                    {item.name}
                  </Link>
                </h3>
                {item.description && <Text size={300}>{item.description}</Text>}
              </div>
            )}
          </li>
        ))}
      </ul>
    </>
  );
}
