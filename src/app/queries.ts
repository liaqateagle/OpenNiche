import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { backend, type Settings } from '../core/backend'

export const settingsKey = ['settings']

export const useSettings = () => useQuery({ queryKey: settingsKey, queryFn: backend.getSettings })

export const useAppInfo = () => useQuery({ queryKey: ['app-info'], queryFn: backend.appInfo })

/** Shows the new theme at once, even if saving it fails. */
export function useSetTheme() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: (theme: Settings['theme']) => backend.setSetting('theme', theme),
    onMutate: (theme) =>
      client.setQueryData<Settings>(settingsKey, (old) => old && { ...old, theme }),
  })
}
