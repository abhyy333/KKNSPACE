import React, { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Modal } from '@/components/ui/dialog'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useToast } from '@/components/ui/toast'
import {
  buildMailtoUrl,
  buildTelUrl,
  buildWhatsAppUrl,
} from '@/lib/contactPhone'
import { getLocalDateKey } from '@/services/dailyDocumentationApi'
import {
  addStakeholderNote,
  deleteStakeholderNote,
  fetchStakeholderAuditHistory,
  saveStakeholderPics,
  saveStakeholderRelations,
} from '@/services/stakeholdersApi'
import type {
  ActivityDocumentation,
  CalendarEvent,
  Meeting,
  StakeholderContact,
  StakeholderContactNote,
  StakeholderContactPic,
  StakeholderContactProgram,
  WorkProgram,
  WorkspaceMemberSummary,
} from '@/types/database'
import {
  Building2,
  Calendar,
  Copy,
  Edit3,
  FolderKanban,
  History,
  Mail,
  MapPin,
  MessageCircle,
  MessageSquarePlus,
  Phone,
  Plus,
  Star,
  Trash2,
  User,
  Users,
} from 'lucide-react'

interface StakeholderDetailModalProps {
  open: boolean
  onClose: () => void
  contact: StakeholderContact | null
  pics: StakeholderContactPic[]
  notes: StakeholderContactNote[]
  programLinks: StakeholderContactProgram[]
  eventIds: string[]
  meetingIds: string[]
  activityIds: string[]
  programs: WorkProgram[]
  events: CalendarEvent[]
  meetings: Meeting[]
  activities: ActivityDocumentation[]
  memberMap: Map<string, WorkspaceMemberSummary>
  canWrite: boolean
  canAdmin: boolean
  currentUserId?: string
  onEdit: (contact: StakeholderContact) => void
}

