import { openDB, type DBSchema, type IDBPDatabase } from "idb"
import type { Entry, FixedCost, MerchantRule, MetaRow } from "./types.ts"

interface KakeiboSchema extends DBSchema {
  entries: { key: string; value: Entry }
  rules: { key: string; value: MerchantRule }
  meta: { key: string; value: MetaRow }
  fixedCosts: { key: string; value: FixedCost }
}

const DB_NAME = "kakeibo"
const DB_VERSION = 2

let databasePromise: Promise<IDBPDatabase<KakeiboSchema>> | null = null

export function getDb(): Promise<IDBPDatabase<KakeiboSchema>> {
  if (!databasePromise) {
    databasePromise = openDB<KakeiboSchema>(DB_NAME, DB_VERSION, {
      upgrade(database) {
        if (!database.objectStoreNames.contains("entries")) database.createObjectStore("entries", { keyPath: "id" })
        if (!database.objectStoreNames.contains("rules")) database.createObjectStore("rules", { keyPath: "id" })
        if (!database.objectStoreNames.contains("meta")) database.createObjectStore("meta", { keyPath: "key" })
        if (!database.objectStoreNames.contains("fixedCosts")) database.createObjectStore("fixedCosts", { keyPath: "id" })
      },
    }).catch((error: unknown) => {
      databasePromise = null
      throw error
    })
  }
  return databasePromise
}

export type KakeiboDatabase = IDBPDatabase<KakeiboSchema>
