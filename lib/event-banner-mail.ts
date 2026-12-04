import jpeg from "jpeg-js"

const BANNER_CID = "event-banner"
const MAX_WIDTH = 560

function shrinkJpeg(content: Buffer) {
  const decoded = jpeg.decode(content, { useTArray: true, formatAsRGBA: true })
  const scale = decoded.width > MAX_WIDTH ? MAX_WIDTH / decoded.width : 1
  const width = Math.max(1, Math.round(decoded.width * scale))
  const height = Math.max(1, Math.round(decoded.height * scale))
  const source = decoded.data
  const data = new Uint8Array(width * height * 4)

  for (let y = 0; y < height; y++) {
    const sourceY = Math.min(decoded.height - 1, Math.floor(y / scale))
    for (let x = 0; x < width; x++) {
      const sourceX = Math.min(decoded.width - 1, Math.floor(x / scale))
      const from = (sourceY * decoded.width + sourceX) * 4
      const to = (y * width + x) * 4
      data[to] = source[from]
      data[to + 1] = source[from + 1]
      data[to + 2] = source[from + 2]
      data[to + 3] = source[from + 3]
    }
  }

  return Buffer.from(jpeg.encode({ data, width, height }, 55).data)
}

export async function buildEventBannerMail(imageUrl?: string | null) {
  const url = String(imageUrl || "").trim()
  if (!url.startsWith("http")) return null

  try {
    const response = await fetch(url)
    if (!response.ok) return null
    const contentType = (response.headers.get("content-type") || "image/jpeg").split(";")[0]
    const content = Buffer.from(await response.arrayBuffer())
    if (!content.length) return null
    let image = content
    let type = contentType
    if (contentType.includes("jpeg") || contentType.includes("jpg") || content[0] === 0xff) {
      try {
        image = shrinkJpeg(content)
        type = "image/jpeg"
      } catch (error) {
        console.error("Banner resize failed:", error)
      }
    }
    if (image.length > 90000) {
      return { cid: "", src: url, attachments: [] }
    }

    return {
      cid: BANNER_CID,
      src: `cid:${BANNER_CID}`,
      attachments: [
        {
          filename: "event-banner.jpg",
          content: image,
          cid: BANNER_CID,
          contentType: type,
          contentDisposition: "inline" as const,
        },
      ],
    }
  } catch (error) {
    console.error("Event banner fetch failed:", error)
    return {
      cid: "",
      src: url,
      attachments: [],
    }
  }
}
