import { type BrandVariants, createLightTheme, type Theme } from "@fluentui/react-components";
import { PRIMARY_MAIN } from "./layout/palette";

/**
 * Fluent's brand colour is the deployment's primary colour, so links, primary
 * buttons, focus and selection match the header instead of Fluent's own blue.
 *
 * The deployment's colour exists only as a custom property the server writes
 * into the page (see palette.ts), so the sixteen shades Fluent wants are drawn
 * from it in CSS: darker ones mixed towards black, lighter ones towards white,
 * the colour itself at 80 - the shade Fluent fills primary buttons with. Fluent
 * hands the shades on as custom properties without computing with them, so the
 * first paint is already the deployment's.
 */
const shade = (towards: "black" | "white", percent: number) =>
  `color-mix(in oklab, ${PRIMARY_MAIN}, ${towards} ${percent}%)`;

const brand: BrandVariants = {
  10: shade("black", 85),
  20: shade("black", 75),
  30: shade("black", 63),
  40: shade("black", 52),
  50: shade("black", 40),
  60: shade("black", 27),
  70: shade("black", 14),
  80: PRIMARY_MAIN,
  90: shade("white", 12),
  100: shade("white", 24),
  110: shade("white", 36),
  120: shade("white", 48),
  130: shade("white", 60),
  140: shade("white", 72),
  150: shade("white", 84),
  160: shade("white", 92),
};

export const aronTheme: Theme = createLightTheme(brand);
