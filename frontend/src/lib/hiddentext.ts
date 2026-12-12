// hiddentext.ts takes out the characters that change how text reads without
// showing themselves, for showing a sender, a subject or a file name. A
// right-to-left override turns "invoice" + RLO + "fdp.exe" into what reads as
// "invoiceexe.pdf"; with it gone the name reads as what it is. The backend
// check that raises the warning follows the same rules (internal/phishing,
// hidden.go).

/** Direction controls: the embeddings, overrides and isolates. */
const directionControls = new Set([0x202a, 0x202b, 0x202c, 0x202d, 0x202e, 0x2066, 0x2067, 0x2068, 0x2069])

/** Invisible characters with no business in a name: zero width space, word joiner, soft hyphen, byte order mark. */
const invisible = new Set([0x200b, 0x2060, 0x00ad, 0xfeff])

/** The joiners, which build emoji and spell Persian and Indic text, and only mislead next to a Latin letter or digit. */
const joiners = new Set([0x200c, 0x200d])

function asciiAlnum(ch: string | undefined): boolean {
  return ch !== undefined && /^[A-Za-z0-9]$/.test(ch)
}

/**
 * plainText returns text without direction controls and without the invisible
 * characters used to disguise it. Joiners stay between emoji and in scripts
 * that need them. The direction of what remains is left to dir="auto".
 */
export function plainText(text: string): string {
  const chars = Array.from(text)
  let out = ''
  for (let i = 0; i < chars.length; i++) {
    const code = chars[i].codePointAt(0) ?? 0
    if (directionControls.has(code) || invisible.has(code)) {
      continue
    }
    if (joiners.has(code) && (asciiAlnum(chars[i - 1]) || asciiAlnum(chars[i + 1]))) {
      continue
    }
    out += chars[i]
  }
  return out
}
