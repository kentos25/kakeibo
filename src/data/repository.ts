import { paymentsFromPayPayCsv } from "../parse/paypayCsv.ts"
import { applyCaptures } from "./applyCaptures.ts"
import { getDb, type KakeiboDatabase } from "./db.ts"
import { suggestCategory, withRule } from "./rules.ts"
import type {
  CapturedNotification,
  Category,
  CsvImportResult,
  Entry,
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

function toSnapshot(entries: Entry[], rules: MerchantRule[], meta: MetaRow[]): Snapshot {
  return {
    entries: entries.sort((a, b) => Date.parse(b.occurredAt) - Date.parse(a.occurredAt)),
    rules,
    notificationHintDismissed: meta.some((row) => row.key === HINT_KEY && row.value === "1"),
  }
}

async function readSnapshot(db: KakeiboDatabase): Promise<Snapshot> {
  const [entries, rules, meta] = await Promise.all([db.getAll("entries"), db.getAll("rules"), db.getAll("meta")])
  return toSnapshot(entries, rules, meta)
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
    return enqueue(async () => readSnapshot(await getDb()))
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
      }
      const tx = db.transaction(["entries", "rules"], "readwrite")
      await tx.objectStore("entries").put(entry)
      if (merchant) {
        const rules = await tx.objectStore("rules").getAll()
        for (const rule of withRule(rules, input.method, merchant, input.category)) {
          await tx.objectStore("rules").put(rule)
        }
      }
      await tx.done
      return readSnapshot(db)
    })
  },

  confirmDraft(id: string, category: Category): Promise<Snapshot> {
    return enqueue(async () => {
      assertCategory(category)
      const db = await getDb()
      const tx = db.transaction(["entries", "rules"], "readwrite")
      const entry = await tx.objectStore("entries").get(id)
      if (!entry || entry.status !== "draft") fail("下書きが見つかりません")
      const confirmed: Entry = { ...entry, status: "confirmed", category, suggestedCategory: null }
      await tx.objectStore("entries").put(confirmed)
      if (confirmed.merchant) {
        const rules = await tx.objectStore("rules").getAll()
        for (const rule of withRule(rules, confirmed.method, confirmed.merchant, category)) {
          await tx.objectStore("rules").put(rule)
        }
      }
      await tx.done
      return readSnapshot(db)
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
      return readSnapshot(db)
    })
  },

  setDraftMemo(id: string, memo: string): Promise<Snapshot> {
    return enqueue(async () => {
      const db = await getDb()
      const tx = db.transaction("entries", "readwrite")
      const entry = await tx.store.get(id)
      if (!entry || entry.status !== "draft") fail("下書きが見つかりません")
      await tx.store.put({ ...entry, memo: cleanMemo(memo) })
      await tx.done
      return readSnapshot(db)
    })
  },

  setCategory(id: string, category: Category): Promise<Snapshot> {
    return enqueue(async () => {
      assertCategory(category)
      const db = await getDb()
      const tx = db.transaction(["entries", "rules"], "readwrite")
      const entry = await tx.objectStore("entries").get(id)
      if (!entry || entry.status !== "confirmed") fail("記録が見つかりません")
      const next: Entry = { ...entry, category }
      await tx.objectStore("entries").put(next)
      if (next.merchant) {
        const rules = await tx.objectStore("rules").getAll()
        for (const rule of withRule(rules, next.method, next.merchant, category)) {
          await tx.objectStore("rules").put(rule)
        }
      }
      await tx.done
      return readSnapshot(db)
    })
  },

  remove(id: string): Promise<Snapshot> {
    return enqueue(async () => {
      const db = await getDb()
      const tx = db.transaction("entries", "readwrite")
      await tx.store.delete(id)
      await tx.done
      return readSnapshot(db)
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
      return { snapshot: await readSnapshot(db), result: imported.result }
    })
  },

  ingestCaptures(captures: CapturedNotification[]): Promise<Snapshot> {
    return enqueue(async () => {
      const db = await getDb()
      const existing = await db.getAll("entries")
      const rules = await db.getAll("rules")
      const next = applyCaptures(existing, rules, captures)
      const previous = new Map(existing.map((entry) => [entry.id, entry]))
      const tx = db.transaction("entries", "readwrite")
      for (const entry of next) {
        const before = previous.get(entry.id)
        if (!before || changed(before, entry)) await tx.store.put(entry)
      }
      await tx.done
      return readSnapshot(db)
    })
  },

  dismissNotificationHint(): Promise<Snapshot> {
    return enqueue(async () => {
      const db = await getDb()
      await db.put("meta", { key: HINT_KEY, value: "1" })
      return readSnapshot(db)
    })
  },

  suggestion(rules: MerchantRule[], method: Method, merchant: string): Category | null {
    return suggestCategory(rules, method, merchant)
  },
}
