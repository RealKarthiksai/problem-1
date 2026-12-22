import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";

export const metadata: Metadata = {
  title: "KLH Handbook Assistant",
  description: "RAG chat over the KLH Academic Handbook (B.Tech AI & DS, Y25)",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>
        <header>
          <h1>KLH Handbook Assistant</h1>
          <nav>
            <Link href="/chat">Chat</Link> | <Link href="/documents">Documents</Link> |{" "}
            <a href="http://localhost:8001/docs" target="_blank" rel="noreferrer">
              API docs
            </a>
          </nav>
          <hr />
        </header>
        <main>{children}</main>
      </body>
    </html>
  );
}
