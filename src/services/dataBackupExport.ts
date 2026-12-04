import * as XLSX from 'xlsx'
import { fetchGroupSettings } from '@/services/dashboardApi'
import { fetchTeamDirectory } from '@/services/membersApi'
import { fetchAllProgramMilestones, fetchProgramsBundle } from '@/services/programsApi'
import { fetchDailyActivities } from '@/services/dailyDocumentationApi'
import { fetchFinanceLedgerData } from '@/services/financeApi'
import { fetchInventoryItems } from '@/services/inventoryApi'
import { fetchSponsors } from '@/services/sponsorsApi'
import { fetchStakeholderDirectoryBundle } from '@/services/stakeholdersApi'
import { fetchSurveyResponses } from '@/services/surveysApi'

export interface OperationalBackupManifest {
  exported_at: string
  schema_version: string
  project: string
  storage_note: string
  counts: {
    members: number
    programs: number
    milestones: number
    documentations: number
    finance_transactions: number
    inventory_items: number
    sponsors: number
    stakeholder_contacts: number
    survey_responses: number
  }
}

export async function collectOperationalBackupSnapshot() {
  const [
    groupSettings,
    members,
    programsBundle,
    milestones,
    documentations,
    financeLedger,
    inventoryItems,
    sponsors,
    stakeholderBundle,
    surveyResponses,
  ] = await Promise.all([
    fetchGroupSettings(),
    fetchTeamDirectory(),
    fetchProgramsBundle(),
    fetchAllProgramMilestones(),
    fetchDailyActivities(),
    fetchFinanceLedgerData(),
    fetchInventoryItems(),
    fetchSponsors(),
    fetchStakeholderDirectoryBundle(),
    fetchSurveyResponses({}),
  ])

  const contacts = stakeholderBundle.contacts

  const manifest: OperationalBackupManifest = {
    exported_at: new Date().toISOString(),
    schema_version: '1.0',
    project: 'KKN SPACE — Desa Pringgasela Selatan (2026–2027)',
    storage_note:
      'File biner pada bucket privat kkn-private (foto, video, dokumen) merupakan aset terpisah dan tidak ikut terunduh dalam ekspor tabular/JSON ini.',
    counts: {
      members: members.length,
      programs: programsBundle.programs.length,
      milestones: milestones.length,
      documentations: documentations.length,
      finance_transactions: financeLedger.transactions.length,
      inventory_items: inventoryItems.length,
      sponsors: sponsors.length,
      stakeholder_contacts: contacts.length,
      survey_responses: surveyResponses.length,
    },
  }

  return {
    manifest,
    group_settings: groupSettings,
    members,
    programs: programsBundle.programs,
    milestones,
    documentations: documentations.map((d) => ({
      id: d.id,
      title: d.title,
      activity_date: d.activity_date,
      start_time: d.start_time,
      end_time: d.end_time,
      location_name: d.location_name,
      category: d.source_category_label || d.category,
      publication_status: d.publication_status,
      work_program_id: d.work_program_id ?? null,
      pic_user_id: d.pic_user_id ?? null,
      involved_member_ids: d.involved_member_ids ?? [],
      description: d.description,
      results: d.results,
      media_count: d.photos?.length ?? 0,
      media_file_ids: (d.photos ?? []).map((p) => p.file_id).filter(Boolean),
      source_table: d.source_table ?? 'activity_documentations',
      created_at: d.created_at,
    })),
    finance_categories: financeLedger.categories,
    finance_transactions: financeLedger.transactions,
    inventory_items: inventoryItems,
    sponsors,
    stakeholder_contacts: contacts,
    survey_responses: surveyResponses,
  }
}

export async function downloadOperationalBackupJson(): Promise<OperationalBackupManifest> {
  const snapshot = await collectOperationalBackupSnapshot()
  const blob = new Blob([JSON.stringify(snapshot, null, 2)], {
    type: 'application/json;charset=utf-8',
  })
  const url = URL.createObjectURL(blob)
  const dateStamp = new Date().toISOString().slice(0, 10)
  const link = document.createElement('a')
  link.href = url
  link.download = `kkn-space-backup-${dateStamp}.json`
  document.body.appendChild(link)
  link.click()
  document.body.removeChild(link)
  URL.revokeObjectURL(url)
  return snapshot.manifest
}

