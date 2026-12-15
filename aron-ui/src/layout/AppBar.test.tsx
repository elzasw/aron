import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Link, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { MenuItemCode, type UiConfig } from "../api/generated";
import i18n from "../i18n";
import { expectNoA11yViolations } from "../test/a11y";
import { giveElementsABox } from "../test/layout";
import { renderWithProviders } from "../test/render";
import { setViewport } from "../test/viewport";
import { AppBarItems } from "./AppBar";
import { useAppChrome } from "./AppChrome";
import AppLayout from "./AppLayout";
import { NO_SWIPE_ATTRIBUTE } from "./swipe";

const FULL_CONFIG: UiConfig = {
  name: "Testovací portál",
  localizations: ["en", "cs_CZ"],
  menuItems: [
    { code: MenuItemCode.Fund },
    { code: MenuItemCode.ArchDesc, color: "#123456" },
    { code: MenuItemCode.Help, url: "https://help.example/" },
  ],
  citations: [],
  footerLinks: [],
};

let config: UiConfig;

vi.mock("../api/client", () => ({
  logoUrl: "/api/v1/ui/logo",
  systemApi: { systemGetInfo: vi.fn(() => Promise.resolve({ name: "aron" })) },
  uiApi: { uiGetConfig: vi.fn(() => Promise.resolve(config)) },
}));

const BASKET_ITEM = {
  uuid: "kronika",
  accessType: "NAHLIZENI",
  archivalie: {
    cisloNad: 4711,
    nazevArchivnihoSouboru: "Farní úřad Testov",
    archivniIdentifikator: "inv. č. 3",
    popis: "Kronika obce Testov",
    uplnyPopis: "Farní úřad Testov / Kronika obce Testov",
    url: "http://localhost/apu/kronika",
  },
  institution: { name: "SOkA Testov", code: "226101010" },
};

interface Point {
  x: number;
  y: number;
}

/** One finger down at a point and up at another. */
function swipe(target: Element, from: Point, to: Point) {
  fireEvent.touchStart(target, { touches: [{ clientX: from.x, clientY: from.y }] });
  fireEvent.touchEnd(target, { touches: [], changedTouches: [{ clientX: to.x, clientY: to.y }] });
}

function renderApp(initialPath = "/") {
  return renderWithProviders(
    <Routes>
      <Route element={<AppLayout />}>
        <Route index element={<h1>Úvod</h1>} />
        <Route path="fund" element={<h1>Fonds</h1>} />
        <Route path="record" element={<RecordPage />} />
        <Route path="held" element={<HoldingPage />} />
      </Route>
    </Routes>,
    { initialEntries: [initialPath] },
  );
}

/** Opens the bar's menu and returns it. */
async function openMenu(user: ReturnType<typeof userEvent.setup>) {
  await user.click(await screen.findByRole("button", { name: "Menu" }));
  return screen.findByRole("menu");
}

