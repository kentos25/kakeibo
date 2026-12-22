import { openDB, type DBSchema, type IDBPDatabase } from "idb"
import { DEFAULT_CATEGORIES } from "./categories.ts"
import type { CategoryTag, Entry, FixedCost, MerchantRule, MetaRow } from "./types.ts"

interface KakeiboSchema extends DBSchema {
  entries: { key: string; value: Entry }
  rules: { key: string; value: MerchantRule }
  meta: { key: string; value: MetaRow }
  fixedCosts: { key: string; value: FixedCost }
  categories: { key: string; value: CategoryTag }
}

const DB_NAME = "kakeibo"
const DB_VERSION = 3

let databasePromise: Promise<IDBPDatabase<KakeiboSchema>> | null = null

export function getDb(): Promise<IDBPDatabase<KakeiboSchema>> {
  if (!databasePromise) {
    databasePromise = openDB<KakeiboSchema>(DB_NAME, DB_VERSION, {
      upgrade(database, oldVersion) {
        if (!database.objectStoreNames.contains("entries")) database.createObjectStore("entries", { keyPath: "id" })
        if (!database.objectStoreNames.contains("rules")) database.createObjectStore("rules", { keyPath: "id" })
        if (!database.objectStoreNames.contains("meta")) database.createObjectStore("meta", { keyPath: "key" })
        if (!database.objectStoreNames.contains("fixedCosts")) database.createObjectStore("fixedCosts", { keyPath: "id" })
        if (!database.objectStoreNames.contains("categories")) {
          const store = database.createObjectStore("categories", { keyPath: "id" })
          if (oldVersion < 3) {
            for (const category of DEFAULT_CATEGORIES) store.put(category)
          }
        }
      },
    }).catch((error: unknown) => {
      databasePromise = null
      throw error
    })
  }
  return databasePromise
}

export type KakeiboDatabase = IDBPDatabase<KakeiboSchema>
