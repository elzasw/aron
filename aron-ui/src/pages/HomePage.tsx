import { Button, Card, Input, makeStyles, ToggleButton, tokens } from "@fluentui/react-components";
import { Search24Regular } from "@fluentui/react-icons";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";
import type { MenuItemCode } from "../api/generated";
import { useUiConfig } from "../api/useUiConfig";
import HomeTileGroups from "../home/HomeTileGroups";
import { PRIMARY_DARK, PRIMARY_MAIN } from "../layout/AppHeader";
import { STACK_MAX_WIDTH } from "../layout/breakpoints";
import { SECTION_OF_APU_TYPE, SECTIONS } from "../sections";

const NARROW = `@media (max-width: ${STACK_MAX_WIDTH}px)`;

const useStyles = makeStyles({
  // the band is full-bleed, so the page pads its own content instead of itself
  root: {
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
  },
  content: {
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
    gap: tokens.spacingVerticalXXXL,
    width: "100%",
    maxWidth: "1100px",
    padding: `${tokens.spacingVerticalXXXL} ${tokens.spacingHorizontalXXL}`,
    boxSizing: "border-box",
    [NARROW]: {
      padding: `${tokens.spacingVerticalXXL} ${tokens.spacingHorizontalM}`,
    },
  },
  searchCard: {
    width: "100%",
    padding: tokens.spacingHorizontalXXL,
    [NARROW]: {
      padding: tokens.spacingHorizontalM,
    },
  },
  searchRow: {
    display: "flex",
    width: "100%",
  },
  // the portal name is shown by the header logo; the page still needs a heading
  screenReaderOnly: {
    position: "absolute",
    width: "1px",
    height: "1px",
    overflow: "hidden",
    clipPath: "inset(50%)",
    whiteSpace: "nowrap",
  },
  searchInput: {
    flexGrow: 1,
    // a flex item will not go below its content's width unless told so, and an input's is twenty characters
    minWidth: 0,
    height: "56px",
    fontSize: tokens.fontSizeBase500,
    borderTopRightRadius: "0",
    borderBottomRightRadius: "0",
  },
  searchButton: {
    height: "56px",
    minWidth: "56px",
    maxWidth: "56px",
    flexShrink: 0,
    backgroundColor: PRIMARY_DARK,
    color: "#ffffff",
    borderTopLeftRadius: "0",
    borderBottomLeftRadius: "0",
    ":hover": {
      backgroundColor: PRIMARY_MAIN,
      color: "#ffffff",
    },
    ":hover:active": {
      backgroundColor: PRIMARY_MAIN,
      color: "#ffffff",
    },
  },
  searchTypes: {
    display: "flex",
    flexWrap: "wrap",
    gap: tokens.spacingHorizontalS,
  },
  searchTypeSelected: {
    backgroundColor: PRIMARY_DARK,
    color: "#ffffff",
    ":hover": {
      backgroundColor: PRIMARY_MAIN,
      color: "#ffffff",
    },
    ":hover:active": {
      backgroundColor: PRIMARY_MAIN,
      color: "#ffffff",
    },
  },
});

/** The menu's sections that are searches over one record type - what the box can be narrowed to. */
const SEARCH_SECTIONS = new Set<MenuItemCode>(Object.values(SECTION_OF_APU_TYPE));

/**
 * Portal home page: the central search entry, then whatever the deployment
 * publishes below it: its curated entry points, from /api/v1/ui/config. A
 * deployment that configures none gets the search box alone, which is a
 * configuration and not an omission. Its footer columns are configured next to
 * them but rendered by the frame's one footer (see FooterColumns).
 */
export default function HomePage() {
  const styles = useStyles();
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [query, setQuery] = useState("");
  const { data: config } = useUiConfig();
  const name = config?.name ?? t("app.title");

  const [selectedSection, setSelectedSection] = useState<MenuItemCode | null>(null);
  const searchSections = (config?.menuItems ?? [])
    .map((item) => item.code)
    .filter((code) => SEARCH_SECTIONS.has(code));
  // a section the deployment has since dropped from its menu is no longer a choice
  const section = selectedSection && searchSections.includes(selectedSection) ? selectedSection : null;

  const search = () => {
    const route = (section && SECTIONS[section].route) ?? "/apu";
    navigate(query.trim() ? `${route}?q=${encodeURIComponent(query.trim())}` : route);
  };

  const placeholder = section ? t(`home.searchIn.${section}`) : t("home.searchPlaceholder");
  const homePage = config?.homePage;

  return (
    <div className={styles.root}>
      <div className={styles.content}>
        <h1 className={styles.screenReaderOnly}>{name}</h1>
        <Card className={styles.searchCard}>
          <div className={styles.searchRow}>
            <Input
              className={styles.searchInput}
              appearance="outline"
              size="large"
              aria-label={placeholder}
              placeholder={placeholder}
              value={query}
              onChange={(_, data) => setQuery(data.value)}
              onKeyDown={(e) => e.key === "Enter" && search()}
            />
            <Button
              className={styles.searchButton}
              appearance="primary"
              icon={<Search24Regular />}
              aria-label={t("home.searchButton")}
              title={t("home.searchButton")}
              onClick={search}
            />
          </div>
          {searchSections.length > 0 && (
            <div className={styles.searchTypes} role="group" aria-label={t("home.searchType")}>
              {searchSections.map((code) => {
                const isSelected = code === section;
                return (
                  <ToggleButton
                    key={code}
                    className={isSelected ? styles.searchTypeSelected : undefined}
                    shape="circular"
                    size="small"
                    checked={isSelected}
                    onClick={() => setSelectedSection(isSelected ? null : code)}
                  >
                    {t(SECTIONS[code].labelKey)}
                  </ToggleButton>
                );
              })}
            </div>
          )}
        </Card>
        {homePage && homePage.groups.length > 0 && <HomeTileGroups groups={homePage.groups} />}
      </div>
    </div>
  );
}
