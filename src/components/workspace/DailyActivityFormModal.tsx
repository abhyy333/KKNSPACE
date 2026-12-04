import React, { useEffect, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useAuth } from '@/hooks/useAuth'
import { useToast } from '@/components/ui/toast'
import { Modal } from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { formatBytes } from '@/services/storageApi'
import { fetchOfficialKknMembers } from '@/services/dashboardApi'
import { fetchProgramsBundle } from '@/services/programsApi'
import {
  computeKknDayNumber,
  createDailyActivityWithMedia,
  fetchOfficialKknDateRange,
  getLocalDateKey,
  updateDailyActivityWithMedia,
  type DailyActivityFormInput,
} from '@/services/dailyDocumentationApi'
import type {
  ActivityDocCategory,
  ActivityDocumentation,
  PublicationStatus,
} from '@/types/database'
import { Loader2, Upload, WifiOff, X } from 'lucide-react'
import { queueOfflineDocDraft } from '@/services/offlineDocDrafts'

export const CATEGORY_LABELS: Record<ActivityDocCategory, string> = {
  program_kerja: 'Program Kerja',
  observasi_survei: 'Observasi & Survei',
  kegiatan_desa: 'Kegiatan Desa',
  sosialisasi: 'Sosialisasi',
  lainnya: 'Lainnya',
}

interface DailyActivityFormModalProps {
  open: boolean
  onClose: () => void
  editingActivity?: ActivityDocumentation | null
  presetDate?: string
  defaultProgramId?: string
  onSaved?: (activity: ActivityDocumentation) => void
}