export const StakeholderDetailModal: React.FC<StakeholderDetailModalProps> = ({
  open,
  onClose,
  contact,
  pics,
  notes,
  programLinks,
  eventIds,
  meetingIds,
  activityIds,
  programs,
  events,
  meetings,
  activities,
  memberMap,
  canWrite,
  canAdmin,
  currentUserId,
  onEdit,
}) => {
  const queryClient = useQueryClient()
  const { toast } = useToast()

  const [activeTab, setActiveTab] = useState<'profile' | 'relations' | 'notes' | 'history'>('profile')

  // PIC editor
  const [picEditorOpen, setPicEditorOpen] = useState(false)
  const [picDraft, setPicDraft] = useState<
    Array<{ userId: string; roleLabel: string; responsibilityNotes: string }>
  >([])

  // Relations editor
  const [relEditorOpen, setRelEditorOpen] = useState(false)
  const [selProgramIds, setSelProgramIds] = useState<string[]>([])
  const [selEventIds, setSelEventIds] = useState<string[]>([])
  const [selMeetingIds, setSelMeetingIds] = useState<string[]>([])
  const [selActivityIds, setSelActivityIds] = useState<string[]>([])

  // Note form
  const [noteDate, setNoteDate] = useState(() => getLocalDateKey('Asia/Makassar'))
  const [noteContent, setNoteContent] = useState('')

  const { data: auditHistory = [] } = useQuery({
    queryKey: ['workspace', 'stakeholder-audit', contact?.id],
    queryFn: () => fetchStakeholderAuditHistory(contact!.id),
    enabled: open && Boolean(contact?.id),
    staleTime: 30_000,
  })

  const membersList = useMemo(() => Array.from(memberMap.values()), [memberMap])

  const savePicsMutation = useMutation({
    mutationFn: () => saveStakeholderPics(contact!.id, picDraft),
    onSuccess: async () => {
      setPicEditorOpen(false)
      await queryClient.invalidateQueries({ queryKey: ['workspace', 'stakeholder-directory'] })
      toast({ title: 'PIC Internal Diperbarui', variant: 'success' })
    },
    onError: (err) => {
      toast({
        title: 'Gagal Menyimpan PIC',
        description: err instanceof Error ? err.message : 'Terjadi kesalahan.',
        variant: 'error',
      })
    },
  })

  const saveRelMutation = useMutation({
    mutationFn: () =>
      saveStakeholderRelations(contact!.id, {
        programIds: selProgramIds,
        eventIds: selEventIds,
        meetingIds: selMeetingIds,
        activityIds: selActivityIds,
      }),
    onSuccess: async () => {
      setRelEditorOpen(false)
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['workspace', 'stakeholder-directory'] }),
        queryClient.invalidateQueries({ queryKey: ['workspace', 'programs-bundle'] }),
      ])
      toast({ title: 'Relasi Kegiatan Diperbarui', variant: 'success' })
    },
    onError: (err) => {
      toast({
        title: 'Gagal Menyimpan Relasi',
        description: err instanceof Error ? err.message : 'Terjadi kesalahan.',
        variant: 'error',
      })
    },
  })

  const addNoteMutation = useMutation({
    mutationFn: () => addStakeholderNote(contact!.id, noteDate, noteContent),
    onSuccess: async () => {
      setNoteContent('')
      await queryClient.invalidateQueries({ queryKey: ['workspace', 'stakeholder-directory'] })
      toast({ title: 'Catatan Komunikasi Ditambahkan', variant: 'success' })
    },
    onError: (err) => {
      toast({
        title: 'Gagal Menambah Catatan',
        description: err instanceof Error ? err.message : 'Terjadi kesalahan.',
        variant: 'error',
      })
    },
  })

  const deleteNoteMutation = useMutation({
    mutationFn: deleteStakeholderNote,
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['workspace', 'stakeholder-directory'] })
      toast({ title: 'Catatan Dihapus', variant: 'success' })
    },
  })

  if (!contact) return null

  const telUrl = buildTelUrl(contact.phone || contact.whatsapp_number)
  const waUrl = buildWhatsAppUrl(contact.whatsapp_number || contact.phone || '')
  const mailUrl = contact.email ? buildMailtoUrl(contact.email) : null
  const mapUrl =
    contact.maps_url ||
    (contact.address
      ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(contact.address)}`
      : null)

  const handleCopyNumber = async () => {
    const val = contact.whatsapp_number || contact.phone
    if (!val) return
    try {
      await navigator.clipboard.writeText(val)
      toast({ title: 'Nomor Disalin', description: val, variant: 'success' })
    } catch {
      toast({ title: 'Gagal menyalin nomor', variant: 'error' })
    }
  }

  const openPicEditor = () => {
    setPicDraft(
      pics.map((p) => ({
        userId: p.user_id,
        roleLabel: p.role_label,
        responsibilityNotes: p.responsibility_notes ?? '',
      }))
    )
    setPicEditorOpen(true)
  }

  const openRelEditor = () => {
    setSelProgramIds(programLinks.map((p) => p.program_id))
    setSelEventIds(eventIds)
    setSelMeetingIds(meetingIds)
    setSelActivityIds(activityIds)
    setRelEditorOpen(true)
  }

  const toggleId = (list: string[], id: string, setter: (next: string[]) => void) => {
    setter(list.includes(id) ? list.filter((x) => x !== id) : [...list, id])
  }

  const linkedPrograms = programs.filter((p) =>
    programLinks.some((l) => l.program_id === p.id)
  )
  const linkedEvents = events.filter((e) => eventIds.includes(e.id))
  const linkedMeetings = meetings.filter((m) => meetingIds.includes(m.id))
  const linkedActivities = activities.filter((a) => activityIds.includes(a.id))

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={contact.full_name}
      description={
        [contact.job_title, contact.organization].filter(Boolean).join(' · ') ||
        contact.category
      }
      maxWidthClass="max-w-3xl"
    >
      <div className="space-y-4">
        {/* Badges & Quick Actions */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <Badge variant="outline" className="text-[10px] gap-1">
              {contact.entity_type === 'organization' ? (
                <Building2 className="h-3 w-3" />
              ) : (
                <User className="h-3 w-3" />
              )}
              {contact.entity_type === 'organization' ? 'Organisasi / Instansi' : 'Individu'}
            </Badge>
            <Badge variant="secondary" className="text-[10px]">
              {contact.category}
            </Badge>
            {contact.is_important && (
              <Badge variant="warning" className="text-[10px] gap-1">
                <Star className="h-2.5 w-2.5 fill-current" />
                Kontak Penting
              </Badge>
            )}
            {contact.sponsor_id && (
              <Badge variant="success" className="text-[10px]">
                Terhubung Sponsor &amp; Mitra
              </Badge>
            )}
          </div>

          {canWrite && (
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => {
                onClose()
                onEdit(contact)
              }}
              className="h-7 px-2.5 text-xs gap-1"
            >
              <Edit3 className="h-3 w-3" />
              <span>Edit Kontak</span>
            </Button>
          )}
        </div>

        {/* Quick Actions Bar */}
        <div className="flex flex-wrap gap-2 rounded-xl border border-warm-200 bg-warm-50 p-3">
          {telUrl && (
            <a
              href={telUrl}
              className="inline-flex items-center gap-1.5 rounded-lg border border-warm-300 bg-white px-3 py-1.5 text-xs font-medium text-charcoal hover:bg-warm-100 transition-colors"
            >
              <Phone className="h-3.5 w-3.5 text-sage-700" />
              <span>Telepon</span>
            </a>
          )}
          {waUrl && (
            <a
              href={waUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-700 transition-colors"
            >
              <MessageCircle className="h-3.5 w-3.5" />
              <span>Buka WhatsApp</span>
            </a>
          )}
          {mailUrl && (
            <a
              href={mailUrl}
              className="inline-flex items-center gap-1.5 rounded-lg border border-warm-300 bg-white px-3 py-1.5 text-xs font-medium text-charcoal hover:bg-warm-100 transition-colors"
            >
              <Mail className="h-3.5 w-3.5 text-sage-700" />
              <span>Kirim Email</span>
            </a>
          )}
          {(contact.phone || contact.whatsapp_number) && (
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={handleCopyNumber}
              className="h-8 text-xs gap-1.5 bg-white"
            >
              <Copy className="h-3.5 w-3.5" />
              <span>Salin Nomor</span>
            </Button>
          )}
          {mapUrl && (
            <a
              href={mapUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 rounded-lg border border-warm-300 bg-white px-3 py-1.5 text-xs font-medium text-charcoal hover:bg-warm-100 transition-colors"
            >
              <MapPin className="h-3.5 w-3.5 text-sage-700" />
              <span>Buka di Peta</span>
            </a>
          )}
        </div>

        {/* Tabs */}
        <div className="flex flex-wrap gap-1.5 border-b border-warm-200 pb-2">
          {[
            { id: 'profile', label: 'Profil & PIC' },
            {
              id: 'relations',
              label: `Program & Aktivitas (${linkedPrograms.length + linkedEvents.length + linkedMeetings.length + linkedActivities.length})`,
            },
            { id: 'notes', label: `Catatan Komunikasi (${notes.length})` },
            { id: 'history', label: `Riwayat (${auditHistory.length})` },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id as typeof activeTab)}
              className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
                activeTab === tab.id
                  ? 'bg-sage-600 text-white'
                  : 'bg-warm-100 text-charcoal hover:bg-warm-200'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* Tab: Profile & PIC */}
        {activeTab === 'profile' && (
          <div className="space-y-4 text-xs">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 rounded-xl border border-warm-200 p-3.5">
              <div>
                <p className="text-[11px] text-charcoal-muted">Jabatan / Peran</p>
                <p className="font-medium text-charcoal">{contact.job_title || '—'}</p>
              </div>
              <div>
                <p className="text-[11px] text-charcoal-muted">Instansi / Organisasi</p>
                <p className="font-medium text-charcoal">{contact.organization || '—'}</p>
              </div>
              <div>
                <p className="text-[11px] text-charcoal-muted">Nomor Telepon</p>
                <p className="font-medium text-charcoal font-mono">{contact.phone || '—'}</p>
              </div>
              <div>
                <p className="text-[11px] text-charcoal-muted">WhatsApp</p>
                <p className="font-medium text-charcoal font-mono">{contact.whatsapp_number || '—'}</p>
              </div>
              <div>
                <p className="text-[11px] text-charcoal-muted">Email</p>
                <p className="font-medium text-charcoal">{contact.email || '—'}</p>
              </div>
              <div>
                <p className="text-[11px] text-charcoal-muted">Alamat</p>
                <p className="font-medium text-charcoal">{contact.address || '—'}</p>
              </div>
              {contact.notes && (
                <div className="sm:col-span-2 pt-2 border-t border-warm-100">
                  <p className="text-[11px] text-charcoal-muted mb-0.5">Catatan Umum</p>
                  <p className="text-charcoal whitespace-pre-wrap">{contact.notes}</p>
                </div>
              )}
            </div>

            {/* Internal PICs */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <h4 className="font-semibold text-charcoal inline-flex items-center gap-1.5">
                  <Users className="h-3.5 w-3.5 text-sage-700" />
                  <span>PIC Internal Tim KKN ({pics.length})</span>
                </h4>
                {canWrite && (
                  <Button size="sm" variant="outline" onClick={openPicEditor} className="h-7 text-[11px] gap-1">
                    <Plus className="h-3 w-3" />
                    <span>Atur PIC</span>
                  </Button>
                )}
              </div>

              {picEditorOpen && (
                <div className="rounded-xl border border-sage-200 bg-warm-50 p-3 space-y-2.5">
                  <p className="text-[11px] font-medium text-charcoal">
                    Pilih Anggota KKN sebagai Penghubung (PIC tidak menambah hak akses sistem)
                  </p>
                  <div className="max-h-40 overflow-y-auto space-y-1.5">
                    {membersList.map((m) => {
                      const existing = picDraft.find((d) => d.userId === m.user_id)
                      return (
                        <div key={m.user_id} className="rounded-lg border border-warm-200 bg-white p-2 space-y-1.5">
                          <label className="flex items-center gap-2 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={Boolean(existing)}
                              onChange={(e) => {
                                if (e.target.checked) {
                                  setPicDraft((prev) => [
                                    ...prev,
                                    { userId: m.user_id, roleLabel: 'Penghubung Utama', responsibilityNotes: '' },
                                  ])
                                } else {
                                  setPicDraft((prev) => prev.filter((x) => x.userId !== m.user_id))
                                }
                              }}
                              className="rounded border-warm-400 text-sage-600"
                            />
                            <span className="font-medium text-charcoal">{m.full_name}</span>
                          </label>
                          {existing && (
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pl-5">
                              <Input
                                value={existing.roleLabel}
                                onChange={(e) =>
                                  setPicDraft((prev) =>
                                    prev.map((x) =>
                                      x.userId === m.user_id ? { ...x, roleLabel: e.target.value } : x
                                    )
                                  )
                                }
                                placeholder="Peran penghubung..."
                                className="h-7 text-[11px]"
                              />
                              <Input
                                value={existing.responsibilityNotes}
                                onChange={(e) =>
                                  setPicDraft((prev) =>
                                    prev.map((x) =>
                                      x.userId === m.user_id
                                        ? { ...x, responsibilityNotes: e.target.value }
                                        : x
                                    )
                                  )
                                }
                                placeholder="Catatan tanggung jawab..."
                                className="h-7 text-[11px]"
                              />
                            </div>
                          )}
                        </div>
                      )
                    })}
                  </div>
                  <div className="flex justify-end gap-2">
                    <Button size="sm" variant="ghost" onClick={() => setPicEditorOpen(false)} className="h-7 text-xs">
                      Batal
                    </Button>
                    <Button
                      size="sm"
                      onClick={() => savePicsMutation.mutate()}
                      disabled={savePicsMutation.isPending}
                      className="h-7 text-xs"
                    >
                      Simpan PIC
                    </Button>
                  </div>
                </div>
              )}

              {pics.length === 0 ? (
                <p className="text-charcoal-muted">Belum ada PIC internal yang ditugaskan.</p>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {pics.map((p) => {
                    const member = memberMap.get(p.user_id)
                    return (
                      <div key={p.id} className="rounded-lg border border-warm-200 bg-white p-2.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-charcoal">
                            {member?.full_name || 'Anggota KKN'}
                          </span>
                          <Badge variant="outline" className="text-[10px]">
                            {p.role_label}
                          </Badge>
                        </div>
                        {p.responsibility_notes && (
                          <p className="text-[11px] text-charcoal-muted mt-1">{p.responsibility_notes}</p>
                        )}
                      </div>
                    )
                  })}
                </div>
              )}
            </div>
          </div>
        )}

        {/* Tab: Relations */}
        {activeTab === 'relations' && (
          <div className="space-y-3 text-xs">
            <div className="flex items-center justify-between">
              <p className="text-charcoal-muted">
                Keterkaitan kontak dengan Program Kerja, Agenda, Rapat, dan Dokumentasi.
              </p>
              {canWrite && (
                <Button size="sm" variant="outline" onClick={openRelEditor} className="h-7 text-[11px] gap-1">
                  <Plus className="h-3 w-3" />
                  <span>Kelola Relasi</span>
                </Button>
              )}
            </div>

            {relEditorOpen && (
              <div className="rounded-xl border border-sage-200 bg-warm-50 p-3 space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <p className="font-semibold text-charcoal mb-1">Program Kerja</p>
                    <div className="max-h-28 overflow-y-auto space-y-1 bg-white rounded border border-warm-200 p-2">
                      {programs.map((p) => (
                        <label key={p.id} className="flex items-center gap-2 text-[11px] cursor-pointer">
                          <input
                            type="checkbox"
                            checked={selProgramIds.includes(p.id)}
                            onChange={() => toggleId(selProgramIds, p.id, setSelProgramIds)}
                          />
                          <span className="truncate">{p.title}</span>
                        </label>
                      ))}
                    </div>
                  </div>
                  <div>
                    <p className="font-semibold text-charcoal mb-1">Agenda Kalender</p>
                    <div className="max-h-28 overflow-y-auto space-y-1 bg-white rounded border border-warm-200 p-2">
                      {events.map((ev) => (
                        <label key={ev.id} className="flex items-center gap-2 text-[11px] cursor-pointer">
                          <input
                            type="checkbox"
                            checked={selEventIds.includes(ev.id)}
                            onChange={() => toggleId(selEventIds, ev.id, setSelEventIds)}
                          />
                          <span className="truncate">{ev.title}</span>
                        </label>
                      ))}
                    </div>
                  </div>
                  <div>
                    <p className="font-semibold text-charcoal mb-1">Rapat &amp; Notulensi</p>
                    <div className="max-h-28 overflow-y-auto space-y-1 bg-white rounded border border-warm-200 p-2">
                      {meetings.map((m) => (
                        <label key={m.id} className="flex items-center gap-2 text-[11px] cursor-pointer">
                          <input
                            type="checkbox"
                            checked={selMeetingIds.includes(m.id)}
                            onChange={() => toggleId(selMeetingIds, m.id, setSelMeetingIds)}
                          />
                          <span className="truncate">{m.title}</span>
                        </label>
                      ))}
                    </div>
                  </div>
                  <div>
                    <p className="font-semibold text-charcoal mb-1">Dokumentasi Kegiatan</p>
                    <div className="max-h-28 overflow-y-auto space-y-1 bg-white rounded border border-warm-200 p-2">
                      {activities.map((a) => (
                        <label key={a.id} className="flex items-center gap-2 text-[11px] cursor-pointer">
                          <input
                            type="checkbox"
                            checked={selActivityIds.includes(a.id)}
                            onChange={() => toggleId(selActivityIds, a.id, setSelActivityIds)}
                          />
                          <span className="truncate">{a.title}</span>
                        </label>
                      ))}
                    </div>
                  </div>
                </div>
                <div className="flex justify-end gap-2">
                  <Button size="sm" variant="ghost" onClick={() => setRelEditorOpen(false)} className="h-7 text-xs">
                    Batal
                  </Button>
                  <Button
                    size="sm"
                    onClick={() => saveRelMutation.mutate()}
                    disabled={saveRelMutation.isPending}
                    className="h-7 text-xs"
                  >
                    Simpan Relasi
                  </Button>
                </div>
              </div>
            )}

            <div className="space-y-2.5">
              <div>
                <h5 className="font-semibold text-charcoal mb-1 inline-flex items-center gap-1">
                  <FolderKanban className="h-3.5 w-3.5 text-sage-700" />
                  Program Kerja Terkait ({linkedPrograms.length})
                </h5>
                {linkedPrograms.length === 0 ? (
                  <p className="text-charcoal-muted">Belum terhubung ke program kerja.</p>
                ) : (
                  <div className="flex flex-wrap gap-1.5">
                    {linkedPrograms.map((p) => (
                      <Link
                        key={p.id}
                        to={`/workspace/programs?programId=${p.id}`}
                        onClick={onClose}
                        className="rounded-full bg-sage-100 px-2.5 py-1 text-[11px] font-medium text-sage-800 hover:bg-sage-200"
                      >
                        {p.title}
                      </Link>
                    ))}
                  </div>
                )}
              </div>

              {linkedEvents.length > 0 && (
                <div>
                  <h5 className="font-semibold text-charcoal mb-1 inline-flex items-center gap-1">
                    <Calendar className="h-3.5 w-3.5 text-sage-700" />
                    Agenda Kegiatan ({linkedEvents.length})
                  </h5>
                  <ul className="space-y-1 text-charcoal-muted">
                    {linkedEvents.map((e) => (
                      <li key={e.id}>• {e.title} ({e.start_at.slice(0, 10)})</li>
                    ))}
                  </ul>
                </div>
              )}

              {linkedMeetings.length > 0 && (
                <div>
                  <h5 className="font-semibold text-charcoal mb-1">Rapat Terkait ({linkedMeetings.length})</h5>
                  <ul className="space-y-1 text-charcoal-muted">
                    {linkedMeetings.map((m) => (
                      <li key={m.id}>• {m.title}</li>
                    ))}
                  </ul>
                </div>
              )}

              {linkedActivities.length > 0 && (
                <div>
                  <h5 className="font-semibold text-charcoal mb-1">Dokumentasi Kegiatan ({linkedActivities.length})</h5>
                  <ul className="space-y-1 text-charcoal-muted">
                    {linkedActivities.map((a) => (
                      <li key={a.id}>• {a.title} ({a.activity_date})</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          </div>
        )}

        {/* Tab: Communication Notes */}
        {activeTab === 'notes' && (
          <div className="space-y-3 text-xs">
            {canWrite && (
              <form
                onSubmit={(e) => {
                  e.preventDefault()
                  addNoteMutation.mutate()
                }}
                className="rounded-xl border border-warm-200 bg-warm-50 p-3 space-y-2"
              >
                <p className="font-semibold text-charcoal inline-flex items-center gap-1.5">
                  <MessageSquarePlus className="h-3.5 w-3.5 text-sage-700" />
                  <span>Tambah Catatan Komunikasi Internal</span>
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
                  <Input
                    type="date"
                    value={noteDate}
                    onChange={(e) => setNoteDate(e.target.value)}
                    className="h-8 text-xs bg-white"
                  />
                  <Input
                    value={noteContent}
                    onChange={(e) => setNoteContent(e.target.value)}
                    placeholder="Contoh: Dihubungi untuk koordinasi jadwal sosialisasi..."
                    className="h-8 text-xs bg-white sm:col-span-3"
                    required
                  />
                </div>
                <div className="flex justify-end">
                  <Button type="submit" size="sm" disabled={addNoteMutation.isPending} className="h-7 text-xs">
                    Simpan Catatan
                  </Button>
                </div>
              </form>
            )}

            {notes.length === 0 ? (
              <p className="text-charcoal-muted py-4 text-center">Belum ada catatan komunikasi internal.</p>
            ) : (
              <div className="space-y-2">
                {notes.map((n) => {
                  const author = n.created_by ? memberMap.get(n.created_by) : null
                  const canDel = canAdmin || (currentUserId && n.created_by === currentUserId)
                  return (
                    <div key={n.id} className="rounded-lg border border-warm-200 bg-white p-3 flex items-start justify-between gap-2">
                      <div className="space-y-1">
                        <p className="text-charcoal">{n.content}</p>
                        <p className="text-[10px] text-charcoal-muted">
                          {n.note_date} · Dicatat oleh {author?.full_name || 'Anggota KKN'}
                        </p>
                      </div>
                      {canDel && (
                        <button
                          type="button"
                          onClick={() => deleteNoteMutation.mutate(n.id)}
                          className="text-red-600 hover:text-red-700 p-1"
                          title="Hapus catatan"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  )
                })}
              </div>
            )}
          </div>
        )}

        {/* Tab: Audit History */}
        {activeTab === 'history' && (
          <div className="space-y-2 text-xs">
            {auditHistory.length === 0 ? (
              <p className="text-charcoal-muted py-4 text-center">Belum ada riwayat perubahan tercatat.</p>
            ) : (
              <div className="divide-y divide-warm-200 rounded-xl border border-warm-200 overflow-hidden">
                {auditHistory.map((ev) => {
                  const actor = ev.actor_id ? memberMap.get(ev.actor_id) : null
                  return (
                    <div key={ev.id} className="flex items-center justify-between gap-2 bg-white px-3 py-2">
                      <div className="flex items-center gap-2">
                        <History className="h-3.5 w-3.5 text-sage-700 shrink-0" />
                        <span className="font-medium text-charcoal">{ev.action}</span>
                        <span className="text-charcoal-muted">oleh {actor?.full_name || 'Sistem'}</span>
                      </div>
                      <span className="text-[11px] text-charcoal-muted">
                        {new Date(ev.created_at).toLocaleString('id-ID', {
                          dateStyle: 'short',
                          timeStyle: 'short',
                        })}
                      </span>
                    </div>
                  )
                })}
              </div>
            )}
          </div>
        )}
      </div>
    </Modal>
  )
}
