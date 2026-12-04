export type ExportFormat = 'csv' | 'pdf' | 'docx'

export interface ExportColumn<T> {
  header: string
  accessor: (row: T) => string | number | boolean | null | undefined
  align?: 'left' | 'right'
}

export interface ExportNarrativeSection {
  heading: string
  paragraphs: string[]
}

export interface ExportSummaryPair {
  label: string
  value: string
}

export interface ExportDatasetOptions<T> {
  fileName: string
  title: string
  subtitle?: string
  periodLabel?: string
  scopeLabel?: string
  orientation?: 'portrait' | 'landscape'
  columns: ExportColumn<T>[]
  rows: T[]
  summaryPairs?: ExportSummaryPair[]
  sections?: ExportNarrativeSection[]
}

const IDENTITY_LINE = 'KKN Desa Pringgasela Selatan · Universitas Mataram · Periode 2026–2027'

export function buildExportFileName(moduleSlug: string, ext: ExportFormat, periodSlug?: string): string {
  const cleanModule = moduleSlug.replace(/[^a-zA-Z0-9_-]+/g, '_')
  const cleanPeriod = periodSlug ? `_${periodSlug.replace(/[^a-zA-Z0-9_-]+/g, '_')}` : ''
  return `KKN_${cleanModule}${cleanPeriod}.${ext}`
}

/**
 * Protects spreadsheet applications from CSV formula injection (=, +, -, @, tab, CR)
 * while preserving pure numeric values as unquoted numbers.
 */
