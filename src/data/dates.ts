export function monthKey(date: Date): string {
  const month = String(date.getMonth() + 1).padStart(2, "0")
  return `${date.getFullYear()}-${month}`
}

export function shiftMonth(key: string, delta: number): string {
  const [year, month] = key.split("-").map(Number)
  return monthKey(new Date(year, month - 1 + delta, 1))
}

export function formatMonthLabel(key: string): string {
  const [year, month] = key.split("-")
  return `${year}年${Number(month)}月`
}

export function isFutureMonth(key: string, today = new Date()): boolean {
  return key > monthKey(today)
}

export function formatYen(amount: number): string {
  return `${amount.toLocaleString("ja-JP")}円`
}

export function formatDay(iso: string): string {
  const date = new Date(iso)
  const month = String(date.getMonth() + 1).padStart(2, "0")
  const day = String(date.getDate()).padStart(2, "0")
  return `${month}/${day}`
}

export function formatClock(iso: string): string {
  const date = new Date(iso)
  const hours = String(date.getHours()).padStart(2, "0")
  const minutes = String(date.getMinutes()).padStart(2, "0")
  return `${hours}:${minutes}`
}

export function formatWhen(iso: string): string {
  return `${formatDay(iso)} ${formatClock(iso)}`
}

export function formatDateTime(iso: string): string {
  const date = new Date(iso)
  const month = String(date.getMonth() + 1).padStart(2, "0")
  const day = String(date.getDate()).padStart(2, "0")
  const hours = String(date.getHours()).padStart(2, "0")
  const minutes = String(date.getMinutes()).padStart(2, "0")
  return `${date.getFullYear()}/${month}/${day} ${hours}:${minutes}`
}

export function entryInMonth(iso: string, key: string): boolean {
  return monthKey(new Date(iso)) === key
}
