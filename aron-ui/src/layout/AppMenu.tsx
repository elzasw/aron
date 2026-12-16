import {
  Button,
  MenuItemLink,
  MenuList,
  makeStyles,
  mergeClasses,
  tokens,
  useId,
} from "@fluentui/react-components";
import { Dismiss24Regular, Navigation24Regular } from "@fluentui/react-icons";
import { useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { useHref, useLocation, useNavigate } from "react-router-dom";
import { useUiConfig } from "../api/useUiConfig";
import { MenuItem } from "../api/generated";
import { SECTIONS } from "../sections";
import { APP_BAR_HEIGHT, useAppBarItemStyles } from "./appBarItem";
import BarDrawer from "./BarDrawer";
import { PRIMARY_DARK, PRIMARY_MAIN } from "./palette";
import { setLanguage } from "../i18n";
import { useOfferedLanguages } from "./LanguageSwitcher";

const WHITE = "#ffffff";
const FAINT = "rgba(255, 255, 255, 0.35)";

const useStyles = makeStyles({
  // the header's colours, as the bar it opens from: the frame's own
  // navigation, told apart from a page's sidebars. Fluent's tokens are
  // re-pointed for what is inside, so each state of the items and of the
  // language buttons inverts with them.
  drawer: {
    // as tall as its content, standing on the bar by the button that opened
    // it and under the thumb; at most the screen above the bar, and then the
    // list scrolls
    top: "auto",
    height: "auto",
    maxHeight: `calc(100% - ${APP_BAR_HEIGHT}px - 2 * ${tokens.spacingHorizontalS})`,
    backgroundColor: PRIMARY_DARK,
    color: WHITE,
    "--colorNeutralBackground1": PRIMARY_DARK,
    "--colorNeutralBackground1Hover": PRIMARY_MAIN,
    "--colorNeutralBackground1Pressed": PRIMARY_MAIN,
    "--colorNeutralBackground1Selected": PRIMARY_MAIN,
    "--colorNeutralForeground1": WHITE,
    "--colorNeutralForeground1Hover": WHITE,
    "--colorNeutralForeground1Pressed": WHITE,
    "--colorNeutralForeground2": WHITE,
    "--colorNeutralForeground2Hover": WHITE,
    "--colorNeutralForeground2Pressed": WHITE,
    "--colorNeutralForeground3": "rgba(255, 255, 255, 0.8)",
    "--colorNeutralStroke1": FAINT,
    "--colorNeutralStroke1Hover": WHITE,
    "--colorNeutralStroke1Pressed": WHITE,
    "--colorNeutralStroke2": FAINT,
    // the language in effect: light on the dark sidebar
    "--colorBrandBackground": WHITE,
    "--colorBrandBackgroundHover": WHITE,
    "--colorBrandBackgroundPressed": WHITE,
    "--colorNeutralForegroundOnBrand": PRIMARY_DARK,
    // the focus ring must stay visible against the dark ground
    "--colorStrokeFocus2": WHITE,
  },
  // the section's accent colour down the row's edge - the line the header's
  // tabs carry under them, turned for a list. Never behind the name, so any
  // colour a deployment configures leaves the name readable.
  // A row runs from one edge of the sidebar to the other, its colour on the
  // sidebar's own edge.
  section: {
    borderLeft: "4px solid transparent",
    borderRadius: 0,
    maxWidth: "none",
    paddingLeft: tokens.spacingHorizontalM,
  },
  // the section the reader is in, as the header marks its tab
  sectionCurrent: {
    backgroundColor: PRIMARY_MAIN,
    fontWeight: tokens.fontWeightSemibold,
  },
  // the sidebar's list: it scrolls where it is longer than the screen, and
  // its rows are a finger's height
  list: {
    flexGrow: 1,
    minHeight: 0,
    overflowY: "auto",
    padding: `${tokens.spacingVerticalS} 0`,
    "& .fui-MenuItemLink": {
      minHeight: "44px",
      alignItems: "center",
      flexShrink: 0,
      fontSize: tokens.fontSizeBase400,
    },
  },
  // the languages, one row under the list, in line with its items' text
  languages: {
    flexShrink: 0,
    display: "flex",
    alignItems: "center",
    flexWrap: "wrap",
    gap: tokens.spacingHorizontalS,
    padding: `${tokens.spacingVerticalM} ${tokens.spacingHorizontalL}`,
    borderTop: `${tokens.strokeWidthThin} solid ${tokens.colorNeutralStroke2}`,
  },
  // a code is two letters: narrower than Fluent's least button, so a row
  // holds more of them
  languageButton: {
    minWidth: "52px",
  },
  languagesLabel: {
    marginRight: "auto",
    color: tokens.colorNeutralForeground3,
  },
});

/**
 * The phone's menu, opened from the bar's right end in a sidebar over the
 * page (BarDrawer): the sections, where the header's tabs are on a large
 * screen, each with its accent colour down its edge, and the language. The
 * page's main navigation landmark - the header has none on a phone. Nothing
 * where there is nothing to choose.
 */
export default function AppMenu({
  open,
  onOpenChange,
}: {
  open: boolean;
  /** The frame keeps the page out of reach while the sidebar is open (AppLayout). */
  onOpenChange: (open: boolean) => void;
}) {
  const styles = useStyles();
  const barItem = useAppBarItemStyles();
  const { t } = useTranslation();
  const languageLabelId = useId("menu-language-");
  const buttonRef = useRef<HTMLButtonElement>(null);
  // however the sidebar closes, the focus returns to the button that opened it
  const close = () => {
    onOpenChange(false);
    buttonRef.current?.focus();
  };
  // a menu that goes away with its bar must not leave the page out of reach
  useEffect(() => () => onOpenChange(false), [onOpenChange]);
  const { data: config } = useUiConfig();
  const items = config?.menuItems ?? [];
  const { offered, active } = useOfferedLanguages(config?.localizations ?? []);
  const languageChoice = offered.length > 1;
  const hasNothing = items.length === 0 && !languageChoice;
  // a swipe asks the frame for the menu without knowing whether there is one;
  // while the configuration is on its way - after a change of language -
  // nothing is known yet, and an open menu stays
  const knownEmpty = config !== undefined && hasNothing;
  useEffect(() => {
    if (knownEmpty && open) {
      onOpenChange(false);
    }
  }, [knownEmpty, open, onOpenChange]);

  // before the configuration is known there is nothing to show - but a menu
  // that is open is not taken from under the reader while it loads
  const isUnknownAndClosed = config === undefined && !open;
  if (knownEmpty || isUnknownAndClosed) {
    return null;
  }

  return (
    <nav className={barItem.item} aria-label={t("nav.main")}>
      {/* the button closes what it opened, as a page's own sidebar button does */}
      <Button
        ref={buttonRef}
        appearance="transparent"
        icon={{
          children: open ? <Dismiss24Regular /> : <Navigation24Regular />,
          className: barItem.icon,
        }}
        className={barItem.button}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={open ? t("nav.menuClose") : undefined}
        onClick={() => (open ? close() : onOpenChange(true))}
      >
        {open ? t("nav.menuCloseShort") : t("nav.menu")}
      </Button>
      <BarDrawer
        label={t("nav.main")}
        open={open}
        onClose={close}
        position="end"
        className={styles.drawer}
      >
        <MenuList className={styles.list}>
          {items.map((item) => (
            <SectionMenuItem key={item.code} item={item} onNavigate={close} />
          ))}
        </MenuList>
        {/* one row under the sections: a button a language, its code alone to
            read - the name spells the language out, and holds the code, so
            speech input can address the button (WCAG 2.5.3) */}
        {languageChoice && (
          <div role="group" aria-labelledby={languageLabelId} className={styles.languages}>
            <span id={languageLabelId} className={styles.languagesLabel}>
              {t("nav.language")}
            </span>
            {offered.map((language) => {
              const isActive = language === active;
              const code = language.toUpperCase();
              return (
                <Button
                  key={language}
                  className={styles.languageButton}
                  appearance={isActive ? "primary" : "secondary"}
                  aria-pressed={isActive}
                  aria-label={`${t(`nav.languageName.${language}`)} (${code})`}
                  lang={language}
                  onClick={() => setLanguage(language)}
                >
                  {code}
                </Button>
              );
            })}          </div>
        )}
      </BarDrawer>
    </nav>
  );
}

function SectionMenuItem({ item, onNavigate }: { item: MenuItem; onNavigate: () => void }) {
  const styles = useStyles();
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const section = SECTIONS[item.code];
  const route = item.url === undefined ? section.route : undefined;
  // the router's own href, so the link is right under a deployment prefix too
  const href = useHref(route ?? "/");
  const accent = { borderLeftColor: item.color ?? section.defaultColor };
  if (route === undefined) {
    return (
      <MenuItemLink href={item.url ?? ""} className={styles.section} style={accent}>
        {t(section.labelKey)}
      </MenuItemLink>
    );
  }
  const active = pathname === route || pathname.startsWith(`${route}/`);
  return (
    <MenuItemLink
      href={href}
      className={mergeClasses(styles.section, active && styles.sectionCurrent)}
      style={accent}
      aria-current={active ? "page" : undefined}
      onClick={(event) => {
        // an in-app destination goes through the router, like the header's tabs
        event.preventDefault();
        onNavigate();
        void navigate(route);
      }}
    >
      {t(section.labelKey)}
    </MenuItemLink>
  );
}
