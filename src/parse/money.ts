const MAX_DIGITS = 7

export function normalizeDigits(value: string): string {
  return value
    .replace(/[０-９]/g, (char) => String.fromCharCode(char.charCodeAt(0) - 0xfee0))
    .replace(/，/g, ",")
}

export function parseYen(value: string): number | null {
  const text = normalizeDigits(value)
  const labeled = text.match(/(?:ご利用金額|利用金額|変更後の金額|金額)\s*[:：]?\s*[¥￥]?\s*([0-9][0-9,]*)/)
  const refund = text.match(/([0-9][0-9,]*)\s*円の返金/)
  const yen = text.match(/[¥￥]\s*([0-9][0-9,]*)/)
  const plain = text.match(/([0-9][0-9,]*)\s*円/)
  const raw = labeled?.[1] ?? refund?.[1] ?? yen?.[1] ?? plain?.[1]
  if (!raw) return null
  const amount = Number(raw.replace(/,/g, ""))
  if (!Number.isInteger(amount) || amount <= 0) return null
  return amount
}

export function fieldAfter(text: string, label: string): string {
  const match = text.match(new RegExp(`${label}\\s*[:：]\\s*([^\\n]+)`))
  return match?.[1]?.trim() ?? ""
}

export function pushDigits(current: number, digits: string): number {
  const base = current === 0 ? "" : String(current)
  const next = `${base}${digits}`.replace(/^0+/, "")
  if (!next) return 0
  if (next.length > MAX_DIGITS) return current
  return Number(next)
}

export function backspaceDigits(current: number): number {
  const text = String(current).slice(0, -1)
  return text ? Number(text) : 0
}
