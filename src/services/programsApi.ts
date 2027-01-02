import { z } from 'zod'
import { supabase } from '@/lib/supabase'
import { uploadPrivateFile } from '@/services/storageApi'
import type {
  FileObject,
  MilestoneStatus,
  ProgramAssignment,
  ProgramAssignmentType,
  TaskAssignee,
  TaskItem,
  TaskStatus,
  WorkProgram,
  WorkProgramMilestone,
  WorkProgramMilestoneFile,
  WorkProgramStatus,
} from '@/types/database'

export const workProgramFormSchema = z
  .object({
    title: z
      .string()
      .trim()
      .min(3, 'Judul program kerja minimal 3 karakter')
      .max(150, 'Judul program kerja maksimal 150 karakter'),
    description: z
      .string()
      .trim()
      .max(2000, 'Deskripsi maksimal 2000 karakter')
      .optional(),
    background: z.string().trim().max(3000).optional(),
    objectives: z.string().trim().max(3000).optional(),
    targetBeneficiaries: z.string().trim().max(1000).optional(),
    category: z.string().trim().max(100).optional(),
    location: z.string().trim().max(200).optional(),
    plannedBudget: z.number().min(0, 'Anggaran rencana tidak boleh negatif'),
    successIndicators: z.string().trim().max(2000).optional(),
    targetOutput: z.string().trim().max(2000).optional(),
    actualResult: z.string().trim().max(2000).optional(),
    status: z.enum(['planned', 'ongoing', 'completed', 'cancelled']),
    publicationStatus: z.enum(['draft', 'published', 'archived']),
    startDate: z.string().optional(),
    endDate: z.string().optional(),
  })
  .refine(
    (v) => !v.startDate || !v.endDate || v.endDate >= v.startDate,
    {
      message: 'Tanggal selesai tidak boleh lebih awal dari tanggal mulai',
      path: ['endDate'],
    }
  )

export type WorkProgramFormInput = z.infer<typeof workProgramFormSchema>

export const milestoneFormSchema = z.object({
  title: z
    .string()
    .trim()
    .min(2, 'Nama milestone minimal 2 karakter')
    .max(150, 'Nama milestone maksimal 150 karakter'),
  description: z.string().trim().max(2000).optional(),
  dueDate: z.string().optional(),
  picUserId: z.string().optional(),
  status: z.enum(['not_started', 'in_progress', 'completed', 'delayed']),
  weight: z.coerce.number().min(0).max(100).default(0),
  evaluationNotes: z.string().trim().max(2000).optional(),
  sortOrder: z.coerce.number().int().min(0).default(0),
})

export type MilestoneFormInput = z.infer<typeof milestoneFormSchema>

export const taskFormSchema = z.object({
  title: z
    .string()
    .trim()
    .min(3, 'Judul tugas minimal 3 karakter')
    .max(150, 'Judul tugas maksimal 150 karakter'),
  description: z
    .string()
    .trim()
    .max(1000, 'Deskripsi maksimal 1000 karakter')
    .optional(),
  programId: z.string().optional(),
  dueDate: z.string().optional(),
  status: z.enum(['todo', 'in_progress', 'done', 'cancelled']),
})

export type TaskFormInput = z.infer<typeof taskFormSchema>

async function getCurrentUserId(): Promise<string> {
  const { data, error } = await supabase.auth.getUser()
  if (error || !data.user) {
    throw new Error('Sesi login tidak ditemukan. Silakan masuk ulang.')
  }
  return data.user.id
}

export interface ProgramsBundleData {
  programs: WorkProgram[]
  assignments: ProgramAssignment[]
  tasks: TaskItem[]
  taskAssignees: TaskAssignee[]
}

