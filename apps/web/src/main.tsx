import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { RouterProvider } from "@tanstack/react-router";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { Toaster } from "sonner";
import { ApiClientError } from "@wasiyuq/api-client";
import { createAppRouter } from "./router";
import "@fontsource-variable/inter";
import "./index.css";

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      // Repeating the request does not fix a client error (signed out, forbidden, not found).
      retry: (count, error) => !(error instanceof ApiClientError && error.status >= 400 && error.status < 500) && count < 2,
      refetchOnWindowFocus: true,
    },
  },
});
const router = createAppRouter(queryClient);

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
      <Toaster position="top-center" toastOptions={{ classNames: { toast: "!rounded-2xl !border-border !font-sans !shadow-lift", success: "[&_[data-icon]]:!text-success", error: "[&_[data-icon]]:!text-destructive" } }} />
    </QueryClientProvider>
  </StrictMode>,
);
