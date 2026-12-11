import { describe, expect, it } from "vitest"
import { parseRakutenNotification } from "./rakutenNotification.ts"

const postedAt = Date.parse("2026-12-09T03:00:00.000Z")

describe("parseRakutenNotification", () => {
  it("reads an immediate charge as amount only", () => {
    expect(
      parseRakutenNotification({
        title: "カードのご利用がありました",
        text: "ご利用金額 1,280円",
        postedAt,
      }),
    ).toMatchObject({ kind: "usage", amount: 1280, merchant: "" })
  })

  it("reads a later statement notice as a detail with the store", () => {
    expect(
      parseRakutenNotification({
        title: "ご利用明細",
        text: "ご利用金額：1,280円\nご利用先：セブン-イレブン",
        postedAt,
      }),
    ).toMatchObject({ kind: "detail", amount: 1280, merchant: "セブン-イレブン" })
  })

  it("ignores notices that are not a card purchase", () => {
    expect(parseRakutenNotification({ title: "キャンペーン", text: "今なら100円相当", postedAt })).toBeNull()
  })
})