export async function downloadOperationalBackupXlsx(): Promise<OperationalBackupManifest> {
  const snapshot = await collectOperationalBackupSnapshot()
  const wb = XLSX.utils.book_new()

  const addSheet = (name: string, rows: Record<string, unknown>[]) => {
    const safeRows = rows.length > 0 ? rows : [{ catatan: 'Belum ada data' }]
    const ws = XLSX.utils.json_to_sheet(safeRows)
    XLSX.utils.book_append_sheet(wb, ws, name.slice(0, 31))
  }

  addSheet('Manifest', [
    {
      exported_at: snapshot.manifest.exported_at,
      project: snapshot.manifest.project,
      storage_note: snapshot.manifest.storage_note,
      ...snapshot.manifest.counts,
    },
  ])

  addSheet(
    'Anggota',
    snapshot.members.map((m) => ({
      id: m.id,
      nama_lengkap: m.full_name,
      peran: m.role,
      jabatan: m.position_label ?? '',
      divisi: m.division ?? '',
      nim: m.identity_number ?? '',
      prodi: m.study_program ?? '',
      universitas: m.university ?? '',
      status_aktif: m.is_active ? 'Aktif' : 'Nonaktif',
      linked_user_id: m.linked_user_id ?? '',
    }))
  )

  addSheet(
    'Program Kerja',
    snapshot.programs.map((p) => ({
      id: p.id,
      judul: p.title,
      kategori: p.category ?? '',
      status: p.status,
      publikasi: p.publication_status,
      tanggal_mulai: p.start_date ?? '',
      tanggal_selesai: p.end_date ?? '',
      lokasi: p.location ?? '',
      anggaran_rencana: p.planned_budget ?? 0,
      tujuan: p.objectives ?? '',
      indikator_keberhasilan: p.success_indicators ?? '',
      hasil_aktual: p.actual_result ?? '',
    }))
  )

  addSheet(
    'Milestone',
    snapshot.milestones.map((ms) => ({
      id: ms.id,
      program_id: ms.program_id,
      judul: ms.title,
      status: ms.status,
      bobot: ms.weight,
      tenggat: ms.due_date ?? '',
      catatan_evaluasi: ms.evaluation_notes ?? '',
    }))
  )

  addSheet(
    'Dokumentasi',
    snapshot.documentations.map((d) => ({
      id: d.id,
      tanggal: d.activity_date,
      judul: d.title,
      kategori: d.category,
      lokasi: d.location_name,
      status_publikasi: d.publication_status,
      program_id: d.work_program_id ?? '',
      jumlah_media: d.media_count,
      file_ids: d.media_file_ids.join(', '),
      sumber_tabel: d.source_table,
    }))
  )

  const catMap = new Map(snapshot.finance_categories.map((c) => [c.id, c.name]))
  addSheet(
    'Keuangan',
    snapshot.finance_transactions.map((t) => ({
      id: t.id,
      tanggal: t.transaction_date,
      tipe: t.type,
      kategori: t.category_id ? (catMap.get(t.category_id) ?? t.category_id) : '',
      nominal: t.amount,
      deskripsi: t.description,
      diarsipkan: t.is_archived ? 'Ya' : 'Tidak',
      reversal_of: t.reversal_of_transaction_id ?? '',
    }))
  )

  addSheet(
    'Inventaris',
    snapshot.inventory_items.map((item) => ({
      id: item.id,
      kode: item.item_code,
      nama: item.name,
      kategori: item.category,
      jumlah: item.quantity,
      satuan: item.unit,
      kondisi: item.condition,
      status: item.item_status,
      kepemilikan: item.ownership_type,
      lokasi: item.current_location ?? '',
      pemegang: item.current_holder_name ?? '',
    }))
  )

  addSheet(
    'Sponsor & Mitra',
    snapshot.sponsors.map((s) => ({
      id: s.id,
      nama: s.name,
      kategori: s.category,
      status_kemitraan: s.partnership_status,
      kontak: s.contact_name ?? '',
      telepon: s.contact_phone ?? '',
      email: s.contact_email ?? '',
      publik: s.publication_status === 'published' ? 'Ya' : 'Tidak',
    }))
  )

  addSheet(
    'Direktori Kontak',
    snapshot.stakeholder_contacts.map((c) => ({
      id: c.id,
      nama_lengkap: c.full_name,
      jabatan: c.job_title ?? '',
      organisasi: c.organization ?? '',
      kategori: c.category,
      telepon: c.phone ?? '',
      whatsapp: c.whatsapp_number ?? '',
      email: c.email ?? '',
      alamat: c.address ?? '',
    }))
  )

  const dateStamp = new Date().toISOString().slice(0, 10)
  XLSX.writeFile(wb, `kkn-space-backup-${dateStamp}.xlsx`)
  return snapshot.manifest
}