export async function fetchProgramsBundle(): Promise<ProgramsBundleData> {
  const [programsRes, assignmentsRes, tasksRes, assigneesRes] = await Promise.all([
    supabase
      .from('work_programs')
      .select('*')
      .order('created_at', { ascending: false }),
    supabase
      .from('program_assignments')
      .select('id, program_id, user_id, assignment_type, assigned_by, created_at'),
    supabase
      .from('tasks')
      .select('id, program_id, title, description, due_date, status, created_by, created_at, updated_at')
      .order('due_date', { ascending: true, nullsFirst: false })
      .order('created_at', { ascending: false }),
    supabase
      .from('task_assignees')
      .select('task_id, user_id, assigned_by, created_at'),
  ])

  const firstErr =
    programsRes.error || assignmentsRes.error || tasksRes.error || assigneesRes.error
  if (firstErr) {
    throw new Error(`Gagal memuat data program kerja: ${firstErr.message}`)
  }

  return {
    programs: (programsRes.data as WorkProgram[]) ?? [],
    assignments: (assignmentsRes.data as ProgramAssignment[]) ?? [],
    tasks: (tasksRes.data as TaskItem[]) ?? [],
    taskAssignees: (assigneesRes.data as TaskAssignee[]) ?? [],
  }
}

export async function createWorkProgram(
  input: WorkProgramFormInput
): Promise<WorkProgram> {
  const parsed = workProgramFormSchema.parse(input)
  const userId = await getCurrentUserId()

  const { data, error } = await supabase
    .from('work_programs')
    .insert({
      title: parsed.title,
      description: parsed.description?.trim() ? parsed.description.trim() : null,
      background: parsed.background?.trim() || null,
      objectives: parsed.objectives?.trim() || null,
      target_beneficiaries: parsed.targetBeneficiaries?.trim() || null,
      category: parsed.category?.trim() || null,
      location: parsed.location?.trim() || null,
      planned_budget: Number.isFinite(parsed.plannedBudget) ? parsed.plannedBudget : 0,
      success_indicators: parsed.successIndicators?.trim() || null,
      target_output: parsed.targetOutput?.trim() || null,
      actual_result: parsed.actualResult?.trim() || null,
      status: parsed.status as WorkProgramStatus,
      publication_status: parsed.publicationStatus,
      start_date: parsed.startDate?.trim() ? parsed.startDate.trim() : null,
      end_date: parsed.endDate?.trim() ? parsed.endDate.trim() : null,
      created_by: userId,
    })
    .select('*')
    .single()

  if (error) {
    throw new Error(`Gagal menambahkan program kerja: ${error.message}`)
  }

  return data as WorkProgram
}

export async function updateWorkProgram(
  id: string,
  input: WorkProgramFormInput,
  allowPublicationChange: boolean
): Promise<WorkProgram> {
  const parsed = workProgramFormSchema.parse(input)
  const nowIso = new Date().toISOString()

  const payload: Record<string, unknown> = {
    title: parsed.title,
    description: parsed.description?.trim() ? parsed.description.trim() : null,
    background: parsed.background?.trim() || null,
    objectives: parsed.objectives?.trim() || null,
    target_beneficiaries: parsed.targetBeneficiaries?.trim() || null,
    category: parsed.category?.trim() || null,
    location: parsed.location?.trim() || null,
    planned_budget: Number.isFinite(parsed.plannedBudget) ? parsed.plannedBudget : 0,
    success_indicators: parsed.successIndicators?.trim() || null,
    target_output: parsed.targetOutput?.trim() || null,
    actual_result: parsed.actualResult?.trim() || null,
    status: parsed.status as WorkProgramStatus,
    start_date: parsed.startDate?.trim() ? parsed.startDate.trim() : null,
    end_date: parsed.endDate?.trim() ? parsed.endDate.trim() : null,
    updated_at: nowIso,
  }

  if (allowPublicationChange) {
    payload.publication_status = parsed.publicationStatus
  }

  const { data, error } = await supabase
    .from('work_programs')
    .update(payload)
    .eq('id', id)
    .select('*')
    .single()

  if (error) {
    throw new Error(`Gagal memperbarui program kerja: ${error.message}`)
  }

  return data as WorkProgram
}

