import { describe, expect, it } from "vitest"
import { parseYen } from "./money.ts"
import { parsePayPayNotification } from "./paypayNotification.ts"

const postedAt = Date.parse("2026-04-20T03:00:00.000Z")

describe("parseYen", () => {
  it("reads labeled amounts with commas", () => {
    expect(parseYen("金額：1,280円")).toBe(1280)
    expect(parseYen("金額: ￥1,000")).toBe(1000)
  })
})

describe("parsePayPayNotification", () => {
  it("reads a completed store payment", () => {
    const parsed = parsePayPayNotification({
      title: "PayPay",
      text: "取引が完了しました。\n金額：1,000円\n取引番号：123456789012345\n店舗名：テストカレー",
      postedAt,
    })
    expect(parsed).toMatchObject({
      direction: "expense",
      amount: 1000,
      merchant: "テストカレー",
      externalId: "123456789012345",
    })
  })

  it("reads a card-style completion notice", () => {
    const parsed = parsePayPayNotification({
      title: "支払いが完了しました。",
      text: "店舗名：PayPay商店\n金額: 1,000円",
      postedAt,
    })
    expect(parsed).toMatchObject({ direction: "expense", amount: 1000, merchant: "PayPay商店" })
  })

  it("keeps refunds and drops charges, failures, and incoming money", () => {
    expect(
      parsePayPayNotification({
        title: "PayPay",
        text: "取引番号: abc\n1,000円の返金が完了しました。",
        postedAt,
      }),
    ).toMatchObject({ direction: "refund", amount: 1000, externalId: "abc" })

    expect(parsePayPayNotification({ title: "PayPay", text: "チャージが完了しました。金額：5,000円", postedAt })).toBeNull()
    expect(parsePayPayNotification({ title: "PayPay", text: "取引が失敗しました。金額：100円", postedAt })).toBeNull()
    expect(parsePayPayNotification({ title: "PayPay", text: "5,000円が届いています", postedAt })).toBeNull()
  })
})
