import type { Metadata } from "next";
import type { ReactNode } from "react";

export const metadata: Metadata = {
  title: "ScopeGuard — B2B Pre-Sales Governance",
  description: "Pre-sales scope analysis, quoting guardrails, and approval workflows.",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
