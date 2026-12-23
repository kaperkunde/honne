"use client"

import { ErrorPage } from "@/components/error-page"

/** A page that failed on the server or in the browser. The error itself is not shown. */
export default function ErrorBoundary() {
  return (
    <ErrorPage
      title="Something went wrong"
      text="This page could not be shown. Try again in a moment."
      action={
        <button
          type="button"
          className="btn btn-primary"
          onClick={() => window.location.reload()}
        >
          Try again
        </button>
      }
    />
  )
}
