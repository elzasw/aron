import { makeStyles, tokens } from "@fluentui/react-components";

/** The phone's bar at the window's bottom (AppBar); its items keep a touch target over 44 px. */
export const APP_BAR_HEIGHT = 48;
/**
 * Every item of the bar, the page's and the frame's alike, so that the bar
 * looks the same on every page. Five of them fit a 360 px wide phone.
 */
export const APP_BAR_ITEM_WIDTH = 72;

/** The items' names, small enough for the longest ("Description") to fit an item. */
export const APP_BAR_LABEL_TYPE = {
  fontSize: tokens.fontSizeBase200,
  lineHeight: tokens.lineHeightBase200,
};

/** The page's own bar of actions above the phone's bar (AppBarActions). */
export const APP_ACTIONS_HEIGHT = 48;

/** The look every item of the phone's bar shares, whoever puts it there. */
export const useAppBarItemStyles = makeStyles({
  // its fixed place in the bar, given up only where a phone is too narrow for
  // all the items
  item: {
    display: "flex",
    flexGrow: 0,
    flexShrink: 1,
    flexBasis: `${APP_BAR_ITEM_WIDTH}px`,
    // the width too, which a group of items is sized by
    width: `${APP_BAR_ITEM_WIDTH}px`,
    minWidth: 0,
  },
  // looks like a tab: an icon over a short name
  button: {
    flexGrow: 1,
    minWidth: 0,
    height: "100%",
    flexDirection: "column",
    rowGap: "2px",
    padding: 0,
    borderRadius: 0,
    fontWeight: tokens.fontWeightRegular,
    ...APP_BAR_LABEL_TYPE,
  },
  icon: {
    margin: 0,
  },
});
