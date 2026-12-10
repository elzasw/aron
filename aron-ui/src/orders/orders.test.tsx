import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Route, Routes } from "react-router-dom";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { ApuType, type ApuDetail, type OrderItem, type UiConfig } from "../api/generated";
import AppHeader from "../layout/AppHeader";
import ApuPage from "../pages/ApuPage";
import { expectNoA11yViolations } from "../test/a11y";
import { giveElementsABox } from "../test/layout";
import { renderWithProviders } from "../test/render";
import { setViewport } from "../test/viewport";
import { type BasketItem, groupsOf, isBasketItem } from "./basket";
import { commitUrlFor, OrderError, type OrderRequest } from "./orderApi";

const RECORD: ApuDetail = {
  uuid: "kronika",
  name: "Kronika obce Testov",
  apuType: ApuType.ArchDesc,
  childCount: 0,
  treePath: [],
  parts: [],
  attachments: [],
  digitalObjects: [],
  orderable: true,
};

/** The same record as the server describes one it does not let be ordered. */
const NOT_ORDERABLE: ApuDetail = { ...RECORD, uuid: "zlomek", name: "Zlomek spisu", orderable: undefined };

const ORDER_ITEM: OrderItem = {
  archivalie: {
    cisloNad: 4711,
    nazevArchivnihoSouboru: "Farní úřad Testov",
    archivniIdentifikator: "inv. č. 3",
    popis: "Kronika obce Testov",
    uplnyPopis: "Farní úřad Testov / Kronika obce Testov",
  },
  institution: { name: "SOkA Testov", code: "226101010" },
};

function basketItem(uuid: string, popis: string, overrides: Partial<BasketItem> = {}): BasketItem {
  return {
    ...ORDER_ITEM,
    archivalie: { ...ORDER_ITEM.archivalie, popis, url: `http://localhost/apu/${uuid}` },
    uuid,
    accessType: "NAHLIZENI",
    ...overrides,
  };
}

let config: UiConfig;

const records: Record<string, ApuDetail> = { kronika: RECORD, zlomek: NOT_ORDERABLE };

/** Replaced per test: the server describes the record, or refuses to. */
let orderItem: () => Promise<OrderItem>;

/** Replaced per test: the order service accepts the order, or refuses it. */
let submit: (order: OrderRequest) => Promise<string>;

vi.mock("../api/client", () => ({
  logoUrl: "/api/v1/ui/logo",
  apuApi: {
    apuGetDetail: vi.fn((request: { uuid: string }) => Promise.resolve(records[request.uuid])),
    apuGetTreeNodes: vi.fn(() => Promise.resolve([])),
    apuGetOrderItem: vi.fn(() => orderItem()),
  },
  uiApi: { uiGetConfig: vi.fn(() => Promise.resolve(config)) },
}));

vi.mock("./orderApi", async (original) => ({
  ...(await original<typeof import("./orderApi")>()),
  submitOrder: vi.fn((order: OrderRequest) => submit(order)),
}));

const STORAGE_KEY = "aron.orderItems";

function stored(): BasketItem[] {
  return JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? "[]") as BasketItem[];
}

function renderPortal(path = "/apu/kronika") {
  return renderWithProviders(
    <>
      <AppHeader />
      <main>
        <Routes>
          <Route path="apu/:uuid" element={<ApuPage />} />
        </Routes>
      </main>
    </>,
    { initialEntries: [path] },
  );
}