export async function deleteWorkProgram(id: string): Promise<void> {
  const { error: assignDelErr } = await supabase
    .from('program_assignments')
    .delete()
    .eq('program_id', id)

  if (assignDelErr) {
    throw new Error(`Gagal menghapus penugasan program: ${assignDelErr.message}`)
  }

  const { error } = await supabase.from('work_programs').delete().eq('id', id)
  if (error) {
    if (error.message.includes('tasks_program_id_fkey')) {
      throw new Error(
        'Program kerja masih memiliki tugas terkait. Hapus tugas terkait terlebih dahulu atau ubah status menjadi Dibatalkan.'
      )
    }
    throw new Error(`Gagal menghapus program kerja: ${error.message}`)
  }
}

export async function saveProgramAssignments(
  programId: string,
  items: Array<{ userId: string; assignmentType: ProgramAssignmentType }>
): Promise<void> {
  // 1. Deduplicate by userId and enforce business rule: max 1 PJ Utama per program
  const dedupedMap = new Map<string, ProgramAssignmentType>()
  for (const item of items) {
    if (!item.userId) continue
    dedupedMap.set(item.userId, item.assignmentType)
  }

  const normalizedItems = Array.from(dedupedMap.entries()).map(([userId, assignmentType]) => ({
    userId,
    assignmentType,
  }))

  const pjCount = normalizedItems.filter((i) => i.assignmentType === 'pj').length
  if (pjCount > 1) {
    throw new Error(
      'Setiap program kerja hanya boleh memiliki satu PJ Utama. Ubah anggota lain menjadi Tim Pelaksana terlebih dahulu.'
    )
  }

  // 2. Prefer atomic database RPC (single transaction — automatic rollback on failure)
  const rpcPayload = normalizedItems.map((item) => ({
    user_id: item.userId,
    assignment_type: item.assignmentType,
  }))

  const { error: rpcErr } = await supabase.rpc('save_program_assignments_atomic', {
    p_program_id: programId,
    p_assignments: rpcPayload,
  })

  if (!rpcErr) return

  // If RPC is not yet deployed on remote, fall back safely AFTER upfront validation
  const isMissingRpc =
    rpcErr.code === 'PGRST202' ||
    rpcErr.message.includes('Could not find the function') ||
    rpcErr.message.includes('does not exist')

  if (!isMissingRpc) {
    if (rpcErr.message.includes('one_pj_per_program') || rpcErr.code === '23505') {
      throw new Error(
        'Setiap program kerja hanya boleh memiliki satu PJ Utama. Jadikan anggota lain sebagai Tim Pelaksana.'
      )
    }
    throw new Error(`Gagal menyimpan daftar penanggung jawab: ${rpcErr.message}`)
  }

  const actorId = await getCurrentUserId()

  // Snapshot existing assignments so we can restore them if insert ever fails
  const { data: previousRows } = await supabase
    .from('program_assignments')
    .select('program_id, user_id, assignment_type, assigned_by')
    .eq('program_id', programId)

  const { error: delErr } = await supabase
    .from('program_assignments')
    .delete()
    .eq('program_id', programId)

  if (delErr) {
    throw new Error(`Gagal memperbarui penugasan tim: ${delErr.message}`)
  }

  if (normalizedItems.length === 0) return

  const rows = normalizedItems.map((item) => ({
    program_id: programId,
    user_id: item.userId,
    assignment_type: item.assignmentType,
    assigned_by: actorId,
  }))

  const { error: insErr } = await supabase
    .from('program_assignments')
    .insert(rows)

  if (insErr) {
    // Attempt best-effort rollback of previous rows so existing assignments are preserved
    if (previousRows && previousRows.length > 0) {
      await supabase.from('program_assignments').insert(previousRows)
    }
    if (insErr.message.includes('one_pj_per_program') || insErr.code === '23505') {
      throw new Error(
        'Setiap program kerja hanya boleh memiliki satu PJ Utama. Jadikan anggota lain sebagai Tim Pelaksana.'
      )
    }
    throw new Error(`Gagal menyimpan daftar penanggung jawab: ${insErr.message}`)
  }
}

