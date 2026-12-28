/** A small line for one number over time. The text says the same in words. */
export function Sparkline({ values, label }: { values: readonly number[]; label: string }) {
  if (values.length < 2) return null
  const [width, height] = [260, 56]
  const low = Math.min(...values)
  const range = Math.max(...values) - low || 1
  const points = values.map((value, index) => {
    const x = (index / (values.length - 1)) * (width - 8) + 4
    const y = height - 6 - ((value - low) / range) * (height - 12)
    return `${x.toFixed(1)},${y.toFixed(1)}`
  })
  return (
    <figure>
      <svg viewBox={`0 0 ${width} ${height}`} role="img" aria-label={label} className="w-64">
        <polyline
          points={points.join(' ')}
          fill="none"
          stroke="var(--accent)"
          strokeWidth="2"
          strokeLinejoin="round"
        />
      </svg>
      <figcaption className="text-muted text-sm">{label}</figcaption>
    </figure>
  )
}
