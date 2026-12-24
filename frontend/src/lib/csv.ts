/** Text that a spreadsheet could run as a formula is quoted. */
const cell = (v: string | number) => {
  const s = typeof v === 'string' && /^[=+\-@\t\r]/.test(v) ? `'${v}` : String(v)
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}

export function downloadCsv(name: string, head: string[], rows: Array<Array<string | number>>) {
  const url = URL.createObjectURL(new Blob(['\ufeff', [head, ...rows].map((r) => r.map(cell).join(',')).join('\r\n')], { type: 'text/csv' }))
  downloadUrl(url, name)
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
export function downloadUrl(href: string, name = '') {
  Object.assign(document.createElement('a'), { href, download: name }).click()
}
