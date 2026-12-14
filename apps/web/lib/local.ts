import { useState, useEffect } from "react"
export function useLocal<T>(key: string, initial: T) {
  const [value, set] = useState(initial)
  useEffect(() => {
    function load() {
      const raw = localStorage.getItem(key)
      if (raw) set(JSON.parse(raw))
    }
    load()
    window.addEventListener("storage", load)
    return () => window.removeEventListener("storage", load)
  }, [key])
  return [
    value,
    (next: T) => {
      localStorage.setItem(key, JSON.stringify(next))
      set(next)
      window.dispatchEvent(new Event("storage"))
    },
  ] as const
}
