import sharp from "sharp"
import { describe, expect, it } from "vitest"

import { ImageError, reencodeUpload } from "./image"

async function jpegWithExif(w = 3000, h = 1000) {
  return sharp({
    create: { width: w, height: h, channels: 3, background: "#28496f" },
  })
    .withExif({ IFD0: { Copyright: "secret-gps-owner", Artist: "Somebody" } })
    .jpeg()
    .toBuffer()
}

describe("upload re-encoding", () => {
  it("resizes to 1200x630 and drops EXIF", async () => {
    const input = await jpegWithExif()
    expect((await sharp(input).metadata()).exif).toBeDefined()
    expect(input.includes(Buffer.from("secret-gps-owner"))).toBe(true)
    const out = await reencodeUpload(input)
    const meta = await sharp(out).metadata()
    expect(meta.format).toBe("jpeg")
    expect([meta.width, meta.height]).toEqual([1200, 630])
    expect(meta.exif).toBeUndefined()
    expect(out.includes(Buffer.from("secret-gps-owner"))).toBe(false)
    expect(out.includes(Buffer.from("Somebody"))).toBe(false)
  })

  it("accepts a PNG and flattens its alpha", async () => {
    const png = await sharp({
      create: {
        width: 800,
        height: 800,
        channels: 4,
        background: { r: 0, g: 0, b: 0, alpha: 0.5 },
      },
    })
      .png()
      .toBuffer()
    const meta = await sharp(await reencodeUpload(png)).metadata()
    expect([meta.format, meta.width, meta.height]).toEqual(["jpeg", 1200, 630])
  })

  it("refuses non-images, even with an image name, and big files", async () => {
    await expect(
      reencodeUpload(new TextEncoder().encode("<svg onload=alert(1)>")),
    ).rejects.toMatchObject({ code: "not_an_image" })
    await expect(
      reencodeUpload(new Uint8Array([0xff, 0xd8, 0xff, 1, 2, 3, 4])),
    ).rejects.toBeInstanceOf(ImageError)
    await expect(
      reencodeUpload(new Uint8Array(2 * 1024 * 1024 + 1)),
    ).rejects.toMatchObject({ code: "too_big" })
  })
})
