import {
  Button,
  type ButtonProps,
  makeStyles,
  mergeClasses,
  Tooltip,
  tokens,
} from "@fluentui/react-components";
import { Search20Regular, TextQuote20Regular } from "@fluentui/react-icons";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useHref, useLinkClickHandler } from "react-router-dom";
import { type ApuDetail } from "../../api/generated";
import { useUiConfig } from "../../api/useUiConfig";
import OrderButton from "../../orders/OrderButton";
import { relatedSearchUrl } from "../../search/filters";
import CitationDialog from "../CitationDialog";
import { citationIsOffered } from "../citations";

const useStyles = makeStyles({
  actions: {
    display: "flex",
    flexWrap: "wrap",
    gap: tokens.spacingHorizontalS,
    paddingTop: tokens.spacingVerticalXS,
  },
});

/** A record action: labelled, or only its icon with the label in a tooltip. */
function ActionButton({ label, labelled, ...props }: ButtonProps & { label: string; labelled: boolean }) {
  if (labelled) {
    return <Button {...props}>{label}</Button>;
  }
  // the button keeps its own accessible name, the tooltip is for the eye
  return (
    <Tooltip content={label} relationship="inaccessible" positioning="below">
      <Button {...props} />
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
  labelled = true,
}: {
  data: ApuDetail;
  className?: string;
  /** Whether the actions show their labels; the order's always does - the record's call to action. */
  labelled?: boolean;
}) {
  const styles = useStyles();
  const { t } = useTranslation();
  const [citationOpen, setCitationOpen] = useState(false);
  // which record types this deployment can cite (cached with the rest of the config)
  const { data: uiConfig } = useUiConfig();
  const related = relatedSearchUrl(data.uuid);
  const relatedHref = useHref(related);
  const openRelated = useLinkClickHandler<HTMLAnchorElement>(related);
  return (
    <div className={mergeClasses(styles.actions, className)}>
      {/* a navigation, so a real link that opens in a new tab too - drawn as a
          button like its neighbours; in this tab the router moves, no reload */}
      <ActionButton
        as="a"
        href={relatedHref}
        onClick={openRelated}
        icon={<Search20Regular />}
        aria-label={t("apu.findRelatedFor", { name: data.name })}
        label={t("apu.findRelated")}
        labelled={labelled}
      />
      {/* offered only where the deployment has a citation form for this
          record type, so the reader is never offered one that cannot be
          produced; it opens a dialog, so a button rather than a link */}
      {citationIsOffered(uiConfig?.citations, data.apuType) && (
        <ActionButton
          icon={<TextQuote20Regular />}
          aria-label={t("citation.createFor", { name: data.name })}
          onClick={() => setCitationOpen(true)}
          label={t("citation.create")}
          labelled={labelled}
        />
      )}
      {/* the server says which records can be ordered (the rule may rest on
          items that are not displayed); the deployment flag also hides the
          action while the configuration is still on its way */}
      {uiConfig?.orders === true && data.orderable === true && (
        <OrderButton uuid={data.uuid} name={data.name} />
      )}
      {citationOpen && <CitationDialog uuid={data.uuid} onClose={() => setCitationOpen(false)} />}
    </div>
  );
}
