import { describe, expect, it } from "vitest"
import type { Entry } from "./types.ts"
import { summarizeMonth } from "./summary.ts"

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
    expect(summary.categories).toEqual([{ category: "食費", net: 800 }])
    expect(summary.items).toHaveLength(2)
  })
})
