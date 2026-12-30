import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

import { signIn } from "@/api/auth";
import { App } from "@/App";
import { AuthProvider } from "@/auth/auth-context";
import "@/index.css";
import "@/styles/design.css";
import { startMotion } from "@/lib/motion";

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      refetchOnWindowFocus: false,
      retry: 1,
    },
  },
});

startMotion();

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <AuthProvider signIn={signIn}>
        <App />
      </AuthProvider>
    </QueryClientProvider>
  </StrictMode>,
);
