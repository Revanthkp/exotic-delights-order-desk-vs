import { createFileRoute, redirect } from "@tanstack/react-router";

import { pageHead } from "@/lib/head";

// The app is private: the home address goes straight to the dashboard, which asks for sign-in.
export const Route = createFileRoute("/")({
  head: () => pageHead("Order Management", "Private order management for Exotic Delights."),
  beforeLoad: () => {
    throw redirect({ to: "/dashboard" });
  },
});
