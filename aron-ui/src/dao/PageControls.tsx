import { Button, Input, Text, Tooltip, makeStyles, mergeClasses, tokens } from "@fluentui/react-components";
import {
  ArrowNext20Regular,
  ArrowPrevious20Regular,
  ChevronDoubleLeft20Regular,
  ChevronDoubleRight20Regular,
  ChevronLeft20Regular,
  ChevronRight20Regular,
} from "@fluentui/react-icons";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import type { Command } from "./ViewerToolbar";

/** How far the double chevrons jump, the old portal's step. */
export const PAGE_JUMP = 10;

const useStyles = makeStyles({
  // an icon needs a square button, not Fluent's 64px text-button minimum
  iconButton: {
    minWidth: "28px",
    maxWidth: "28px",
    paddingLeft: 0,
    paddingRight: 0,
  },
  pageGroup: {
    display: "inline-flex",
    alignItems: "center",
    columnGap: "2px",
  },
  pageInput: {
    width: "56px",
  },
  // in the page list's narrow column: room for four digits, no spinner
  compactPageInput: {
    width: "44px",
  },
  compactPageField: {
    textAlign: "center",
    appearance: "textfield",
    "::-webkit-inner-spin-button": { appearance: "none", margin: 0 },
    "::-webkit-outer-spin-button": { appearance: "none", margin: 0 },
  },
  pageTotal: {
    whiteSpace: "nowrap",
    paddingRight: tokens.spacingHorizontalXS,
    paddingLeft: tokens.spacingHorizontalXXS,
  },
  pager: {
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
    rowGap: "2px",
  },
  pagerRow: {
    display: "flex",
    alignItems: "center",
    columnGap: "2px",
  },
});

/** The page-turning commands, shared by the toolbar, its help and the page list's controls. */
export function usePageCommands(
  pageCount: number,
  currentIndex: number,
  onGoTo: (index: number) => void,
): Command[] {
  const { t } = useTranslation();
  const atStart = currentIndex === 0;
  const atEnd = currentIndex >= pageCount - 1;
  const clampedJump = (step: number) => onGoTo(Math.min(Math.max(currentIndex + step, 0), pageCount - 1));
  return [
    { id: "first", group: "nav", priority: 60, label: t("dao.firstPage"),
      icon: <ArrowPrevious20Regular />, disabled: atStart, action: () => onGoTo(0) },
    { id: "back10", group: "nav", priority: 45, label: t("dao.back10"),
      icon: <ChevronDoubleLeft20Regular />, disabled: atStart, action: () => clampedJump(-PAGE_JUMP) },
    { id: "prev", group: "nav", priority: 90, label: t("dao.prevPage"),
      icon: <ChevronLeft20Regular />, disabled: atStart, action: () => onGoTo(currentIndex - 1) },
    { id: "next", group: "nav", priority: 90, label: t("dao.nextPage"),
      icon: <ChevronRight20Regular />, disabled: atEnd, action: () => onGoTo(currentIndex + 1) },
    { id: "forward10", group: "nav", priority: 45, label: t("dao.forward10"),
      icon: <ChevronDoubleRight20Regular />, disabled: atEnd, action: () => clampedJump(PAGE_JUMP) },
    { id: "last", group: "nav", priority: 60, label: t("dao.lastPage"),
      icon: <ArrowNext20Regular />, disabled: atEnd, action: () => onGoTo(pageCount - 1) },
  ];
}

interface PageInputProps {
  pageCount: number;
  currentIndex: number;
  onGoTo: (index: number) => void;
  /** Narrow, for the page list's column. */
  compact?: boolean;
}

/** The current page as a number to type over, and the page count beside it. */
export function PageInput({ pageCount, currentIndex, onGoTo, compact = false }: PageInputProps) {
  const styles = useStyles();
  const { t } = useTranslation();
  // the draft exists only while the reader is typing; otherwise the input
  // simply shows the current page, so turns from anywhere refresh it
  const [pageDraft, setPageDraft] = useState<string | null>(null);
  const pageValue = pageDraft ?? String(currentIndex + 1);

  const commitDraft = () => {
    setPageDraft(null);
    const page = Number(pageDraft);
    if (Number.isInteger(page) && page >= 1 && page <= pageCount) {
      onGoTo(page - 1);
    }
  };

  return (
    <span className={styles.pageGroup}>
      <Input
        aria-label={t("dao.goToPage")}
        className={compact ? styles.compactPageInput : styles.pageInput}
        input={{ className: mergeClasses(compact && styles.compactPageField) }}
        size="small"
        type="number"
        min={1}
        max={pageCount}
        value={pageValue}
        onChange={(_, data) => setPageDraft(data.value)}
        onBlur={commitDraft}
        onKeyDown={(event) => {
          if (event.key === "Enter") {
            commitDraft();
          }
        }}
      />
      <Text size={200} className={styles.pageTotal}>
        {t("dao.pageOf", { total: pageCount })}
      </Text>
    </span>
  );
}

function PageButton({ command }: { command: Command }) {
  const styles = useStyles();
  return (
    <Tooltip content={command.label} relationship="label" positioning="below">
      <Button
        appearance="subtle"
        size="small"
        className={styles.iconButton}
        icon={command.icon}
        disabled={command.disabled}
        onClick={command.action}
      />
    </Tooltip>
  );
}

interface PageControlsProps {
  pageCount: number;
  currentIndex: number;
  onGoTo: (index: number) => void;
}

/**
 * Page turning at the head of the page list, in two lines to fit its column:
 * the steps and the number on the first, the jumps to the ends below.
 */
export default function PageControls({ pageCount, currentIndex, onGoTo }: PageControlsProps) {
  const styles = useStyles();
  const { t } = useTranslation();
  const commands = usePageCommands(pageCount, currentIndex, onGoTo);
  const command = (id: string) => {
    const found = commands.find((candidate) => candidate.id === id);
    return found && <PageButton command={found} />;
  };
  return (
    <div role="group" aria-label={t("dao.pageControls")} className={styles.pager}>
      <div className={styles.pagerRow}>
        {command("prev")}
        <PageInput pageCount={pageCount} currentIndex={currentIndex} onGoTo={onGoTo} compact />
        {command("next")}
      </div>
      <div className={styles.pagerRow}>
        {command("first")}
        {command("back10")}
        {command("forward10")}
        {command("last")}
      </div>
    </div>
  );
}
