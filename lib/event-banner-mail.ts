export async function buildEventBannerMail(imageUrl?: string | null) {
  const url = String(imageUrl || "").trim()
  if (!url.startsWith("https://")) return null

  return {
    cid: "",
    src: url,
    attachments: [] as never[],
  }
}
