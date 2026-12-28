import { expect, it } from 'vitest'
// @ts-expect-error The extension is plain JavaScript without a build step.
import { toAppAddress } from '../../extension/address.js'

const send = toAppAddress as (address: string) => string | null

it('the extension sends only IDs and handles from YouTube', () => {
  const channel = 'UC_x5XG1OV2P6uZZ5FSM9Ttw'
  for (const [address, expected] of [
    ['https://www.youtube.com/watch?v=dQw4w9WgXcQ&list=secret', 'openniche://video/dQw4w9WgXcQ'],
    ['https://www.youtube.com/shorts/dQw4w9WgXcQ', 'openniche://video/dQw4w9WgXcQ'],
    [`https://www.youtube.com/channel/${channel}/videos`, `openniche://channel/${channel}`],
    ['https://m.youtube.com/@name/videos', 'openniche://handle/%40name'],
    ['https://www.youtube.com/', null],
    ['https://www.youtube.com/watch?v=bad', null],
    ['https://youtube.com.example.com/watch?v=dQw4w9WgXcQ', null],
    ['http://www.youtube.com/watch?v=dQw4w9WgXcQ', null],
    ['not an address', null],
  ] as const) {
    expect(send(address)).toBe(expected)
  }
})
