import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { ApiError, apiRequest } from '../services/api'
import { STATUS_META } from '../utils/loanApproval'
import {
  createEditDraftFromLoan,
  getLoanLockMessage,
  isLoanEditableByStudent,
  validateLoanEditDraft,
  type StudentLoanEditDraft,
  type StudentLoanRequest,
} from '../utils/studentLoanHistory'
import {
  sanitizeSingleLineInput,
  sanitizeTextInput,
  validatePhoneInput,
} from '../utils/security'

type RoomOption = {
  id: string
  kode: string
  lantai: number
  nomor: number
}

type LabOption = {
  id: string
  kode: string
  nama: string
  pengelola: string | null
}

function getMinEligibleDate(): string {
  const target = new Date()
  target.setDate(target.getDate() + 7)
  const year = target.getFullYear()
  const month = String(target.getMonth() + 1).padStart(2, '0')
  const day = String(target.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

export default function StudentEditLoanPage({
  loan,
  onBack,
  onNewLoan,
  onUpdated,
}: {
  loan: StudentLoanRequest
  onBack: () => void
  onNewLoan: () => void
  onUpdated: (updated: StudentLoanRequest) => void
}) {
  const editable = isLoanEditableByStudent(loan.status)
  const lockMessage = getLoanLockMessage(loan.status)
  const minDate = useMemo(() => getMinEligibleDate(), [])
  const statusInfo = STATUS_META[loan.status]

  const [draft, setDraft] = useState<StudentLoanEditDraft>(() => createEditDraftFromLoan(loan))
  const [floorFilter, setFloorFilter] = useState('')
  const [rooms, setRooms] = useState<RoomOption[]>([])
  const [labs, setLabs] = useState<LabOption[]>([])
  const [resourcesLoading, setResourcesLoading] = useState(true)
  const [resourcesError, setResourcesError] = useState('')

  const [saving, setSaving] = useState(false)
  const [formError, setFormError] = useState('')
  const [saveSuccess, setSaveSuccess] = useState('')

  useEffect(() => {
    const controller = new AbortController()
    void Promise.resolve()
      .then(() => {
        if (controller.signal.aborted) return undefined
        setResourcesLoading(true)
        setResourcesError('')
        return Promise.all([
          apiRequest<RoomOption[]>('/rooms', { signal: controller.signal }),
          apiRequest<LabOption[]>('/labs', { signal: controller.signal }),
        ])
      })
      .then((result) => {
        if (!result || controller.signal.aborted) return
        setRooms(result[0])
        setLabs(result[1])
        setResourcesLoading(false)
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return
        setResourcesError(
          error instanceof Error ? error.message : 'Daftar ruang dan laboratorium gagal dimuat.',
        )
        setResourcesLoading(false)
      })
    return () => controller.abort()
  }, [])

  const roomFloors = useMemo(() => {
    const unique = new Set(rooms.map((room) => Number(room.lantai)).filter((n) => Number.isInteger(n) && n > 0))
    return Array.from(unique).sort((a, b) => a - b)
  }, [rooms])

  const displayedRooms = useMemo(() => {
    if (!floorFilter) return rooms
    return rooms.filter((room) => String(room.lantai) === floorFilter)
  }, [rooms, floorFilter])

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!editable) return
    setFormError('')
    setSaveSuccess('')

    const sanitizedDraft: StudentLoanEditDraft = {
      ...draft,
      keperluan: sanitizeTextInput(draft.keperluan, 1000),
      unitKerja: sanitizeSingleLineInput(draft.unitKerja, 120),
      penanggungJawab: sanitizeSingleLineInput(draft.penanggungJawab, 120),
      kontakPeminjam: sanitizeSingleLineInput(draft.kontakPeminjam, 20),
      resourceId: sanitizeSingleLineInput(draft.resourceId, 120),
    }

    const validationMessage = validateLoanEditDraft(sanitizedDraft, minDate)
    if (validationMessage) {
      setFormError(validationMessage)
      return
    }
    const phoneError = validatePhoneInput(sanitizedDraft.kontakPeminjam)
    if (phoneError) {
      setFormError(phoneError)
      return
    }

    const payload = {
      tanggalMulai: sanitizedDraft.tanggalMulai,
      durasiHari: Number(sanitizedDraft.durasiHari),
      keperluan: sanitizedDraft.keperluan,
      unitKerja: sanitizedDraft.unitKerja,
      penanggungJawab: sanitizedDraft.penanggungJawab,
      kontakPeminjam: sanitizedDraft.kontakPeminjam,
      ...(sanitizedDraft.resourceType === 'room'
        ? { roomId: sanitizedDraft.resourceId, labId: null }
        : { labId: sanitizedDraft.resourceId, roomId: null }),
    }

    setSaving(true)
    try {
      const updated = await apiRequest<StudentLoanRequest>(
        `/loan-requests/${encodeURIComponent(loan.id)}`,
        {
          method: 'PATCH',
          body: JSON.stringify(payload),
        },
      )
      setSaveSuccess('Perubahan pengajuan berhasil disimpan.')
      onUpdated(updated)
    } catch (error) {
      if (error instanceof ApiError && (error.status === 404 || error.status === 405)) {
        setFormError(
          'Endpoint pembaruan pengajuan (PATCH /loan-requests/{id}) belum tersedia di backend. Perubahan belum tersimpan ke server.',
        )
      } else {
        setFormError(
          error instanceof Error ? error.message : 'Gagal menyimpan perubahan pengajuan.',
        )
      }
    } finally {
      setSaving(false)
    }
  }

  return (
    <section className="st-page">
      <div className="st-heading st-approval-heading">
        <div>
          <p className="st-kicker">UBAH PENGAJUAN</p>
          <h1>Ubah pengajuan peminjaman</h1>
          <p className="st-muted">ID pengajuan: {loan.id}</p>
        </div>
        <div className="st-edit-header-actions">
          <span className={`st-loan-badge is-${statusInfo.tone}`}>
            <span aria-hidden="true">{statusInfo.icon}</span>
            <span>{statusInfo.label}</span>
          </span>
          <span className={`st-checklist-pill ${editable ? 'is-ok' : 'is-missing'}`}>
            <span aria-hidden="true">{editable ? '✎' : '🔒'}</span>
            <span>{editable ? 'Dapat diubah' : 'Terkunci'}</span>
          </span>
          <button type="button" className="st-button st-button-secondary" onClick={onBack}>
            ← Kembali ke riwayat
          </button>
        </div>
      </div>

      {!editable && lockMessage && (
        <div className="st-lock-banner" role="status">
          <div className="st-lock-banner-copy">
            <strong>🔒 Pengajuan terkunci setelah verifikasi</strong>
            <p>{lockMessage}</p>
          </div>
          <div className="st-row-actions">
            <button type="button" className="st-button" onClick={onNewLoan}>
              Buat pengajuan baru
            </button>
            <button type="button" className="st-button st-button-secondary" onClick={onBack}>
              Kembali ke riwayat
            </button>
          </div>
        </div>
      )}

      {loan.status === 'DITOLAK' && loan.rejectionReason?.trim() && (
        <div className="st-alert st-rejection-banner" role="alert">
          <div>
            <strong>✕ Alasan penolakan sebelumnya</strong>
            <p>{loan.rejectionReason}</p>
          </div>
        </div>
      )}

      {formError && (
        <div className="st-alert" role="alert">
          <span>{formError}</span>
        </div>
      )}

      {saveSuccess && (
        <div className="st-notice-banner is-success" role="status">
          <span>{saveSuccess}</span>
        </div>
      )}

      {resourcesError && (
        <div className="st-alert" role="alert">
          <span>{resourcesError}</span>
        </div>
      )}

      <form className="st-loan-form" onSubmit={(event) => void handleSubmit(event)}>
        <fieldset className={editable ? 'st-fieldset-plain' : 'st-fieldset-locked'} disabled={!editable || saving}>
          <section className="st-form-card">
            <h2>Jadwal &amp; keperluan</h2>
            <div className="st-form-grid st-grid-2">
              <div className="st-field">
                <label htmlFor="edit-tanggal-peminjaman">Tanggal peminjaman</label>
                <input
                  id="edit-tanggal-peminjaman"
                  type="date"
                  required
                  min={minDate}
                  value={draft.tanggalMulai}
                  onChange={(event) =>
                    setDraft((current) => ({ ...current, tanggalMulai: event.target.value }))
                  }
                />
                <span className="st-field-hint">Minimal H-7: {minDate}</span>
              </div>
              <div className="st-field">
                <label htmlFor="edit-durasi-hari">Durasi (hari)</label>
                <input
                  id="edit-durasi-hari"
                  type="number"
                  min="1"
                  step="1"
                  required
                  value={draft.durasiHari}
                  onChange={(event) =>
                    setDraft((current) => ({ ...current, durasiHari: Number(event.target.value) }))
                  }
                />
                <span className="st-field-hint">Jumlah hari pelaksanaan kegiatan</span>
              </div>
            </div>

            <div className="st-field st-field-full">
              <label htmlFor="edit-keperluan-text">Keperluan</label>
              <textarea
                id="edit-keperluan-text"
                required
                maxLength={1000}
                rows={3}
                value={draft.keperluan}
                onChange={(event) =>
                  setDraft((current) => ({ ...current, keperluan: event.target.value }))
                }
                placeholder="Jelaskan tujuan dan rincian peminjaman"
              />
              <span className="st-field-hint">{draft.keperluan.length}/1000 karakter</span>
            </div>

            <div className="st-form-grid st-grid-3">
              <div className="st-field">
                <label htmlFor="edit-unit-kerja">Unit kerja</label>
                <input
                  id="edit-unit-kerja"
                  required
                  value={draft.unitKerja}
                  onChange={(event) =>
                    setDraft((current) => ({ ...current, unitKerja: event.target.value }))
                  }
                />
                <span className="st-field-hint">Organisasi / fakultas pemohon</span>
              </div>
              <div className="st-field">
                <label htmlFor="edit-penanggung-jawab">Penanggung jawab</label>
                <input
                  id="edit-penanggung-jawab"
                  required
                  value={draft.penanggungJawab}
                  onChange={(event) =>
                    setDraft((current) => ({ ...current, penanggungJawab: event.target.value }))
                  }
                />
                <span className="st-field-hint">Nama lengkap penanggung jawab</span>
              </div>
              <div className="st-field">
                <label htmlFor="edit-kontak-peminjam">Kontak peminjam</label>
                <input
                  id="edit-kontak-peminjam"
                  type="tel"
                  required
                  value={draft.kontakPeminjam}
                  onChange={(event) =>
                    setDraft((current) => ({ ...current, kontakPeminjam: event.target.value }))
                  }
                />
                <span className="st-field-hint">Nomor telepon / WhatsApp aktif</span>
              </div>
            </div>
          </section>

          <section className="st-form-card">
            <h2>Ruang atau laboratorium</h2>
            <div className="st-choice-row">
              <label className={`st-choice-pill ${draft.resourceType === 'room' ? 'is-active' : ''}`}>
                <input
                  type="radio"
                  checked={draft.resourceType === 'room'}
                  onChange={() =>
                    setDraft((current) => ({ ...current, resourceType: 'room', resourceId: '' }))
                  }
                />
                Ruang kelas
              </label>
              <label className={`st-choice-pill ${draft.resourceType === 'lab' ? 'is-active' : ''}`}>
                <input
                  type="radio"
                  checked={draft.resourceType === 'lab'}
                  onChange={() =>
                    setDraft((current) => ({ ...current, resourceType: 'lab', resourceId: '' }))
                  }
                />
                Laboratorium
              </label>
            </div>

            {draft.resourceType === 'room' ? (
              <div className="st-form-grid st-grid-2">
                <div className="st-field">
                  <label htmlFor="edit-floor-filter">Filter lantai</label>
                  <select
                    id="edit-floor-filter"
                    value={floorFilter}
                    onChange={(event) => setFloorFilter(event.target.value)}
                  >
                    <option value="">Semua lantai ({rooms.length} ruang)</option>
                    {roomFloors.map((floor) => (
                      <option key={floor} value={String(floor)}>
                        Lantai {floor} ({rooms.filter((room) => room.lantai === floor).length} ruang)
                      </option>
                    ))}
                  </select>
                  <span className="st-field-hint">Saring daftar ruang per lantai</span>
                </div>
                <div className="st-field">
                  <label htmlFor="edit-room-select">Pilih ruang kelas</label>
                  <select
                    id="edit-room-select"
                    required
                    value={draft.resourceId}
                    onChange={(event) =>
                      setDraft((current) => ({ ...current, resourceId: event.target.value }))
                    }
                  >
                    <option value="">
                      {resourcesLoading ? 'Memuat ruang…' : 'Pilih ruang kelas'}
                    </option>
                    {displayedRooms.map((room) => (
                      <option key={room.id} value={room.id}>
                        {room.kode} · Lantai {room.lantai}
                      </option>
                    ))}
                  </select>
                  <span className="st-field-hint">Pilih ruang kelas yang tersedia</span>
                </div>
              </div>
            ) : (
              <div className="st-field st-field-full">
                <label htmlFor="edit-lab-select">Laboratorium</label>
                <select
                  id="edit-lab-select"
                  required
                  value={draft.resourceId}
                  onChange={(event) =>
                    setDraft((current) => ({ ...current, resourceId: event.target.value }))
                  }
                >
                  <option value="">
                    {resourcesLoading ? 'Memuat laboratorium…' : 'Pilih laboratorium'}
                  </option>
                  {labs.map((lab) => (
                    <option key={lab.id} value={lab.id}>
                      {lab.nama} · {lab.kode}
                    </option>
                  ))}
                </select>
                <span className="st-field-hint">Pilih laboratorium yang akan dipinjam</span>
              </div>
            )}
          </section>
        </fieldset>

        {editable && (
          <div className="st-form-actions st-row-actions">
            <button type="submit" className="st-button st-submit" disabled={saving}>
              {saving ? 'Menyimpan perubahan…' : 'Simpan perubahan'}
            </button>
            <button
              type="button"
              className="st-button st-button-secondary"
              disabled={saving}
              onClick={onBack}
            >
              Batal
            </button>
          </div>
        )}

        <p className="st-note">
          Catatan integrasi: daftar barang dan berkas yang sudah diunggah belum dikembalikan oleh{' '}
          <code>GET /loan-requests/mine</code>. Penyimpanan perubahan ke server membutuhkan endpoint{' '}
          <code>PATCH /loan-requests/{'{id}'}</code> di backend.
        </p>
      </form>
    </section>
  )
}
