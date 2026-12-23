import { isStaffReviewerRole } from './loanApproval'
import { sanitizeSingleLineInput, sanitizeTextInput } from './security'

export type FindingPriority = 'KRITIS' | 'TINGGI' | 'SEDANG' | 'RENDAH'

export type FindingStatus = 'BARU' | 'DIPROSES' | 'DITUNDA' | 'SELESAI'

export type FindingCategory =
  | 'BACKEND'
  | 'FRONTEND'
  | 'INTEGRASI'
  | 'KEAMANAN'
  | 'UI_UX'
  | 'DATA'

export type DailyFinding = {
  id: string
  title: string
  description: string
  category: FindingCategory
  moduleArea: string
  priority: FindingPriority
  status: FindingStatus
  ownerRole: string
  ownerNote: string
  reportedDate: string
  reportedBy: string
  createdAt: string
  updatedAt: string
}

export type FindingFormValues = {
  title: string
  description: string
  category: FindingCategory
  moduleArea: string
  priority: FindingPriority
  status: FindingStatus
  ownerRole: string
  ownerNote: string
  reportedDate: string
}

export type FindingFilters = {
  status: 'ALL' | FindingStatus | 'OPEN'
  priority: 'ALL' | FindingPriority
  ownerRole: string
  date: string
  query: string
}

export const PRIORITY_ORDER: readonly FindingPriority[] = ['KRITIS', 'TINGGI', 'SEDANG', 'RENDAH']

export const PRIORITY_META: Record<
  FindingPriority,
  { code: string; label: string; rank: number; icon: string; tone: 'danger' | 'warning' | 'info' | 'neutral' }
> = {
  KRITIS: { code: 'P0', label: 'Kritis', rank: 1, icon: '▲', tone: 'danger' },
  TINGGI: { code: 'P1', label: 'Tinggi', rank: 2, icon: '!', tone: 'warning' },
  SEDANG: { code: 'P2', label: 'Sedang', rank: 3, icon: '●', tone: 'info' },
  RENDAH: { code: 'P3', label: 'Rendah', rank: 4, icon: '·', tone: 'neutral' },
}

export const FINDING_STATUS_ORDER: readonly FindingStatus[] = [
  'BARU',
  'DIPROSES',
  'DITUNDA',
  'SELESAI',
]

export const FINDING_STATUS_META: Record<
  FindingStatus,
  { label: string; rank: number; icon: string; tone: 'warning' | 'info' | 'neutral' | 'success' }
> = {
  BARU: { label: 'Baru', rank: 1, icon: '●', tone: 'warning' },
  DIPROSES: { label: 'Diproses', rank: 2, icon: '↻', tone: 'info' },
  DITUNDA: { label: 'Ditunda', rank: 3, icon: '⏸', tone: 'neutral' },
  SELESAI: { label: 'Selesai', rank: 4, icon: '✓', tone: 'success' },
}

export const FINDING_CATEGORY_LABELS: Record<FindingCategory, string> = {
  BACKEND: 'Backend / API',
  FRONTEND: 'Frontend',
  INTEGRASI: 'Integrasi FE–BE',
  KEAMANAN: 'Keamanan',
  UI_UX: 'UI / UX',
  DATA: 'Data / DB',
}

export const OWNER_ROLE_OPTIONS: readonly string[] = [
  'Backend Engineer',
  'Frontend Engineer',
  'QA Engineer',
  'System Analyst',
  'Project Manager',
  'BAUM Staff',
  'TU Fakultas',
]

const STORAGE_KEY = 'baum.dailyFindings.v1'
const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/

export function canAccessDailyFindings(role: string): boolean {
  return isStaffReviewerRole(role)
}

