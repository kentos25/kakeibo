import { describe, expect, it } from "vitest"
import type { MerchantRule } from "../data/types.ts"
import { paymentsFromPayPayCsv } from "./paypayCsv.ts"

const csv = `\uFEFF取引日,出金金額（円）,入金金額（円）,海外出金金額,通貨,変換レート（円）,利用国,取引内容,取引先,取引方法,支払い区分,利用者,取引番号
2024/06/03 11:28,"1,000",,,,,,支払い,テストカレー,PayPay残高,一回払い,本人,123
2024/06/04 09:00,"5,000",,,,,,チャージ,PayPay銀行,,,456
2024/06/05 12:00,,"800",,,,,返金,テストカレー,PayPay残高,,,789
2024/06/03 11:28,"1,000",,,,,,支払い,テストカレー,PayPay残高,一回払い,本人,123
`

const rules: MerchantRule[] = [
  { id: "paypay:テストカレー", method: "paypay", merchant: "テストカレー", category: "食費" },
]

describe("paymentsFromPayPayCsv", () => {
  it("imports payments and refunds, and skips charges and duplicate ids", () => {
    const imported = paymentsFromPayPayCsv(csv, rules, new Set())
    expect(imported.result).toEqual({ added: 2, duplicates: 1, ignored: 1 })
    expect(imported.entries.map((entry) => [entry.direction, entry.amount, entry.category, entry.externalId])).toEqual([
      ["expense", 1000, "食費", "123"],
      ["refund", 800, "食費", "789"],
    ])
  })

  it("rejects a file that is not a PayPay history export", () => {
    expect(() => paymentsFromPayPayCsv("日付,金額\n2024/06/03,100", [], new Set())).toThrow(/PayPay/)
  })

  it("leaves a payment uncategorized when その他 is gone and no rule matches", () => {
    const imported = paymentsFromPayPayCsv(csv, [], new Set(), [
      { id: "食費", name: "食費", color: "#eea48c", order: 0 },
    ])
    expect(imported.entries[0]?.category).toBeNull()
  })
})
