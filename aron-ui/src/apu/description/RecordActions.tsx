import {
  Button,
  type ButtonProps,
  makeStyles,
  Menu,
  MenuItem,
  MenuItemLink,
  MenuList,
  MenuPopover,
  MenuTrigger,
  mergeClasses,
  Tooltip,
  tokens,
  useRestoreFocusTarget,
} from "@fluentui/react-components";
import {
  MoreHorizontal20Regular,
  Search20Regular,
  TextBulletListTree20Regular,
  TextQuote20Regular,
} from "@fluentui/react-icons";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useHref, useLinkClickHandler } from "react-router-dom";
import { type ApuDetail } from "../../api/generated";
import { useUiConfig } from "../../api/useUiConfig";
import OrderButton from "../../orders/OrderButton";
import { relatedSearchUrl } from "../../search/filters";
import CitationDialog from "../CitationDialog";
import { citationIsOffered } from "../citations";
import RecordNeighbours from "../RecordNeighbours";
import { isRef } from "./DescriptionItems";
import { ACTIONS_CONTAINER, ARCHDESC_ROOT_REF, WIDE_DESCRIPTION_MIN } from "./descriptionLayout";

/** Marks a button that gives way in a row too narrow for all the labels. */
const SHRINKS_ATTRIBUTE = "data-shrinks";
/**
 * A row above a description too narrow for a label column (WIDE_DESCRIPTION):
 * the lesser actions are their icons there. Only where the row is a size
 * container (ACTIONS_CONTAINER) - under the record's name it is not.
 */
const NARROW_ACTIONS = `@container ${ACTIONS_CONTAINER} (width < ${WIDE_DESCRIPTION_MIN}px)`;

const useStyles = makeStyles({
  // one row: where the labels are too long for it - another language, a
  // record already in the basket - the lesser actions give way and their
  // labels are cut short, the calls to action stay whole
  actions: {
    display: "flex",
    flexWrap: "nowrap",
    // at the row's right end, as in the phone's bar
    justifyContent: "flex-end",
    gap: tokens.spacingHorizontalS,
    paddingTop: tokens.spacingVerticalXS,
    minWidth: 0,
    "& > a, & > button": {
      flexShrink: 0,
    },
    // down to its icon
    [`& > [${SHRINKS_ATTRIBUTE}]`]: {
      flexShrink: 1,
      minWidth: "32px",
      // the icon alone, as the library draws a button without a label
      [NARROW_ACTIONS]: {
        maxWidth: "32px",
        padding: "5px",
        "& .fui-Button__icon": {
          marginRight: 0,
        },
      },
    },
    // a refused order's message takes a row of its own under the buttons
    "&:has([role=alert])": {
      flexWrap: "wrap",
    },
  },
  shrinkingLabel: {
    minWidth: 0,
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    [NARROW_ACTIONS]: {
      display: "none",
    },
  },
  // the phone's bar of actions: one row, as the header row of a narrow
  // description pane, in line with the page's text
  bar: {
    flexGrow: 1,
    flexWrap: "nowrap",
    alignItems: "center",
    padding: `0 ${tokens.spacingHorizontalM}`,
    minWidth: 0,
  },
  // the steps to the neighbouring records, apart at the bar's left
  barStart: {
    marginRight: "auto",
  },
});

/**
 * A lesser record action. Its label is cut short, or gone in a narrow row
 * (NARROW_ACTIONS), so the whole of it is in a tooltip as well - for the eye:
 * the button has its own accessible name.
 */
function ActionButton({ label, ...props }: ButtonProps & { label: string }) {
  const styles = useStyles();
  return (
    <Tooltip content={label} relationship="inaccessible" positioning="below">
      <Button {...props} {...{ [SHRINKS_ATTRIBUTE]: "" }}>
        <span className={styles.shrinkingLabel}>{label}</span>
      </Button>
    </Tooltip>
  );
}

/**
 * What the reader can do with the record: find related records, cite it, order
 * it. Each is named with the record, so it reads right wherever it stands.
 */
