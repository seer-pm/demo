import { queryClient } from "@/lib/query-client";
import { config } from "@/wagmi";
import { QueryClientProvider } from "@tanstack/react-query";
import React from "react";
import "react-toastify/dist/ReactToastify.css";
import { WagmiProvider } from "wagmi";
import "./styles/app.css";

export default ({ children }: { children: React.ReactNode }) => (
  <WagmiProvider config={config}>
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  </WagmiProvider>
);
