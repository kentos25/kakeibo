import { openDB, type DBSchema, type IDBPDatabase } from "idb"
import type { Entry, MerchantRule, MetaRow } from "./types.ts"

interface KakeiboSchema extends DBSchema {
  entries: { key: string; value: Entry }
  rules: { key: string; value: MerchantRule }
  meta: { key: string; value: MetaRow }
}

const DB_NAME = "kakeibo"
const DB_VERSION = 1

let databasePromise: Promise<IDBPDatabase<KakeiboSchema>> | null = null

export function getDb(): Promise<IDBPDatabase<KakeiboSchema>> {
  if (!databasePromise) {
    databasePromise = openDB<KakeiboSchema>(DB_NAME, DB_VERSION, {
      upgrade(database) {
        database.createObjectStore("entries", { keyPath: "id" })
        database.createObjectStore("rules", { keyPath: "id" })
        database.createObjectStore("meta", { keyPath: "key" })
      },
    }).catch((error: unknown) => {
      databasePromise = null
      throw error
    })
  }
  return databasePromise
}

export type KakeiboDatabase = IDBPDatabase<KakeiboSchema>
