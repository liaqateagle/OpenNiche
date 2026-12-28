/**
 * Turns the address of a YouTube page into an `openniche://` address.
 * Only the ID or handle is used. Returns null for every other page.
 */
export function toAppAddress(address) {
  let url
  try {
    url = new URL(address)
  } catch {
    return null
  }
  const { hostname, pathname, searchParams, protocol } = url
  const youtube = hostname === 'youtube.com' || hostname.endsWith('.youtube.com')
  if (protocol !== 'https:' || !youtube) return null

  const [first = '', second = ''] = pathname.split('/').filter(Boolean)
  const video =
    first === 'watch' ? searchParams.get('v') : ['shorts', 'live'].includes(first) && second
  if (video && /^[\w-]{11}$/.test(video)) return `openniche://video/${video}`
  if (first === 'channel' && /^UC[\w-]{22}$/.test(second)) return `openniche://channel/${second}`
  if (first.startsWith('@'))
    return `openniche://handle/${encodeURIComponent(decodeURIComponent(first))}`
  return null
}
