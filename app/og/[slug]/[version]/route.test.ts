import { beforeEach, describe, expect, it, vi } from "vitest"

const state = vi.hoisted(() => ({
  q: null as null | Record<string, unknown>,
  image: null as null | { mime: string; bytes: Uint8Array },
}))
vi.mock("@/lib/prisma", () => ({
  prisma: {
    question: {
      findUnique: vi.fn(async ({ where }: { where: { slug: string } }) =>
        state.q && state.q.slug === where.slug ? state.q : null,
      ),
    },
    questionImage: { findUnique: vi.fn(async () => state.image) },
  },
}))

import { GET } from "./route"

function png(bytes: Uint8Array) {
  const dv = new DataView(bytes.buffer, bytes.byteOffset)
  return {
    signature: Array.from(bytes.slice(0, 8)),
    width: dv.getUint32(16),
    height: dv.getUint32(20),
  }
}

let n = 0
const call = (slug: string, version = "1") =>
  GET(
    new Request(`http://localhost:3000/og/${slug}/${version}`, {
      headers: { "x-forwarded-for": `10.1.0.${++n}` },
    }),
    {
      params: Promise.resolve({ slug, version }),
    },
  )

beforeEach(() => {
  state.image = null
  state.q = {
    id: "q1",
    slug: "Tk3x9_aQ2m",
    text: "x",
    ogTone: "INDIGO",
    imageMode: "GENERATED",
    imageVersion: 3,
  }
})

describe("GET /og/[slug]/[version]", () => {
  it.each([20, 80, 140, 200])(
    "returns a 1200x630 PNG for a %i-character question",
    async (len) => {
      state.q!.text = `${"word ".repeat(len / 5 - 1)}*last*`.slice(0, len)
      const res = await call("Tk3x9_aQ2m", "3")
      expect(res.status).toBe(200)
      expect(res.headers.get("content-type")).toBe("image/png")
      expect(res.headers.get("cache-control")).toBe(
        "public, max-age=31536000, immutable",
      )
      const bytes = new Uint8Array(await res.arrayBuffer())
      expect(png(bytes)).toEqual({
        signature: [137, 80, 78, 71, 13, 10, 26, 10],
        width: 1200,
        height: 630,
      })
    },
  )

  it.each(["INDIGO", "VERMILION", "SUN", "PAPER"])(
    "renders the %s tone",
    async (tone) => {
      state.q!.ogTone = tone
      state.q!.text = "What is one thing I could do *better* as a teammate? 本"
      const bytes = new Uint8Array(
        await (await call("Tk3x9_aQ2m", "3")).arrayBuffer(),
      )
      expect(png(bytes).width).toBe(1200)
    },
  )

  it("refuses unknown and malformed slugs", async () => {
    expect((await call("zzzzzzzzzz")).status).toBe(404)
    expect((await call("../etc/passwd")).status).toBe(404)
    expect((await call("short")).status).toBe(404)
  })

  it("does not cache an old version for a year", async () => {
    const res = await call("Tk3x9_aQ2m", "1")
    expect(res.headers.get("cache-control")).toBe("public, max-age=300")
  })

  it("serves the stored upload as a JPEG when the question uses one", async () => {
    state.q!.imageMode = "UPLOADED"
    state.image = {
      mime: "image/jpeg",
      bytes: new Uint8Array([0xff, 0xd8, 0xff, 0xd9]),
    }
    const res = await call("Tk3x9_aQ2m", "3")
    expect(res.headers.get("content-type")).toBe("image/jpeg")
    expect(new Uint8Array(await res.arrayBuffer())).toEqual(state.image.bytes)
  })

  it("rate limits one address", async () => {
    const codes: number[] = []
    for (let i = 0; i < 32; i++) {
      const r = await GET(
        new Request("http://localhost:3000/og/x/1", {
          headers: { "x-forwarded-for": "172.16.9.9" },
        }),
        {
          params: Promise.resolve({ slug: "zzzzzzzzzz", version: "1" }),
        },
      )
      codes.push(r.status)
    }
    expect(codes.at(-1)).toBe(429)
  })
})