describe("orders", () => {
  // the basket and the form are dialogs opened from the header: without a box
  // nothing in them is focusable and they stay hidden from role queries
  let takeBoxAway: () => void;
  beforeAll(() => {
    takeBoxAway = giveElementsABox();
  });
  afterAll(() => takeBoxAway());

  beforeEach(() => {
    window.localStorage.clear();
    setViewport(1280, 900);
    config = {
      name: "Test portal",
      localizations: ["en"],
      menuItems: [],
      footerLinks: [],
      citations: [],
      orders: true,
    };
    orderItem = () => Promise.resolve(ORDER_ITEM);
    submit = vi.fn(() => Promise.resolve("2026/123"));
  });

  it("offers the order only on a record the server marked orderable", async () => {
    const orderable = renderPortal("/apu/kronika");
    expect(
      await screen.findByRole("button", { name: `Order ${RECORD.name}` }),
    ).toHaveTextContent("Order");
    orderable.unmount();

    renderPortal("/apu/zlomek");
    await screen.findByRole("heading", { level: 1, name: NOT_ORDERABLE.name });
    expect(screen.queryByRole("button", { name: /^Order / })).not.toBeInTheDocument();
  });

  it("offers nothing where the deployment takes no orders, a filled basket included", async () => {
    config = { ...config, orders: undefined };
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify([basketItem("kronika", "Kronika")]));

    renderPortal();
    await screen.findByRole("heading", { level: 1, name: RECORD.name });

    expect(screen.queryByRole("button", { name: /^Order / })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Order basket/ })).not.toBeInTheDocument();
  });

  it("puts the record into the basket with its public address and takes it out again", async () => {
    renderPortal();
    // an empty basket is not shown at all
    await screen.findByRole("heading", { level: 1, name: RECORD.name });
    expect(screen.queryByRole("button", { name: /Order basket/ })).not.toBeInTheDocument();

    await userEvent.click(await screen.findByRole("button", { name: `Order ${RECORD.name}` }));

    const remove = await screen.findByRole("button", {
      name: `Remove from order: ${RECORD.name}`,
    });
    expect(remove).toHaveTextContent("Remove from order");
    expect(screen.getByRole("button", { name: "Order basket: 1 record" })).toHaveTextContent("1");
    // the change is announced, not only shown as a new button label
    expect(screen.getByText("Added to the order basket.")).toHaveAttribute("role", "status");
    // the basket outlives the page, and the item carries the record's address
    expect(stored()).toEqual([
      {
        ...ORDER_ITEM,
        archivalie: { ...ORDER_ITEM.archivalie, url: `${window.location.origin}/apu/kronika` },
        uuid: "kronika",
        accessType: "NAHLIZENI",
      },
    ]);

    await userEvent.click(remove);
    expect(await screen.findByRole("button", { name: `Order ${RECORD.name}` })).toBeVisible();
    expect(screen.queryByRole("button", { name: /Order basket/ })).not.toBeInTheDocument();
    expect(window.localStorage.getItem(STORAGE_KEY)).toBeNull();
  });

  it("says so when the server cannot describe the record, and puts nothing into the basket", async () => {
    // a 422: a record without a fund, say - nothing half-described is stored
    orderItem = () => Promise.reject(new Error("Unprocessable Entity"));
    renderPortal();

    await userEvent.click(await screen.findByRole("button", { name: `Order ${RECORD.name}` }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "This record could not be added to the order.",
    );
    expect(screen.queryByRole("button", { name: /Order basket/ })).not.toBeInTheDocument();
    expect(stored()).toEqual([]);
  });

  it("shows the basket per archive and reading room and lets the reader change it", async () => {
    window.localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify([
        basketItem("a", "Kronika"),
        basketItem("b", "Matrika", { badatelna: { name: "Badatelna Sever", code: "S" } }),
        basketItem("c", "Urbář"),
      ]),
    );
    const { baseElement } = renderPortal();

    await userEvent.click(await screen.findByRole("button", { name: "Order basket: 3 records" }));
    const basket = await screen.findByRole("dialog", { name: "Order basket" });

    // one block per order: the archive, and the archive's reading room apart
    const archive = within(basket).getByRole("region", { name: "SOkA Testov" });
    expect(within(archive).getAllByRole("listitem")).toHaveLength(2);
    expect(within(archive).getByRole("link", { name: "Kronika" })).toHaveAttribute("href", "/apu/a");
    const readingRoom = within(basket).getByRole("region", {
      name: "SOkA Testov — Badatelna Sever",
    });
    expect(within(readingRoom).getAllByRole("listitem")).toHaveLength(1);
    await expectNoA11yViolations(baseElement as HTMLElement, ["region"]);

    // every item offers all three forms of access, consultation by default
    const access = within(archive).getByRole("combobox", { name: "Form of access to Kronika" });
    expect(access).toHaveValue("NAHLIZENI");
    expect(within(access).getAllByRole("option")).toHaveLength(3);
    await userEvent.selectOptions(access, "Reproduction and replica");
    expect(stored().find((item) => item.uuid === "a")?.accessType).toBe("REPLIKA");

    await userEvent.click(
      within(archive).getByRole("button", { name: "Remove from order: Urbář" }),
    );
    expect(stored().map((item) => item.uuid)).toEqual(["a", "b"]);
    expect(within(basket).getByRole("status")).toHaveTextContent(
      "Urbář was removed from the basket.",
    );

    // a whole group goes only after the reader confirmed it
    await userEvent.click(
      within(readingRoom).getByRole("button", {
        name: "Remove all records of SOkA Testov — Badatelna Sever",
      }),
    );
    const question = await screen.findByRole("alertdialog", { name: "Confirmation" });
    expect(question).toHaveTextContent(
      "Remove all records of SOkA Testov — Badatelna Sever from the basket?",
    );
    await userEvent.click(within(question).getByRole("button", { name: "Cancel" }));
    expect(stored()).toHaveLength(2);
    // the focus returns to the control the reader used, inside the basket
    await waitFor(() =>
      expect(
        within(readingRoom).getByRole("button", {
          name: "Remove all records of SOkA Testov — Badatelna Sever",
        }),
      ).toHaveFocus(),
    );

    await userEvent.click(
      within(readingRoom).getByRole("button", {
        name: "Remove all records of SOkA Testov — Badatelna Sever",
      }),
    );
    await userEvent.click(
      within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Confirm" }),
    );
    await waitFor(() => expect(stored().map((item) => item.uuid)).toEqual(["a"]));
  });

  it("sends one group's order to the order service and takes it out of the basket", async () => {
    window.localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify([
        basketItem("a", "Kronika", { accessType: "REPLIKA" }),
        basketItem("b", "Matrika", {
          institution: { name: "SOkA Jinde", code: "999" },
        }),
      ]),
    );
    const { baseElement } = renderPortal();

    await userEvent.click(await screen.findByRole("button", { name: "Order basket: 2 records" }));
    await userEvent.click(await screen.findByRole("button", { name: "Order from SOkA Testov" }));
    const form = await screen.findByRole("dialog", { name: "Reservation of archival material" });
    await expectNoA11yViolations(baseElement as HTMLElement, ["region"]);

    // the reader checks what they order before sending it
    const summary = within(form).getByRole("list", { name: "Basket contents – SOkA Testov" });
    const entries = within(summary).getAllByRole("listitem");
    expect(entries).toHaveLength(1);
    expect(entries[0]).toHaveTextContent(
      "NAD number: 4711 · inv. č. 3" + "Access: Reproduction and replica",
    );
    // the record opens beside the form, which keeps what was filled in
    const record = within(entries[0]).getByRole("link", {
      name: "Farní úřad Testov / Kronika obce Testov (opens in a new tab)",
    });
    expect(record).toHaveAttribute("href", "/apu/a");
    expect(record).toHaveAttribute("target", "_blank");

    // mistakes are said once the reader tried to send, and the first one takes the focus
    expect(within(form).queryByText("This field is required.")).not.toBeInTheDocument();
    await userEvent.click(within(form).getByRole("button", { name: "Send" }));
    const name = within(form).getByRole("textbox", { name: /Your name and surname/ });
    expect(name).toBeInvalid();
    expect(name).toHaveFocus();
    expect(within(form).getAllByText("This field is required.")).toHaveLength(2);
    expect(submit).not.toHaveBeenCalled();

    await userEvent.type(name, "Jana Nováková");
    const email = within(form).getByRole("textbox", { name: /Your e-mail/ });
    await userEvent.type(email, "jana");
    await userEvent.click(within(form).getByRole("button", { name: "Send" }));
    expect(within(form).getByText("The e-mail address is not valid.")).toBeVisible();
    expect(email).toHaveFocus();

    await userEvent.type(email, "@example.org");
    // the picker offers no past day; one typed in is refused like any other mistake
    const reserveDate = within(form).getByLabelText("Reservation date");
    expect(reserveDate).toHaveAttribute("type", "date");
    await userEvent.type(reserveDate, "2000-01-01");
    await userEvent.click(within(form).getByRole("button", { name: "Send" }));
    expect(within(form).getByText("The date must not be in the past.")).toBeVisible();
    expect(reserveDate).toHaveFocus();

    await userEvent.clear(reserveDate);
    await userEvent.type(reserveDate, "2099-12-03");
    await userEvent.type(
      within(form).getByRole("textbox", { name: "Message for SOkA Testov" }),
      "Přijdu dopoledne.",
    );
    await userEvent.click(within(form).getByRole("button", { name: "Send" }));

    // sending is confirmed: an order reaches people
    const question = await screen.findByRole("alertdialog", { name: "Confirmation" });
    expect(question).toHaveTextContent("Send the order?");
    expect(submit).not.toHaveBeenCalled();
    await userEvent.click(within(question).getByRole("button", { name: "Confirm" }));

    await waitFor(() => expect(submit).toHaveBeenCalledTimes(1));
    expect(submit).toHaveBeenCalledWith({
      name: "Jana Nováková",
      email: "jana@example.org",
      phoneNumber: undefined,
      subjects: ["Preliminary reservation of archival material"],
      returnUrl: window.location.href,
      archiv: "226101010",
      badatelna: undefined,
      // the wished date is introduced and written in Czech: the archive's staff read it
      popis: "Na kdy rezervovat: 3. 12. 2099\nPřijdu dopoledne.",
      polozky: [
        {
          archivalie: {
            ...ORDER_ITEM.archivalie,
            popis: "Kronika",
            url: "http://localhost/apu/a",
          },
          zpusobZpristupneni: "REPLIKA",
        },
      ],
    });

    // the sent records leave the basket, the other archive's stay for their own order
    const basket = await screen.findByRole("dialog", { name: "Order basket" });
    expect(within(basket).getByRole("status")).toHaveTextContent(
      "The order for SOkA Testov was sent.",
    );
    expect(stored().map((item) => item.uuid)).toEqual(["b"]);
    // the button that opened the form went with its group; the focus must not
    // fall out of the basket, which would hide it from assistive technology
    expect(within(basket).getByRole("button", { name: "Close" })).toHaveFocus();
    // the reader did not ask for the contact to be remembered
    expect(window.localStorage.getItem("aron.orderContact")).toBeNull();
  });

  it("lets the reader take records out of the basket in the order form", async () => {
    window.localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify([basketItem("a", "Kronika"), basketItem("b", "Matrika")]),
    );
    const { baseElement } = renderPortal();

    await userEvent.click(await screen.findByRole("button", { name: "Order basket: 2 records" }));
    await userEvent.click(await screen.findByRole("button", { name: "Order from SOkA Testov" }));
    const form = await screen.findByRole("dialog", { name: "Reservation of archival material" });
    const summary = within(form).getByRole("list", { name: "Basket contents – SOkA Testov" });
    expect(within(summary).getAllByRole("listitem")).toHaveLength(2);

    await userEvent.click(within(summary).getByRole("button", { name: "Remove from order: Kronika" }));
    await waitFor(() => expect(within(summary).getAllByRole("listitem")).toHaveLength(1));
    expect(stored().map((item) => item.uuid)).toEqual(["b"]);
    // the button went with its record; the focus moves on to the next one
    expect(within(summary).getByRole("button", { name: "Remove from order: Matrika" })).toHaveFocus();
    expect(within(form).getByRole("status")).toHaveTextContent("Kronika was removed from the basket.");
    await expectNoA11yViolations(baseElement as HTMLElement, ["region"]);

    // the last record taken out leaves nothing to order: the form closes
    await userEvent.click(within(summary).getByRole("button", { name: "Remove from order: Matrika" }));
    await waitFor(() =>
      expect(
        screen.queryByRole("dialog", { name: "Reservation of archival material" }),
      ).not.toBeInTheDocument(),
    );
    expect(submit).not.toHaveBeenCalled();
    const basket = await screen.findByRole("dialog", { name: "Order basket" });
    expect(within(basket).getByRole("status")).toHaveTextContent(
      "Matrika was removed from the basket.",
    );
    expect(basket).toHaveTextContent("The basket is empty.");
    expect(within(basket).getByRole("button", { name: "Close" })).toHaveFocus();
  });

  it("remembers the contact when asked to, and an emptied basket still reports the sent order", async () => {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify([basketItem("a", "Kronika")]));
    window.localStorage.setItem(
      "aron.orderContact",
      JSON.stringify({ name: "Jan Novák", email: "jan@example.org", phoneNumber: "123" }),
    );
    renderPortal();

    await userEvent.click(await screen.findByRole("button", { name: "Order basket: 1 record" }));
    await userEvent.click(await screen.findByRole("button", { name: "Order from SOkA Testov" }));
    const form = await screen.findByRole("dialog", { name: "Reservation of archival material" });

    expect(within(form).getByRole("textbox", { name: /Your name and surname/ })).toHaveValue(
      "Jan Novák",
    );
    expect(within(form).getByRole("checkbox", { name: "Remember these details" })).toBeChecked();
    await userEvent.click(within(form).getByRole("button", { name: "Send" }));
    await userEvent.click(
      within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Confirm" }),
    );

    await waitFor(() =>
      expect(submit).toHaveBeenCalledWith(
        expect.objectContaining({ name: "Jan Novák", phoneNumber: "123", popis: undefined }),
      ),
    );
    const basket = await screen.findByRole("dialog", { name: "Order basket" });
    expect(within(basket).getByRole("status")).toHaveTextContent(
      "The order for SOkA Testov was sent.",
    );
    expect(basket).toHaveTextContent("The basket is empty.");
    expect(JSON.parse(window.localStorage.getItem("aron.orderContact") ?? "null")).toEqual({
      name: "Jan Novák",
      email: "jan@example.org",
      phoneNumber: "123",
    });

    // closing the emptied basket takes its button out of the header
    await userEvent.click(within(basket).getByRole("button", { name: "Close" }));
    await waitFor(() =>
      expect(screen.queryByRole("button", { name: /Order basket/ })).not.toBeInTheDocument(),
    );
  });

  /** Opens the basket of one remembered reader and sends its only order. */
  async function sendTheOnlyOrder(): Promise<HTMLElement> {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify([basketItem("a", "Kronika")]));
    window.localStorage.setItem(
      "aron.orderContact",
      JSON.stringify({ name: "Jan Novák", email: "jan@example.org", phoneNumber: "" }),
    );
    const { baseElement } = renderPortal();
    await userEvent.click(await screen.findByRole("button", { name: "Order basket: 1 record" }));
    await userEvent.click(await screen.findByRole("button", { name: "Order from SOkA Testov" }));
    const form = await screen.findByRole("dialog", { name: "Reservation of archival material" });
    await userEvent.click(within(form).getByRole("button", { name: "Send" }));
    await userEvent.click(
      within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Confirm" }),
    );
    return baseElement as HTMLElement;
  }

  it("opens the deployment's commit address with the order number once the order is taken", async () => {
    config = { ...config, orderCommitUrl: "https://orders.example.org/commit?order=" };
    const open = vi.spyOn(window, "open").mockReturnValue(null);
    try {
      const page = await sendTheOnlyOrder();

      const basket = await screen.findByRole("dialog", { name: "Order basket" });
      const status = await within(basket).findByRole("status");
      await waitFor(() => expect(status).toHaveTextContent("The order for SOkA Testov was sent."));
      // the number is encoded: its slash must not become a part of the address
      const target = "https://orders.example.org/commit?order=2026%2F123";
      expect(open).toHaveBeenCalledTimes(1);
      expect(open).toHaveBeenCalledWith(target, "_blank", "noopener,noreferrer");
      // a browser may refuse a tab asked for after the answer came; the way on
      // is therefore offered in the page too, and says that it leaves the tab
      const link = within(status).getByRole("link", {
        name: "Continue to complete the order (opens in a new tab)",
      });
      expect(link).toHaveAttribute("href", target);
      expect(link).toHaveAttribute("target", "_blank");
      await expectNoA11yViolations(page, ["region"]);

      // the link belongs to that order's message and goes with it
      await userEvent.click(within(basket).getByRole("button", { name: "Close" }));
      await waitFor(() =>
        expect(screen.queryByRole("dialog", { name: "Order basket" })).not.toBeInTheDocument(),
      );
    } finally {
      open.mockRestore();
    }
  });

  it("asks for no contact where the order is completed at the commit address", async () => {
    config = { ...config, orderCommitUrl: "https://orders.example.org/commit?order=" };
    const remembered = JSON.stringify({ name: "Jan Novák", email: "", phoneNumber: "" });
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify([basketItem("a", "Kronika")]));
    window.localStorage.setItem("aron.orderContact", remembered);
    const open = vi.spyOn(window, "open").mockReturnValue(null);
    try {
      const { baseElement } = renderPortal();
      await userEvent.click(await screen.findByRole("button", { name: "Order basket: 1 record" }));
      await userEvent.click(await screen.findByRole("button", { name: "Order from SOkA Testov" }));
      const form = await screen.findByRole("dialog", { name: "Reservation of archival material" });

      expect(within(form).queryByRole("textbox", { name: /Your name/ })).not.toBeInTheDocument();
      expect(within(form).queryByRole("textbox", { name: /Your e-mail/ })).not.toBeInTheDocument();
      expect(within(form).queryByRole("textbox", { name: "Phone number" })).not.toBeInTheDocument();
      expect(within(form).queryByRole("checkbox")).not.toBeInTheDocument();
      await expectNoA11yViolations(baseElement as HTMLElement, ["region"]);

      // an incomplete remembered contact does not stop the order
      await userEvent.click(within(form).getByRole("button", { name: "Send" }));
      await userEvent.click(
        within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Confirm" }),
      );

      await waitFor(() => expect(submit).toHaveBeenCalledTimes(1));
      const order = vi.mocked(submit).mock.calls[0][0];
      expect(order).not.toHaveProperty("name");
      expect(order).not.toHaveProperty("email");
      expect(order).not.toHaveProperty("phoneNumber");
      expect(order).toMatchObject({ archiv: "226101010" });
      expect(window.localStorage.getItem("aron.orderContact")).toBe(remembered);
      await waitFor(() => expect(open).toHaveBeenCalledTimes(1));
    } finally {
      open.mockRestore();
    }
  });

  it("opens nothing where the deployment configures no commit address", async () => {
    const open = vi.spyOn(window, "open").mockReturnValue(null);
    try {
      await sendTheOnlyOrder();
      const basket = await screen.findByRole("dialog", { name: "Order basket" });
      await waitFor(() =>
        expect(within(basket).getByRole("status")).toHaveTextContent(
          "The order for SOkA Testov was sent.",
        ),
      );
      expect(open).not.toHaveBeenCalled();
      expect(within(basket).queryByRole("link", { name: /Continue/ })).not.toBeInTheDocument();
    } finally {
      open.mockRestore();
    }
  });

  it("does not open the commit address for an order the service refused", async () => {
    config = { ...config, orderCommitUrl: "https://orders.example.org/commit/" };
    submit = vi.fn(() => Promise.reject(new OrderError("HTTP 500", 500)));
    const open = vi.spyOn(window, "open").mockReturnValue(null);
    try {
      await sendTheOnlyOrder();

      expect(await screen.findByRole("alert")).toHaveTextContent(
        "The order could not be sent. Please try again later.",
      );
      expect(open).not.toHaveBeenCalled();
    } finally {
      open.mockRestore();
    }
  });

  it("says why an order was refused, in the service's words where it has any, and keeps the basket", async () => {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify([basketItem("a", "Kronika")]));
    window.localStorage.setItem(
      "aron.orderContact",
      JSON.stringify({ name: "Jan Novák", email: "jan@example.org", phoneNumber: "" }),
    );
    submit = vi.fn(() =>
      Promise.reject(new OrderError("HTTP 429", 429, "Byl překročen povolený počet požadavků.")),
    );
    renderPortal();

    await userEvent.click(await screen.findByRole("button", { name: "Order basket: 1 record" }));
    await userEvent.click(await screen.findByRole("button", { name: "Order from SOkA Testov" }));
    const form = await screen.findByRole("dialog", { name: "Reservation of archival material" });
    await userEvent.click(within(form).getByRole("button", { name: "Send" }));
    await userEvent.click(
      within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Confirm" }),
    );

    expect(await within(form).findByRole("alert")).toHaveTextContent(
      "Byl překročen povolený počet požadavků.",
    );
    expect(stored()).toHaveLength(1);

    // a failure that explains nothing (Spring's default body, no network) is still said
    submit = vi.fn(() => Promise.reject(new OrderError("HTTP 500", 500)));
    await userEvent.click(within(form).getByRole("button", { name: "Send" }));
    await userEvent.click(
      within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Confirm" }),
    );
    await waitFor(() =>
      expect(within(form).getByRole("alert")).toHaveTextContent(
        "The order could not be sent. Please try again later.",
      ),
    );
  });

  it("empties the whole basket only after a confirmation", async () => {
    window.localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify([basketItem("a", "Kronika"), basketItem("b", "Matrika")]),
    );
    renderPortal();

    await userEvent.click(await screen.findByRole("button", { name: "Order basket: 2 records" }));
    const basket = await screen.findByRole("dialog", { name: "Order basket" });
    await userEvent.click(within(basket).getByRole("button", { name: "Empty the basket" }));
    const question = await screen.findByRole("alertdialog", { name: "Confirmation" });
    expect(question).toHaveTextContent("Empty the whole basket?");
    await userEvent.click(within(question).getByRole("button", { name: "Confirm" }));

    await waitFor(() => expect(window.localStorage.getItem(STORAGE_KEY)).toBeNull());
    expect(await screen.findByRole("dialog", { name: "Order basket" })).toHaveTextContent(
      "The basket is empty.",
    );
  });
});