export default function RecordActions({
  data,
  className,
  inBar = false,
}: {
  data: ApuDetail;
  className?: string;
  /** In the phone's bar of actions (AppBarActions): the order, the others in a menu. */
  inBar?: boolean;
}) {
  const styles = useStyles();
  const { t } = useTranslation();
  const [citationOpen, setCitationOpen] = useState(false);
  // the menu item that opened the citation is gone by the time it closes
  const restoreFocusTarget = useRestoreFocusTarget();
  // which record types this deployment can cite (cached with the rest of the config)
  const { data: uiConfig } = useUiConfig();
  const related = relatedSearchUrl(data.uuid);
  const relatedHref = useHref(related);
  const openRelated = useLinkClickHandler<HTMLAnchorElement>(related);
  // offered only where the deployment has a citation form for this record
  // type, so the reader is never offered one that cannot be produced
  const citationOffered = citationIsOffered(uiConfig?.citations, data.apuType);
  // a fund's way to its records: the root of its description tree. The
  // deployment's name for the reference is long for a button, which has a
  // short one of its own
  const archdescRoot = data.parts
    .flatMap((part) => part.items)
    .filter(isRef)
    .find((item) => item.code === ARCHDESC_ROOT_REF);
  const archdescRootTarget = `/apu/${archdescRoot?.ref.uuid ?? ""}`;
  const archdescRootHref = useHref(archdescRootTarget);
  const openArchdescRoot = useLinkClickHandler<HTMLAnchorElement>(archdescRootTarget);
  return (
    <div className={mergeClasses(styles.actions, inBar && styles.bar, className)}>
      {inBar && (
        <RecordNeighbours uuid={data.uuid} treePath={data.treePath} className={styles.barStart} />
      )}
      {inBar ? (
        // a phone's bar has no room for three labels, and no pointer to show a
        // bare icon's tooltip to: the lesser actions wait in a menu under
        // their whole labels, the order alone stays out
        <Menu>
          <MenuTrigger disableButtonEnhancement>
            <Button
              icon={<MoreHorizontal20Regular />}
              aria-label={t("apu.moreActionsFor", { name: data.name })}
              {...restoreFocusTarget}
            />
          </MenuTrigger>
          <MenuPopover>
            <MenuList>
              <MenuItemLink href={relatedHref} onClick={openRelated} icon={<Search20Regular />}>
                {t("apu.findRelated")}
              </MenuItemLink>
              {citationOffered && (
                <MenuItem icon={<TextQuote20Regular />} onClick={() => setCitationOpen(true)}>
                  {t("citation.create")}
                </MenuItem>
              )}
            </MenuList>
          </MenuPopover>
        </Menu>
      ) : (
        <>
          {/* a navigation, so a real link that opens in a new tab too - drawn
              as a button like its neighbours; in this tab the router moves,
              no reload */}
          <ActionButton
            as="a"
            href={relatedHref}
            onClick={openRelated}
            icon={<Search20Regular />}
            aria-label={t("apu.findRelatedFor", { name: data.name })}
            label={t("apu.findRelated")}
          />
          {/* it opens a dialog, so a button rather than a link */}
          {citationOffered && (
            <ActionButton
              icon={<TextQuote20Regular />}
              aria-label={t("citation.createFor", { name: data.name })}
              onClick={() => setCitationOpen(true)}
              label={t("citation.create")}
            />
          )}
        </>
      )}
      {/* labelled everywhere, as the order is: the fund's call to action */}
      {archdescRoot !== undefined && (
        <Button
          as="a"
          href={archdescRootHref}
          onClick={openArchdescRoot}
          appearance="primary"
          icon={<TextBulletListTree20Regular />}
        >
          {t("apu.fundRecords")}
        </Button>
      )}
      {/* the server says which records can be ordered (the rule may rest on
          items that are not displayed); the deployment flag also hides the
          action while the configuration is still on its way */}
      {uiConfig?.orders === true && data.orderable === true && (
        <OrderButton uuid={data.uuid} name={data.name} inBar={inBar} />
      )}
      {citationOpen && <CitationDialog uuid={data.uuid} onClose={() => setCitationOpen(false)} />}
    </div>
  );
}
