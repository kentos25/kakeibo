import { describe, expect, it } from "vitest"
import { PAYPAY_PACKAGE, RAKUTEN_PACKAGE } from "../parse/packages.ts"
import { applyCaptures } from "./applyCaptures.ts"
import type { CapturedNotification, Entry, MerchantRule } from "./types.ts"

const rules: MerchantRule[] = [{ id: "card:セブン-イレブン", method: "card", merchant: "セブン-イレブン", category: "食費" }]

function capture(packageName: string, text: string, postedAt: number, title = "お知らせ"): CapturedNotification {
  return { packageName, title, text, postedAt }
}

describe("applyCaptures", () => {
  it("creates a PayPay draft and ignores the same transaction id", () => {
    const first = capture(PAYPAY_PACKAGE, "取引が完了しました。\n金額：700円\n取引番号：abc\n店舗名：本屋", 1_700_000_000_000)
    const once = applyCaptures([], [], [first])
    const twice = applyCaptures(once, [], [first])
    expect(once).toHaveLength(1)
    expect(once[0]).toMatchObject({ method: "paypay", amount: 700, merchant: "本屋", status: "draft", externalId: "abc" })
    expect(twice).toHaveLength(1)
  })

  it("fills the store name onto the earlier Rakuten draft", () => {
    const usage = capture(RAKUTEN_PACKAGE, "カードのご利用がありました\nご利用金額 1,280円", 1_700_000_000_000)
    const detail = capture(
      RAKUTEN_PACKAGE,
      "ご利用明細\nご利用金額：1,280円\nご利用先：セブン-イレブン",
      1_700_000_000_000 + 3 * 24 * 60 * 60 * 1000,
    )
    const next = applyCaptures([], rules, [detail, usage])
    expect(next).toHaveLength(1)
    expect(next[0]).toMatchObject({ method: "card", merchant: "セブン-イレブン", suggestedCategory: "食費", amount: 1280 })
  })

  it("marks drafts that share an amount across PayPay and the card", () => {
    const postedAt = 1_700_000_000_000
    const next = applyCaptures(
      [],
      [],
      [
        capture(PAYPAY_PACKAGE, "取引が完了しました。\n金額：500円\n取引番号：p1\n店舗名：カフェ", postedAt),
        capture(RAKUTEN_PACKAGE, "カードのご利用がありました\nご利用金額 500円", postedAt + 60_000),
      ],
    )
    expect(next.map((entry) => entry.sameAmount)).toEqual([true, true])
  })

  it("ignores notifications from other apps", () => {
    const other: Entry[] = applyCaptures([], [], [capture("com.example.chat", "金額：1,000円 取引が完了しました。", 1_700_000_000_000)])
    expect(other).toEqual([])
  })
})
