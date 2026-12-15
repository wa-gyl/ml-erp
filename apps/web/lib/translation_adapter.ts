import support from "@/mocks/support.json"

export type Language = "pt-BR" | "zh-CN"
export const detect = (text: string): Language => (/[\u3400-\u9fff]/.test(text) ? "zh-CN" : "pt-BR")

// Offline fixture dictionary. Never present unknown text as a successful translation.
export function translate(text: string, from: Language, to: Language): string | null {
  if (from === to) return text
  const source = from === "pt-BR" ? 0 : 1
  function lookup(value: string) {
    return support.phrases.find((pair) => pair[source].toLowerCase() === value.toLowerCase())?.[1 - source]
  }
  const exact = lookup(text.trim())
  if (exact) return exact
  const punctuation = source ? ["。！？；，", ".!?;,"] : [".!?;,", "。！？；，"]
  const parts = text
    .trim()
    .split(/([。！？；，.!?;,])/)
    .map((word) => {
      const part = word.trim()
      if (!part) return ""
      const index = punctuation[0].indexOf(part)
      return index < 0 ? lookup(part) : punctuation[1][index] + (source ? " " : "")
    })
  return parts.includes(undefined) ? null : parts.join("").trim()
}