export async function createTask(
  input: TaskFormInput,
  assigneeIds: string[]
): Promise<TaskItem> {
  const parsed = taskFormSchema.parse(input)
  const actorId = await getCurrentUserId()

  const { data: taskData, error } = await supabase
    .from('tasks')
    .insert({
      title: parsed.title,
      description: parsed.description?.trim() ? parsed.description.trim() : null,
      program_id: parsed.programId?.trim() ? parsed.programId.trim() : null,
      due_date: parsed.dueDate?.trim() ? parsed.dueDate.trim() : null,
      status: parsed.status as TaskStatus,
      created_by: actorId,
    })
    .select('id, program_id, title, description, due_date, status, created_by, created_at, updated_at')
    .single()

  if (error || !taskData) {
    throw new Error(`Gagal membuat tugas: ${error?.message || 'Unknown error'}`)
  }

  if (assigneeIds.length > 0) {
    const { error: assignErr } = await supabase.from('task_assignees').insert(
      assigneeIds.map((uid) => ({
        task_id: taskData.id,
        user_id: uid,
        assigned_by: actorId,
      }))
    )

    if (assignErr) {
      throw new Error(`Tugas dibuat tetapi penugasan gagal: ${assignErr.message}`)
    }
  }

  return taskData as TaskItem
}

export async function updateTask(
  taskId: string,
  input: TaskFormInput,
  assigneeIds?: string[]
): Promise<TaskItem> {
  const parsed = taskFormSchema.parse(input)
  const actorId = await getCurrentUserId()
  const nowIso = new Date().toISOString()

  const { data, error } = await supabase
    .from('tasks')
    .update({
      title: parsed.title,
      description: parsed.description?.trim() ? parsed.description.trim() : null,
      program_id: parsed.programId?.trim() ? parsed.programId.trim() : null,
      due_date: parsed.dueDate?.trim() ? parsed.dueDate.trim() : null,
      status: parsed.status as TaskStatus,
      updated_at: nowIso,
    })
    .eq('id', taskId)
    .select('id, program_id, title, description, due_date, status, created_by, created_at, updated_at')
    .single()

  if (error) {
    throw new Error(`Gagal memperbarui tugas: ${error.message}`)
  }

  if (assigneeIds) {
    const { error: delErr } = await supabase
      .from('task_assignees')
      .delete()
      .eq('task_id', taskId)
    if (delErr) {
      throw new Error(`Gagal memperbarui daftar petugas: ${delErr.message}`)
    }
    if (assigneeIds.length > 0) {
      const { error: insErr } = await supabase.from('task_assignees').insert(
        assigneeIds.map((uid) => ({
          task_id: taskId,
          user_id: uid,
          assigned_by: actorId,
        }))
      )
      if (insErr) {
        throw new Error(`Gagal menyimpan petugas baru: ${insErr.message}`)
      }
    }
  }

  return data as TaskItem
}

export async function updateTaskStatusOnly(
  taskId: string,
  status: TaskStatus
): Promise<void> {
  const { error } = await supabase
    .from('tasks')
    .update({ status, updated_at: new Date().toISOString() })
    .eq('id', taskId)

  if (error) {
    throw new Error(`Gagal mengubah status tugas: ${error.message}`)
  }
}

export async function deleteTask(taskId: string): Promise<void> {
  const { error: assignErr } = await supabase
    .from('task_assignees')
    .delete()
    .eq('task_id', taskId)

  if (assignErr) {
    throw new Error(`Gagal membersihkan penugasan tugas: ${assignErr.message}`)
  }

  const { error } = await supabase.from('tasks').delete().eq('id', taskId)
  if (error) {
    throw new Error(`Gagal menghapus tugas: ${error.message}`)
  }
}


