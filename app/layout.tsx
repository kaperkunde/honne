import type { Metadata, Viewport } from "next"
import localFont from "next/font/local"
import { headers } from "next/headers"

import { ReportProblemProvider } from "@/components/report-problem"
import { Beacon } from "@/components/stats-beacon"
import { getKaido } from "@/lib/problems/kaido"

import "./globals.css"

const figtree = localFont({
  src: [
    { path: "../assets/fonts/web/Figtree-Regular.woff2", weight: "400" },
    { path: "../assets/fonts/web/Figtree-Medium.woff2", weight: "500" },
    { path: "../assets/fonts/web/Figtree-SemiBold.woff2", weight: "600" },
    { path: "../assets/fonts/web/Figtree-Bold.woff2", weight: "700" },
  ],
  variable: "--font-figtree",
  display: "swap",
})

const zen = localFont({
  src: [
    { path: "../assets/fonts/web/ZenMaruGothic-Medium.woff2", weight: "500" },
    { path: "../assets/fonts/web/ZenMaruGothic-Bold.woff2", weight: "700" },
    { path: "../assets/fonts/web/ZenMaruGothic-Black.woff2", weight: "900" },
  ],
  variable: "--font-zen-maru",
  display: "swap",
})

export const metadata: Metadata = {
  title: {
    default: "Honne: honest answers, privately",
    template: "%s · Honne",
  },
  description:
    "Ask a question, share a private link, and read honest answers that only you can open.",
}

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  colorScheme: "light dark",
}

// Sets data-theme before first paint, from the one thing localStorage keeps.
const THEME_SCRIPT = `try{var t=localStorage.getItem("honne-theme");if(t==="light"||t==="dark")document.documentElement.setAttribute("data-theme",t)}catch(e){}`

export default async function RootLayout({
  children,
}: {
  children: React.ReactNode
}) {
  const nonce = (await headers()).get("x-nonce") ?? undefined
  return (
    <html
      lang="en"
      className={`${figtree.variable} ${zen.variable}`}
      suppressHydrationWarning
    >
      <head>
        <script
          nonce={nonce}
          dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }}
        />
      </head>
      <body>
        <ReportProblemProvider enabled={getKaido().enabled}>
          {children}
        </ReportProblemProvider>
        <Beacon />
      </body>
    </html>
  )
}
