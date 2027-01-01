import { QueryClientProvider } from "@tanstack/react-query";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import { Toaster } from "sonner";
import { App } from "@/app";
import { queryClient } from "@/lib/api";
import "./index.css";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <BrowserRouter><App /></BrowserRouter>
      <Toaster theme="light" position="top-center" toastOptions={{ style: { fontFamily: "inherit", fontSize: "15px", borderRadius: "16px", color: "var(--color-ink)", border: "1px solid var(--color-line)" } }} />
    </QueryClientProvider>
  </StrictMode>,
);
