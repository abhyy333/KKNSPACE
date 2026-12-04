import JSZip from 'jszip'
import { formatRupiah } from '@/lib/finance'
import type { Sponsor } from '@/types/sponsor'
import type {
  ActivityDocumentation,
  GroupSettings,
  InventoryItem,
  KknTeamDirectoryMember,
  WorkProgram,
  WorkProgramMilestone,
} from '@/types/database'

export type ReportTemplatePreset = 'unram_standar' | 'ringkas_eksekutif' | 'kustom'
export type ReportSectionReviewStatus = 'draft' | 'reviewed' | 'approved'

export type ReportSectionKey =
  | 'kata_pengantar'
  | 'ringkasan'
  | 'pendahuluan'
  | 'gambaran_lokasi'
  | 'hasil_observasi'
  | 'pembahasan_proker'
  | 'kendala_evaluasi'
  | 'kesimpulan_saran'

export interface ReportSectionState {
  key: ReportSectionKey
  title: string
  content: string
  status: ReportSectionReviewStatus
  userEdited: boolean
}

export interface ReportExportPayload {
  groupName: string
  villageName: string
  district: string
  regency: string
  province: string
  university: string
  periodStart: string | null
  periodEnd: string | null
  template: ReportTemplatePreset
  reportStatus: 'draft' | 'final'
  includeSections: {
    cover: boolean
    approval: boolean
    foreword: boolean
    toc: boolean
    summary: boolean
    intro: boolean
    village: boolean
    observation: boolean
    programs: boolean
    budget: boolean
    inventory: boolean
    partners: boolean
    evaluation: boolean
    conclusion: boolean
    appendix: boolean
  }
  sections: Record<ReportSectionKey, ReportSectionState>
  members: KknTeamDirectoryMember[]
  programs: WorkProgram[]
  milestones: WorkProgramMilestone[]
  documentations: ActivityDocumentation[]
  finance: {
    totalIncome: number
    totalExpense: number
    balance: number
    transactionCount: number
  }
  inventory: InventoryItem[]
  sponsors: Sponsor[]
  surveyCount: number
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;')
}

function xmlParagraph(text: string, style?: string, bold = false, align?: 'center' | 'both' | 'left'): string {
  const pPrParts: string[] = []
  if (style) pPrParts.push(`<w:pStyle w:val="${style}"/>`)
  if (align) pPrParts.push(`<w:jc w:val="${align}"/>`)
  const pPr = pPrParts.length > 0 ? `<w:pPr>${pPrParts.join('')}</w:pPr>` : ''
  const rPr = bold ? '<w:rPr><w:b/></w:rPr>' : ''
  return `<w:p>${pPr}<w:r>${rPr}<w:t xml:space="preserve">${escapeXml(text)}</w:t></w:r></w:p>`
}

function xmlMultiLineParagraphs(text: string, align: 'both' | 'left' = 'both'): string {
  const lines = text
    .split(/\n+/)
    .map((l) => l.trim())
    .filter(Boolean)
  if (lines.length === 0) return xmlParagraph('[Data belum tersedia]', undefined, false, align)
  return lines.map((line) => xmlParagraph(line, undefined, false, align)).join('')
}

