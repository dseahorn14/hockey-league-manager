import { useEffect, useState } from 'react'

export function useTheme() {
  const [theme, setTheme] = useState(() => {
    const saved = localStorage.getItem('hockey-theme')
    if (saved === 'light' || saved === 'dark') return saved
    return window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
  })
  useEffect(() => { document.documentElement.dataset.theme = theme }, [theme])
  function toggle() {
    const next = theme === 'dark' ? 'light' : 'dark'
    localStorage.setItem('hockey-theme', next)
    setTheme(next)
  }
  return { theme, toggle }
}
