export type PrivacyChoice = 'local_only' | 'account_sync' | 'delete_cloud'

export type PrivacySettings = {
  localOnly: boolean
  syncArtworks: boolean
  syncCorrections: boolean
  analytics: boolean
  retentionDays: number
}

export const defaultPrivacySettings: PrivacySettings = {
  localOnly: true,
  syncArtworks: false,
  syncCorrections: false,
  analytics: false,
  retentionDays: 30,
}

export function applyPrivacyChoice(current: PrivacySettings, choice: PrivacyChoice): PrivacySettings {
  if (choice === 'local_only') return { ...current, localOnly: true, syncArtworks: false, syncCorrections: false, analytics: false }
  if (choice === 'account_sync') return { ...current, localOnly: false, syncArtworks: true, syncCorrections: true }
  return { ...current, syncArtworks: false, syncCorrections: false }
}

export function canSendToServer(settings: PrivacySettings, data: 'artwork' | 'correction' | 'analytics'): boolean {
  if (settings.localOnly) return false
  if (data === 'artwork') return settings.syncArtworks
  if (data === 'correction') return settings.syncCorrections
  return settings.analytics
}

export function exportableData(settings: PrivacySettings) {
  return ['drawings', 'letters', 'settings', ...(settings.syncCorrections ? ['corrections'] : [])]
}