function xmlTable(headers: string[], rows: string[][]): string {
  const cell = (text: string, isHeader = false) => {
    const shd = isHeader ? '<w:shd w:val="clear" w:color="auto" w:fill="E8EFEA"/>' : ''
    const bdr =
      '<w:tcBorders><w:top w:val="single" w:sz="4" w:color="CCCCCC"/><w:left w:val="single" w:sz="4" w:color="CCCCCC"/><w:bottom w:val="single" w:sz="4" w:color="CCCCCC"/><w:right w:val="single" w:sz="4" w:color="CCCCCC"/></w:tcBorders>'
    const rPr = isHeader ? '<w:rPr><w:b/><w:sz w:val="20"/></w:rPr>' : '<w:rPr><w:sz w:val="20"/></w:rPr>'
    return `<w:tc><w:tcPr>${bdr}${shd}</w:tcPr><w:p><w:r>${rPr}<w:t xml:space="preserve">${escapeXml(text)}</w:t></w:r></w:p></w:tc>`
  }

  const headerRow = `<w:tr>${headers.map((h) => cell(h, true)).join('')}</w:tr>`
  const bodyRows = rows.map((r) => `<w:tr>${r.map((c) => cell(c, false)).join('')}</w:tr>`).join('')
  return `<w:tbl><w:tblPr><w:tblW w:w="9000" w:type="dxa"/><w:tblBorders><w:top w:val="single" w:sz="4" w:color="CCCCCC"/><w:left w:val="single" w:sz="4" w:color="CCCCCC"/><w:bottom w:val="single" w:sz="4" w:color="CCCCCC"/><w:right w:val="single" w:sz="4" w:color="CCCCCC"/><w:insideH w:val="single" w:sz="4" w:color="CCCCCC"/><w:insideV w:val="single" w:sz="4" w:color="CCCCCC"/></w:tblBorders></w:tblPr>${headerRow}${bodyRows}</w:tbl>`
}

