import { paymentsFromPayPayCsv } from "../parse/paypayCsv.ts"
import { applyCaptures } from "./applyCaptures.ts"
import { getDb, type KakeiboDatabase } from "./db.ts"
import { enrollFixedCost, parseFixedExternalId, skipFixedMonth, stopFixedCost, syncFixedEntries } from "./fixedCosts.ts"
import { suggestCategory, withRule } from "./rules.ts"
import type {
  CapturedNotification,
  Category,
  CsvImportResult,
  Entry,
  FixedCost,
  MerchantRule,
  MetaRow,
  Method,
  Snapshot,
} from "./types.ts"
import { CATEGORIES, METHODS } from "./types.ts"

const HINT_KEY = "notificationHintDismissed"
const MERCHANT_LIMIT = 40
const MEMO_LIMIT = 80

export type ManualInput = {
  amount: number
  method: Method
  category: Category
  merchant: string
}

export type ImportOutcome = {
  snapshot: Snapshot
  result: CsvImportResult
}

let chain: Promise<unknown> = Promise.resolve()

function enqueue<T>(work: () => Promise<T>): Promise<T> {
  const run = chain.then(work, work)
  chain = run.then(
    () => undefined,
    () => undefined,
  )
  return run
}

function fail(message: string): never {
  throw new Error(message)
}

function cleanAmount(amount: number): number {
  if (!Number.isInteger(amount) || amount <= 0 || amount > 9_999_999) {
    fail("金額は1円から9999999円にしてください")
  }
  return amount
}

function cleanMerchant(value: string): string {
  const merchant = value.trim()
  if (merchant.length > MERCHANT_LIMIT) fail(`店名は${MERCHANT_LIMIT}文字以内にしてください`)
  return merchant
}

function cleanMemo(value: string): string {
  const memo = value.trim()
  if (memo.length > MEMO_LIMIT) fail(`メモは${MEMO_LIMIT}文字以内にしてください`)
  return memo
}

function assertMethod(method: Method): void {
  if (!METHODS.includes(method)) fail("支払い方法が正しくありません")
}

function assertCategory(category: Category): void {
  if (!CATEGORIES.includes(category)) fail("カテゴリが正しくありません")
}

function normalizeEntry(entry: Entry): Entry {
  return { ...entry, fixedCustomized: entry.fixedCustomized === true }
}

function sameEntry(before: Entry, after: Entry): boolean {
  return (
    before.amount === after.amount &&
    before.merchant === after.merchant &&
    before.method === after.method &&
    before.category === after.category &&
    before.occurredAt === after.occurredAt &&
    before.fixedCustomized === after.fixedCustomized &&
    before.direction === after.direction &&
    before.status === after.status &&
    before.memo === after.memo &&
    before.externalId === after.externalId &&
    before.source === after.source &&
    before.suggestedCategory === after.suggestedCategory &&
    before.sameAmount === after.sameAmount
  )
}

function sameCost(before: FixedCost, after: FixedCost): boolean {
  return (
    before.sourceEntryId === after.sourceEntryId &&
    before.name === after.name &&
    before.amount === after.amount &&
    before.method === after.method &&
    before.day === after.day &&
    before.startMonth === after.startMonth &&
    before.endMonth === after.endMonth &&
    before.skippedMonths.join() === after.skippedMonths.join()
  )
}

type EntryStore = {
  put(value: Entry): Promise<unknown>
}

type CostStore = {
  put(value: FixedCost): Promise<unknown>
  delete(key: string): Promise<unknown>
}

async function writeEntries(store: EntryStore, before: Entry[], after: Entry[]): Promise<void> {
  const previous = new Map(before.map((entry) => [entry.id, entry]))
  for (const entry of after) {
    const prior = previous.get(entry.id)
    if (!prior || !sameEntry(prior, entry)) await store.put(entry)
  }
}

async function writeCosts(store: CostStore, before: FixedCost[], after: FixedCost[]): Promise<void> {
  const afterIds = new Set(after.map((cost) => cost.id))
  for (const cost of before) {
    if (!afterIds.has(cost.id)) await store.delete(cost.id)
  }
  const previous = new Map(before.map((cost) => [cost.id, cost]))
  for (const cost of after) {
    const prior = previous.get(cost.id)
    if (!prior || !sameCost(prior, cost)) await store.put(cost)
  }
}

function toSnapshot(entries: Entry[], rules: MerchantRule[], fixedCosts: FixedCost[], meta: MetaRow[]): Snapshot {
  return {
    entries: entries.map(normalizeEntry).sort((a, b) => Date.parse(b.occurredAt) - Date.parse(a.occurredAt)),
    rules,
    fixedCosts,
    notificationHintDismissed: meta.some((row) => row.key === HINT_KEY && row.value === "1"),
  }
}

