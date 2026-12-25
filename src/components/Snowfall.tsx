import { useMemo } from 'react'

export function Snowfall({ count = 40 }: { count?: number }) {
  const flakes = useMemo(
    () =>
      Array.from({ length: count }, (_, i) => {
        const size = 2 + Math.random() * 4
        return (
          <span
            key={i}
            style={{
              left: `${Math.random() * 100}%`,
              width: size,
              height: size,
              animationDuration: `${9 + Math.random() * 14}s`,
              animationDelay: `${-Math.random() * 20}s`,
              opacity: 0.25 + Math.random() * 0.5,
            }}
          />
        )
      }),
    [count],
  )
  return <div className="snowfall" aria-hidden="true">{flakes}</div>
}