export function buildFactualDraftSections(params: {
  settings: GroupSettings | null
  villageName: string
  villageDescription: string | null
  programs: WorkProgram[]
  milestones: WorkProgramMilestone[]
  documentations: ActivityDocumentation[]
  finance: { totalIncome: number; totalExpense: number; balance: number; transactionCount: number }
  inventoryCount: number
  sponsors: Sponsor[]
  surveyCount: number
}): Record<ReportSectionKey, ReportSectionState> {
  const {
    settings,
    villageName,
    villageDescription,
    programs,
    milestones,
    documentations,
    finance,
    inventoryCount,
    sponsors,
    surveyCount,
  } = params

  const groupName = settings?.group_name?.trim() || '[Data belum tersedia]'
  const periodLabel =
    settings?.period_start && settings?.period_end
      ? `${settings.period_start} sampai ${settings.period_end}`
      : '[Perlu verifikasi oleh tim]'
  const completedPrograms = programs.filter((p) => p.status === 'completed')
  const ongoingPrograms = programs.filter((p) => p.status === 'ongoing')
  const programsWithResult = programs.filter((p) => Boolean(p.actual_result?.trim()))
  const delayedMilestones = milestones.filter((m) => m.status === 'delayed')
  const milestoneNotes = milestones
    .map((m) => m.evaluation_notes?.trim())
    .filter((n): n is string => Boolean(n))

  const kataPengantar = [
    `Puji syukur ke hadirat Tuhan Yang Maha Esa atas tersusunnya laporan pertanggungjawaban kegiatan Kuliah Kerja Nyata (KKN) ${groupName} di Desa ${villageName} untuk periode pelaksanaan ${periodLabel}.`,
    `Laporan ini disusun berdasarkan catatan operasional aktual yang terdokumentasi dalam sistem KKN SPACE, mencakup ${programs.length} program kerja, ${documentations.length} catatan dokumentasi kegiatan, ${finance.transactionCount} transaksi kas tercatat, serta ${surveyCount} respons survei lapangan.`,
    `Tim menyampaikan terima kasih kepada Pemerintah Desa ${villageName}, Dosen Pembimbing Lapangan, serta seluruh pihak mitra yang telah mendukung pelaksanaan program pengabdian. [Tambahkan ucapan terima kasih spesifik bila diperlukan]`,
  ].join('\n\n')

  const ringkasan = [
    `Pelaksanaan KKN ${groupName} di Desa ${villageName} mencatat total ${programs.length} program kerja (${completedPrograms.length} berstatus selesai, ${ongoingPrograms.length} berjalan) dengan ${milestones.length} milestone terpantau.`,
    `Dari sisi dokumentasi operasional, tercatat ${documentations.length} kegiatan lapangan. Pengelolaan keuangan mencatat total pemasukan sebesar ${formatRupiah(finance.totalIncome)}, total pengeluaran sebesar ${formatRupiah(finance.totalExpense)}, dan saldo akhir sebesar ${formatRupiah(finance.balance)}.`,
    programsWithResult.length < programs.length
      ? `[Perlu verifikasi oleh tim: masih terdapat ${programs.length - programsWithResult.length} program kerja yang belum memiliki catatan hasil aktual.]`
      : `Seluruh program kerja telah dilengkapi catatan hasil aktual pelaksanaan.`,
  ].join('\n\n')

  const pendahuluan = [
    `Kegiatan KKN di Desa ${villageName} dilaksanakan sebagai bentuk pengabdian kepada masyarakat oleh tim ${groupName} pada periode ${periodLabel}.`,
    `Penyusunan program kerja didasarkan pada pemetaan kebutuhan desa, koordinasi dengan pemerintah desa, serta hasil observasi lapangan yang dihimpun melalui instrumen survei (${surveyCount} respons tercatat).`,
    `Tujuan utama laporan ini adalah menyajikan rekam jejak perencanaan, pelaksanaan, realisasi anggaran, capaian indikator, serta evaluasi objektif kegiatan tim selama bertugas.`,
  ].join('\n\n')

  const gambaranLokasi = villageDescription?.trim()
    ? `${villageDescription.trim()}\n\n[Perlu verifikasi oleh tim: tambahkan batas wilayah administratif dan data demografis terbaru apabila diperlukan oleh pedoman kampus.]`
    : `Desa ${villageName} merupakan lokasi pelaksanaan pengabdian tim ${groupName}. [Data belum tersedia: lengkapi profil geografis dan demografis desa dari menu Profil Desa atau hasil survei lapangan.]`

  const hasilObservasi =
    surveyCount > 0 || documentations.length > 0
      ? `Berdasarkan pencatatan tim, terdapat ${surveyCount} respons survei lapangan dan ${documentations.length} catatan kegiatan/observasi yang terdokumentasi di lapangan. [Perlu verifikasi oleh tim: rangkum temuan kuantitatif utama dari rekap survei sebelum finalisasi laporan.]`
      : `[Data belum tersedia: belum ada respons survei maupun catatan observasi lapangan yang tersimpan dalam sistem.]`

  const pembahasanProker =
    programs.length > 0
      ? programs
          .map((p, idx) => {
            const progDocs = documentations.filter((d) => d.work_program_id === p.id).length
            const resultText = p.actual_result?.trim() || '[Tambahkan hasil evaluasi]'
            const indicatorText = p.success_indicators?.trim() || '[Data belum tersedia]'
            return `${idx + 1}. ${p.title} (Status: ${p.status})\nTujuan: ${p.objectives?.trim() || p.description?.trim() || '[Data belum tersedia]'}\nIndikator Keberhasilan: ${indicatorText}\nHasil Aktual: ${resultText} (Bukti dokumentasi terkait: ${progDocs} catatan).`
          })
          .join('\n\n')
      : `[Data belum tersedia: belum ada program kerja yang tercatat.]`

  const kendalaEvaluasi = [
    delayedMilestones.length > 0
      ? `Terdapat ${delayedMilestones.length} milestone yang tercatat mengalami keterlambatan (${delayedMilestones.map((m) => m.title).join(', ')}).`
      : `Tidak terdapat milestone yang ditandai terlambat pada catatan sistem.`,
    milestoneNotes.length > 0
      ? `Catatan evaluasi lapangan yang terekam: ${milestoneNotes.join(' | ')}`
      : `[Tambahkan hasil evaluasi: uraikan kendala teknis, koordinasi lapangan, dan penyesuaian jadwal yang dialami tim secara objektif.]`,
    `Pengelolaan inventaris posko mencatat ${inventoryCount} item aset, sementara kerja sama eksternal mencatat ${sponsors.length} entitas mitra/sponsor.`,
  ].join('\n\n')

  const kesimpulanSaran = [
    `Secara keseluruhan, tim ${groupName} telah menjalankan ${programs.length} program kerja di Desa ${villageName} dengan ${completedPrograms.length} program berstatus selesai dan ${documentations.length} dokumentasi kegiatan tercatat.`,
    `[Perlu verifikasi oleh tim: pastikan seluruh capaian program yang tercantum telah didukung bukti dokumentasi dan realisasi anggaran yang sesuai sebelum pengesahan.]`,
    `Saran untuk periode berikutnya: pertahankan pencatatan transaksi kas, milestone program kerja, dan unggahan bukti lapangan secara real-time agar proses pertanggungjawaban akademik berjalan tertib.`,
  ].join('\n\n')

  return {
    kata_pengantar: { key: 'kata_pengantar', title: 'Kata Pengantar', content: kataPengantar, status: 'draft', userEdited: false },
    ringkasan: { key: 'ringkasan', title: 'Ringkasan Kegiatan', content: ringkasan, status: 'draft', userEdited: false },
    pendahuluan: { key: 'pendahuluan', title: 'Bab I. Pendahuluan', content: pendahuluan, status: 'draft', userEdited: false },
    gambaran_lokasi: { key: 'gambaran_lokasi', title: 'Bab II. Gambaran Umum Lokasi', content: gambaranLokasi, status: 'draft', userEdited: false },
    hasil_observasi: { key: 'hasil_observasi', title: 'Kondisi dan Hasil Observasi Desa', content: hasilObservasi, status: 'draft', userEdited: false },
    pembahasan_proker: { key: 'pembahasan_proker', title: 'Bab III. Pelaksanaan & Hasil Program Kerja', content: pembahasanProker, status: 'draft', userEdited: false },
    kendala_evaluasi: { key: 'kendala_evaluasi', title: 'Bab IV. Kendala dan Evaluasi', content: kendalaEvaluasi, status: 'draft', userEdited: false },
    kesimpulan_saran: { key: 'kesimpulan_saran', title: 'Bab V. Kesimpulan dan Saran', content: kesimpulanSaran, status: 'draft', userEdited: false },
  }
}

