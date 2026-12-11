import type { Category, MerchantRule, Method } from "./types.ts"

export function ruleKey(method: Method, merchant: string): string {
  return `${method}:${merchant.trim()}`
}

export function suggestCategory(rules: MerchantRule[], method: Method, merchant: string): Category | null {
  const name = merchant.trim()
  if (!name) return null
  return rules.find((rule) => rule.id === ruleKey(method, name))?.category ?? null
}

export function withRule(rules: MerchantRule[], method: Method, merchant: string, category: Category): MerchantRule[] {
  const name = merchant.trim()
  if (!name) return rules
  const id = ruleKey(method, name)
  return [...rules.filter((rule) => rule.id !== id), { id, method, merchant: name, category }]
}
