import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, type RenderResult } from "@testing-library/react";
import { useEffect, useState, type ReactNode } from "react";
import { MemoryRouter } from "react-router-dom";
import { AppBarActionsSlotContext, AppBarSlotContext } from "../layout/AppBar";
import { OrdersProvider } from "../orders/OrdersProvider";

/**
 * The providers every rendered component needs: a react-query client, a
 * router and the reader's order basket (header and record page share it). Retries are off, so a test asserting an error state reaches it at
 * once instead of waiting out the default backoff, and each render gets its own
 * client, so nothing is served from the previous test's cache.
 *
 * A page rendered without the frame still finds a place for its items in the
 * phone's bar (AppBar); the frame, where a test renders it, gives its own.
 *
 * A test that needs its own route table renders the {@link Routes} itself and
 * passes it as `ui`; `initialEntries` is the router's, verbatim.
 */
export function renderWithProviders(
  ui: ReactNode,
  { initialEntries }: { initialEntries?: string[] } = {},
): RenderResult {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={initialEntries}>
        <OrdersProvider>
          <WithBarSlot>{ui}</WithBarSlot>
        </OrdersProvider>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

// outside the render's container, so a test of a component that renders
// nothing still sees an empty one
function WithBarSlot({ children }: { children: ReactNode }) {
  const [slot] = useState(() => document.createElement("div"));
  const [actionsSlot] = useState(() => document.createElement("div"));
  useEffect(() => {
    document.body.append(actionsSlot, slot);
    return () => {
      actionsSlot.remove();
      slot.remove();
    };
  }, [slot, actionsSlot]);
  return (
    <AppBarSlotContext.Provider value={slot}>
      <AppBarActionsSlotContext.Provider value={actionsSlot}>
        {children}
      </AppBarActionsSlotContext.Provider>
    </AppBarSlotContext.Provider>
  );
}
