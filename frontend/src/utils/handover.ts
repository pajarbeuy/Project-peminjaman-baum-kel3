import type { LoanRequestReport, LoanRequestStatus } from './loanApproval'

export const HANDOVER_STATUSES: readonly LoanRequestStatus[] = [
  'DISETUJUI',
  'DIKELUARKAN',
  'SELESAI',
]

export type HandoverFilterTab = 'ALL' | 'DISETUJUI' | 'DIKELUARKAN' | 'SELESAI'

export type HandoverChecklistState = {
  approvalLetterVerified: boolean
  identityVerified: boolean
  itemsChecked: boolean
}

export const INITIAL_HANDOVER_CHECKLIST: HandoverChecklistState = {
  approvalLetterVerified: false,
  identityVerified: false,
  itemsChecked: false,
}

export function canAccessHandover(role: string): boolean {
  return role === 'BAUM_STAFF'
}

export function getMissingHandoverChecks(checklist: HandoverChecklistState): string[] {
  const missing: string[] = []
  if (!checklist.approvalLetterVerified) {
    missing.push('Verifikasi surat persetujuan PDF')
  }
  if (!checklist.identityVerified) {
    missing.push('Verifikasi identitas / KTM peminjam')
  }
  if (!checklist.itemsChecked) {
    missing.push('Pengecekan daftar dan jumlah barang')
  }
  return missing
}

export function isHandoverChecklistComplete(checklist: HandoverChecklistState): boolean {
  return getMissingHandoverChecks(checklist).length === 0
}

export function countHandoverBuckets(requests: LoanRequestReport[]): {
  readyForHandover: number
  checkedOut: number
  completed: number
  total: number
} {
  let readyForHandover = 0
  let checkedOut = 0
  let completed = 0

  for (const request of requests) {
    if (request.status === 'DISETUJUI') readyForHandover += 1
    else if (request.status === 'DIKELUARKAN') checkedOut += 1
    else if (request.status === 'SELESAI') completed += 1
  }

  return {
    readyForHandover,
    checkedOut,
    completed,
    total: readyForHandover + checkedOut + completed,
  }
}

export function filterHandoverRequests(
  requests: LoanRequestReport[],
  tab: HandoverFilterTab,
  query: string,
): LoanRequestReport[] {
  const normalizedQuery = query.trim().toLocaleLowerCase('id-ID')

  return requests.filter((request) => {
    if (!HANDOVER_STATUSES.includes(request.status)) return false
    if (tab !== 'ALL' && request.status !== tab) return false

    if (!normalizedQuery) return true

    const searchableParts = [
      request.id,
      request.peminjam?.namaLengkap ?? '',
      request.peminjam?.nim ?? '',
      request.peminjam?.namaFakultas ?? '',
      request.peminjam?.namaProgram ?? '',
      request.unitKerja,
      request.penanggungJawab,
      request.keperluan,
      request.ruang ? `ruang ${request.ruang.kode} lantai ${request.ruang.lantai}` : '',
      request.laboratorium ? `${request.laboratorium.nama} ${request.laboratorium.kode}` : '',
      ...request.barang.flatMap((item) => [item.nama ?? '', item.kode ?? '', item.kategori ?? '']),
    ]

    return searchableParts.some((part) => part.toLocaleLowerCase('id-ID').includes(normalizedQuery))
  })
}
