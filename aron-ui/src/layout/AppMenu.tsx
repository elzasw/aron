import {
  Button,
  Menu,
  MenuDivider,
  MenuGroup,
  MenuGroupHeader,
  MenuItemLink,
  MenuList,
  MenuPopover,
  MenuTrigger,
  makeStyles,
  tokens,
} from "@fluentui/react-components";
import { Navigation24Regular } from "@fluentui/react-icons";
import { useTranslation } from "react-i18next";
import { useHref, useLocation, useNavigate } from "react-router-dom";
import { useUiConfig } from "../api/useUiConfig";
import { MenuItem } from "../api/generated";
import { SECTIONS } from "../sections";
import { useAppBarItemStyles } from "./appBarItem";
import { chooseLanguage, LanguageMenuItems, useOfferedLanguages } from "./LanguageSwitcher";

const useStyles = makeStyles({
  // the section's accent colour, which the header's tabs carry as their underline
  swatch: {
    display: "inline-block",
    width: "12px",
    height: "12px",
    borderRadius: tokens.borderRadiusSmall,
  },
});

/**
 * The phone's menu, at the bar's right end: the sections, where the header's
 * tabs are on a large screen, each with its accent colour as a swatch, and the
 * language. The page's main navigation landmark - the header has none on a
 * phone. Nothing where there is nothing to choose.
 */
export default function AppMenu() {
  const barItem = useAppBarItemStyles();
  const { t } = useTranslation();
  const { data: config } = useUiConfig();
  const items = config?.menuItems ?? [];
  const { offered, active } = useOfferedLanguages(config?.localizations ?? []);
  const languageChoice = offered.length > 1;

  if (items.length === 0 && !languageChoice) {
    return null;
  }

  return (
    <nav className={barItem.item} aria-label={t("nav.main")}>
      <Menu checkedValues={{ language: [active] }} onCheckedValueChange={chooseLanguage}>
        <MenuTrigger disableButtonEnhancement>
          <Button
            appearance="transparent"
            icon={{ children: <Navigation24Regular />, className: barItem.icon }}
            className={barItem.button}
          >
            {t("nav.menu")}
          </Button>
        </MenuTrigger>
        <MenuPopover>
          <MenuList>
            {items.map((item) => (
              <SectionMenuItem key={item.code} item={item} />
            ))}
            {languageChoice && items.length > 0 && <MenuDivider />}
            {languageChoice && (
              <MenuGroup>
                <MenuGroupHeader>{t("nav.language")}</MenuGroupHeader>
                <LanguageMenuItems offered={offered} />
              </MenuGroup>
            )}
          </MenuList>
        </MenuPopover>
      </Menu>
    </nav>
  );
}

function SectionMenuItem({ item }: { item: MenuItem }) {
  const styles = useStyles();
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const section = SECTIONS[item.code];
  const route = item.url === undefined ? section.route : undefined;
  // the router's own href, so the link is right under a deployment prefix too
  const href = useHref(route ?? "/");
  const swatch = (
    <span
      aria-hidden="true"
      className={styles.swatch}
      style={{ backgroundColor: item.color ?? section.defaultColor }}
    />
  );
  if (route === undefined) {
    return (
      <MenuItemLink href={item.url ?? ""} icon={swatch}>
        {t(section.labelKey)}
      </MenuItemLink>
    );
  }
  const active = pathname === route || pathname.startsWith(`${route}/`);
  return (
    <MenuItemLink
      href={href}
      icon={swatch}
      aria-current={active ? "page" : undefined}
      onClick={(event) => {
        // an in-app destination goes through the router, like the header's tabs
        event.preventDefault();
        void navigate(route);
      }}
    >
      {t(section.labelKey)}
    </MenuItemLink>
  );
}