export function sanitizeCsvCell(value: string | number | boolean | null | undefined): string {
  if (value === null || value === undefined) return ''
  if (typeof value === 'number') {
    return Number.isFinite(value) ? String(value) : ''
  }
  if (typeof value === 'boolean') {
    return value ? 'Ya' : 'Tidak'
  }
  let str = String(value)
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`
  }
  const escaped = str.replace(/"/g, '""')
  return /[",\n\r]/.test(escaped) ? `"${escaped}"` : escaped
}

export function exportToCsv<T>(options: ExportDatasetOptions<T>): void {
  const headerLine = options.columns.map((c) => sanitizeCsvCell(c.header)).join(',')
  const bodyLines = options.rows.map((row) =>
    options.columns.map((col) => sanitizeCsvCell(col.accessor(row))).join(',')
  )
  const csvContent = '\uFEFF' + [headerLine, ...bodyLines].join('\r\n')
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' })
  triggerBlobDownload(blob, options.fileName.endsWith('.csv') ? options.fileName : `${options.fileName}.csv`)
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

function formatCellDisplay(value: string | number | boolean | null | undefined): string {
  if (value === null || value === undefined || value === '') return '-'
  if (typeof value === 'boolean') return value ? 'Ya' : 'Tidak'
  return String(value)
}

export function exportToPdf<T>(options: ExportDatasetOptions<T>): void {
  if (typeof document === 'undefined') return
  const generatedAt = new Date().toLocaleString('id-ID', {
    dateStyle: 'long',
    timeStyle: 'short',
  })

  const summaryHtml =
    options.summaryPairs && options.summaryPairs.length > 0
      ? `<div class="summary-grid">${options.summaryPairs
          .map(
            (s) =>
              `<div class="summary-item"><div class="summary-label">${escapeHtml(s.label)}</div><div class="summary-value">${escapeHtml(s.value)}</div></div>`
          )
          .join('')}</div>`
      : ''

  const sectionsHtml =
    options.sections && options.sections.length > 0
      ? options.sections
          .map(
            (sec) =>
              `<div class="narrative-section"><h3>${escapeHtml(sec.heading)}</h3>${sec.paragraphs
                .map((p) => `<p>${escapeHtml(p)}</p>`)
                .join('')}</div>`
          )
          .join('')
      : ''

  const tableHead = options.columns
    .map(
      (c) =>
        `<th class="${c.align === 'right' ? 'num' : ''}">${escapeHtml(c.header)}</th>`
    )
    .join('')

  const tableBody =
    options.rows.length === 0
      ? `<tr><td colspan="${options.columns.length}" class="empty">Belum ada data pada cakupan yang dipilih.</td></tr>`
      : options.rows
          .map(
            (row) =>
              `<tr>${options.columns
                .map(
                  (col) =>
                    `<td class="${col.align === 'right' ? 'num' : ''}">${escapeHtml(formatCellDisplay(col.accessor(row)))}</td>`
                )
                .join('')}</tr>`
          )
          .join('')

  const pageOrientation = options.orientation === 'landscape' ? 'A4 landscape' : 'A4 portrait'

  const html = `<!DOCTYPE html>
<html lang="id">
<head>
  <meta charset="utf-8" />
  <title>${escapeHtml(options.title)}</title>
  <style>
    @page { size: ${pageOrientation}; margin: 14mm 12mm; }
    * { box-sizing: border-box; }
    body { font-family: 'Georgia', 'Times New Roman', serif; color: #1c1b18; margin: 0; font-size: 10pt; line-height: 1.45; }
    .doc-header { border-bottom: 2px solid #1f3d2b; padding-bottom: 10px; margin-bottom: 12px; }
    .identity { font-family: Arial, sans-serif; font-size: 8.5pt; font-weight: 700; letter-spacing: 0.06em; text-transform: uppercase; color: #2d5a3f; margin-bottom: 4px; }
    h1 { font-size: 14.5pt; margin: 0 0 4px 0; color: #1c1b18; }
    .meta { font-family: Arial, sans-serif; font-size: 8.5pt; color: #57534e; display: flex; flex-wrap: wrap; gap: 12px; }
    .summary-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(140px, 1fr)); gap: 8px; margin-bottom: 12px; }
    .summary-item { border: 1px solid #d6d3cd; border-radius: 4px; padding: 7px 10px; background: #faf9f6; }
    .summary-label { font-family: Arial, sans-serif; font-size: 7.5pt; color: #57534e; text-transform: uppercase; }
    .summary-value { font-family: Arial, sans-serif; font-size: 10pt; font-weight: 700; color: #1c1b18; margin-top: 2px; }
    .narrative-section { margin-bottom: 12px; }
    .narrative-section h3 { font-size: 11pt; margin: 0 0 4px 0; color: #1f3d2b; }
    .narrative-section p { margin: 0 0 6px 0; text-align: justify; }
    table { width: 100%; border-collapse: collapse; font-family: Arial, sans-serif; font-size: 8pt; margin-top: 6px; table-layout: auto; }
    thead { display: table-header-group; }
    tr { break-inside: avoid; page-break-inside: avoid; }
    th { background: #e8efea; color: #1f3d2b; font-weight: 700; text-align: left; padding: 5px 6px; border: 1px solid #c9c5be; }
    td { padding: 5px 6px; border: 1px solid #dcd8d0; vertical-align: top; overflow-wrap: anywhere; word-break: normal; }
    th.num, td.num { text-align: right; white-space: nowrap; }
    td.empty { text-align: center; color: #78716c; padding: 14px; }
    .doc-footer { margin-top: 14px; border-top: 1px solid #d6d3cd; padding-top: 6px; font-family: Arial, sans-serif; font-size: 8pt; color: #78716c; display: flex; justify-content: space-between; }
  </style>
</head>
<body>
  <div class="doc-header">
    <div class="identity">${IDENTITY_LINE}</div>
    <h1>${escapeHtml(options.title)}</h1>
    ${options.subtitle ? `<div style="font-size:9.5pt;color:#44403c;margin-bottom:4px;">${escapeHtml(options.subtitle)}</div>` : ''}
    <div class="meta">
      ${options.periodLabel ? `<span>Periode: ${escapeHtml(options.periodLabel)}</span>` : ''}
      ${options.scopeLabel ? `<span>Cakupan: ${escapeHtml(options.scopeLabel)}</span>` : ''}
      <span>Total Data: ${options.rows.length}</span>
      <span>Dicetak: ${escapeHtml(generatedAt)}</span>
    </div>
  </div>
  ${summaryHtml}
  ${sectionsHtml}
  <table>
    <thead><tr>${tableHead}</tr></thead>
    <tbody>${tableBody}</tbody>
  </table>
  <div class="doc-footer">
    <span>${IDENTITY_LINE}</span>
    <span>Dokumen resmi sistem operasional KKN SPACE</span>
  </div>
</body>
</html>`

  const iframe = document.createElement('iframe')
  iframe.style.position = 'fixed'
  iframe.style.right = '0'
  iframe.style.bottom = '0'
  iframe.style.width = '0'
  iframe.style.height = '0'
  iframe.style.border = '0'
  document.body.appendChild(iframe)

  const doc = iframe.contentWindow?.document
  if (!doc || !iframe.contentWindow) {
    document.body.removeChild(iframe)
    throw new Error('Browser tidak mendukung pratinjau cetak PDF.')
  }

  doc.open()
  doc.write(html)
  doc.close()

  iframe.contentWindow.focus()
  setTimeout(() => {
    iframe.contentWindow?.print()
    setTimeout(() => {
      if (iframe.parentNode) document.body.removeChild(iframe)
    }, 1000)
  }, 150)
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;')
}

function xmlPara(text: string, style?: string, bold = false): string {
  const pPr = style ? `<w:pPr><w:pStyle w:val="${style}"/></w:pPr>` : ''
  const rPr = bold ? '<w:rPr><w:b/></w:rPr>' : ''
  return `<w:p>${pPr}<w:r>${rPr}<w:t xml:space="preserve">${escapeXml(text)}</w:t></w:r></w:p>`
}

export async function exportToDocx<T>(options: ExportDatasetOptions<T>): Promise<void> {
  const { default: JSZip } = await import('jszip')
  const zip = new JSZip()

  zip.file(
    '[Content_Types].xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
  <Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>
  <Override PartName="/word/footer1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.footer+xml"/>
</Types>`
  )

  zip.file(
    '_rels/.rels',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>`
  )

  zip.file(
    'word/_rels/document.xml.rels',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
  <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/footer" Target="footer1.xml"/>
</Relationships>`
  )

  zip.file(
    'word/styles.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:style w:type="paragraph" w:default="1" w:styleId="Normal">
    <w:name w:val="Normal"/>
    <w:pPr><w:spacing w:after="120" w:line="280" w:lineRule="auto"/></w:pPr>
    <w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman"/><w:sz w:val="22"/></w:rPr>
  </w:style>
  <w:style w:type="paragraph" w:styleId="Heading1">
    <w:name w:val="heading 1"/>
    <w:pPr><w:spacing w:before="220" w:after="100"/><w:keepNext/></w:pPr>
    <w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman"/><w:b/><w:sz w:val="28"/><w:color w:val="1F3D2B"/></w:rPr>
  </w:style>
  <w:style w:type="paragraph" w:styleId="Heading2">
    <w:name w:val="heading 2"/>
    <w:pPr><w:spacing w:before="180" w:after="80"/><w:keepNext/></w:pPr>
    <w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman"/><w:b/><w:sz w:val="24"/></w:rPr>
  </w:style>
</w:styles>`
  )

  zip.file(
    'word/footer1.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:ftr xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:p><w:pPr><w:jc w:val="right"/></w:pPr><w:r><w:rPr><w:sz w:val="18"/><w:color w:val="666666"/></w:rPr><w:t xml:space="preserve">${escapeXml(IDENTITY_LINE)} · Halaman </w:t></w:r><w:fldSimple w:instr="PAGE"/></w:p>
</w:ftr>`
  )

  const parts: string[] = [
    xmlPara(IDENTITY_LINE, undefined, true),
    xmlPara(options.title, 'Heading1', true),
  ]

  if (options.subtitle) parts.push(xmlPara(options.subtitle))
  const metaItems = [
    options.periodLabel ? `Periode: ${options.periodLabel}` : null,
    options.scopeLabel ? `Cakupan: ${options.scopeLabel}` : null,
    `Total Data: ${options.rows.length}`,
    `Tanggal Ekspor: ${new Date().toLocaleDateString('id-ID', { dateStyle: 'long' })}`,
  ].filter(Boolean)
  parts.push(xmlPara(metaItems.join(' | ')))

  if (options.summaryPairs && options.summaryPairs.length > 0) {
    parts.push(xmlPara('Ringkasan', 'Heading2', true))
    for (const sp of options.summaryPairs) {
      parts.push(xmlPara(`${sp.label}: ${sp.value}`, undefined, true))
    }
  }

  if (options.sections && options.sections.length > 0) {
    for (const sec of options.sections) {
      parts.push(xmlPara(sec.heading, 'Heading2', true))
      for (const p of sec.paragraphs) {
        parts.push(xmlPara(p))
      }
    }
  }

  const cellXml = (text: string, isHeader = false) => {
    const shd = isHeader ? '<w:shd w:val="clear" w:color="auto" w:fill="E8EFEA"/>' : ''
    const bdr =
      '<w:tcBorders><w:top w:val="single" w:sz="4" w:color="CCCCCC"/><w:left w:val="single" w:sz="4" w:color="CCCCCC"/><w:bottom w:val="single" w:sz="4" w:color="CCCCCC"/><w:right w:val="single" w:sz="4" w:color="CCCCCC"/></w:tcBorders>'
    const rPr = isHeader ? '<w:rPr><w:b/><w:sz w:val="19"/></w:rPr>' : '<w:rPr><w:sz w:val="19"/></w:rPr>'
    return `<w:tc><w:tcPr>${bdr}${shd}</w:tcPr><w:p><w:r>${rPr}<w:t xml:space="preserve">${escapeXml(text)}</w:t></w:r></w:p></w:tc>`
  }

  const headerRow = `<w:tr>${options.columns.map((c) => cellXml(c.header, true)).join('')}</w:tr>`
  const bodyRows =
    options.rows.length === 0
      ? `<w:tr>${cellXml('Belum ada data pada cakupan yang dipilih.')}</w:tr>`
      : options.rows
          .map(
            (r) =>
              `<w:tr>${options.columns.map((c) => cellXml(formatCellDisplay(c.accessor(r)), false)).join('')}</w:tr>`
          )
          .join('')

  parts.push(
    `<w:tbl><w:tblPr><w:tblW w:w="9000" w:type="dxa"/><w:tblBorders><w:top w:val="single" w:sz="4" w:color="CCCCCC"/><w:left w:val="single" w:sz="4" w:color="CCCCCC"/><w:bottom w:val="single" w:sz="4" w:color="CCCCCC"/><w:right w:val="single" w:sz="4" w:color="CCCCCC"/><w:insideH w:val="single" w:sz="4" w:color="CCCCCC"/><w:insideV w:val="single" w:sz="4" w:color="CCCCCC"/></w:tblBorders></w:tblPr>${headerRow}${bodyRows}</w:tbl>`
  )

  zip.file(
    'word/document.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <w:body>
    ${parts.join('\n    ')}
    <w:sectPr>
      <w:footerReference w:type="default" r:id="rId2"/>
      <w:pgSz w:w="11906" w:h="16838"/>
      <w:pgMar w:top="1440" w:right="1200" w:bottom="1440" w:left="1200"/>
    </w:sectPr>
  </w:body>
</w:document>`
  )

  const blob = await zip.generateAsync({ type: 'blob' })
  triggerBlobDownload(
    blob,
    options.fileName.endsWith('.docx') ? options.fileName : `${options.fileName}.docx`
  )
}

function triggerBlobDownload(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = fileName
  document.body.appendChild(link)
  link.click()
  document.body.removeChild(link)
  URL.revokeObjectURL(url)
}
