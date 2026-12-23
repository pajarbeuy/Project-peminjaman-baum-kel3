import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { formatDateId, formatDateTimeId } from '../utils/loanApproval'
import { sanitizeSingleLineInput, sanitizeTextInput } from '../utils/security'
import {
  FINDING_CATEGORY_LABELS,
  FINDING_STATUS_META,
  FINDING_STATUS_ORDER,
  OWNER_ROLE_OPTIONS,
  PRIORITY_META,
  PRIORITY_ORDER,
  createInitialSeedFindings,
  filterFindings,
  formatFindingsAsCsv,
  getTodayIsoDate,
  loadDailyFindings,
  nextFindingId,
  saveDailyFindings,
  sortFindings,
  summarizeFindings,
  validateFindingForm,
  type DailyFinding,
  type FindingCategory,
  type FindingFilters,
  type FindingFormValues,
  type FindingPriority,
  type FindingStatus,
} from '../utils/dailyFindings'

type PanelUser = {
  namaLengkap: string
  role: string
}

type NoticeState = {
  tone: 'success' | 'error'
  message: string
}

const CATEGORY_OPTIONS: readonly FindingCategory[] = [
  'BACKEND',
  'FRONTEND',
  'INTEGRASI',
  'KEAMANAN',
  'UI_UX',
  'DATA',
]

function makeEmptyForm(today: string): FindingFormValues {
  return {
    title: '',
    description: '',
    category: 'INTEGRASI',
    moduleArea: '',
    priority: 'TINGGI',
    status: 'BARU',
    ownerRole: 'Backend Engineer',
    ownerNote: '',
    reportedDate: today,
  }
}