export const DailyActivityFormModal: React.FC<DailyActivityFormModalProps> = ({
  open,
  onClose,
  editingActivity = null,
  presetDate,
  defaultProgramId = '',
  onSaved,
}) => {
  const queryClient = useQueryClient()
  const { toast } = useToast()
  const { user, membership, isSuperAdmin } = useAuth()

  const isLeadOrAdmin =
    isSuperAdmin || membership?.role === 'ketua' || membership?.role === 'sekretaris'

  const { data: dateConfig } = useQuery({
    queryKey: ['workspace', 'kkn-date-range'],
    queryFn: fetchOfficialKknDateRange,
    staleTime: 120_000,
    enabled: open,
  })

  const { data: officialMembers = [] } = useQuery({
    queryKey: ['workspace', 'official-members'],
    queryFn: fetchOfficialKknMembers,
    staleTime: 60_000,
    enabled: open,
  })

  const { data: programsBundle } = useQuery({
    queryKey: ['workspace', 'programs-bundle'],
    queryFn: fetchProgramsBundle,
    staleTime: 60_000,
    enabled: open,
  })

  const programs = programsBundle?.programs ?? []
  const kknStartDate = dateConfig?.startDate ?? null

  const [title, setTitle] = useState('')
  const [activityDate, setActivityDate] = useState(() => getLocalDateKey('Asia/Makassar'))
  const [startTime, setStartTime] = useState('')
  const [endTime, setEndTime] = useState('')
  const [locationName, setLocationName] = useState('')
  const [dusunName, setDusunName] = useState('')
  const [category, setCategory] = useState<ActivityDocCategory>('program_kerja')
  const [workProgramId, setWorkProgramId] = useState('')
  const [picUserId, setPicUserId] = useState('')
  const [involvedMemberIds, setInvolvedMemberIds] = useState<string[]>([])
  const [description, setDescription] = useState('')
  const [results, setResults] = useState('')
  const [publicationStatus, setPublicationStatus] = useState<PublicationStatus>('published')
  const [stagedFiles, setStagedFiles] = useState<File[]>([])
  const [formError, setFormError] = useState<string | null>(null)
  const [isOnline, setIsOnline] = useState(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true
  )

  useEffect(() => {
    const onOnline = () => setIsOnline(true)
    const onOffline = () => setIsOnline(false)
    window.addEventListener('online', onOnline)
    window.addEventListener('offline', onOffline)
    return () => {
      window.removeEventListener('online', onOnline)
      window.removeEventListener('offline', onOffline)
    }
  }, [])

  useEffect(() => {
    if (!open) return
    if (editingActivity) {
      setTitle(editingActivity.title)
      setActivityDate(editingActivity.activity_date)
      setStartTime(editingActivity.start_time ?? '')
      setEndTime(editingActivity.end_time ?? '')
      setLocationName(editingActivity.location_name)
      setDusunName(editingActivity.dusun_name ?? '')
      setCategory(editingActivity.category)
      setWorkProgramId(editingActivity.work_program_id ?? '')
      setPicUserId(editingActivity.pic_user_id ?? editingActivity.created_by ?? '')
      setInvolvedMemberIds(editingActivity.involved_member_ids ?? [])
      setDescription(editingActivity.description)
      setResults(editingActivity.results ?? '')
      setPublicationStatus(editingActivity.publication_status)
      setStagedFiles([])
      setFormError(null)
    } else {
      setTitle('')
      setActivityDate(presetDate || getLocalDateKey(dateConfig?.timezone || 'Asia/Makassar'))
      setStartTime('')
      setEndTime('')
      setLocationName('')
      setDusunName('')
      setCategory('program_kerja')
      setWorkProgramId(defaultProgramId || '')
      setPicUserId(user?.id || '')
      setInvolvedMemberIds(user?.id ? [user.id] : [])
      setDescription('')
      setResults('')
      setPublicationStatus(isLeadOrAdmin ? 'published' : 'draft')
      setStagedFiles([])
      setFormError(null)
    }
  }, [open, editingActivity, presetDate, defaultProgramId, dateConfig?.timezone, user?.id, isLeadOrAdmin])

  const toggleMemberSelection = (uid: string) => {
    setInvolvedMemberIds((prev) =>
      prev.includes(uid) ? prev.filter((id) => id !== uid) : [...prev, uid]
    )
  }

  const saveMutation = useMutation({
    mutationFn: async () => {
      const payload: DailyActivityFormInput = {
        title,
        activity_date: activityDate,
        start_time: startTime || undefined,
        end_time: endTime || undefined,
        location_name: locationName,
        dusun_name: dusunName || undefined,
        category,
        work_program_id: workProgramId || undefined,
        pic_user_id: picUserId || undefined,
        involved_member_ids: involvedMemberIds,
        description,
        results: results || undefined,
        publication_status: publicationStatus,
      }
      if (editingActivity) {
        return updateDailyActivityWithMedia(
          editingActivity.id,
          payload,
          stagedFiles,
          isLeadOrAdmin
        )
      }
      if (!isOnline) {
        queueOfflineDocDraft(payload, isLeadOrAdmin)
        return null
      }
      try {
        return await createDailyActivityWithMedia(payload, stagedFiles, isLeadOrAdmin)
      } catch (err) {
        const msg = err instanceof Error ? err.message : ''
        if (!navigator.onLine || /failed to fetch|networkerror|network request failed/i.test(msg)) {
          queueOfflineDocDraft(payload, isLeadOrAdmin)
          return null
        }
        throw err
      }
    },
    onSuccess: async (savedActivity) => {
      setStagedFiles([])
      if (!savedActivity) {
        toast({
          title: 'Disimpan sebagai Draf Offline',
          description:
            'Koneksi terputus. Metadata kegiatan tersimpan lokal dan akan disinkronkan saat online.',
          variant: 'warning',
        })
        onClose()
        return
      }
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['workspace', 'daily-activities'] }),
        queryClient.invalidateQueries({ queryKey: ['workspace', 'dashboard'] }),
        queryClient.invalidateQueries({ queryKey: ['workspace', 'programs-bundle'] }),
        queryClient.invalidateQueries({ queryKey: ['public', 'docs'] }),
        queryClient.invalidateQueries({ queryKey: ['public', 'doc-categories'] }),
        queryClient.invalidateQueries({ queryKey: ['public', 'doc-detail'] }),
        queryClient.invalidateQueries({ queryKey: ['public', 'home-overview'] }),
      ])
      toast({
        title: editingActivity ? 'Dokumentasi Diperbarui' : 'Dokumentasi Kegiatan Ditambahkan',
        description: 'Kronologi aktivitas KKN berhasil disimpan.',
        variant: 'success',
      })
      onClose()
      onSaved?.(savedActivity)
    },
    onError: (err) => {
      setFormError(err instanceof Error ? err.message : 'Gagal menyimpan dokumentasi.')
    },
  })

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={editingActivity ? 'Edit Dokumentasi Kegiatan' : 'Tambah Dokumentasi Kegiatan'}
      description="Catat aktivitas harian KKN lengkap dengan program kerja terkait, anggota terlibat, dan unggahan foto/video."
      maxWidthClass="max-w-2xl"
    >
      <form
        onSubmit={(e) => {
          e.preventDefault()
          setFormError(null)
          saveMutation.mutate()
        }}
        className="space-y-4"
      >
        {!isOnline && !editingActivity && (
          <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800 flex items-center gap-2">
            <WifiOff className="h-4 w-4 shrink-0" />
            <span>
              Anda sedang offline. Formulir dapat disimpan sebagai draf lokal (tanpa lampiran file) dan disinkronkan otomatis saat koneksi kembali.
            </span>
          </div>
        )}
        {formError && (
          <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-700">
            {formError}
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="sm:col-span-2">
            <label className="text-xs font-medium text-charcoal block mb-1">
              Judul Kegiatan <span className="text-red-500">*</span>
            </label>
            <Input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Contoh: Sosialisasi Digitalisasi UMKM Desa"
              required
              className="text-xs"
            />
          </div>

          <div>
            <label className="text-xs font-medium text-charcoal block mb-1">
              Tanggal Kegiatan <span className="text-red-500">*</span>
            </label>
            <Input
              type="date"
              value={activityDate}
              onChange={(e) => setActivityDate(e.target.value)}
              required
              className="text-xs"
            />
            {kknStartDate && activityDate && (
              <p className="text-[10px] text-sage-700 mt-1">
                Terhitung sebagai Hari ke-{computeKknDayNumber(activityDate, kknStartDate)} KKN
              </p>
            )}
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="text-xs font-medium text-charcoal block mb-1">Jam Mulai</label>
              <Input
                type="time"
                value={startTime}
                onChange={(e) => setStartTime(e.target.value)}
                className="text-xs"
              />
            </div>
            <div>
              <label className="text-xs font-medium text-charcoal block mb-1">Jam Selesai</label>
              <Input
                type="time"
                value={endTime}
                onChange={(e) => setEndTime(e.target.value)}
                className="text-xs"
              />
            </div>
          </div>

          <div>
            <label className="text-xs font-medium text-charcoal block mb-1">
              Lokasi Kegiatan <span className="text-red-500">*</span>
            </label>
            <Input
              value={locationName}
              onChange={(e) => setLocationName(e.target.value)}
              placeholder="Contoh: Aula Kantor Desa"
              required
              className="text-xs"
            />
          </div>

          <div>
            <label className="text-xs font-medium text-charcoal block mb-1">Jenis Kegiatan</label>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value as ActivityDocCategory)}
              className="w-full h-9 rounded-md border border-warm-300 bg-white px-2.5 text-xs text-charcoal"
            >
              {Object.entries(CATEGORY_LABELS).map(([k, label]) => (
                <option key={k} value={k}>
                  {label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="text-xs font-medium text-charcoal block mb-1">
              Program Kerja Terkait
            </label>
            <select
              value={workProgramId}
              onChange={(e) => setWorkProgramId(e.target.value)}
              className="w-full h-9 rounded-md border border-warm-300 bg-white px-2.5 text-xs text-charcoal"
            >
              <option value="">Tidak terkait program tertentu</option>
              {programs.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.title}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="text-xs font-medium text-charcoal block mb-1">
              Penanggung Jawab
            </label>
            <select
              value={picUserId}
              onChange={(e) => setPicUserId(e.target.value)}
              className="w-full h-9 rounded-md border border-warm-300 bg-white px-2.5 text-xs text-charcoal"
            >
              <option value="">
                {officialMembers.length === 0 ? 'Belum ada anggota resmi aktif' : 'Pilih penanggung jawab'}
              </option>
              {officialMembers.map((m) => (
                <option key={m.user_id} value={m.user_id}>
                  {m.full_name}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div>
          <label className="text-xs font-medium text-charcoal block mb-1.5">
            Anggota yang Terlibat ({involvedMemberIds.length} dipilih)
          </label>
          <div className="max-h-28 overflow-y-auto rounded-lg border border-warm-300 bg-warm-50/50 p-2 grid grid-cols-1 sm:grid-cols-2 gap-1.5">
            {officialMembers.length === 0 ? (
              <p className="text-xs text-warm-500 col-span-full py-1 px-1">
                Tidak ada anggota resmi KKN yang aktif.
              </p>
            ) : (
              officialMembers.map((m) => (
                <label
                  key={m.user_id}
                  className="inline-flex items-center gap-2 text-xs text-charcoal cursor-pointer rounded px-1.5 py-1 hover:bg-warm-100"
                >
                  <input
                    type="checkbox"
                    checked={involvedMemberIds.includes(m.user_id)}
                    onChange={() => toggleMemberSelection(m.user_id)}
                    className="rounded border-warm-400 text-sage-600 focus:ring-sage-500"
                  />
                  <span className="truncate">{m.full_name}</span>
                </label>
              ))
            )}
          </div>
        </div>

        <div>
          <label className="text-xs font-medium text-charcoal block mb-1">
            Deskripsi Kegiatan <span className="text-red-500">*</span>
          </label>
          <textarea
            rows={3}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Jelaskan rangkaian aktivitas yang dilaksanakan..."
            required
            className="w-full rounded-md border border-warm-300 bg-white p-2.5 text-xs text-charcoal focus:outline-none focus:ring-2 focus:ring-sage-500"
          />
        </div>

        <div>
          <label className="text-xs font-medium text-charcoal block mb-1">
            Hasil atau Capaian Kegiatan
          </label>
          <textarea
            rows={2}
            value={results}
            onChange={(e) => setResults(e.target.value)}
            placeholder="Contoh: 15 pelaku UMKM berhasil membuat katalog digital..."
            className="w-full rounded-md border border-warm-300 bg-white p-2.5 text-xs text-charcoal focus:outline-none focus:ring-2 focus:ring-sage-500"
          />
        </div>

        <div>
          <label className="text-xs font-medium text-charcoal block mb-1.5">
            Unggah Foto &amp; Video (Langsung ke Penyimpanan Privat)
          </label>
          <label className="flex flex-col items-center justify-center rounded-xl border-2 border-dashed border-warm-300 bg-warm-50/70 p-4 text-center cursor-pointer hover:border-sage-500 transition-colors">
            <Upload className="h-5 w-5 text-sage-700 mb-1" />
            <span className="text-xs font-medium text-charcoal">
              Pilih satu atau beberapa file foto / video
            </span>
            <span className="text-[11px] text-charcoal-muted mt-0.5">
              Maksimal 25 MB per file (JPG, PNG, WEBP, MP4, MOV)
            </span>
            <input
              type="file"
              multiple
              accept="image/*,video/*"
              className="hidden"
              onChange={(e) => {
                const files = Array.from(e.target.files ?? [])
                if (files.length > 0) setStagedFiles((prev) => [...prev, ...files])
              }}
            />
          </label>
          {stagedFiles.length > 0 && (
            <div className="mt-2 space-y-1">
              {stagedFiles.map((f, idx) => (
                <div
                  key={`${f.name}-${idx}`}
                  className="flex items-center justify-between rounded-md border border-warm-200 bg-white px-2.5 py-1.5 text-xs"
                >
                  <span className="truncate max-w-[260px]">
                    {f.name} ({formatBytes(f.size)})
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      setStagedFiles((prev) => prev.filter((_, i) => i !== idx))
                    }
                    className="text-red-600 hover:text-red-700 p-0.5"
                    aria-label="Batalkan file"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        {isLeadOrAdmin && (
          <div>
            <label className="text-xs font-medium text-charcoal block mb-1">
              Status Publikasi
            </label>
            <select
              value={publicationStatus}
              onChange={(e) => setPublicationStatus(e.target.value as PublicationStatus)}
              className="w-full h-9 rounded-md border border-warm-300 bg-white px-2.5 text-xs text-charcoal"
            >
              <option value="published">Dipublikasikan</option>
              <option value="draft">Internal (Draf)</option>
              <option value="archived">Diarsipkan</option>
            </select>
          </div>
        )}

        <div className="flex justify-end gap-2 pt-2 border-t border-warm-200">
          <Button type="button" variant="outline" size="sm" onClick={onClose}>
            Batal
          </Button>
          <Button type="submit" size="sm" disabled={saveMutation.isPending} className="gap-1.5">
            {saveMutation.isPending && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
            <span>{editingActivity ? 'Simpan Perubahan' : 'Simpan Dokumentasi'}</span>
          </Button>
        </div>
      </form>
    </Modal>
  )
}
