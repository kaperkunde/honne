"use client"

import { StatsBeacon } from "@kaperkunde/stats/client"
import { usePathname } from "next/navigation"

import { isAnswererPath, templatePath } from "@/lib/stats/paths"

/**
 * Cookie-free page views, by route template only (never the real address).
 * The public question page is recorded by the server instead, without a
 * visitor number, so no beacon runs there.
 */
export function Beacon() {
  const template = templatePath(usePathname())
  if (!template || isAnswererPath(template)) return null
  const step =
    template === "/"
      ? "landing"
      : template === "/sign-up"
        ? "signup_started"
        : null
  return (
    <StatsBeacon
      path={template}
      refParams={[]}
      funnel={step ? { key: "signup", step } : undefined}
    />
  )
}
