import {
  sanitizeSingleLineInput,
  validateEmailInput,
  validatePasswordInput,
} from './security'

export type TuAccountFaculty = {
  id: string
  nama: string
}

export type TuAccount = {
  id: string
  namaLengkap: string
  email: string
  role: 'TU'
  fakultasId: string | null
  fakultas?: TuAccountFaculty | null
  isActive: boolean
  createdAt: string
  updatedAt?: string
}

export type TuFilterStatus = 'ALL' | 'ACTIVE' | 'INACTIVE'

export type CreateTuAccountFormValues = {
  namaLengkap: string
  email: string
  password: string
  confirmPassword: string
  fakultasId: string
}

export type UpdateTuAccountFormValues = {
  namaLengkap: string
  email?: string
  password?: string
  fakultasId: string
}

export type TuCoverageSummary = {
  totalFaculties: number
  coveredFaculties: number
  uncoveredFaculties: number
  totalAccounts: number
  activeAccounts: number
  inactiveAccounts: number
}

export const TU_ACCOUNTS_ENDPOINTS = {
  list: '/users/tu',
  detail: (id: string) => `/users/tu/${encodeURIComponent(id)}`,
  create: '/users/tu',
  update: (id: string) => `/users/tu/${encodeURIComponent(id)}`,
  updateStatus: (id: string) => `/users/tu/${encodeURIComponent(id)}/status`,
}

export function buildTuListEndpoint(params?: {
  fakultasId?: string
  isActive?: boolean
}): string {
  const search = new URLSearchParams()
  if (params?.fakultasId) {
    search.set('fakultasId', params.fakultasId)
  }
  if (typeof params?.isActive === 'boolean') {
    search.set('isActive', String(params.isActive))
  }
  const qs = search.toString()
  return qs ? `${TU_ACCOUNTS_ENDPOINTS.list}?${qs}` : TU_ACCOUNTS_ENDPOINTS.list
}

export function canManageTuAccounts(role: string): boolean {
  return role === 'BAUM_STAFF' || role === 'KABAG_UMUM'
}

export function validateCreateTuAccountForm(
  values: CreateTuAccountFormValues,
  existingEmails: readonly string[] = [],
): string | null {
  const nama = sanitizeSingleLineInput(values.namaLengkap, 120)
  if (!nama) return 'Nama lengkap akun TU wajib diisi.'

  const email = sanitizeSingleLineInput(values.email, 254).toLowerCase()
  const emailError = validateEmailInput(email)
  if (emailError) return emailError

  if (existingEmails.some((entry) => entry.trim().toLowerCase() === email)) {
    return 'Email tersebut sudah terdaftar pada daftar akun TU.'
  }

  const passwordError = validatePasswordInput(values.password, true)
  if (passwordError) return passwordError

  if (values.password !== values.confirmPassword) {
    return 'Konfirmasi kata sandi belum sama.'
  }

  if (!sanitizeSingleLineInput(values.fakultasId, 120)) {
    return 'Pilih fakultas penugasan untuk akun TU ini.'
  }

  return null
}

export function validateUpdateTuAccountForm(values: UpdateTuAccountFormValues): string | null {
  const nama = sanitizeSingleLineInput(values.namaLengkap, 120)
  if (!nama) return 'Nama lengkap akun TU wajib diisi.'

  if (values.email !== undefined && values.email.trim()) {
    const emailError = validateEmailInput(values.email)
    if (emailError) return emailError
  }

  if (values.password !== undefined && values.password.length > 0) {
    const passwordError = validatePasswordInput(values.password, true)
    if (passwordError) return passwordError
  }

  if (!sanitizeSingleLineInput(values.fakultasId, 120)) {
    return 'Pilih fakultas penugasan untuk akun TU ini.'
  }

  return null
}

export function summarizeTuCoverage(
  faculties: readonly TuAccountFaculty[],
  accounts: readonly TuAccount[],
): TuCoverageSummary {
  const activeFacultyIds = new Set<string>()
  let activeAccounts = 0
  let inactiveAccounts = 0

  for (const account of accounts) {
    if (account.isActive) {
      activeAccounts += 1
      if (account.fakultasId) activeFacultyIds.add(account.fakultasId)
    } else {
      inactiveAccounts += 1
    }
  }

  const coveredFaculties = faculties.filter((faculty) => activeFacultyIds.has(faculty.id)).length
  const uncoveredFaculties = Math.max(0, faculties.length - coveredFaculties)

  return {
    totalFaculties: faculties.length,
    coveredFaculties,
    uncoveredFaculties,
    totalAccounts: accounts.length,
    activeAccounts,
    inactiveAccounts,
  }
}

export function getFacultyTuCounts(
  faculties: readonly TuAccountFaculty[],
  accounts: readonly TuAccount[],
): Array<{ faculty: TuAccountFaculty; activeCount: number; inactiveCount: number }> {
  return faculties.map((faculty) => {
    let activeCount = 0
    let inactiveCount = 0
    for (const account of accounts) {
      if (account.fakultasId !== faculty.id) continue
      if (account.isActive) activeCount += 1
      else inactiveCount += 1
    }
    return { faculty, activeCount, inactiveCount }
  })
}

export function filterTuAccounts(
  accounts: readonly TuAccount[],
  facultyMap: ReadonlyMap<string, string>,
  statusFilter: TuFilterStatus,
  facultyFilter: string,
  query: string,
): TuAccount[] {
  const normalizedQuery = query.trim().toLocaleLowerCase('id-ID')

  return accounts.filter((account) => {
    if (statusFilter === 'ACTIVE' && !account.isActive) return false
    if (statusFilter === 'INACTIVE' && account.isActive) return false

    if (facultyFilter === 'UNASSIGNED') {
      if (account.fakultasId) return false
    } else if (facultyFilter !== 'ALL' && account.fakultasId !== facultyFilter) {
      return false
    }

    if (!normalizedQuery) return true

    const facultyName = account.fakultas?.nama
      ?? (account.fakultasId ? (facultyMap.get(account.fakultasId) ?? '') : 'belum ditetapkan')
    const statusText = account.isActive ? 'aktif' : 'nonaktif'
    const haystack = [account.id, account.namaLengkap, account.email, facultyName, statusText]
    return haystack.some((part) => part.toLocaleLowerCase('id-ID').includes(normalizedQuery))
  })
}
