import { describe, expect, it } from "vitest"
import { PAYPAY_PACKAGE, RAKUTEN_PACKAGE } from "../parse/packages.ts"
import { applyCaptures } from "./applyCaptures.ts"
import type { CapturedNotification, Entry, MerchantRule } from "./types.ts"

const rules: MerchantRule[] = [
  { id: "card:セブン-イレブン", method: "card", merchant: "セブン-イレブン", category: "食費" },
  { id: "paypay:家賃", method: "paypay", merchant: "家賃", category: "固定費" },
]

function capture(packageName: string, text: string, postedAt: number, title = "お知らせ"): CapturedNotification {
  return { packageName, title, text, postedAt }
}

describe("applyCaptures", () => {
  it("creates a confirmed PayPay entry and ignores the same transaction id", () => {
    const first = capture(PAYPAY_PACKAGE, "取引が完了しました。\n金額：700円\n取引番号：abc\n店舗名：本屋", 1_700_000_000_000)
    const once = applyCaptures([], [], [first])
    const twice = applyCaptures(once, [], [first])
    expect(once).toHaveLength(1)
    expect(once[0]).toMatchObject({
      method: "paypay",
      amount: 700,
      merchant: "本屋",
      category: null,
      status: "confirmed",
      externalId: "abc",
    })
    expect(twice).toHaveLength(1)
  })

  it("applies a saved category and leaves a fixed-cost rule empty", () => {
    const known = capture(PAYPAY_PACKAGE, "取引が完了しました。\n金額：700円\n取引番号：book\n店舗名：セブン-イレブン", 1_700_000_000_000)
    const rent = capture(PAYPAY_PACKAGE, "取引が完了しました。\n金額：80000円\n取引番号：rent\n店舗名：家賃", 1_700_000_000_000)
    const cardRule: MerchantRule = { id: "paypay:セブン-イレブン", method: "paypay", merchant: "セブン-イレブン", category: "食費" }
    const next = applyCaptures([], [...rules, cardRule], [known, rent])
    expect(next.find((entry) => entry.externalId === "book")?.category).toBe("食費")
    expect(next.find((entry) => entry.externalId === "rent")?.category).toBeNull()
  })

  it("leaves a renamed fixed-cost rule empty", () => {
    const rent = capture(PAYPAY_PACKAGE, "取引が完了しました。\n金額：80000円\n取引番号：rent\n店舗名：家賃", 1_700_000_000_000)
    const next = applyCaptures([], [{ id: "paypay:家賃", method: "paypay", merchant: "家賃", category: "fixed-1" }], [rent], [
      { id: "食費", name: "食費", color: "#eea48c", order: 0 },
      { id: "fixed-1", name: "毎月", color: "#ebc97a", order: 1, role: "fixed" },
    ])
    expect(next[0]?.category).toBeNull()
    expect(next[0]?.suggestedCategory).toBe("fixed-1")
  })

  it("fills the store name onto the earlier Rakuten entry", () => {
    const usage = capture(RAKUTEN_PACKAGE, "カードのご利用がありました\nご利用金額 1,280円", 1_700_000_000_000)
    const detail = capture(
      RAKUTEN_PACKAGE,
      "ご利用明細\nご利用金額：1,280円\nご利用先：セブン-イレブン",
      1_700_000_000_000 + 3 * 24 * 60 * 60 * 1000,
    )
    const next = applyCaptures([], rules, [detail, usage])
    expect(next).toHaveLength(1)
    expect(next[0]).toMatchObject({
      method: "card",
      merchant: "セブン-イレブン",
      category: "食費",
      suggestedCategory: "食費",
      status: "confirmed",
      amount: 1280,
    })
  })

  it("does not put a Rakuten store name on a manual entry", () => {
    const manual: Entry = {
      id: "hand",
      amount: 1280,
      direction: "expense",
      method: "card",
      category: null,
      suggestedCategory: null,
      merchant: "",
      memo: "",
      occurredAt: new Date(1_700_000_000_000).toISOString(),
      status: "confirmed",
      source: "manual",
      externalId: null,
      sameAmount: false,
      fixedCustomized: false,
    }
    const detail = capture(
      RAKUTEN_PACKAGE,
      "ご利用明細\nご利用金額：1,280円\nご利用先：セブン-イレブン",
      1_700_000_000_000 + 60_000,
    )
    const next = applyCaptures([manual], rules, [detail])
    expect(next.find((entry) => entry.id === "hand")?.merchant).toBe("")
    expect(next).toHaveLength(2)
  })

  it("marks entries that share an amount across PayPay and the card", () => {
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

  it("does not add a second card entry for the same amount moments later", () => {
    const postedAt = 1_700_000_000_000
    const first = capture(RAKUTEN_PACKAGE, "カードのご利用がありました\nご利用金額 500円", postedAt)
    const second = capture(RAKUTEN_PACKAGE, "カードのご利用がありました\nご利用金額 500円", postedAt + 60_000)
    expect(applyCaptures([], [], [first, second])).toHaveLength(1)
  })

  it("ignores notifications from other apps", () => {
    const other: Entry[] = applyCaptures([], [], [capture("com.example.chat", "金額：1,000円 取引が完了しました。", 1_700_000_000_000)])
    expect(other).toEqual([])
  })
})
