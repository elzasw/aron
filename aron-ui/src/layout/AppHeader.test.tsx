import { act, screen } from "@testing-library/react";
import { Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { MenuItemCode, type UiConfig } from "../api/generated";
import { expectNoA11yViolations } from "../test/a11y";
import { renderWithProviders } from "../test/render";
import { setViewport, setViewportWidth } from "../test/viewport";
import AppHeader from "./AppHeader";

const config: UiConfig = {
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

vi.mock("../api/client", () => ({
  logoUrl: "/api/v1/ui/logo",
  uiApi: { uiGetConfig: vi.fn(() => Promise.resolve(config)) },
}));

function renderHeader(initialPath = "/") {
  return renderWithProviders(
    <>
      <AppHeader />
      <Routes>
        <Route index element={<h1>Home</h1>} />
        <Route path="fund" element={<h1>Fonds</h1>} />
      </Routes>
    </>,
    { initialEntries: [initialPath] },
  );
}

describe("AppHeader", () => {
  // a desktop for the header; the compact tests shrink it themselves
  beforeEach(() => setViewport(1024, 768));

  it("shows the configured sections as tabs on a wide viewport", async () => {
    const { container } = renderHeader();
    // the landmark exists before the configuration arrives; the tabs follow it
    expect(await screen.findByRole("link", { name: "Archival fonds" })).toHaveAttribute(
      "href",
      "/fund",
    );
    const nav = screen.getByRole("navigation", { name: "Main menu" });
    expect(screen.getByRole("link", { name: "Help" })).toHaveAttribute(
      "href",
      "https://help.example/",
    );
    expect(nav.querySelectorAll("a")).toHaveLength(3);
    expect(screen.queryByRole("button", { name: "Main menu" })).toBeNull();
    await expectNoA11yViolations(container);
  });

  it("is the logo alone on a narrow viewport - the rest is in the phone's bar", async () => {
    setViewportWidth(600);
    const { container } = renderHeader("/fund");
    await screen.findByRole("link", { name: "Testovací portál" });
    expect(screen.queryByRole("navigation")).toBeNull();
    expect(screen.queryByRole("button")).toBeNull();
    await expectNoA11yViolations(container);
  });

  it("is the logo alone on a short viewport too - a wrapped tab row would cost a third of it", async () => {
    setViewport(1024, 400);
    renderHeader();
    await screen.findByRole("link", { name: "Testovací portál" });
    expect(screen.queryByRole("link", { name: "Archival fonds" })).toBeNull();
    expect(screen.queryByRole("button", { name: /Language:/ })).toBeNull();
  });

  it("gives the tabs up and takes them back as the viewport changes", async () => {
    renderHeader();
    await screen.findByRole("link", { name: "Archival fonds" });
    act(() => setViewportWidth(600));
    expect(screen.queryByRole("link", { name: "Archival fonds" })).toBeNull();
    act(() => setViewportWidth(1024));
    await screen.findByRole("link", { name: "Archival fonds" });
  });
});
