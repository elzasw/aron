import { makeStyles, mergeClasses, tokens } from "@fluentui/react-components";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link, NavLink } from "react-router-dom";
import { logoUrl } from "../api/client";
import { useUiConfig } from "../api/useUiConfig";
import { MenuItem } from "../api/generated";
import BasketButton from "../orders/BasketButton";
import { SECTIONS } from "../sections";
import { STACKED } from "./breakpoints";
import LanguageSwitcher from "./LanguageSwitcher";
import { PRIMARY_DARK, PRIMARY_MAIN } from "./palette";
import useMediaQuery from "./useMediaQuery";

export { PRIMARY_DARK, PRIMARY_MAIN } from "./palette";

/**
 * On a small screen the header is the logo alone: the sections, the basket
 * and the language go to the bar at the window's bottom (AppBar), within the
 * thumb's reach while the header scrolls away - and a row of tabs wrapped into
 * two or three lines would take a phone screen's height from the content. The
 * same bands as the pages stack on. A JS decision, because it changes what is
 * rendered.
 */
const COMPACT_QUERY = STACKED;

const useStyles = makeStyles({
  header: {
    display: "flex",
    alignItems: "stretch",
    flexWrap: "wrap",
    gap: tokens.spacingHorizontalXXL,
    padding: `0 ${tokens.spacingHorizontalXXL}`,
    backgroundColor: PRIMARY_DARK,
    color: "#ffffff",
    minHeight: "72px",
    // the frame is a one-viewport flex column; a page that overflows it would
    // otherwise squeeze the header down to that minimum, and a wrapped second
    // row of tabs would then be painted underneath the breadcrumb strip
    flexShrink: 0,
    "@media (max-width: 860px)": {
      padding: `0 ${tokens.spacingHorizontalM}`,
      gap: tokens.spacingHorizontalM,
    },
  },
  brand: {
    display: "flex",
    alignItems: "center",
    gap: tokens.spacingHorizontalM,
    color: "#ffffff",
    textDecorationLine: "none",
    paddingTop: tokens.spacingVerticalS,
    paddingBottom: tokens.spacingVerticalS,
  },
  logo: {
    // deployments supply arbitrary SVG/PNG logos - constrain both dimensions
    height: "48px",
    maxWidth: "300px",
    width: "auto",
    objectFit: "contain",
  },
  title: {
    fontSize: tokens.fontSizeHero800,
    fontWeight: tokens.fontWeightBold,
    lineHeight: "1.1",
  },
  screenReaderOnly: {
    position: "absolute",
    width: "1px",
    height: "1px",
    overflow: "hidden",
    clipPath: "inset(50%)",
    whiteSpace: "nowrap",
  },
  nav: {
    display: "flex",
    alignItems: "stretch",
    flexWrap: "wrap",
    marginLeft: "auto",
    gap: tokens.spacingHorizontalXS,
  },
  navItem: {
    display: "flex",
    alignItems: "center",
    padding: `0 ${tokens.spacingHorizontalL}`,
    color: "#ffffff",
    textDecorationLine: "none",
    fontWeight: tokens.fontWeightSemibold,
    borderBottom: "4px solid transparent",
    whiteSpace: "nowrap",
    ":hover": {
      backgroundColor: PRIMARY_MAIN,
    },
  },
  navItemActive: {
    backgroundColor: PRIMARY_MAIN,
  },
});

/**
 * Portal header: logo + deployment name on the left, the configuration-driven
 * top-level menu on the right (sections and accent colors come from
 * /api/v1/ui/config; routes and labels from {@link SECTIONS}).
 */
export default function AppHeader() {
  const styles = useStyles();
  const { t } = useTranslation();
  const [logoFailed, setLogoFailed] = useState(false);
  const { data: config } = useUiConfig();
  const name = config?.name ?? t("app.title");
  const compact = useMediaQuery(COMPACT_QUERY);
  const menuItems = config?.menuItems ?? [];

  useEffect(() => {
    if (config) {
      document.title = config.name;
    }
  }, [config]);

  return (
    <header className={styles.header}>
      <Link to="/" className={styles.brand}>
        {/* the logo carries the visual brand; the name is shown only without it
            (old-portal behavior - deployment logos typically contain the wordmark) */}
        {!logoFailed && (
          <img className={styles.logo} src={logoUrl} alt="" onError={() => setLogoFailed(true)} />
        )}
        {logoFailed && <span className={styles.title}>{name}</span>}
        {/* names the link when the logo carries the wordmark; the page's own
            heading is its h1, so the portal name must not take that role */}
        {!logoFailed && <span className={styles.screenReaderOnly}>{name}</span>}
      </Link>
      {!compact && (
        <>
          <nav className={styles.nav} aria-label={t("nav.main")}>
            {menuItems.map((item) => (
              <HeaderMenuItem key={item.code} item={item} />
            ))}
          </nav>
          {/* the reader's order basket: present only where the deployment
              takes orders and something has been put in */}
          <BasketButton />
          <LanguageSwitcher localizations={config?.localizations ?? []} />
        </>
      )}
    </header>
  );
}

function HeaderMenuItem({ item }: { item: MenuItem }) {
  const styles = useStyles();
  const { t } = useTranslation();
  const section = SECTIONS[item.code];
  const accent = { borderBottomColor: item.color ?? section.defaultColor };
  const label = t(section.labelKey);

  if (item.url !== undefined || section.route === undefined) {
    return (
      <a className={styles.navItem} style={accent} href={item.url}>
        {label}
      </a>
    );
  }
  return (
    <NavLink
      to={section.route}
      style={accent}
      className={({ isActive }) =>
        isActive ? mergeClasses(styles.navItem, styles.navItemActive) : styles.navItem
      }
    >
      {label}
    </NavLink>
  );
}
