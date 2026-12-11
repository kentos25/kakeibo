import { Capacitor } from "@capacitor/core"
import { Directory, Encoding, Filesystem } from "@capacitor/filesystem"
import { Share } from "@capacitor/share"

export async function saveCsv(filename: string, csv: string): Promise<void> {
  if (!Capacitor.isNativePlatform()) {
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8" })
    const url = URL.createObjectURL(blob)
    const link = document.createElement("a")
    link.href = url
    link.download = filename
    link.click()
    URL.revokeObjectURL(url)
    return
  }

  await Filesystem.writeFile({
    path: filename,
    data: csv,
    directory: Directory.Cache,
    encoding: Encoding.UTF8,
  })
  const file = await Filesystem.getUri({ directory: Directory.Cache, path: filename })
  await Share.share({
    title: "家計簿",
    url: file.uri,
    dialogTitle: "家計簿を書き出す",
  })
}