// ─── Milestones, Progress Calculation & Integration ───────────────────────────

export interface ProgramProgressMetrics {
  calculatedPercent: number
  effectivePercent: number
  isManualOverride: boolean
  totalMilestones: number
  completedCount: number
  inProgressCount: number
  delayedCount: number
  notStartedCount: number
  remainingCount: number
  usesWeights: boolean
  isOverdue: boolean
}

export function computeProgramProgress(
  program: WorkProgram,
  milestones: WorkProgramMilestone[],
  todayDateKey: string
): ProgramProgressMetrics {
  const totalMilestones = milestones.length
  const completedCount = milestones.filter((m) => m.status === 'completed').length
  const inProgressCount = milestones.filter((m) => m.status === 'in_progress').length
  const delayedCount = milestones.filter(
    (m) =>
      m.status === 'delayed' ||
      (m.status !== 'completed' && Boolean(m.due_date && m.due_date < todayDateKey))
  ).length
  const notStartedCount = milestones.filter((m) => m.status === 'not_started').length
  const remainingCount = Math.max(0, totalMilestones - completedCount)

  let calculatedPercent = 0
  let usesWeights = false

  if (totalMilestones > 0) {
    const totalWeight = milestones.reduce((acc, m) => acc + Number(m.weight || 0), 0)
    if (totalWeight > 0) {
      usesWeights = true
      const completedWeight = milestones
        .filter((m) => m.status === 'completed')
        .reduce((acc, m) => acc + Number(m.weight || 0), 0)
      calculatedPercent = Math.round((completedWeight / totalWeight) * 100)
    } else {
      calculatedPercent = Math.round((completedCount / totalMilestones) * 100)
    }
  }

  const hasOverride =
    program.manual_progress_override !== null &&
    program.manual_progress_override !== undefined &&
    Number.isFinite(Number(program.manual_progress_override))

  const effectivePercent = hasOverride
    ? Math.min(100, Math.max(0, Number(program.manual_progress_override)))
    : calculatedPercent

  const isOverdue =
    program.status !== 'completed' &&
    program.status !== 'cancelled' &&
    Boolean(program.end_date && program.end_date < todayDateKey)

  return {
    calculatedPercent,
    effectivePercent,
    isManualOverride: hasOverride,
    totalMilestones,
    completedCount,
    inProgressCount,
    delayedCount,
    notStartedCount,
    remainingCount,
    usesWeights,
    isOverdue,
  }
}

export async function fetchAllProgramMilestones(
  programId?: string
): Promise<WorkProgramMilestone[]> {
  let query = supabase
    .from('work_program_milestones')
    .select('*')
    .order('sort_order', { ascending: true })
    .order('created_at', { ascending: true })

  if (programId) {
    query = query.eq('program_id', programId)
  }

  const { data, error } = await query
  if (error) {
    if (
      error.code === '42P01' ||
      error.code === 'PGRST205' ||
      error.message.includes('does not exist') ||
      error.message.includes('schema cache') ||
      error.message.includes('relation')
    ) {
      return []
    }
    throw new Error(`Gagal memuat milestone program kerja: ${error.message}`)
  }

  return (data ?? []) as WorkProgramMilestone[]
}

export async function fetchMilestoneFiles(
  milestoneIds: string[]
): Promise<Map<string, WorkProgramMilestoneFile[]>> {
  const map = new Map<string, WorkProgramMilestoneFile[]>()
  if (milestoneIds.length === 0) return map

  const { data, error } = await supabase
    .from('work_program_milestone_files')
    .select('*')
    .in('milestone_id', milestoneIds)
    .order('created_at', { ascending: true })

  if (error) {
    if (error.code === '42P01' || error.message.includes('does not exist')) {
      return map
    }
    throw new Error(`Gagal memuat berkas milestone: ${error.message}`)
  }

  const rows = (data ?? []) as WorkProgramMilestoneFile[]
  const fileIds = Array.from(new Set(rows.map((r) => r.file_id)))
  const fileMap = new Map<string, FileObject>()
  if (fileIds.length > 0) {
    const { data: filesData } = await supabase
      .from('file_objects')
      .select('id, bucket_id, object_path, original_name, mime_type, file_size, uploaded_by, created_at')
      .in('id', fileIds)
    for (const f of (filesData ?? []) as FileObject[]) {
      fileMap.set(f.id, f)
    }
  }

  for (const row of rows) {
    const list = map.get(row.milestone_id) ?? []
    list.push({ ...row, file: fileMap.get(row.file_id) ?? null })
    map.set(row.milestone_id, list)
  }
  return map
}

