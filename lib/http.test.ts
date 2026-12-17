import { describe, expect, it } from "vitest"

import { readBodyBytes, readBodyText, readJson } from "@/lib/http"

function streamed(chunks: Uint8Array[], headers: HeadersInit = {}) {
  let i = 0
  const body = new ReadableStream<Uint8Array>({
    pull(controller) {
      if (i < chunks.length) controller.enqueue(chunks[i++])
      else controller.close()
    },
  })
  return new Request("http://localhost/x", {
    method: "POST",
    body,
    headers,
    // @ts-expect-error Node needs this for a streamed body
    duplex: "half",
  })
}

describe("body caps", () => {
  it("refuses a declared length over the cap without reading", async () => {
    const req = new Request("http://localhost/x", {
      method: "POST",
      body: "x",
      headers: { "content-length": "999999" },
    })
    expect(await readBodyText(req, 1024)).toBeNull()
  })

  it("stops a chunked body with no length once it passes the cap", async () => {
    const chunk = new Uint8Array(400)
    const req = streamed([chunk, chunk, chunk, chunk])
    expect(await readBodyBytes(req, 1000)).toBeNull()
  })

  it("counts bytes, not characters", async () => {
    const req = new Request("http://localhost/x", {
      method: "POST",
      body: JSON.stringify({ a: "é".repeat(600) }),
    })
    expect(await readBodyText(req, 1000)).toBeNull()
  })

  it("reads a body inside the cap", async () => {
    const req = new Request("http://localhost/x", {
      method: "POST",
      body: JSON.stringify({ a: 1 }),
    })
    expect(await readJson(req, 1024)).toEqual({ a: 1 })
  })
})
