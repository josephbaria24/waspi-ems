const SUFFIXES: Record<string, string> = {
  jr: "Jr.",
  sr: "Sr.",
  ii: "II",
  iii: "III",
  iv: "IV",
  v: "V",
  vi: "VI",
  vii: "VII",
  viii: "VIII",
  ix: "IX",
  x: "X",
  esq: "Esq.",
}

const PARTICLES = new Set(["de", "del", "dela", "la", "las", "los", "san", "santa", "sto", "sta", "von", "van", "da", "dos", "das"])

function cleanToken(value: string) {
  return value.toLowerCase().replace(/[.,]/g, "")
}

function titleWord(word: string, forceCapital: boolean) {
  const parts = word.split("-").filter(Boolean)
  return parts
    .map((part, index) => {
      const lower = part.toLowerCase()
      if (!forceCapital && index === 0 && PARTICLES.has(lower)) return lower
      if (lower.startsWith("mc") && lower.length > 2) {
        return `Mc${lower.charAt(2).toUpperCase()}${lower.slice(3)}`
      }
      return `${lower.charAt(0).toUpperCase()}${lower.slice(1)}`
    })
    .join("-")
}

function titleName(value: string) {
  const words = value.trim().split(/\s+/).filter(Boolean)
  return words.map((word, index) => titleWord(word, index === 0)).join(" ")
}

function takeSuffix(lastName: string) {
  const words = lastName.trim().split(/\s+/).filter(Boolean)
  const suffix: string[] = []
  while (words.length > 1) {
    const token = cleanToken(words[words.length - 1])
    if (!SUFFIXES[token]) break
    suffix.unshift(SUFFIXES[token])
    words.pop()
  }
  return { lastName: words.join(" "), suffix: suffix.join(" ") }
}

export function formatCertificateName(input: {
  firstName?: string | null
  middleName?: string | null
  lastName?: string | null
}) {
  const { lastName, suffix } = takeSuffix(String(input.lastName || ""))
  const first = titleName(String(input.firstName || ""))
  const last = titleName(lastName)
  const middleSource = String(input.middleName || "").replace(/\./g, "").trim()
  const initial = /[A-Za-z]/.test(middleSource.charAt(0)) ? `${middleSource.charAt(0).toUpperCase()}.` : ""

  return [first, initial, last, suffix].filter(Boolean).join(" ")
}
