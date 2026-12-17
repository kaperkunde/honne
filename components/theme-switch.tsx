"use client"

import { useEffect, useState } from "react"

type Choice = "system" | "light" | "dark"
const ORDER: Choice[] = ["system", "light", "dark"]
const LABEL: Record<Choice, string> = {
  system: "system",
  light: "light",
  dark: "dark",
}

function read(): Choice {
  try {
    const v = localStorage.getItem("honne-theme")
    return v === "light" || v === "dark" ? v : "system"
  } catch {
    return "system"
  }
}

function apply(choice: Choice) {
  const root = document.documentElement
  if (choice === "system") root.removeAttribute("data-theme")
  else root.setAttribute("data-theme", choice)
  try {
    if (choice === "system") localStorage.removeItem("honne-theme")
    else localStorage.setItem("honne-theme", choice)
  } catch {
    // Private window: the choice lasts for this page only.
  }
}

/** Follows the system; one click cycles system, light, dark. Stored in localStorage only. */
export function ThemeSwitch() {
  const [choice, setChoice] = useState<Choice>("system")
  useEffect(() => {
    // Read after hydration so server and client markup match.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setChoice(read())
  }, [])
  return (
    <button
      type="button"
      className="theme-switch"
      onClick={() => {
        const next = ORDER[(ORDER.indexOf(choice) + 1) % ORDER.length]
        setChoice(next)
        apply(next)
      }}
      aria-label={`Theme: ${LABEL[choice]}. Press to change.`}
    >
      Theme: {LABEL[choice]}
    </button>
  )
}