describe("AppBar", () => {
  beforeEach(() => {
    window.localStorage.clear();
    config = FULL_CONFIG;
    setViewport(390, 844);
  });

  it("holds the sections and the language in a menu at its end, as the main navigation", async () => {
    const user = userEvent.setup();
    const takeBoxAway = giveElementsABox();
    try {
      const { container } = renderApp("/fund");
      const navigation = await screen.findByRole("navigation", { name: "Main menu" });
      expect(within(navigation).getByRole("button")).toHaveAccessibleName("Menu");
      await expectNoA11yViolations(container);

      const menu = await openMenu(user);
      expect(within(menu).getAllByRole("menuitem").map((item) => item.textContent)).toEqual([
        "Archival fonds",
        "Archival records",
        "Help",
      ]);
      // the section the reader is in says so
      expect(within(menu).getByRole("menuitem", { name: "Archival fonds" })).toHaveAttribute(
        "aria-current",
        "page",
      );
      expect(within(menu).getByRole("menuitem", { name: "Help" })).toHaveAttribute(
        "href",
        "https://help.example/",
      );
      // the languages are a row of buttons under the menu, the code alone to read
      const languages = screen.getByRole("group", { name: "Language" });
      const english = within(languages).getByRole("button", { name: "English (EN)" });
      expect(english).toHaveTextContent(/^EN$/);
      expect(english).toHaveAttribute("aria-pressed", "true");
      expect(within(languages).getByRole("button", { name: "Čeština (CS)" })).toHaveAttribute(
        "aria-pressed",
        "false",
      );
    } finally {
      takeBoxAway();
    }
  });

  it("navigates in-app from the menu and closes it", async () => {
    const user = userEvent.setup();
    renderApp();
    await openMenu(user);
    await user.click(screen.getByRole("menuitem", { name: "Archival fonds" }));
    await screen.findByRole("heading", { level: 1, name: "Fonds" });
    expect(screen.queryByRole("menu")).toBeNull();
  });

  it("opens the menu as a sidebar over the page, closed by the button that opened it", async () => {
    const user = userEvent.setup();
    renderApp();
    await openMenu(user);
    expect(screen.getByRole("dialog", { name: "Main menu" })).toBeInTheDocument();
    // the page under it is out of reach
    expect(screen.getByRole("main", { hidden: true })).toHaveAttribute("inert");

    const close = screen.getByRole("button", { name: "Close the menu" });
    expect(close).toHaveAttribute("aria-expanded", "true");
    await user.click(close);

    await waitFor(() => expect(screen.queryByRole("menu")).toBeNull());
    expect(screen.getByRole("main")).not.toHaveAttribute("inert");
    expect(screen.getByRole("button", { name: "Menu" })).toHaveFocus();
  });

  it("opens the menu on a swipe to the left and closes it on a swipe to the right", async () => {
    renderApp();
    await screen.findByRole("button", { name: "Menu" });
    const page = screen.getByRole("main");

    // down the page: a scroll, not a swipe
    swipe(page, { x: 200, y: 100 }, { x: 190, y: 400 });
    expect(screen.queryByRole("dialog")).toBeNull();

    swipe(page, { x: 300, y: 400 }, { x: 100, y: 410 });
    expect(await screen.findByRole("dialog", { name: "Main menu" })).toBeInTheDocument();

    swipe(document.body, { x: 100, y: 400 }, { x: 300, y: 410 });
    await waitFor(() => expect(screen.queryByRole("menu")).toBeNull());
  });

  it("leaves a swipe to what uses the drag itself", async () => {
    renderApp();
    await screen.findByRole("button", { name: "Menu" });
    const own = document.createElement("div");
    own.setAttribute(NO_SWIPE_ATTRIBUTE, "");
    screen.getByRole("main").append(own);
    swipe(own, { x: 300, y: 400 }, { x: 100, y: 400 });
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("switches the language from the menu", async () => {
    const user = userEvent.setup();
    renderApp();
    await openMenu(user);
    await user.click(screen.getByRole("button", { name: "Čeština (CS)" }));
    expect(i18n.language).toBe("cs");
    // the sidebar stays open, its button now the one that closes it
    expect(await screen.findByRole("button", { name: "Zavřít nabídku" })).toBeInTheDocument();
  });

  it("offers no menu where there is nothing to choose", async () => {
    config = { ...FULL_CONFIG, localizations: ["en"], menuItems: [] };
    renderApp();
    await screen.findByRole("link", { name: "Testovací portál" });
    expect(screen.queryByRole("button", { name: "Menu" })).toBeNull();
  });

  it("puts the page's own items first, then the basket once it holds something, then the menu", async () => {
    config = { ...FULL_CONFIG, orders: true };
    window.localStorage.setItem("aron.orderItems", JSON.stringify([BASKET_ITEM]));
    renderApp("/record");
    await screen.findByRole("button", { name: "Menu" });
    expect(screen.getAllByRole("button").map((button) => button.textContent)).toEqual([
      "Strom",
      // the count on the icon, the word under it
      "1Basket",
      "Menu",
    ]);
    // the name says what the badge shows
    screen.getByRole("button", { name: "Order basket: 1 record" });
  });

  it("is not there on a large screen, the header's tabs are", async () => {
    setViewport(1280, 900);
    renderApp("/record");
    await screen.findByRole("link", { name: "Archival fonds" });
    expect(screen.queryByRole("button", { name: "Menu" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Strom" })).toBeNull();
  });

  it("comes and goes with the viewport, the page's items with it", async () => {
    setViewport(1280, 900);
    renderApp("/record");
    await screen.findByRole("link", { name: "Archival fonds" });
    act(() => setViewport(390, 844));
    await screen.findByRole("button", { name: "Strom" });
    screen.getByRole("button", { name: "Menu" });
  });

  it("stays in reach while a page puts the frame out of it", async () => {
    renderApp("/held");
    await screen.findByRole("heading", { name: "Drží čtenáře" });
    expect(screen.getByRole("banner").closest("[inert]")).not.toBeNull();
    expect((await screen.findByRole("button", { name: "Menu" })).closest("[inert]")).toBeNull();
  });
});

function RecordPage() {
  return (
    <>
      <h1>Záznam</h1>
      <AppBarItems>
        <button type="button">Strom</button>
      </AppBarItems>
    </>
  );
}

function HoldingPage() {
  useAppChrome({ top: true, footer: true, inert: true });
  return (
    <>
      <h1>Drží čtenáře</h1>
      <Link to="/">Zpět</Link>
    </>
  );
}
