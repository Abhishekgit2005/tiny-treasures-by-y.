import { useEffect } from 'react'

export function useTitle(title) {
  useEffect(() => {
    document.title = title ? `${title} | Tiny Treasures by Y` : 'Tiny Treasures by Y | Handmade art'
  }, [title])
}
