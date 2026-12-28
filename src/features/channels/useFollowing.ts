import { useKnown, useRecords } from '../../app/hooks'

/** The followed channels with their details, when these are loaded. */
export function useFollowing() {
  const watchlist = useRecords('watchlist')
  const watched = watchlist.data ?? []
  const known = useKnown(
    [],
    watched.map((item) => item.channel_id),
  )
  const details = new Map((known.data?.channels ?? []).map((channel) => [channel.id, channel]))
  return {
    watchlist,
    channels: watched.map((item) => ({ watched: item, channel: details.get(item.channel_id) })),
  }
}