export default function DailyFindingsPanel({ user }: { user: PanelUser }) {
  const today = useMemo(() => getTodayIsoDate(), [])
  const [findings, setFindings] = useState<DailyFinding[]>(() => loadDailyFindings())
  const [filters, setFilters] = useState<FindingFilters>({
    status: 'ALL',
    priority: 'ALL',
    ownerRole: 'ALL',
    date: '',
    query: '',
  })
  const [notice, setNotice] = useState<NoticeState | null>(null)

  const [modalOpen, setModalOpen] = useState(false)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [formValues, setFormValues] = useState<FindingFormValues>(() => makeEmptyForm(today))
  const [formError, setFormError] = useState('')
  const [deleteTarget, setDeleteTarget] = useState<DailyFinding | null>(null)

  useEffect(() => {
    saveDailyFindings(findings)
  }, [findings])

  useEffect(() => {
    if (!modalOpen && !deleteTarget) return
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      if (modalOpen) setModalOpen(false)
      if (deleteTarget) setDeleteTarget(null)
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [modalOpen, deleteTarget])

  const stats = useMemo(() => summarizeFindings(findings), [findings])
  const filteredFindings = useMemo(
    () => filterFindings(findings, filters),
    [findings, filters],
  )
  const isFiltered =
    filters.status !== 'ALL'
    || filters.priority !== 'ALL'
    || filters.ownerRole !== 'ALL'
    || filters.date !== ''
    || filters.query.trim().length > 0

  function openCreateModal() {
    setEditingId(null)
    setFormValues(makeEmptyForm(today))
    setFormError('')
    setModalOpen(true)
  }

  function openEditModal(item: DailyFinding) {
    setEditingId(item.id)
    setFormValues({
      title: item.title,
      description: item.description,
      category: item.category,
      moduleArea: item.moduleArea,
      priority: item.priority,
      status: item.status,
      ownerRole: item.ownerRole,
      ownerNote: item.ownerNote,
      reportedDate: item.reportedDate,
    })
    setFormError('')
    setModalOpen(true)
  }

  function handleSaveForm(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setFormError('')

    const validationError = validateFindingForm(formValues)
    if (validationError) {
      setFormError(validationError)
      return
    }

    const nowIso = new Date().toISOString()
    const cleanTitle = sanitizeSingleLineInput(formValues.title, 120)
    const cleanDesc = sanitizeTextInput(formValues.description, 1000)
    const cleanModule = sanitizeSingleLineInput(formValues.moduleArea, 80)
    const cleanOwner = sanitizeSingleLineInput(formValues.ownerRole, 80)
    const cleanOwnerNote = sanitizeSingleLineInput(formValues.ownerNote, 200)

    if (editingId) {
      setFindings((current) =>
        sortFindings(
          current.map((entry) =>
            entry.id === editingId
              ? {
                ...entry,
                title: cleanTitle,
                description: cleanDesc,
                category: formValues.category,
                moduleArea: cleanModule,
                priority: formValues.priority,
                status: formValues.status,
                ownerRole: cleanOwner,
                ownerNote: cleanOwnerNote,
                reportedDate: formValues.reportedDate,
                updatedAt: nowIso,
              }
              : entry,
          ),
        ),
      )
      setNotice({
        tone: 'success',
        message: `Temuan ${editingId} berhasil diperbarui dan daftar telah diurutkan ulang.`,
      })
    } else {
      const newId = nextFindingId(findings)
      const created: DailyFinding = {
        id: newId,
        title: cleanTitle,
        description: cleanDesc,
        category: formValues.category,
        moduleArea: cleanModule,
        priority: formValues.priority,
        status: formValues.status,
        ownerRole: cleanOwner,
        ownerNote: cleanOwnerNote,
        reportedDate: formValues.reportedDate,
        reportedBy: `${user.namaLengkap} (${user.role})`,
        createdAt: nowIso,
        updatedAt: nowIso,
      }
      setFindings((current) => sortFindings([created, ...current]))
      setNotice({
        tone: 'success',
        message: `Temuan baru ${newId} ditambahkan pada prioritas ${PRIORITY_META[created.priority].code} (${PRIORITY_META[created.priority].label}).`,
      })
    }

    setModalOpen(false)
    setEditingId(null)
  }

  function updateFindingInline(
    id: string,
    patch: Partial<Pick<DailyFinding, 'priority' | 'status' | 'ownerRole'>>,
  ) {
    const nowIso = new Date().toISOString()
    setFindings((current) =>
      sortFindings(
        current.map((entry) =>
          entry.id === id ? { ...entry, ...patch, updatedAt: nowIso } : entry,
        ),
      ),
    )
    setNotice({
      tone: 'success',
      message: `Perubahan pada ${id} disimpan. Urutan prioritas diperbarui otomatis.`,
    })
  }

  function handleConfirmDelete() {
    if (!deleteTarget) return
    const removedId = deleteTarget.id
    setFindings((current) => current.filter((entry) => entry.id !== removedId))
    setDeleteTarget(null)
    setNotice({ tone: 'success', message: `Temuan ${removedId} dihapus dari daftar lokal.` })
  }

  function handleResetToAuditSeed() {
    if (!window.confirm('Pulihkan daftar temuan ke hasil audit awal repositori?')) return
    const seeded = sortFindings(createInitialSeedFindings(today))
    setFindings(seeded)
    setFilters({ status: 'ALL', priority: 'ALL', ownerRole: 'ALL', date: '', query: '' })
    setNotice({ tone: 'success', message: 'Daftar temuan dipulihkan ke data audit awal.' })
  }

  function handleExportCsv() {
    const csv = formatFindingsAsCsv(filteredFindings)
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = `temuan-harian-baum-${today}.csv`
    document.body.appendChild(link)
    link.click()
    link.remove()
    URL.revokeObjectURL(url)
    setNotice({
      tone: 'success',
      message: `${filteredFindings.length} temuan berhasil diekspor ke CSV (sudah terurut prioritas).`,
    })
  }

  return (
    <section className="st-page">
      <div className="st-heading st-approval-heading">
        <div>
          <p className="st-kicker">TRIAGE &amp; TEMUAN HARIAN</p>
          <h1>Daftar temuan harian terurut</h1>
          <p>
            Kumpulkan temuan QA/operasional harian, tetapkan prioritas (P0–P3) dan penanggung
            jawab (PIC). Daftar otomatis diurutkan dari prioritas tertinggi dan status aktif.
          </p>
        </div>
        <div className="st-row-actions">
          <button
            type="button"
            className="st-button st-button-secondary"
            disabled={filteredFindings.length === 0}
            onClick={handleExportCsv}
          >
            Ekspor CSV
          </button>
          <button
            type="button"
            className="st-button st-button-secondary"
            onClick={handleResetToAuditSeed}
          >
            Muat ulang audit awal
          </button>
          <button type="button" className="st-button" onClick={openCreateModal}>
            + Tambah temuan
          </button>
        </div>
      </div>

      <div className="st-notif-info-banner" role="note">
        <div>
          <strong>Penyimpanan lokal browser (frontend-only)</strong>
          <p>
            Daftar temuan awal diisi dari kesenjangan integrasi nyata yang ditemukan pada
            repositori proyek ini (TMN-001 s.d. TMN-007). Perubahan disimpan di{' '}
            <code>localStorage</code> browser Anda dan belum tersinkron ke database backend.
          </p>
        </div>
      </div>

      {notice && (
        <div
          className={`st-notice-banner ${notice.tone === 'error' ? 'is-error' : 'is-success'}`}
          role={notice.tone === 'error' ? 'alert' : 'status'}
        >
          <span>{notice.message}</span>
          <button
            type="button"
            className="st-notice-dismiss"
            aria-label="Tutup notifikasi"
            onClick={() => setNotice(null)}
          >
            ×
          </button>
        </div>
      )}

      <div className="st-approval-stats" aria-label="Ringkasan temuan harian">
        <button
          type="button"
          className={`st-stat-card${filters.status === 'ALL' && filters.priority === 'ALL' ? ' is-active' : ''}`}
          aria-pressed={filters.status === 'ALL' && filters.priority === 'ALL'}
          onClick={() => setFilters((c) => ({ ...c, status: 'ALL', priority: 'ALL' }))}
        >
          <span className="st-stat-label">Total temuan</span>
          <strong className="st-stat-value">{stats.total}</strong>
          <span className="st-stat-hint">{stats.open} masih aktif</span>
        </button>
        <button
          type="button"
          className={`st-stat-card${filters.priority === 'KRITIS' ? ' is-active' : ''}`}
          aria-pressed={filters.priority === 'KRITIS'}
          onClick={() =>
            setFilters((c) => ({ ...c, priority: 'KRITIS', status: 'ALL' }))
          }
        >
          <span className="st-stat-label">P0 · Kritis</span>
          <strong className="st-stat-value">{stats.critical}</strong>
          <span className="st-stat-hint">Belum selesai / blocker</span>
        </button>
        <button
          type="button"
          className={`st-stat-card${filters.priority === 'TINGGI' ? ' is-active' : ''}`}
          aria-pressed={filters.priority === 'TINGGI'}
          onClick={() =>
            setFilters((c) => ({ ...c, priority: 'TINGGI', status: 'ALL' }))
          }
        >
          <span className="st-stat-label">P1 · Tinggi</span>
          <strong className="st-stat-value">{stats.high}</strong>
          <span className="st-stat-hint">Perlu tindak lanjut segera</span>
        </button>
        <button
          type="button"
          className={`st-stat-card${filters.status === 'SELESAI' ? ' is-active' : ''}`}
          aria-pressed={filters.status === 'SELESAI'}
          onClick={() =>
            setFilters((c) => ({ ...c, status: 'SELESAI', priority: 'ALL' }))
          }
        >
          <span className="st-stat-label">Selesai</span>
          <strong className="st-stat-value">{stats.done}</strong>
          <span className="st-stat-hint">Sudah ditangani</span>
        </button>
      </div>

      <div className="st-tabs" role="tablist" aria-label="Filter status temuan harian">
        {(
          [
            { key: 'ALL', label: 'Semua' },
            { key: 'OPEN', label: 'Aktif (Baru & Diproses)' },
            { key: 'BARU', label: 'Baru' },
            { key: 'DIPROSES', label: 'Diproses' },
            { key: 'DITUNDA', label: 'Ditunda' },
            { key: 'SELESAI', label: 'Selesai' },
          ] as const
        ).map((tab) => {
          const isActive = filters.status === tab.key
          return (
            <button
              key={tab.key}
              type="button"
              role="tab"
              aria-selected={isActive}
              className={isActive ? 'is-active' : ''}
              onClick={() => setFilters((c) => ({ ...c, status: tab.key }))}
            >
              {tab.label}
            </button>
          )
        })}
      </div>

      <div className="st-toolbar st-findings-toolbar">
        <label className="st-search">
          Cari temuan
          <input
            type="search"
            value={filters.query}
            onChange={(event) => setFilters((c) => ({ ...c, query: event.target.value }))}
            placeholder="ID, judul, modul, deskripsi, atau PIC…"
          />
        </label>
        <label className="st-search st-findings-select">
          Prioritas
          <select
            value={filters.priority}
            onChange={(event) =>
              setFilters((c) => ({
                ...c,
                priority: event.target.value as 'ALL' | FindingPriority,
              }))
            }
          >
            <option value="ALL">Semua prioritas</option>
            {PRIORITY_ORDER.map((prio) => (
              <option key={prio} value={prio}>
                {PRIORITY_META[prio].code} · {PRIORITY_META[prio].label}
              </option>
            ))}
          </select>
        </label>
        <label className="st-search st-findings-select">
          Penanggung jawab
          <select
            value={filters.ownerRole}
            onChange={(event) =>
              setFilters((c) => ({ ...c, ownerRole: event.target.value }))
            }
          >
            <option value="ALL">Semua PIC</option>
            {OWNER_ROLE_OPTIONS.map((roleName) => (
              <option key={roleName} value={roleName}>
                {roleName}
              </option>
            ))}
          </select>
        </label>
        <label className="st-search st-findings-date">
          Tanggal
          <input
            type="date"
            value={filters.date}
            onChange={(event) => setFilters((c) => ({ ...c, date: event.target.value }))}
          />
        </label>
        {isFiltered && (
          <button
            type="button"
            className="st-button st-button-secondary"
            onClick={() =>
              setFilters({ status: 'ALL', priority: 'ALL', ownerRole: 'ALL', date: '', query: '' })
            }
          >
            Reset filter
          </button>
        )}
      </div>

      {filteredFindings.length === 0 ? (
        <div className="st-empty">
          {findings.length === 0
            ? 'Belum ada temuan harian. Klik "+ Tambah temuan" untuk mencatat temuan baru.'
            : 'Tidak ada temuan yang cocok dengan filter atau pencarian.'}
        </div>
      ) : (
        <div className="st-table-wrap">
          <table className="st-table st-findings-table">
            <caption className="st-sr-only">
              Daftar temuan harian terurut berdasarkan prioritas dan status
            </caption>
            <thead>
              <tr>
                <th scope="col">#</th>
                <th scope="col">Prioritas</th>
                <th scope="col">Temuan &amp; Modul</th>
                <th scope="col">Penanggung Jawab</th>
                <th scope="col">Status</th>
                <th scope="col">Tanggal</th>
                <th scope="col">Aksi</th>
              </tr>
            </thead>
            <tbody>
              {filteredFindings.map((item, index) => {
                const prioMeta = PRIORITY_META[item.priority]
                const statusMeta = FINDING_STATUS_META[item.status]
                return (
                  <tr
                    key={item.id}
                    className={`st-finding-row${item.status === 'SELESAI' ? ' is-done' : ''}`}
                  >
                    <td className="st-finding-rank">
                      <strong>{index + 1}</strong>
                      <small className="st-muted st-pdf-field-key">{item.id}</small>
                    </td>

                    <td>
                      <div className="st-finding-control-stack">
                        <span className={`st-loan-badge is-${prioMeta.tone}`}>
                          <span aria-hidden="true">{prioMeta.icon}</span>
                          <span>
                            {prioMeta.code} · {prioMeta.label}
                          </span>
                        </span>
                        <select
                          aria-label={`Ubah prioritas temuan ${item.id}`}
                          className="st-finding-inline-select"
                          value={item.priority}
                          onChange={(event) =>
                            updateFindingInline(item.id, {
                              priority: event.target.value as FindingPriority,
                            })
                          }
                        >
                          {PRIORITY_ORDER.map((prio) => (
                            <option key={prio} value={prio}>
                              {PRIORITY_META[prio].code} · {PRIORITY_META[prio].label}
                            </option>
                          ))}
                        </select>
                      </div>
                    </td>

                    <td>
                      <div className="st-finding-body">
                        <strong className="st-finding-title">{item.title}</strong>
                        <p className="st-finding-desc">{item.description}</p>
                        <div className="st-finding-tags">
                          <span className="st-tu-faculty-pill">
                            {FINDING_CATEGORY_LABELS[item.category]}
                          </span>
                          {item.moduleArea && (
                            <span className="st-notif-actor">{item.moduleArea}</span>
                          )}
                        </div>
                      </div>
                    </td>

                    <td>
                      <div className="st-finding-control-stack">
                        <select
                          aria-label={`Ubah penanggung jawab temuan ${item.id}`}
                          className="st-finding-inline-select"
                          value={item.ownerRole}
                          onChange={(event) =>
                            updateFindingInline(item.id, { ownerRole: event.target.value })
                          }
                        >
                          {OWNER_ROLE_OPTIONS.map((roleName) => (
                            <option key={roleName} value={roleName}>
                              {roleName}
                            </option>
                          ))}
                        </select>
                        {item.ownerNote && (
                          <small className="st-muted st-finding-owner-note">
                            {item.ownerNote}
                          </small>
                        )}
                      </div>
                    </td>

                    <td>
                      <div className="st-finding-control-stack">
                        <span className={`st-loan-badge is-${statusMeta.tone}`}>
                          <span aria-hidden="true">{statusMeta.icon}</span>
                          <span>{statusMeta.label}</span>
                        </span>
                        <select
                          aria-label={`Ubah status temuan ${item.id}`}
                          className="st-finding-inline-select"
                          value={item.status}
                          onChange={(event) =>
                            updateFindingInline(item.id, {
                              status: event.target.value as FindingStatus,
                            })
                          }
                        >
                          {FINDING_STATUS_ORDER.map((statusKey) => (
                            <option key={statusKey} value={statusKey}>
                              {FINDING_STATUS_META[statusKey].label}
                            </option>
                          ))}
                        </select>
                      </div>
                    </td>

                    <td className="st-finding-date-cell">
                      <span>{formatDateId(item.reportedDate)}</span>
                      <small className="st-muted">
                        Pelapor: {item.reportedBy}
                      </small>
                      <time className="st-muted st-finding-time" dateTime={item.updatedAt}>
                        Diperbarui {formatDateTimeId(item.updatedAt)}
                      </time>
                    </td>

                    <td>
                      <div className="st-notif-table-actions">
                        <button
                          type="button"
                          className="st-button st-button-secondary st-spike-btn"
                          onClick={() => openEditModal(item)}
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          className="st-button st-button-danger st-spike-btn"
                          onClick={() => setDeleteTarget(item)}
                        >
                          Hapus
                        </button>
                      </div>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* Modal Tambah / Edit Temuan */}
      {modalOpen && (
        <div
          className="st-modal-backdrop"
          role="presentation"
          onClick={(event) => {
            if (event.target === event.currentTarget) setModalOpen(false)
          }}
        >
          <section
            className="st-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="finding-modal-title"
          >
            <button
              type="button"
              className="st-modal-close"
              aria-label="Tutup"
              onClick={() => setModalOpen(false)}
            >
              ×
            </button>
            <h2 id="finding-modal-title">
              {editingId ? `Edit temuan ${editingId}` : 'Tambah temuan harian'}
            </h2>
            <form className="st-form" onSubmit={handleSaveForm}>
              <label htmlFor="finding-title">
                Judul temuan
                <input
                  id="finding-title"
                  type="text"
                  required
                  maxLength={120}
                  value={formValues.title}
                  onChange={(event) =>
                    setFormValues({ ...formValues, title: event.target.value })
                  }
                  placeholder="Ringkasan singkat masalah atau temuan"
                />
              </label>

              <label htmlFor="finding-desc">
                Deskripsi &amp; dampak
                <textarea
                  id="finding-desc"
                  required
                  rows={3}
                  maxLength={1000}
                  value={formValues.description}
                  onChange={(event) =>
                    setFormValues({ ...formValues, description: event.target.value })
                  }
                  placeholder="Jelaskan gejala, konteks, atau langkah reproduksi…"
                />
              </label>

              <div className="st-form-grid st-grid-2">
                <label htmlFor="finding-category">
                  Kategori
                  <select
                    id="finding-category"
                    value={formValues.category}
                    onChange={(event) =>
                      setFormValues({
                        ...formValues,
                        category: event.target.value as FindingCategory,
                      })
                    }
                  >
                    {CATEGORY_OPTIONS.map((cat) => (
                      <option key={cat} value={cat}>
                        {FINDING_CATEGORY_LABELS[cat]}
                      </option>
                    ))}
                  </select>
                </label>

                <label htmlFor="finding-module">
                  Modul / halaman
                  <input
                    id="finding-module"
                    type="text"
                    maxLength={80}
                    value={formValues.moduleArea}
                    onChange={(event) =>
                      setFormValues({ ...formValues, moduleArea: event.target.value })
                    }
                    placeholder="Contoh: Pengembalian / Auth"
                  />
                </label>
              </div>

              <div className="st-form-grid st-grid-2">
                <label htmlFor="finding-priority">
                  Prioritas
                  <select
                    id="finding-priority"
                    value={formValues.priority}
                    onChange={(event) =>
                      setFormValues({
                        ...formValues,
                        priority: event.target.value as FindingPriority,
                      })
                    }
                  >
                    {PRIORITY_ORDER.map((prio) => (
                      <option key={prio} value={prio}>
                        {PRIORITY_META[prio].code} · {PRIORITY_META[prio].label}
                      </option>
                    ))}
                  </select>
                </label>

                <label htmlFor="finding-status">
                  Status
                  <select
                    id="finding-status"
                    value={formValues.status}
                    onChange={(event) =>
                      setFormValues({
                        ...formValues,
                        status: event.target.value as FindingStatus,
                      })
                    }
                  >
                    {FINDING_STATUS_ORDER.map((statusKey) => (
                      <option key={statusKey} value={statusKey}>
                        {FINDING_STATUS_META[statusKey].label}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              <div className="st-form-grid st-grid-2">
                <label htmlFor="finding-owner">
                  Penanggung jawab (PIC)
                  <select
                    id="finding-owner"
                    required
                    value={formValues.ownerRole}
                    onChange={(event) =>
                      setFormValues({ ...formValues, ownerRole: event.target.value })
                    }
                  >
                    {OWNER_ROLE_OPTIONS.map((roleName) => (
                      <option key={roleName} value={roleName}>
                        {roleName}
                      </option>
                    ))}
                  </select>
                </label>

                <label htmlFor="finding-date">
                  Tanggal temuan
                  <input
                    id="finding-date"
                    type="date"
                    required
                    value={formValues.reportedDate}
                    onChange={(event) =>
                      setFormValues({ ...formValues, reportedDate: event.target.value })
                    }
                  />
                </label>
              </div>

              <label htmlFor="finding-owner-note">
                Catatan tindak lanjut PIC (opsional)
                <input
                  id="finding-owner-note"
                  type="text"
                  maxLength={200}
                  value={formValues.ownerNote}
                  onChange={(event) =>
                    setFormValues({ ...formValues, ownerNote: event.target.value })
                  }
                  placeholder="Contoh: Target selesai sebelum UAT staging"
                />
              </label>

              {formError && (
                <p className="st-form-error" role="alert">
                  {formError}
                </p>
              )}

              <div className="st-row-actions">
                <button
                  type="button"
                  className="st-button st-button-secondary"
                  onClick={() => setModalOpen(false)}
                >
                  Batal
                </button>
                <button type="submit" className="st-button">
                  {editingId ? 'Simpan perubahan' : 'Tambahkan temuan'}
                </button>
              </div>
            </form>
          </section>
        </div>
      )}

      {/* Modal Konfirmasi Hapus */}
      {deleteTarget && (
        <div
          className="st-modal-backdrop"
          role="presentation"
          onClick={(event) => {
            if (event.target === event.currentTarget) setDeleteTarget(null)
          }}
        >
          <section
            className="st-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="delete-finding-title"
          >
            <button
              type="button"
              className="st-modal-close"
              aria-label="Tutup"
              onClick={() => setDeleteTarget(null)}
            >
              ×
            </button>
            <h2 id="delete-finding-title">Hapus temuan {deleteTarget.id}?</h2>
            <p className="st-muted">
              Temuan <strong>{deleteTarget.title}</strong> akan dihapus dari daftar lokal di
              browser ini.
            </p>
            <div className="st-row-actions">
              <button
                type="button"
                className="st-button st-button-secondary"
                onClick={() => setDeleteTarget(null)}
              >
                Batal
              </button>
              <button
                type="button"
                className="st-button st-button-danger"
                onClick={handleConfirmDelete}
              >
                Ya, hapus temuan
              </button>
            </div>
          </section>
        </div>
      )}
    </section>
  )
}
