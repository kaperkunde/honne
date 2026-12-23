import type { Metadata } from "next"

import { ErrorPage } from "@/components/error-page"

export const metadata: Metadata = { title: "Not found" }

export default function NotFound() {
  return (
    <ErrorPage
      title="This page could not be found"
      text="The link may be incomplete, or the person who made it has deleted or replaced it."
    />
  )
}
