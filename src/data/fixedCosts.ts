import { monthKey, shiftMonth } from "./dates.ts"
import type { Category, Entry, FixedCost } from "./types.ts"

export const FIXED_REPEAT_MESSAGE = "来月以降も毎月この金額が入ります。やめるときは分類を変えてください。"

export function repeatsFromFixedTag(entry: Pick<Entry, "source" | "direction">, category: Category): boolean {
  return category === "固定費" && entry.direction === "expense" && entry.source !== "fixed"
}

export function isRepeatingSource(entry: Entry, costs: FixedCost[]): boolean {
  return costs.some((cost) => cost.sourceEntryId === entry.id && cost.endMonth === null)
}

export function canEditMonthlyAmount(entry: Entry, costs: FixedCost[]): boolean {
  return entry.source === "fixed" || costs.some((cost) => cost.sourceEntryId === entry.id)
}

export function billingDay(occurredAt: string): number {
  return Math.min(new Date(occurredAt).getDate(), 28)
}

export function fixedExternalId(costId: string, month: string): string {
  return `fixed:${costId}:${month}`
}

export function parseFixedExternalId(externalId: string | null): { costId: string; month: string } | null {
  if (!externalId) return null
  const matched = /^fixed:(.+):(\d{4}-\d{2})$/.exec(externalId)
  if (!matched) return null
  return { costId: matched[1], month: matched[2] }
}

function occurredOnDay(month: string, day: number): string {
  const [year, monthNumber] = month.split("-").map(Number)
  return new Date(year, monthNumber - 1, day, 12, 0, 0, 0).toISOString()
}

function monthsThrough(start: string, end: string): string[] {
  if (start > end) return []
  const months: string[] = []
  let month = start
  while (month <= end) {
    months.push(month)
    month = shiftMonth(month, 1)
  }
  return months
}

function resume(cost: FixedCost, current: string): FixedCost {
  if (!cost.endMonth) return cost
  const skipped = new Set(cost.skippedMonths)
  for (const month of monthsThrough(shiftMonth(cost.endMonth, 1), shiftMonth(current, -1))) skipped.add(month)
  return { ...cost, endMonth: null, skippedMonths: [...skipped].sort() }
}

export function enrollFixedCost(
  costs: FixedCost[],
  entry: Entry,
  today = new Date(),
  createId: () => string = () => crypto.randomUUID(),
): FixedCost[] {
  if (!repeatsFromFixedTag(entry, entry.category ?? "その他") || entry.category !== "固定費" || entry.status !== "confirmed") {
    return costs
  }
  const current = monthKey(today)
  const next = {
    sourceEntryId: entry.id,
    name: entry.merchant,
    amount: entry.amount,
    method: entry.method,
    day: billingDay(entry.occurredAt),
  }
  const match = entry.merchant
    ? costs.find((cost) => cost.method === entry.method && cost.name === entry.merchant)
    : costs.find((cost) => cost.sourceEntryId === entry.id)
  if (match) {
    return costs.map((cost) => (cost.id === match.id ? resume({ ...cost, ...next }, current) : cost))
  }
  return [
    ...costs,
    {
      id: createId(),
      ...next,
      startMonth: shiftMonth(monthKey(new Date(entry.occurredAt)), 1),
      endMonth: null,
      skippedMonths: [],
    },
  ]
}

export function stopFixedCost(costs: FixedCost[], sourceEntryId: string, today = new Date()): FixedCost[] {
  const current = monthKey(today)
  return costs.flatMap((cost) => {
    if (cost.sourceEntryId !== sourceEntryId) return [cost]
    if (cost.startMonth > current) return []
    if (cost.endMonth && cost.endMonth < current) return [cost]
    return [{ ...cost, endMonth: current }]
  })
}

export function skipFixedMonth(costs: FixedCost[], costId: string, month: string): FixedCost[] {
  return costs.map((cost) => {
    if (cost.id !== costId || cost.skippedMonths.includes(month)) return cost
    return { ...cost, skippedMonths: [...cost.skippedMonths, month].sort() }
  })
}

function generatedEntry(cost: FixedCost, month: string, id: string): Entry {
  return {
    id,
    amount: cost.amount,
    direction: "expense",
    method: cost.method,
    category: "固定費",
    suggestedCategory: null,
    merchant: cost.name,
    memo: "",
    occurredAt: occurredOnDay(month, cost.day),
    status: "confirmed",
    source: "fixed",
    externalId: fixedExternalId(cost.id, month),
    sameAmount: false,
    fixedCustomized: false,
  }
}

export function syncFixedEntries(
  entries: Entry[],
  costs: FixedCost[],
  today = new Date(),
  createId: () => string = () => crypto.randomUUID(),
): Entry[] {
  const next = entries.map((entry) => ({ ...entry, fixedCustomized: entry.fixedCustomized === true }))
  const current = monthKey(today)
  for (const cost of costs) {
    const last = cost.endMonth && cost.endMonth < current ? cost.endMonth : current
    for (const month of monthsThrough(cost.startMonth, last)) {
      if (cost.skippedMonths.includes(month)) continue
      const externalId = fixedExternalId(cost.id, month)
      const index = next.findIndex((entry) => entry.externalId === externalId)
      if (index === -1) {
        next.push(generatedEntry(cost, month, createId()))
        continue
      }
      const existing = next[index]
      if (month !== current || existing.fixedCustomized) continue
      next[index] = {
        ...existing,
        amount: cost.amount,
        merchant: cost.name,
        method: cost.method,
        category: "固定費",
        occurredAt: occurredOnDay(month, cost.day),
      }
    }
  }
  return next
}
