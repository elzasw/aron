import {
  Button,
  Label,
  Popover,
  PopoverSurface,
  PopoverTrigger,
  Slider,
  ToggleButton,
  Tooltip,
  makeStyles,
  tokens,
} from "@fluentui/react-components";
import { Options20Regular } from "@fluentui/react-icons";
import { useId } from "react";
import { useTranslation } from "react-i18next";

export interface ImageAdjustments {
  /** Percent, 100 = neutral. */
  brightness: number;
  contrast: number;
}

export const NEUTRAL_ADJUSTMENTS: ImageAdjustments = { brightness: 100, contrast: 100 };

const useStyles = makeStyles({
  // an icon needs a square button, not Fluent's 64px text-button minimum
  iconButton: {
    minWidth: "28px",
    maxWidth: "28px",
    paddingLeft: 0,
    paddingRight: 0,
  },
  settings: {
    display: "flex",
    flexDirection: "column",
    gap: tokens.spacingVerticalXS,
    minWidth: "220px",
  },
  settingRow: {
    display: "flex",
    flexDirection: "column",
  },
});

/** The sliders panel: brightness and contrast as CSS filters, reset back to neutral. */
export default function ImageSettings({
  adjustments,
  onAdjust,
}: {
  adjustments: ImageAdjustments;
  onAdjust: (adjustments: ImageAdjustments) => void;
}) {
  const styles = useStyles();
  const { t } = useTranslation();
  const brightnessId = useId();
  const contrastId = useId();
  return (
    <Popover>
      <PopoverTrigger disableButtonEnhancement>
        <Tooltip content={t("dao.imageSettings")} relationship="label" positioning="below">
          <ToggleButton
            appearance="subtle"
            size="small"
            className={styles.iconButton}
            icon={<Options20Regular />}
            checked={
              adjustments.brightness !== NEUTRAL_ADJUSTMENTS.brightness ||
              adjustments.contrast !== NEUTRAL_ADJUSTMENTS.contrast
            }
          />
        </Tooltip>
      </PopoverTrigger>
      <PopoverSurface aria-label={t("dao.imageSettings")}>
        <div className={styles.settings}>
          <div className={styles.settingRow}>
            <Label htmlFor={brightnessId}>{t("dao.brightness")}</Label>
            <Slider
              id={brightnessId}
              min={25}
              max={200}
              value={adjustments.brightness}
              onChange={(_, data) => onAdjust({ ...adjustments, brightness: data.value })}
            />
          </div>
          <div className={styles.settingRow}>
            <Label htmlFor={contrastId}>{t("dao.contrast")}</Label>
            <Slider
              id={contrastId}
              min={25}
              max={200}
              value={adjustments.contrast}
              onChange={(_, data) => onAdjust({ ...adjustments, contrast: data.value })}
            />
          </div>
          <Button size="small" onClick={() => onAdjust(NEUTRAL_ADJUSTMENTS)}>
            {t("dao.resetImage")}
          </Button>
        </div>
      </PopoverSurface>
    </Popover>
  );
}