async function readSnapshot(db: KakeiboDatabase): Promise<Snapshot> {
  const [entries, rules, fixedCosts, meta] = await Promise.all([
    db.getAll("entries"),
    db.getAll("rules"),
    db.getAll("fixedCosts"),
    db.getAll("meta"),
  ])
  return toSnapshot(entries, rules, fixedCosts, meta)
}

async function syncInDb(db: KakeiboDatabase): Promise<void> {
  const tx = db.transaction(["entries", "fixedCosts"], "readwrite")
  const entryStore = tx.objectStore("entries")
  const entries = (await entryStore.getAll()).map(normalizeEntry)
  const costs = await tx.objectStore("fixedCosts").getAll()
  await writeEntries(entryStore, entries, syncFixedEntries(entries, costs))
  await tx.done
}

async function syncedSnapshot(db: KakeiboDatabase): Promise<Snapshot> {
  await syncInDb(db)
  return readSnapshot(db)
}

function changed(before: Entry, after: Entry): boolean {
  return (
    before.merchant !== after.merchant ||
    before.suggestedCategory !== after.suggestedCategory ||
    before.sameAmount !== after.sameAmount ||
    before.status !== after.status ||
    before.category !== after.category ||
    before.memo !== after.memo
  )
}

export const repository = {
  load(): Promise<Snapshot> {
    return enqueue(async () => syncedSnapshot(await getDb()))
  },

  syncFixed(): Promise<Snapshot> {
    return enqueue(async () => syncedSnapshot(await getDb()))
  },

  addManual(input: ManualInput): Promise<Snapshot> {
    return enqueue(async () => {
      const amount = cleanAmount(input.amount)
      const merchant = cleanMerchant(input.merchant)
      assertMethod(input.method)
      assertCategory(input.category)
      const db = await getDb()
      const entry: Entry = {
        id: crypto.randomUUID(),
        amount,
        direction: "expense",
        method: input.method,
        category: input.category,
        suggestedCategory: null,
        merchant,
        memo: "",
        occurredAt: new Date().toISOString(),
        status: "confirmed",
        source: "manual",
        externalId: null,
        sameAmount: false,
        fixedCustomized: false,
      }
      const tx = db.transaction(["entries", "rules", "fixedCosts"], "readwrite")
      await tx.objectStore("entries").put(entry)
      if (merchant && input.category !== "固定費") {
        const rules = await tx.objectStore("rules").getAll()
        for (const rule of withRule(rules, input.method, merchant, input.category)) {
          await tx.objectStore("rules").put(rule)
        }
      }
      if (input.category === "固定費") {
        const costStore = tx.objectStore("fixedCosts")
        const costs = await costStore.getAll()
        await writeCosts(costStore, costs, enrollFixedCost(costs, entry))
      }
      await tx.done
      return syncedSnapshot(db)
    })
  },

  confirmDraft(id: string, category: Category): Promise<Snapshot> {
    return enqueue(async () => {
      assertCategory(category)
      const db = await getDb()
      const tx = db.transaction(["entries", "rules", "fixedCosts"], "readwrite")
      const current = await tx.objectStore("entries").get(id)
      if (!current || current.status !== "draft") fail("下書きが見つかりません")
      const confirmed: Entry = { ...normalizeEntry(current), status: "confirmed", category, suggestedCategory: null }
      await tx.objectStore("entries").put(confirmed)
      if (confirmed.merchant && category !== "固定費") {
        const rules = await tx.objectStore("rules").getAll()
        for (const rule of withRule(rules, confirmed.method, confirmed.merchant, category)) {
          await tx.objectStore("rules").put(rule)
        }
      }
      if (category === "固定費" && confirmed.direction === "expense") {
        const costStore = tx.objectStore("fixedCosts")
        const costs = await costStore.getAll()
        await writeCosts(costStore, costs, enrollFixedCost(costs, confirmed))
      }
      await tx.done
      return syncedSnapshot(db)
    })
  },

  dismissDraft(id: string): Promise<Snapshot> {
    return enqueue(async () => {
      const db = await getDb()
      const tx = db.transaction("entries", "readwrite")
      const entry = await tx.store.get(id)
      if (!entry || entry.status !== "draft") fail("下書きが見つかりません")
      await tx.store.delete(id)
      await tx.done
      return syncedSnapshot(db)
    })
  },

  setDraftMemo(id: string, memo: string): Promise<Snapshot> {
    return enqueue(async () => {
      const db = await getDb()
      const tx = db.transaction("entries", "readwrite")
      const entry = await tx.store.get(id)
      if (!entry || entry.status !== "draft") fail("下書きが見つかりません")
      await tx.store.put({ ...normalizeEntry(entry), memo: cleanMemo(memo) })
      await tx.done
      return syncedSnapshot(db)
    })
  },

  setCategory(id: string, category: Category): Promise<Snapshot> {
    return enqueue(async () => {
      assertCategory(category)
      const db = await getDb()
      const tx = db.transaction(["entries", "rules", "fixedCosts"], "readwrite")
      const current = await tx.objectStore("entries").get(id)
      if (!current || current.status !== "confirmed") fail("記録が見つかりません")
      const entry = normalizeEntry(current)
      const generated = entry.source === "fixed"
      const next: Entry = { ...entry, category, fixedCustomized: generated ? true : entry.fixedCustomized }
      await tx.objectStore("entries").put(next)
      if (!generated && next.merchant && category !== "固定費") {
        const rules = await tx.objectStore("rules").getAll()
        for (const rule of withRule(rules, next.method, next.merchant, category)) {
          await tx.objectStore("rules").put(rule)
        }
      }
      const costStore = tx.objectStore("fixedCosts")
      const costs = await costStore.getAll()
      if (!generated && category === "固定費" && next.direction === "expense") {
        await writeCosts(costStore, costs, enrollFixedCost(costs, next))
      } else if (!generated && entry.category === "固定費" && category !== "固定費") {
        await writeCosts(costStore, costs, stopFixedCost(costs, entry.id))
      }
      await tx.done
      return syncedSnapshot(db)
    })
  },

  setAmount(id: string, amount: number): Promise<Snapshot> {
    return enqueue(async () => {
      const nextAmount = cleanAmount(amount)
      const db = await getDb()
      const tx = db.transaction(["entries", "fixedCosts"], "readwrite")
      const current = await tx.objectStore("entries").get(id)
      if (!current || current.status !== "confirmed") fail("記録が見つかりません")
      const entry = normalizeEntry(current)
      const generated = entry.source === "fixed"
      await tx.objectStore("entries").put({
        ...entry,
        amount: nextAmount,
        fixedCustomized: generated ? true : entry.fixedCustomized,
      })
      if (!generated) {
        const costStore = tx.objectStore("fixedCosts")
        const costs = await costStore.getAll()
        const updated = costs.map((cost) =>
          cost.sourceEntryId === entry.id && cost.endMonth === null ? { ...cost, amount: nextAmount } : cost,
        )
        await writeCosts(costStore, costs, updated)
      }
      await tx.done
      return syncedSnapshot(db)
    })
  },

  remove(id: string): Promise<Snapshot> {
    return enqueue(async () => {
      const db = await getDb()
      const tx = db.transaction(["entries", "fixedCosts"], "readwrite")
      const current = await tx.objectStore("entries").get(id)
      if (current) {
        const entry = normalizeEntry(current)
        const costStore = tx.objectStore("fixedCosts")
        const costs = await costStore.getAll()
        const parsed = entry.source === "fixed" ? parseFixedExternalId(entry.externalId) : null
        if (parsed) await writeCosts(costStore, costs, skipFixedMonth(costs, parsed.costId, parsed.month))
        else await writeCosts(costStore, costs, stopFixedCost(costs, entry.id))
        await tx.objectStore("entries").delete(id)
      }
      await tx.done
      return syncedSnapshot(db)
    })
  },

  importPayPayCsv(text: string): Promise<ImportOutcome> {
    return enqueue(async () => {
      const db = await getDb()
      const existing = await db.getAll("entries")
      const rules = await db.getAll("rules")
      const externalIds = new Set(existing.map((entry) => entry.externalId).filter((id): id is string => Boolean(id)))
      const imported = paymentsFromPayPayCsv(text, rules, externalIds)
      const tx = db.transaction("entries", "readwrite")
      for (const entry of imported.entries) await tx.store.put(entry)
      await tx.done
      return { snapshot: await syncedSnapshot(db), result: imported.result }
    })
  },

  ingestCaptures(captures: CapturedNotification[]): Promise<Snapshot> {
    return enqueue(async () => {
      const db = await getDb()
      const existing = (await db.getAll("entries")).map(normalizeEntry)
      const rules = await db.getAll("rules")
      const next = applyCaptures(existing, rules, captures)
      const previous = new Map(existing.map((entry) => [entry.id, entry]))
      const tx = db.transaction("entries", "readwrite")
      for (const entry of next) {
        const before = previous.get(entry.id)
        if (!before || changed(before, entry)) await tx.store.put(entry)
      }
      await tx.done
      return syncedSnapshot(db)
    })
  },

  dismissNotificationHint(): Promise<Snapshot> {
    return enqueue(async () => {
      const db = await getDb()
      await db.put("meta", { key: HINT_KEY, value: "1" })
      return syncedSnapshot(db)
    })
  },

  suggestion(rules: MerchantRule[], method: Method, merchant: string): Category | null {
    return suggestCategory(rules, method, merchant)
  },
}
