import {
  Button,
  Popover,
  PopoverSurface,
  PopoverTrigger,
  Text,
  Tooltip,
  makeStyles,
  tokens,
} from "@fluentui/react-components";
import { Options20Regular, QuestionCircle20Regular } from "@fluentui/react-icons";
import { useId } from "react";
import { useTranslation } from "react-i18next";
import type { Command } from "./ViewerToolbar";

const useStyles = makeStyles({
  // an icon needs a square button, not Fluent's 64px text-button minimum
  iconButton: {
    minWidth: "28px",
    maxWidth: "28px",
    paddingLeft: 0,
    paddingRight: 0,
  },
  help: {
    display: "flex",
    flexDirection: "column",
    gap: tokens.spacingVerticalS,
    maxWidth: "320px",
    // a phone held sideways: the list scrolls rather than the popover growing past the screen
    maxHeight: "70vh",
    overflowY: "auto",
  },
  helpList: {
    listStyleType: "none",
    margin: 0,
    padding: 0,
    display: "flex",
    flexDirection: "column",
    gap: tokens.spacingVerticalXXS,
  },
  helpItem: {
    display: "flex",
    alignItems: "center",
    gap: tokens.spacingHorizontalS,
  },
  helpIcon: {
    display: "inline-flex",
    flexShrink: 0,
    color: tokens.colorNeutralForeground2,
  },
});

/**
 * What every control does, in one place: the buttons' names are tooltips, but
 * a tooltip needs a hover or a keyboard focus, and a finger has neither - a tap
 * runs the command. So the list is a control of its own, pinned like the
 * settings so it never disappears into the "⋯" menu where it is needed most.
 */
export default function ControlsHelp({ commands }: { commands: Command[] }) {
  const styles = useStyles();
  const { t } = useTranslation();
  const headingId = useId();
  return (
    // a dialog, not a hint: focus moves into it and Escape brings it back
    <Popover trapFocus>
      <PopoverTrigger disableButtonEnhancement>
        <Tooltip content={t("dao.controlsHelp")} relationship="label" positioning="below">
          <Button
            appearance="subtle"
            size="small"
            className={styles.iconButton}
            icon={<QuestionCircle20Regular />}
          />
        </Tooltip>
      </PopoverTrigger>
      <PopoverSurface aria-labelledby={headingId}>
        <div className={styles.help}>
          <Text id={headingId} weight="semibold">
            {t("dao.controlsHelp")}
          </Text>
          <ul className={styles.helpList}>
            {commands.map((command) => (
              <li key={command.id} className={styles.helpItem}>
                <span aria-hidden="true" className={styles.helpIcon}>
                  {command.icon}
                </span>
                <Text size={200}>{command.label}</Text>
              </li>
            ))}
            <li className={styles.helpItem}>
              <span aria-hidden="true" className={styles.helpIcon}>
                <Options20Regular />
              </span>
              <Text size={200}>{t("dao.imageSettings")}</Text>
            </li>
          </ul>
          <Text size={200}>{t("dao.keyboardHint")}</Text>
        </div>
      </PopoverSurface>
    </Popover>
  );
}
