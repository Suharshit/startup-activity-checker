import type { Metadata } from "next";
import { Schibsted_Grotesk } from "next/font/google";
import Link from "next/link";
import { Light } from "@/components/light";
import "./globals.css";

const schibsted = Schibsted_Grotesk({ variable: "--font-schibsted", subsets: ["latin"] });

export const metadata: Metadata = {
  title: { default: "Still Plugged: is this startup still active?", template: "%s | Still Plugged" },
  description: "Look up an early-stage startup and see when it was last publicly active, with a source for every date.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${schibsted.variable} h-full antialiased`}>
      <body className="flex min-h-full flex-col">
        <header className="gutter bg-band py-6">
          <Link href="/" className="inline-flex min-h-11 items-center gap-2.5 text-[1.1875rem] font-bold">
            <Light label="active_now" className="size-4" />
            Still Plugged
          </Link>
        </header>
        <main className="flex-1">{children}</main>
        <footer className="gutter py-10 text-sm text-muted">
          <p className="max-w-160">
            Built from public pages. We do not judge whether a startup is good, and we do not read LinkedIn profiles.
            Company list from Y Combinator, with which this site is not affiliated.
          </p>
        </footer>
      </body>
    </html>
  );
}