describe("commitUrlFor", () => {
  it("appends the encoded order number and nothing else", () => {
    expect(commitUrlFor("https://o.example.org/order/", "2026/123")).toBe(
      "https://o.example.org/order/2026%2F123",
    );
    expect(commitUrlFor("https://o.example.org/commit?order=", "A&B #1")).toBe(
      "https://o.example.org/commit?order=A%26B%20%231",
    );
  });
});

describe("basket", () => {
  it("groups by archive and reading room, in the order of the first item", () => {
    const groups = groupsOf([
      basketItem("a", "A"),
      basketItem("b", "B", { badatelna: { name: "Sever", code: "S" } }),
      basketItem("c", "C"),
    ]);

    expect(groups.map((group) => [group.key, group.items.map((item) => item.uuid)])).toEqual([
      ["226101010", ["a", "c"]],
      ["226101010_S", ["b"]],
    ]);
  });

  it("accepts only items this build can work with", () => {
    // storage outlives a release and can be edited: the old portal's entry
    // without an institution must not break the header
    expect(isBasketItem(basketItem("a", "A"))).toBe(true);
    expect(isBasketItem({ ...basketItem("a", "A"), institution: undefined })).toBe(false);
    expect(isBasketItem({ ...basketItem("a", "A"), accessType: "JINAK" })).toBe(false);
    expect(isBasketItem({ error: "Fund not exist", apuId: "a" })).toBe(false);
    expect(isBasketItem(null)).toBe(false);
  });
});
