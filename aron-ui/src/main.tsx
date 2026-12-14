import { FluentProvider } from "@fluentui/react-components";
import { MutationCache, QueryCache, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import React from "react";
import ReactDOM from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import App from "./App";
import { reportApiError } from "./errors/apiErrors";
import ErrorBoundary from "./errors/ErrorBoundary";
import "./i18n";
import "./index.css";
import { OrdersProvider } from "./orders/OrdersProvider";
import { serverContextPath } from "./serverContext";
import { aronTheme } from "./theme";

// every failed request surfaces visibly (ApiErrorBar) - never swallowed silently
const queryClient = new QueryClient({
  queryCache: new QueryCache({ onError: reportApiError }),
  mutationCache: new MutationCache({ onError: reportApiError }),
});

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    {/* the provider renders a div of its own; it has to carry the viewport
        height too, or the frame below it has nothing to measure against */}
    <FluentProvider theme={aronTheme} style={{ height: "100%" }}>
      <ErrorBoundary>
        <QueryClientProvider client={queryClient}>
          <BrowserRouter basename={serverContextPath}>
            <OrdersProvider>
              <App />
            </OrdersProvider>
          </BrowserRouter>
        </QueryClientProvider>
      </ErrorBoundary>
    </FluentProvider>
  </React.StrictMode>,
);
