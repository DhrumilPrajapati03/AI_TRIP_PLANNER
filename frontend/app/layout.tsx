import type { Metadata } from "next";
import { headers } from "next/headers";
import { Bricolage_Grotesque } from "next/font/google";
import "./globals.css";

// Self-hosted at build time, so the font CSP stays font-src 'self'.
const brand = Bricolage_Grotesque({ subsets: ["latin"], variable: "--font-bricolage", display: "swap" });

export const metadata: Metadata = {
  title: "Trip Planner: the whole trip from one message",
  description: "Describe a trip in your own words and get a day-by-day plan with the full route on a map, stays at your budget, drive times and an estimated total.",
  openGraph: {
    title: "Trip Planner",
    description: "Describe the trip. Get the route, the stays and the costs.",
    type: "website",
  },
};

// Runs during HTML parsing, before first paint: saved choice first, then the system setting.
const THEME_SCRIPT = `(function(){try{var t=localStorage.getItem("trip-planner:theme");if(t!=="light"&&t!=="dark")t=matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light";document.documentElement.classList.toggle("dark",t==="dark")}catch(e){}})()`;

export default async function RootLayout({ children }: LayoutProps<"/">) {
  const nonce = (await headers()).get("x-nonce") ?? undefined;
  return (
    <html lang="en" className={`${brand.variable} h-full antialiased`} suppressHydrationWarning>
      <head>
        <script nonce={nonce} dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
      </head>
      <body className="min-h-full flex flex-col">{children}</body>
    </html>
  );
}
