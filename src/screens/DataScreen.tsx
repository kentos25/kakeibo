import { useState } from "react"
import type { CsvImportResult } from "../data/types.ts"

type Props = {
  busy: boolean
  native: boolean
  accessEnabled: boolean
  onOpenSettings: () => void
  onImport: (text: string, done: (result: CsvImportResult) => void) => void
  onExport: () => void
}

export function DataScreen({ busy, native, accessEnabled, onOpenSettings, onImport, onExport }: Props) {
  const [message, setMessage] = useState("")

  return (
    <section className="panel">
      <div className="card">
        <h2>通知</h2>
        {native ? (
          <p>
            {accessEnabled
              ? "PayPayと楽天カードの支払いは、今月の支出に入ります。分類が空のものは未分類と出します。"
              : "通知へのアクセスはまだオフです。"}
          </p>
        ) : (
          <p>通知の自動取り込みは、Androidアプリで使えます。この画面では手入力とCSVが使えます。</p>
        )}
        {native && !accessEnabled ? (
          <button type="button" className="primary" onClick={onOpenSettings}>
            設定を開く
          </button>
        ) : null}
        <p className="hint">
          楽天カードの通知は、使った直後は金額だけで店名が入りません。500円未満や一部の支払いは通知が来ないので、その分は手入力します。
        </p>
      </div>

      <div className="card">
        <h2>PayPayのCSV</h2>
        <p className="hint">アプリの取引履歴から落としたCSVを入れると、チャージは飛ばして支払いだけ足します。同じ取引番号は入れません。</p>
        <label className="file">
          CSVを選ぶ
          <input
            type="file"
            accept=".csv,text/csv"
            disabled={busy}
            onChange={(event) => {
              const file = event.target.files?.[0]
              event.target.value = ""
              if (!file) return
              void file.text().then((text) => {
                onImport(text, (result) => {
                  setMessage(`${result.added}件追加しました。対象外${result.ignored}件、重複${result.duplicates}件は入れていません。`)
                })
              })
            }}
          />
        </label>
        {message ? <p role="status">{message}</p> : null}
      </div>

      <div className="card">
        <h2>書き出し</h2>
        <p className="hint">確定した記録をCSVにします。機種変更のときに使ってください。アプリを消すと、この中のデータも消えます。</p>
        <button type="button" className="export" disabled={busy} onClick={onExport}>
          CSVを書き出す
        </button>
      </div>
    </section>
  )
}
