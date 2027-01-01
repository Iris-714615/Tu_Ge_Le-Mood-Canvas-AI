export type AccountDevice = {
  id: string
  label: string
  lastSeenAt: number
  current: boolean
  trusted: boolean
}

export function summarizeDevices(devices: AccountDevice[], now = Date.now()) {
  const active = devices.filter(device => now - device.lastSeenAt <= 30 * 24 * 60 * 60 * 1000)
  return {
    total: devices.length,
    active: active.length,
    current: devices.find(device => device.current)?.label ?? null,
    trusted: devices.filter(device => device.trusted).length,
  }
}

export function revokeOtherDevices(devices: AccountDevice[], currentId: string): AccountDevice[] {
  return devices.map(device => device.id === currentId ? device : { ...device, trusted: false, current: false })
}
