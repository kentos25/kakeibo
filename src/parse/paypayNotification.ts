import type { Direction } from "../data/types.ts"
import { fieldAfter, normalizeDigits, parseYen } from "./money.ts"

export type ParsedPayPay = {
  direction: Direction
  amount: number
  merchant: string
  externalId: string | null
  occurredAt: string
}

const SKIP = /失敗|キャンセル|取消|チャージ|送金|送(?:り|っ)|受け取り|受け取|届いて|認証|ログイン|パスワード|ワンタイム/

export function parsePayPayNotification(input: {
  title: string
  text: string
  postedAt: number
}): ParsedPayPay | null {
  if (!Number.isFinite(input.postedAt)) return null
  const blob = normalizeDigits(`${input.title}\n${input.text}`)
  const occurredAt = new Date(input.postedAt).toISOString()
  const externalId = fieldAfter(blob, "取引番号") || null
  const merchant = fieldAfter(blob, "店舗名")

  if (/返金/.test(blob)) {
    const amount = parseYen(blob)
    if (!amount) return null
    return { direction: "refund", amount, merchant, externalId, occurredAt }
  }

  if (SKIP.test(blob)) return null
  if (!/取引が完了|支払いが完了/.test(blob)) return null
  const amount = parseYen(blob)
  if (!amount) return null
  return { direction: "expense", amount, merchant, externalId, occurredAt }
}
