import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { backend, type Settings, type Theme } from '../core/backend'

const settingsKey = ['settings']

export const useSettings = () => useQuery({ queryKey: settingsKey, queryFn: backend.getSettings })
export const useAppInfo = () => useQuery({ queryKey: ['app-info'], queryFn: backend.appInfo })
export const useQuota = () => useQuery({ queryKey: ['quota'], queryFn: backend.quota })
export const useConnections = () =>
  useQuery({ queryKey: ['connections'], queryFn: backend.connections })

/** Shows the new theme at once, even if saving it fails. */
export function useSetTheme() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: (theme: Theme) => backend.setSetting('theme', theme),
    onMutate: (theme) =>
      client.setQueryData<Settings>(settingsKey, (old) => old && { ...old, theme }),
  })
}

/** Runs a command that changes data, then loads everything on screen again. */
export function useAction<Input = void, Output = unknown>(
  mutationFn: (input: Input) => Promise<Output>,
) {
  const client = useQueryClient()
  return useMutation({
    mutationFn,
    // Also after a failure: a failed test still uses quota.
    onSettled: () => client.invalidateQueries(),
  })
}
