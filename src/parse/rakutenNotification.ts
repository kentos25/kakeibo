import { fieldAfter, normalizeDigits, parseYen } from "./money.ts"

export type ParsedRakuten = {
  kind: "usage" | "detail"
  amount: number
  merchant: string
  occurredAt: string
}

export function parseRakutenNotification(input: {
  title: string
  text: string
  postedAt: number
}): ParsedRakuten | null {
  if (!Number.isFinite(input.postedAt)) return null
  const blob = normalizeDigits(`${input.title}\n${input.text}`)
  if (/認証|ログイン|パスワード/.test(blob)) return null
  const amount = parseYen(blob)
  if (!amount) return null
  const aboutSpending = /カードのご利用|ご利用金額|利用金額|ご利用明細|明細/.test(blob)
  if (!aboutSpending) return null
  const merchant = fieldAfter(blob, "ご利用先") || fieldAfter(blob, "利用先") || fieldAfter(blob, "店舗名")
  const kind = /明細/.test(blob) && merchant ? "detail" : "usage"
  return {
    kind,
    amount,
    merchant,
    occurredAt: new Date(input.postedAt).toISOString(),
  }
}