export async function createProgramMilestone(
  programId: string,
  input: MilestoneFormInput
): Promise<WorkProgramMilestone> {
  const parsed = milestoneFormSchema.parse(input)
  const actorId = await getCurrentUserId()

  const { data, error } = await supabase
    .from('work_program_milestones')
    .insert({
      program_id: programId,
      title: parsed.title,
      description: parsed.description?.trim() || null,
      due_date: parsed.dueDate?.trim() || null,
      pic_user_id: parsed.picUserId?.trim() || null,
      status: parsed.status as MilestoneStatus,
      weight: Number.isFinite(parsed.weight) ? parsed.weight : 0,
      evaluation_notes: parsed.evaluationNotes?.trim() || null,
      sort_order: parsed.sortOrder,
      created_by: actorId,
    })
    .select('*')
    .single()

  if (error || !data) {
    throw new Error(`Gagal menambah milestone: ${error?.message || 'Unknown error'}`)
  }

  return data as WorkProgramMilestone
}

function mapMilestoneStatusToTaskStatus(status: MilestoneStatus): TaskStatus {
  switch (status) {
    case 'completed':
      return 'done'
    case 'in_progress':
    case 'delayed':
      return 'in_progress'
    default:
      return 'todo'
  }
}

export async function updateProgramMilestone(
  milestoneId: string,
  input: Partial<MilestoneFormInput> & { linkedTaskId?: string | null; linkedEventId?: string | null }
): Promise<WorkProgramMilestone> {
  const payload: Record<string, unknown> = {
    updated_at: new Date().toISOString(),
  }

  if (input.title !== undefined) payload.title = input.title.trim()
  if (input.description !== undefined) payload.description = input.description.trim() || null
  if (input.dueDate !== undefined) payload.due_date = input.dueDate.trim() || null
  if (input.picUserId !== undefined) payload.pic_user_id = input.picUserId.trim() || null
  if (input.status !== undefined) payload.status = input.status
  if (input.weight !== undefined) payload.weight = input.weight
  if (input.evaluationNotes !== undefined) {
    payload.evaluation_notes = input.evaluationNotes.trim() || null
  }
  if (input.sortOrder !== undefined) payload.sort_order = input.sortOrder
  if (input.linkedTaskId !== undefined) payload.linked_task_id = input.linkedTaskId
  if (input.linkedEventId !== undefined) payload.linked_event_id = input.linkedEventId

  const { data, error } = await supabase
    .from('work_program_milestones')
    .update(payload)
    .eq('id', milestoneId)
    .select('*')
    .single()

  if (error || !data) {
    throw new Error(`Gagal memperbarui milestone: ${error?.message || 'Unknown error'}`)
  }

  const updated = data as WorkProgramMilestone

  // Sync linked task status if linked_task_id exists
  if (input.status !== undefined && updated.linked_task_id) {
    await supabase
      .from('tasks')
      .update({
        status: mapMilestoneStatusToTaskStatus(updated.status),
        updated_at: new Date().toISOString(),
      })
      .eq('id', updated.linked_task_id)
      .then(() => undefined, () => undefined)
  }

  return updated
}

