import type { Metadata } from "next";
import { Archivo } from "next/font/google";
import Link from "next/link";
import "./globals.css";

const archivo = Archivo({ variable: "--font-archivo", subsets: ["latin"] });

export const metadata: Metadata = {
  title: { default: "Still Plugged: is this startup still active?", template: "%s | Still Plugged" },
  description: "Look up an early-stage startup and see when it was last publicly active, with a source for every date.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${archivo.variable} h-full antialiased`}>
      <body className="flex min-h-full flex-col">
        <header className="bg-plug text-black">
          <div className="mx-auto max-w-3xl px-5 py-4">
            <Link href="/" className="text-lg font-extrabold focus-visible:outline-4 focus-visible:outline-black">
              Still Plugged
            </Link>
          </div>
        </header>
        <main className="flex-1">{children}</main>
        <footer className="mx-auto w-full max-w-3xl px-5 py-10 text-sm text-muted">
          Built from public pages. We do not judge whether a startup is good, and we do not read LinkedIn profiles.
          Company list from Y Combinator, with which this site is not affiliated.
        </footer>
      </body>
    </html>
  );
}