export async function exportFinalReportDocx(payload: ReportExportPayload): Promise<void> {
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
    <w:pPr><w:spacing w:after="140" w:line="320" w:lineRule="auto"/></w:pPr>
    <w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman"/><w:sz w:val="24"/></w:rPr>
  </w:style>
  <w:style w:type="paragraph" w:styleId="Heading1">
    <w:name w:val="heading 1"/>
    <w:pPr><w:spacing w:before="260" w:after="120"/><w:keepNext/></w:pPr>
    <w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman"/><w:b/><w:sz w:val="28"/><w:color w:val="1E3A2F"/></w:rPr>
  </w:style>
  <w:style w:type="paragraph" w:styleId="Heading2">
    <w:name w:val="heading 2"/>
    <w:pPr><w:spacing w:before="200" w:after="100"/><w:keepNext/></w:pPr>
    <w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman"/><w:b/><w:sz w:val="24"/></w:rPr>
  </w:style>
</w:styles>`
  )

  zip.file(
    'word/footer1.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:ftr xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:p><w:pPr><w:jc w:val="right"/></w:pPr><w:r><w:rPr><w:sz w:val="18"/><w:color w:val="666666"/></w:rPr><w:t xml:space="preserve">KKN ${escapeXml(payload.groupName)} · Halaman </w:t></w:r><w:fldSimple w:instr="PAGE"/></w:p>
</w:ftr>`
  )

  const parts: string[] = []
  const inc = payload.includeSections

  if (inc.cover) {
    parts.push(xmlParagraph('LAPORAN PERTANGGUNGJAWABAN KEGIATAN', 'Heading1', true, 'center'))
    parts.push(xmlParagraph('KULIAH KERJA NYATA (KKN)', 'Heading1', true, 'center'))
    parts.push(xmlParagraph(`DESA ${payload.villageName.toUpperCase()}`, 'Heading2', true, 'center'))
    parts.push(xmlParagraph(`${payload.district}, ${payload.regency}, ${payload.province}`, undefined, false, 'center'))
    parts.push(xmlParagraph(`Kelompok: ${payload.groupName} | Status Dokumen: ${payload.reportStatus === 'final' ? 'FINAL' : 'DRAF'}`, undefined, true, 'center'))
    parts.push(xmlParagraph(`${payload.university}`, undefined, true, 'center'))
    parts.push('<w:p><w:r><w:br w:type="page"/></w:r></w:p>')
  }

  if (inc.approval) {
    parts.push(xmlParagraph('LEMBAR PENGESAHAN', 'Heading1', true, 'center'))
    parts.push(xmlParagraph(`Laporan kegiatan KKN ${payload.groupName} di Desa ${payload.villageName} ini disusun sebagai bentuk pertanggungjawaban resmi pelaksanaan program pengabdian.`, undefined, false, 'both'))
    const ketua = payload.members.find((m) => m.role === 'ketua')?.full_name || '[Perlu verifikasi oleh tim]'
    const dpl = payload.members.find((m) => m.role === 'dpl')?.full_name || '[Perlu verifikasi oleh tim]'
    parts.push(xmlTable(['Jabatan', 'Nama', 'Tanda Tangan'], [
      ['Ketua Kelompok', ketua, '____________________'],
      ['Dosen Pembimbing Lapangan', dpl, '____________________'],
    ]))
    parts.push('<w:p><w:r><w:br w:type="page"/></w:r></w:p>')
  }

  if (inc.foreword) {
    parts.push(xmlParagraph(payload.sections.kata_pengantar.title, 'Heading1', true))
    parts.push(xmlMultiLineParagraphs(payload.sections.kata_pengantar.content))
  }

  if (inc.toc) {
    parts.push(xmlParagraph('DAFTAR ISI', 'Heading1', true))
    const tocItems = [
      inc.foreword && 'Kata Pengantar',
      inc.summary && 'Ringkasan Kegiatan',
      inc.intro && 'Bab I. Pendahuluan',
      inc.village && 'Bab II. Gambaran Umum Lokasi',
      inc.observation && 'Kondisi dan Hasil Observasi Desa',
      inc.programs && 'Bab III. Pelaksanaan & Hasil Program Kerja',
      inc.budget && 'Realisasi Penggunaan Anggaran',
      inc.inventory && 'Inventaris dan Aset Posko',
      inc.partners && 'Kerja Sama Mitra dan Sponsor',
      inc.evaluation && 'Bab IV. Kendala dan Evaluasi',
      inc.conclusion && 'Bab V. Kesimpulan dan Saran',
      inc.appendix && 'Lampiran Dokumentasi Kegiatan',
    ].filter((x): x is string => Boolean(x))
    tocItems.forEach((item, i) => parts.push(xmlParagraph(`${i + 1}. ${item}`, undefined, false, 'left')))
  }

  if (inc.summary) {
    parts.push(xmlParagraph(payload.sections.ringkasan.title, 'Heading1', true))
    parts.push(xmlMultiLineParagraphs(payload.sections.ringkasan.content))
  }

  if (inc.intro) {
    parts.push(xmlParagraph(payload.sections.pendahuluan.title, 'Heading1', true))
    parts.push(xmlMultiLineParagraphs(payload.sections.pendahuluan.content))
  }

  if (inc.village) {
    parts.push(xmlParagraph(payload.sections.gambaran_lokasi.title, 'Heading1', true))
    parts.push(xmlMultiLineParagraphs(payload.sections.gambaran_lokasi.content))
  }

  if (inc.observation) {
    parts.push(xmlParagraph(payload.sections.hasil_observasi.title, 'Heading2', true))
    parts.push(xmlMultiLineParagraphs(payload.sections.hasil_observasi.content))
  }

  if (inc.programs) {
    parts.push(xmlParagraph(payload.sections.pembahasan_proker.title, 'Heading1', true))
    parts.push(xmlMultiLineParagraphs(payload.sections.pembahasan_proker.content))
    if (payload.programs.length > 0) {
      parts.push(
        xmlTable(
          ['No', 'Program Kerja', 'Status', 'Anggaran Rencana', 'Hasil Aktual'],
          payload.programs.map((p, i) => [
            String(i + 1),
            p.title,
            p.status,
            formatRupiah(p.planned_budget ?? 0),
            p.actual_result?.trim() || '[Data belum tersedia]',
          ])
        )
      )
    }
  }

  if (inc.budget) {
    parts.push(xmlParagraph('Realisasi Penggunaan Anggaran', 'Heading2', true))
    parts.push(
      xmlTable(
        ['Ringkasan Kas', 'Nominal'],
        [
          ['Total Pemasukan', formatRupiah(payload.finance.totalIncome)],
          ['Total Pengeluaran', formatRupiah(payload.finance.totalExpense)],
          ['Saldo Akhir', formatRupiah(payload.finance.balance)],
          ['Jumlah Transaksi Tercatat', String(payload.finance.transactionCount)],
        ]
      )
    )
  }

  if (inc.inventory && payload.inventory.length > 0) {
    parts.push(xmlParagraph('Inventaris dan Aset Posko', 'Heading2', true))
    parts.push(
      xmlTable(
        ['Kode', 'Nama Barang', 'Jumlah', 'Kondisi', 'Status'],
        payload.inventory.map((it) => [
          it.item_code || '-',
          it.name || '-',
          `${it.quantity} ${it.unit}`,
          it.condition || '-',
          it.item_status || '-',
        ])
      )
    )
  }

  if (inc.partners) {
    parts.push(xmlParagraph('Kerja Sama Mitra dan Sponsor', 'Heading2', true))
    if (payload.sponsors.length > 0) {
      parts.push(
        xmlTable(
          ['Mitra / Sponsor', 'Kategori', 'Status'],
          payload.sponsors.map((s) => [s.name, s.category || '-', s.partnership_status || '-'])
        )
      )
    } else {
      parts.push(xmlParagraph('[Data belum tersedia: belum ada mitra atau sponsor tercatat.]'))
    }
  }

  if (inc.evaluation) {
    parts.push(xmlParagraph(payload.sections.kendala_evaluasi.title, 'Heading1', true))
    parts.push(xmlMultiLineParagraphs(payload.sections.kendala_evaluasi.content))
  }

  if (inc.conclusion) {
    parts.push(xmlParagraph(payload.sections.kesimpulan_saran.title, 'Heading1', true))
    parts.push(xmlMultiLineParagraphs(payload.sections.kesimpulan_saran.content))
  }

  if (inc.appendix) {
    parts.push(xmlParagraph('Lampiran Dokumentasi Kegiatan', 'Heading1', true))
    if (payload.documentations.length > 0) {
      parts.push(
        xmlTable(
          ['Tanggal', 'Judul Kegiatan', 'Lokasi', 'Jumlah Media'],
          payload.documentations.map((d) => [
            d.activity_date,
            d.title,
            d.location_name,
            String(d.photos?.length ?? 0),
          ])
        )
      )
    } else {
      parts.push(xmlParagraph('[Lengkapi dokumentasi pendukung: belum ada dokumentasi pada rentang waktu yang dipilih.]'))
    }
  }

  zip.file(
    'word/document.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <w:body>
    ${parts.join('\n    ')}
    <w:sectPr>
      <w:footerReference w:type="default" r:id="rId2"/>
      <w:pgSz w:w="11906" w:h="16838"/>
      <w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440"/>
    </w:sectPr>
  </w:body>
</w:document>`
  )

  const blob = await zip.generateAsync({ type: 'blob' })
  const url = URL.createObjectURL(blob)
  const dateStamp = new Date().toISOString().slice(0, 10)
  const link = document.createElement('a')
  link.href = url
  link.download = `laporan-akhir-kkn-${dateStamp}.docx`
  document.body.appendChild(link)
  link.click()
  document.body.removeChild(link)
  URL.revokeObjectURL(url)
}