export async function deleteProgramMilestone(milestoneId: string): Promise<void> {
  const { error } = await supabase
    .from('work_program_milestones')
    .delete()
    .eq('id', milestoneId)

  if (error) {
    throw new Error(`Gagal menghapus milestone: ${error.message}`)
  }
}

export async function syncMilestoneToTask(
  milestone: WorkProgramMilestone,
  programTitle: string
): Promise<TaskItem> {
  if (milestone.linked_task_id) {
    const { data: existing } = await supabase
      .from('tasks')
      .select('*')
      .eq('id', milestone.linked_task_id)
      .maybeSingle()
    if (existing) return existing as TaskItem
  }

  const created = await createTask(
    {
      title: `[${programTitle}] ${milestone.title}`,
      description: milestone.description ?? undefined,
      programId: milestone.program_id,
      dueDate: milestone.due_date ?? undefined,
      status: mapMilestoneStatusToTaskStatus(milestone.status),
    },
    milestone.pic_user_id ? [milestone.pic_user_id] : []
  )

  await updateProgramMilestone(milestone.id, { linkedTaskId: created.id })
  return created
}

export async function syncMilestoneToCalendar(
  milestone: WorkProgramMilestone,
  programTitle: string
): Promise<string> {
  if (milestone.linked_event_id) return milestone.linked_event_id
  if (!milestone.due_date) {
    throw new Error('Tetapkan tanggal deadline milestone terlebih dahulu untuk menambahkan ke kalender.')
  }

  const actorId = await getCurrentUserId()
  const startAt = `${milestone.due_date}T08:00:00+08:00`
  const endAt = `${milestone.due_date}T17:00:00+08:00`

  const { data, error } = await supabase
    .from('calendar_events')
    .insert({
      title: `Deadline: ${milestone.title} (${programTitle})`,
      description: milestone.description || `Tahapan program kerja ${programTitle}`,
      start_at: startAt,
      end_at: endAt,
      category: 'program_kerja',
      pic_id: milestone.pic_user_id || actorId,
      related_program_id: milestone.program_id,
      publication_status: 'published',
      execution_status: milestone.status === 'completed' ? 'completed' : 'planned',
      created_by: actorId,
    })
    .select('id')
    .single()

  if (error || !data) {
    throw new Error(`Gagal menambahkan deadline ke kalender: ${error?.message || 'Unknown error'}`)
  }

  await updateProgramMilestone(milestone.id, { linkedEventId: data.id })
  return data.id as string
}

export async function uploadMilestoneAttachment(
  milestoneId: string,
  file: File,
  caption?: string
): Promise<WorkProgramMilestoneFile> {
  const actorId = await getCurrentUserId()
  const fileObj = await uploadPrivateFile(file, 'documentation')

  const { data, error } = await supabase
    .from('work_program_milestone_files')
    .insert({
      milestone_id: milestoneId,
      file_id: fileObj.id,
      caption: caption?.trim() || null,
      uploaded_by: actorId,
    })
    .select('*')
    .single()

  if (error || !data) {
    throw new Error(`Gagal mengunggah dokumentasi milestone: ${error?.message || 'Unknown error'}`)
  }

  return { ...(data as WorkProgramMilestoneFile), file: fileObj }
}

export async function updateProgramManualProgress(
  programId: string,
  overridePercent: number | null,
  reason: string
): Promise<WorkProgram> {
  const actorId = await getCurrentUserId()
  const nowIso = new Date().toISOString()

  const { data, error } = await supabase
    .from('work_programs')
    .update({
      manual_progress_override: overridePercent,
      manual_progress_reason: overridePercent !== null ? reason.trim() || null : null,
      manual_progress_updated_by: overridePercent !== null ? actorId : null,
      manual_progress_updated_at: overridePercent !== null ? nowIso : null,
      updated_at: nowIso,
    })
    .eq('id', programId)
    .select('*')
    .single()

  if (error || !data) {
    throw new Error(`Gagal memperbarui koreksi progres: ${error?.message || 'Unknown error'}`)
  }

  return data as WorkProgram
}
