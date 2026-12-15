import { describe, expect, it } from "vitest"
import type { Entry } from "./types.ts"
import { sortHistory, summarizeMonth } from "./summary.ts"

function entry(partial: Partial<Entry> & Pick<Entry, "amount" | "direction" | "category" | "occurredAt">): Entry {
  return {
    id: partial.id ?? crypto.randomUUID(),
    amount: partial.amount,
    direction: partial.direction,
    method: partial.method ?? "cash",
    category: partial.category,
    suggestedCategory: null,
    merchant: partial.merchant ?? "",
    memo: "",
    occurredAt: partial.occurredAt,
    status: partial.status ?? "confirmed",
    source: "manual",
    externalId: null,
    sameAmount: false,
    fixedCustomized: false,
  }
}

describe("summarizeMonth", () => {
  it("counts confirmed spending in that month and subtracts refunds", () => {
    const occurredAt = new Date(2026, 11, 9, 12, 0).toISOString()
    const summary = summarizeMonth(
      [
        entry({ amount: 1000, direction: "expense", category: "食費", occurredAt }),
        entry({ amount: 200, direction: "refund", category: "食費", occurredAt }),
        entry({ amount: 400, direction: "expense", category: "交通", occurredAt, status: "draft" }),
        entry({ amount: 900, direction: "expense", category: "食費", occurredAt: new Date(2026, 10, 1, 12).toISOString() }),
      ],
      "2026-12",
    )
    expect(summary.net).toBe(800)
    expect(summary.refund).toBe(200)
    expect(summary.uncategorized).toBe(0)
    expect(summary.uncategorizedNet).toBe(0)
    expect(summary.categories).toEqual([{ category: "食費", net: 800 }])
    expect(summary.items).toHaveLength(2)
  })

  it("counts an empty category in the total and keeps its net for the bar", () => {
    const occurredAt = new Date(2026, 11, 9, 12, 0).toISOString()
    const summary = summarizeMonth(
      [
        entry({ amount: 500, direction: "expense", category: null, occurredAt }),
        entry({ amount: 80, direction: "refund", category: null, occurredAt }),
        entry({ amount: 100, direction: "expense", category: "その他", occurredAt }),
      ],
      "2026-12",
    )
    expect(summary.net).toBe(520)
    expect(summary.uncategorized).toBe(2)
    expect(summary.uncategorizedNet).toBe(420)
    expect(summary.categories).toEqual([{ category: "その他", net: 100 }])
  })

  it("sorts history by date, amount, and category without pinning an empty category", () => {
    const older = new Date(2026, 11, 1, 12).toISOString()
    const newer = new Date(2026, 11, 9, 12).toISOString()
    const items = [
      entry({ id: "old-food", amount: 100, direction: "expense", category: "食費", occurredAt: older }),
      entry({ id: "old-open", amount: 40, direction: "expense", category: null, occurredAt: older }),
      entry({ id: "new-ride", amount: 80, direction: "expense", category: "交通", occurredAt: newer }),
      entry({ id: "refund", amount: 200, direction: "refund", category: "食費", occurredAt: newer }),
    ]
    expect(sortHistory(items, "newest").map((item) => item.id)).toEqual(["new-ride", "refund", "old-food", "old-open"])
    expect(sortHistory(items, "oldest").map((item) => item.id)).toEqual(["old-food", "old-open", "new-ride", "refund"])
    expect(sortHistory(items, "amountDesc").map((item) => item.id)).toEqual(["old-food", "new-ride", "old-open", "refund"])
    expect(sortHistory(items, "amountAsc").map((item) => item.id)).toEqual(["refund", "old-open", "new-ride", "old-food"])
    expect(sortHistory(items, "category").map((item) => item.id)).toEqual(["refund", "old-food", "new-ride", "old-open"])
    expect(sortHistory(items, "open").map((item) => item.id)).toEqual(["old-open", "new-ride", "refund", "old-food"])
  })
})
