import { describe, expect, it } from "vitest"
import { monthKey } from "./dates.ts"
import { enrollFixedCost, skipFixedMonth, stopFixedCost, syncFixedEntries } from "./fixedCosts.ts"
import type { Entry, FixedCost } from "./types.ts"

function entry(partial: Partial<Entry> & Pick<Entry, "occurredAt">): Entry {
  return {
    id: partial.id ?? "entry",
    amount: partial.amount ?? 1000,
    direction: partial.direction ?? "expense",
    method: partial.method ?? "cash",
    category: partial.category === undefined ? "固定費" : partial.category,
    suggestedCategory: null,
    merchant: partial.merchant ?? "家賃",
    memo: "",
    occurredAt: partial.occurredAt,
    status: partial.status ?? "confirmed",
    source: partial.source ?? "manual",
    externalId: partial.externalId ?? null,
    sameAmount: false,
    fixedCustomized: partial.fixedCustomized ?? false,
  }
}

function ids() {
  let number = 0
  return () => `id-${number++}`
}

describe("fixed costs", () => {
  const today = new Date(2026, 11, 11, 9)

  it("creates entries from the next month through the current month and skips the future", () => {
    const source = entry({ id: "rent", occurredAt: new Date(2026, 9, 5, 12).toISOString(), amount: 80000 })
    const costs = enrollFixedCost([], source, today, ids())
    const synced = syncFixedEntries([source], costs, today, ids())
    const generated = synced.filter((item) => item.source === "fixed")
    expect(generated.map((item) => monthKey(new Date(item.occurredAt)))).toEqual(["2026-11", "2026-12"])
    expect(generated.every((item) => item.category === "固定費" && item.amount === 80000)).toBe(true)

    const current = entry({ id: "netflix", occurredAt: new Date(2026, 11, 3, 12).toISOString(), merchant: "ネット" })
    const later = syncFixedEntries([current], enrollFixedCost([], current, today, ids()), today, ids())
    expect(later.filter((item) => item.source === "fixed")).toEqual([])
  })

  it("uses the 28th when the original day is later", () => {
    const source = entry({ occurredAt: new Date(2026, 9, 31, 12).toISOString() })
    const costs = enrollFixedCost([], source, today, ids())
    const generated = syncFixedEntries([source], costs, today, ids()).find((item) => item.source === "fixed")
    expect(costs[0]?.day).toBe(28)
    expect(generated ? new Date(generated.occurredAt).getDate() : 0).toBe(28)
  })

  it("does not recreate a skipped month and keeps past and customized amounts", () => {
    const source = entry({ id: "rent", occurredAt: new Date(2026, 9, 5, 12).toISOString(), amount: 80000 })
    const costs = enrollFixedCost([], source, today, ids())
    const first = syncFixedEntries([source], costs, today, ids())
    const raised: FixedCost[] = costs.map((cost) => ({ ...cost, amount: 90000 }))
    const followed = syncFixedEntries(first, raised, today, ids())
    const amounts = (items: Entry[]) =>
      items
        .filter((item) => item.source === "fixed")
        .map((item) => [monthKey(new Date(item.occurredAt)), item.amount])
    expect(amounts(followed)).toEqual([
      ["2026-11", 80000],
      ["2026-12", 90000],
    ])

    const customized = followed.map((item) =>
      monthKey(new Date(item.occurredAt)) === "2026-12" ? { ...item, amount: 1, fixedCustomized: true } : item,
    )
    const again = syncFixedEntries(customized, raised, today, ids())
    expect(again.find((item) => item.fixedCustomized)?.amount).toBe(1)

    const skipped = skipFixedMonth(costs, costs[0].id, "2026-11")
    const withoutNovember = syncFixedEntries([source], skipped, today, ids())
    expect(withoutNovember.filter((item) => item.source === "fixed").map((item) => monthKey(new Date(item.occurredAt)))).toEqual([
      "2026-12",
    ])
  })

  it("updates the same merchant instead of adding a series, and ignores generated rows", () => {
    const first = entry({ id: "rent-1", occurredAt: new Date(2026, 9, 5, 12).toISOString(), amount: 80000 })
    const second = entry({ id: "rent-2", occurredAt: new Date(2026, 11, 5, 12).toISOString(), amount: 82000 })
    const once = enrollFixedCost(enrollFixedCost([], first, today, ids()), second, today, ids())
    expect(once).toHaveLength(1)
    expect(once[0]).toMatchObject({ sourceEntryId: "rent-2", amount: 82000, startMonth: "2026-11" })

    const generated = entry({
      id: "made",
      source: "fixed",
      occurredAt: new Date(2026, 11, 5, 12).toISOString(),
      merchant: "別の店",
    })
    expect(enrollFixedCost(once, generated, today, ids())).toEqual(once)
  })

  it("skips the stopped gap when the same payment is tagged again", () => {
    const source = entry({ id: "rent", occurredAt: new Date(2026, 9, 5, 12).toISOString() })
    const started = enrollFixedCost([], source, today, ids())
    const stopped = stopFixedCost(started, source.id, today)
    expect(stopped[0]?.endMonth).toBe("2026-12")
    const february = new Date(2027, 1, 2, 9)
    const resumed = enrollFixedCost(stopped, source, february, ids())
    expect(resumed[0]?.endMonth).toBeNull()
    expect(resumed[0]?.skippedMonths).toEqual(["2027-01"])
    const synced = syncFixedEntries([source], resumed, february, ids())
    expect(synced.filter((item) => item.source === "fixed").map((item) => monthKey(new Date(item.occurredAt)))).toEqual([
      "2026-11",
      "2026-12",
      "2027-02",
    ])
  })

  it("drops a series that has not started yet", () => {
    const source = entry({ id: "rent", occurredAt: new Date(2026, 11, 5, 12).toISOString() })
    const costs = enrollFixedCost([], source, today, ids())
    expect(costs[0]?.startMonth).toBe("2027-01")
    expect(stopFixedCost(costs, source.id, today)).toEqual([])
  })
})