export function getTodayIsoDate(): string {
  const now = new Date()
  const year = now.getFullYear()
  const month = String(now.getMonth() + 1).padStart(2, '0')
  const day = String(now.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

export function createInitialSeedFindings(today = getTodayIsoDate()): DailyFinding[] {
  const baseIso = `${today}T08:00:00.000Z`
  return [
    {
      id: 'TMN-001',
      title: 'Endpoint manajemen akun TU (/users) belum tersedia di backend',
      description:
        'Backend users.controller.ts baru menyediakan GET /users/me. Dibutuhkan endpoint GET/POST /users serta PATCH /users/:id dan activate/deactivate khusus BAUM_STAFF.',
      category: 'BACKEND',
      moduleArea: 'Manajemen Akun TU',
      priority: 'KRITIS',
      status: 'BARU',
      ownerRole: 'Backend Engineer',
      ownerNote: 'Koordinasi kontrak dengan frontend TuAccountsPanel',
      reportedDate: today,
      reportedBy: 'Audit repositori',
      createdAt: baseIso,
      updatedAt: baseIso,
    },
    {
      id: 'TMN-002',
      title: 'Generator PDF otomatis saat DISETUJUI & endpoint surat-pdf belum aktif',
      description:
        'Endpoint GET /loan-requests/{id}/surat-pdf, penyimpanan file privat, serta validasi final template BR-10 (target NFR-02a < 10 detik) perlu diselesaikan.',
      category: 'INTEGRASI',
      moduleArea: 'Surat Persetujuan PDF',
      priority: 'KRITIS',
      status: 'BARU',
      ownerRole: 'System Analyst',
      ownerNote: 'Finalisasi format nomor surat & TTE bersama BAUM/Kabag',
      reportedDate: today,
      reportedBy: 'Audit repositori',
      createdAt: baseIso,
      updatedAt: baseIso,
    },
    {
      id: 'TMN-003',
      title: 'Tabel notifikasi database & endpoint GET /notifications belum tersedia',
      description:
        'Frontend saat ini memicu notifikasi via polling 30 detik dan menyimpan riwayat di localStorage. Perlu persistensi database untuk sinkronisasi lintas perangkat.',
      category: 'DATA',
      moduleArea: 'Pusat Notifikasi',
      priority: 'TINGGI',
      status: 'BARU',
      ownerRole: 'Backend Engineer',
      ownerNote: 'Termasuk endpoint PATCH /notifications/:id/read',
      reportedDate: today,
      reportedBy: 'Audit repositori',
      createdAt: baseIso,
      updatedAt: baseIso,
    },
    {
      id: 'TMN-004',
      title: 'Verifikasi hardening keamanan server-side (CORS, rate limit, Helmet)',
      description:
        'Proteksi frontend sudah diterapkan. Perlu memastikan CORS allowlist resmi, @nestjs/throttler + Retry-After, header CSP HTTP, dan validasi magic-byte berkas di backend.',
      category: 'KEAMANAN',
      moduleArea: 'Keamanan API & Unggah Berkas',
      priority: 'TINGGI',
      status: 'BARU',
      ownerRole: 'Backend Engineer',
      ownerNote: 'Prioritas sebelum staging/produksi',
      reportedDate: today,
      reportedBy: 'Audit repositori',
      createdAt: baseIso,
      updatedAt: baseIso,
    },
    {
      id: 'TMN-005',
      title: 'Payload kondisi barang pada POST /loan-requests/{id}/return belum didukung',
      description:
        'Staf BAUM sudah mengisi pemeriksaan kondisi barang di frontend, tetapi backend masih menyimpan kolom kondisi = null pada stock_movements.',
      category: 'INTEGRASI',
      moduleArea: 'Pengembalian & Riwayat Stok',
      priority: 'SEDANG',
      status: 'BARU',
      ownerRole: 'Backend Engineer',
      ownerNote: 'Selaraskan DTO kondisi per itemId',
      reportedDate: today,
      reportedBy: 'Audit repositori',
      createdAt: baseIso,
      updatedAt: baseIso,
    },
    {
      id: 'TMN-006',
      title: 'Endpoint PATCH /loan-requests/{id} untuk ubah pengajuan sebelum diverifikasi TU',
      description:
        'Halaman ubah pengajuan dan status terkunci pasca-verifikasi sudah selesai di frontend, tetapi endpoint PATCH backend belum tersedia.',
      category: 'BACKEND',
      moduleArea: 'Ubah Pengajuan Mahasiswa',
      priority: 'SEDANG',
      status: 'BARU',
      ownerRole: 'Backend Engineer',
      ownerNote: 'Wajib tolak perubahan setelah DIVERIFIKASI_TU',
      reportedDate: today,
      reportedBy: 'Audit repositori',
      createdAt: baseIso,
      updatedAt: baseIso,
    },
    {
      id: 'TMN-007',
      title: 'Pengujian E2E browser terhadap backend aktif & preflight CORS',
      description:
        'Unit test frontend lulus, namun pengujian alur menyeluruh (ajukan → TU → BAUM → serah terima → pengembalian) di staging dengan DB nyata perlu dijalankan QA.',
      category: 'UI_UX',
      moduleArea: 'QA & UAT Harian',
      priority: 'RENDAH',
      status: 'DIPROSES',
      ownerRole: 'QA Engineer',
      ownerNote: 'Ukur latensi aktual dashboard NFR-02 (< 5 detik)',
      reportedDate: today,
      reportedBy: 'Audit repositori',
      createdAt: baseIso,
      updatedAt: baseIso,
    },
  ]
}

export function sortFindings(findings: readonly DailyFinding[]): DailyFinding[] {
  return [...findings].sort((a, b) => {
    const prioDiff = PRIORITY_META[a.priority].rank - PRIORITY_META[b.priority].rank
    if (prioDiff !== 0) return prioDiff

    const statusDiff = FINDING_STATUS_META[a.status].rank - FINDING_STATUS_META[b.status].rank
    if (statusDiff !== 0) return statusDiff

    const dateDiff = b.reportedDate.localeCompare(a.reportedDate)
    if (dateDiff !== 0) return dateDiff

    return b.createdAt.localeCompare(a.createdAt)
  })
}

export function summarizeFindings(findings: readonly DailyFinding[]): {
  total: number
  open: number
  critical: number
  high: number
  done: number
} {
  let open = 0
  let critical = 0
  let high = 0
  let done = 0

  for (const item of findings) {
    if (item.status === 'BARU' || item.status === 'DIPROSES') open += 1
    if (item.status === 'SELESAI') done += 1
    if (item.priority === 'KRITIS' && item.status !== 'SELESAI') critical += 1
    if (item.priority === 'TINGGI' && item.status !== 'SELESAI') high += 1
  }

  return { total: findings.length, open, critical, high, done }
}

export function filterFindings(
  findings: readonly DailyFinding[],
  filters: FindingFilters,
): DailyFinding[] {
  const normalizedQuery = filters.query.trim().toLocaleLowerCase('id-ID')

  const filtered = findings.filter((item) => {
    if (filters.status === 'OPEN') {
      if (item.status !== 'BARU' && item.status !== 'DIPROSES') return false
    } else if (filters.status !== 'ALL' && item.status !== filters.status) {
      return false
    }

    if (filters.priority !== 'ALL' && item.priority !== filters.priority) return false

    if (filters.ownerRole !== 'ALL' && item.ownerRole !== filters.ownerRole) return false

    if (filters.date && item.reportedDate !== filters.date) return false

    if (!normalizedQuery) return true

    const haystack = [
      item.id,
      item.title,
      item.description,
      item.moduleArea,
      item.ownerRole,
      item.ownerNote,
      item.reportedBy,
      FINDING_CATEGORY_LABELS[item.category],
      PRIORITY_META[item.priority].label,
      FINDING_STATUS_META[item.status].label,
    ]
    return haystack.some((part) => part.toLocaleLowerCase('id-ID').includes(normalizedQuery))
  })

  return sortFindings(filtered)
}

export function validateFindingForm(values: FindingFormValues): string | null {
  const title = sanitizeSingleLineInput(values.title, 120)
  if (!title || title.length < 3) {
    return 'Judul temuan wajib diisi (minimal 3 karakter).'
  }
  const description = sanitizeTextInput(values.description, 1000)
  if (!description) {
    return 'Deskripsi temuan wajib diisi.'
  }
  if (!ISO_DATE_RE.test(values.reportedDate)) {
    return 'Tanggal temuan tidak valid.'
  }
  if (!sanitizeSingleLineInput(values.ownerRole, 80)) {
    return 'Penanggung jawab (PIC) wajib dipilih.'
  }
  return null
}

function escapeCsvCell(value: string): string {
  const cleaned = value.replace(/\r?\n/g, ' ')
  // Netralisasi potensi formula injection saat dibuka di spreadsheet.
  const safe = /^[=+\-@\t\r]/.test(cleaned) ? `'${cleaned}` : cleaned
  return `"${safe.replace(/"/g, '""')}"`
}

export function formatFindingsAsCsv(findings: readonly DailyFinding[]): string {
  const ordered = sortFindings(findings)
  const header = [
    'Urutan',
    'ID',
    'Prioritas',
    'Status',
    'Kategori',
    'Modul',
    'Judul Temuan',
    'Deskripsi',
    'Penanggung Jawab',
    'Catatan PIC',
    'Tanggal',
    'Pelapor',
  ].map(escapeCsvCell).join(',')

  const rows = ordered.map((item, index) => [
    String(index + 1),
    item.id,
    `${PRIORITY_META[item.priority].code} - ${PRIORITY_META[item.priority].label}`,
    FINDING_STATUS_META[item.status].label,
    FINDING_CATEGORY_LABELS[item.category],
    item.moduleArea || '-',
    item.title,
    item.description,
    item.ownerRole,
    item.ownerNote || '-',
    item.reportedDate,
    item.reportedBy,
  ].map(escapeCsvCell).join(','))

  return [header, ...rows].join('\n')
}

export function loadDailyFindings(): DailyFinding[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return createInitialSeedFindings()
    const parsed: unknown = JSON.parse(raw)
    if (!Array.isArray(parsed)) return createInitialSeedFindings()
    const valid = parsed.filter(
      (entry): entry is DailyFinding =>
        typeof entry === 'object'
        && entry !== null
        && typeof entry.id === 'string'
        && typeof entry.title === 'string'
        && typeof entry.priority === 'string'
        && entry.priority in PRIORITY_META
        && typeof entry.status === 'string'
        && entry.status in FINDING_STATUS_META,
    )
    return valid.length > 0 ? sortFindings(valid) : createInitialSeedFindings()
  } catch {
    return createInitialSeedFindings()
  }
}

export function saveDailyFindings(findings: readonly DailyFinding[]): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(findings))
  } catch {
    // Abaikan kegagalan penyimpanan lokal.
  }
}

export function nextFindingId(existing: readonly DailyFinding[]): string {
  let maxNum = 0
  for (const item of existing) {
    const match = item.id.match(/^TMN-(\d+)$/)
    if (match) {
      const n = Number(match[1])
      if (Number.isFinite(n) && n > maxNum) maxNum = n
    }
  }
  return `TMN-${String(maxNum + 1).padStart(3, '0')}`
}
