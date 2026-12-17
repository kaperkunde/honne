import "server-only"

import sharp from "sharp"

import { OG_SIZE } from "./og-text"

export const MAX_UPLOAD_BYTES = 2 * 1024 * 1024

export class ImageError extends Error {
  constructor(readonly code: "too_big" | "not_an_image") {
    super(code)
    this.name = "ImageError"
  }
}

function sniff(bytes: Uint8Array): "png" | "jpeg" | null {
  if (
    bytes.length > 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47
  )
    return "png"
  if (
    bytes.length > 3 &&
    bytes[0] === 0xff &&
    bytes[1] === 0xd8 &&
    bytes[2] === 0xff
  )
    return "jpeg"
  return null
}

/**
 * A PNG or JPG under 2 MB, decoded and re-encoded to a 1200x630 JPEG (cover).
 * Re-encoding drops EXIF, ICC, XMP and anything hidden in the file; the
 * orientation is applied first so the picture does not turn.
 */
export async function reencodeUpload(input: Uint8Array): Promise<Buffer> {
  if (input.length > MAX_UPLOAD_BYTES) throw new ImageError("too_big")
  if (!sniff(input)) throw new ImageError("not_an_image")
  try {
    return await sharp(input, { limitInputPixels: 40_000_000 })
      .rotate()
      .resize(OG_SIZE.width, OG_SIZE.height, { fit: "cover" })
      .flatten({ background: "#ffffff" })
      .jpeg({ quality: 86, mozjpeg: true })
      .toBuffer()
  } catch {
    throw new ImageError("not_an_image")
  }
}
