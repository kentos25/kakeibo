import { Capacitor, registerPlugin, type PluginListenerHandle } from "@capacitor/core"
import type { CapturedNotification } from "../data/types.ts"

type NotificationQueuePlugin = {
  drain(): Promise<{ items: CapturedNotification[] }>
  isEnabled(): Promise<{ enabled: boolean }>
  openSettings(): Promise<void>
  addListener(eventName: "captured", listener: () => void): Promise<PluginListenerHandle>
}

const queue = registerPlugin<NotificationQueuePlugin>("NotificationQueue")

export function onAndroid(): boolean {
  return Capacitor.isNativePlatform() && Capacitor.getPlatform() === "android"
}

export async function drainNotifications(): Promise<CapturedNotification[]> {
  if (!onAndroid()) return []
  const result = await queue.drain()
  return result.items ?? []
}

export async function notificationAccessEnabled(): Promise<boolean> {
  if (!onAndroid()) return false
  const result = await queue.isEnabled()
  return Boolean(result.enabled)
}

export async function openNotificationSettings(): Promise<void> {
  if (!onAndroid()) return
  await queue.openSettings()
}

export async function listenForCaptures(onCapture: () => void): Promise<() => void> {
  if (!onAndroid()) return () => {}
  const handle = await queue.addListener("captured", onCapture)
  return () => {
    void handle.remove()
  }
}
