import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { ApiError, apiRequest } from '../services/api'
import { formatDateTimeId } from '../utils/loanApproval'
import { sanitizeSingleLineInput } from '../utils/security'
import {
  TU_ACCOUNTS_ENDPOINTS,
  filterTuAccounts,
  getFacultyTuCounts,
  loadTuPreviewAccounts,
  saveTuPreviewAccounts,
  summarizeTuCoverage,
  validateCreateTuAccountForm,
  validateUpdateTuAccountForm,
  type CreateTuAccountFormValues,
  type TuAccount,
  type TuAccountFaculty,
  type TuFilterStatus,
} from '../utils/tuAccounts'

type DataMode = 'api' | 'preview'

type PanelState = {
  accounts: TuAccount[]
  faculties: TuAccountFaculty[]
  mode: DataMode
  loading: boolean
  error: string
  facultyError: string
}

type NoticeState = {
  tone: 'success' | 'error'
  message: string
}

const EMPTY_CREATE_FORM: CreateTuAccountFormValues = {
  namaLengkap: '',
  email: '',
  password: '',
  confirmPassword: '',
  fakultasId: '',
}

function getErrorText(error: unknown): string {
  return error instanceof Error ? error.message : 'Terjadi kesalahan. Silakan coba lagi.'
}

function makePreviewId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `preview-${crypto.randomUUID().slice(0, 8)}`
  }
  return `preview-${Date.now().toString(36)}`
}

export default function TuAccountsPanel() {
  const [refreshKey, setRefreshKey] = useState(0)
  const [state, setState] = useState<PanelState>({
    accounts: [],
    faculties: [],
    mode: 'api',
    loading: true,
    error: '',
    facultyError: '',
  })

  const [statusFilter, setStatusFilter] = useState<TuFilterStatus>('ALL')
  const [facultyFilter, setFacultyFilter] = useState<string>('ALL')
  const [searchQuery, setSearchQuery] = useState('')
  const [notice, setNotice] = useState<NoticeState | null>(null)

  const [createOpen, setCreateOpen] = useState(false)
  const [createForm, setCreateForm] = useState<CreateTuAccountFormValues>(EMPTY_CREATE_FORM)
  const [showPassword, setShowPassword] = useState(false)
  const [createError, setCreateError] = useState('')
  const [creating, setCreating] = useState(false)

  const [editTarget, setEditTarget] = useState<TuAccount | null>(null)
  const [editName, setEditName] = useState('')
  const [editFacultyId, setEditFacultyId] = useState('')
  const [editError, setEditError] = useState('')
  const [savingEdit, setSavingEdit] = useState(false)

  const [toggleTarget, setToggleTarget] = useState<TuAccount | null>(null)
  const [toggling, setToggling] = useState(false)

  useEffect(() => {
    const controller = new AbortController()
    void Promise.resolve()
      .then(() => {
        if (controller.signal.aborted) return undefined
        setState((current) => ({ ...current, loading: true, error: '', facultyError: '' }))
        return Promise.allSettled([
          apiRequest<TuAccountFaculty[]>('/faculties', { signal: controller.signal }),
          apiRequest<TuAccount[]>(TU_ACCOUNTS_ENDPOINTS.list, { signal: controller.signal }),
        ])
      })
      .then((results) => {
        if (!results || controller.signal.aborted) return
        const [facultiesRes, accountsRes] = results
        const faculties = facultiesRes.status === 'fulfilled' ? facultiesRes.value : []
        const facultyError =
          facultiesRes.status === 'rejected' ? getErrorText(facultiesRes.reason) : ''

        if (accountsRes.status === 'fulfilled') {
          const list = Array.isArray(accountsRes.value)
            ? accountsRes.value.filter((entry) => entry.role === 'TU')
            : []
          setState({
            accounts: list,
            faculties,
            mode: 'api',
            loading: false,
            error: '',
            facultyError,
          })
          return
        }

        const reason = accountsRes.reason
        if (reason instanceof ApiError && (reason.status === 404 || reason.status === 405)) {
          setState({
            accounts: loadTuPreviewAccounts(),
            faculties,
            mode: 'preview',
            loading: false,
            error: '',
            facultyError,
          })
          return
        }

        setState({
          accounts: [],
          faculties,
          mode: 'api',
          loading: false,
          error: getErrorText(reason),
          facultyError,
        })
      })
    return () => controller.abort()
  }, [refreshKey])

  useEffect(() => {
    if (!createOpen && !editTarget && !toggleTarget) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      if (!creating && createOpen) setCreateOpen(false)
      if (!savingEdit && editTarget) setEditTarget(null)
      if (!toggling && toggleTarget) setToggleTarget(null)
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [createOpen, creating, editTarget, savingEdit, toggleTarget, toggling])

  const facultyMap = useMemo(
    () => new Map(state.faculties.map((faculty) => [faculty.id, faculty.nama])),
    [state.faculties],
  )
  const coverage = useMemo(
    () => summarizeTuCoverage(state.faculties, state.accounts),
    [state.faculties, state.accounts],
  )
  const facultyCoverageRows = useMemo(
    () => getFacultyTuCounts(state.faculties, state.accounts),
    [state.faculties, state.accounts],
  )
  const filteredAccounts = useMemo(
    () => filterTuAccounts(state.accounts, facultyMap, statusFilter, facultyFilter, searchQuery),
    [state.accounts, facultyMap, statusFilter, facultyFilter, searchQuery],
  )
  const isFiltered = statusFilter !== 'ALL' || facultyFilter !== 'ALL' || searchQuery.trim().length > 0

  function openCreateModal(presetFacultyId = '') {
    setCreateForm({ ...EMPTY_CREATE_FORM, fakultasId: presetFacultyId })
    setShowPassword(false)
    setCreateError('')
    setCreateOpen(true)
  }

  function openEditModal(account: TuAccount) {
    setEditTarget(account)
    setEditName(account.namaLengkap)
    setEditFacultyId(account.fakultasId ?? '')
    setEditError('')
  }

  async function handleCreateSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setCreateError('')

    const existingEmails = state.accounts.map((acc) => acc.email)
    const validationError = validateCreateTuAccountForm(createForm, existingEmails)
    if (validationError) {
      setCreateError(validationError)
      return
    }

    const sanitizedName = sanitizeSingleLineInput(createForm.namaLengkap, 120)
    const sanitizedEmail = sanitizeSingleLineInput(createForm.email, 254).toLowerCase()
    const sanitizedFacultyId = sanitizeSingleLineInput(createForm.fakultasId, 120)
    const facultyLabel = facultyMap.get(sanitizedFacultyId) ?? 'Fakultas terpilih'

    setCreating(true)
    try {
      if (state.mode === 'preview') {
        const previewAccount: TuAccount = {
          id: makePreviewId(),
          namaLengkap: sanitizedName,
          email: sanitizedEmail,
          role: 'TU',
          fakultasId: sanitizedFacultyId,
          isActive: true,
          createdAt: new Date().toISOString(),
        }
        const nextAccounts = [previewAccount, ...state.accounts]
        saveTuPreviewAccounts(nextAccounts)
        setState((current) => ({ ...current, accounts: nextAccounts }))
        setCreateOpen(false)
        setNotice({
          tone: 'success',
          message: `Draf lokal akun TU "${sanitizedName}" untuk ${facultyLabel} disimpan (belum tersimpan di backend karena endpoint /users belum aktif).`,
        })
        return
      }

      await apiRequest<TuAccount>(TU_ACCOUNTS_ENDPOINTS.create, {
        method: 'POST',
        body: JSON.stringify({
          namaLengkap: sanitizedName,
          email: sanitizedEmail,
          password: createForm.password,
          role: 'TU',
          fakultasId: sanitizedFacultyId,
        }),
      })
      setCreateOpen(false)
      setNotice({
        tone: 'success',
        message: `Akun TU "${sanitizedName}" berhasil dibuat dan ditetapkan untuk ${facultyLabel}.`,
      })
      setRefreshKey((key) => key + 1)
    } catch (error) {
      if (error instanceof ApiError && (error.status === 404 || error.status === 405)) {
        setCreateError(
          'Endpoint POST /users belum tersedia di backend. Muat ulang halaman untuk beralih ke mode pratinjau lokal.',
        )
      } else {
        setCreateError(getErrorText(error))
      }
    } finally {
      setCreating(false)
    }
  }

  async function handleEditSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!editTarget) return
    setEditError('')

    const validationError = validateUpdateTuAccountForm({
      namaLengkap: editName,
      fakultasId: editFacultyId,
    })
    if (validationError) {
      setEditError(validationError)
      return
    }

    const sanitizedName = sanitizeSingleLineInput(editName, 120)
    const sanitizedFacultyId = sanitizeSingleLineInput(editFacultyId, 120)
    const facultyLabel = facultyMap.get(sanitizedFacultyId) ?? 'Fakultas terpilih'

    setSavingEdit(true)
    try {
      if (state.mode === 'preview') {
        const nextAccounts = state.accounts.map((account) =>
          account.id === editTarget.id
            ? { ...account, namaLengkap: sanitizedName, fakultasId: sanitizedFacultyId }
            : account,
        )
        saveTuPreviewAccounts(nextAccounts)
        setState((current) => ({ ...current, accounts: nextAccounts }))
        setEditTarget(null)
        setNotice({
          tone: 'success',
          message: `Draf lokal akun TU "${sanitizedName}" diperbarui ke ${facultyLabel}.`,
        })
        return
      }

      await apiRequest<TuAccount>(TU_ACCOUNTS_ENDPOINTS.update(editTarget.id), {
        method: 'PATCH',
        body: JSON.stringify({
          namaLengkap: sanitizedName,
          fakultasId: sanitizedFacultyId,
        }),
      })
      setEditTarget(null)
      setNotice({
        tone: 'success',
        message: `Penugasan akun TU "${sanitizedName}" berhasil diperbarui ke ${facultyLabel}.`,
      })
      setRefreshKey((key) => key + 1)
    } catch (error) {
      setEditError(getErrorText(error))
    } finally {
      setSavingEdit(false)
    }
  }

  async function handleConfirmToggleActive() {
    if (!toggleTarget) return
    const nextActive = !toggleTarget.isActive
    setToggling(true)
    try {
      if (state.mode === 'preview') {
        const nextAccounts = state.accounts.map((account) =>
          account.id === toggleTarget.id ? { ...account, isActive: nextActive } : account,
        )
        saveTuPreviewAccounts(nextAccounts)
        setState((current) => ({ ...current, accounts: nextAccounts }))
        setNotice({
          tone: 'success',
          message: `Draf lokal akun TU "${toggleTarget.namaLengkap}" kini ${nextActive ? 'aktif' : 'nonaktif'}.`,
        })
        setToggleTarget(null)
        return
      }

      const endpoint = nextActive
        ? TU_ACCOUNTS_ENDPOINTS.activate(toggleTarget.id)
        : TU_ACCOUNTS_ENDPOINTS.deactivate(toggleTarget.id)
      await apiRequest<TuAccount>(endpoint, { method: 'PATCH' })
      setNotice({
        tone: 'success',
        message: `Akun TU "${toggleTarget.namaLengkap}" berhasil ${nextActive ? 'diaktifkan' : 'dinonaktifkan'}.`,
      })
      setToggleTarget(null)
      setRefreshKey((key) => key + 1)
    } catch (error) {
      setNotice({ tone: 'error', message: getErrorText(error) })
      setToggleTarget(null)
    } finally {
      setToggling(false)
    }
  }

  return (
    <section className="st-page">
      <div className="st-heading st-approval-heading">
        <div>
          <p className="st-kicker">MANAJEMEN AKUN TU · KHUSUS BAUM</p>
          <h1>Kelola akun TU per fakultas</h1>
          <p>
            Buat akun staf Tata Usaha (TU) dan tetapkan cakupan fakultas agar verifikasi tahap
            pertama sesuai wewenang (BR-03).
          </p>
        </div>
        <div className="st-row-actions">
          <button
            type="button"
            className="st-button st-button-secondary"
            disabled={state.loading}
            onClick={() => setRefreshKey((key) => key + 1)}
          >
            {state.loading ? 'Memuat…' : 'Muat ulang'}
          </button>
          <button
            type="button"
            className="st-button"
            disabled={state.faculties.length === 0}
            onClick={() => openCreateModal('')}
          >
            + Buat akun TU
          </button>
        </div>
      </div>

      {state.mode === 'preview' && (
        <div className="st-tu-preview-banner" role="note">
          <strong>Mode pratinjau lokal — API manajemen akun TU belum aktif di backend</strong>
          <p>
            Endpoint kontrak <code>GET/POST /users</code> dan{' '}
            <code>PATCH /users/&#123;id&#125;</code> belum tersedia di backend (saat ini hanya{' '}
            <code>GET /users/me</code>). Data fakultas diambil langsung dari{' '}
            <code>GET /faculties</code>, sedangkan perubahan akun TU di halaman ini disimpan
            sebagai draf pratinjau lokal browser dan <strong>tidak menyimpan kata sandi</strong>{' '}
            serta belum membuat akun login di server.
          </p>
        </div>
      )}

      {state.facultyError && (
        <div className="st-alert" role="alert">
          <span>Daftar fakultas gagal dimuat: {state.facultyError}</span>
          <button
            type="button"
            className="st-button st-button-secondary"
            onClick={() => setRefreshKey((key) => key + 1)}
          >
            Coba lagi
          </button>
        </div>
      )}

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

      <div className="st-approval-stats" aria-label="Ringkasan akun TU dan cakupan fakultas">
        <button
          type="button"
          className={`st-stat-card${statusFilter === 'ALL' ? ' is-active' : ''}`}
          aria-pressed={statusFilter === 'ALL'}
          onClick={() => setStatusFilter('ALL')}
        >
          <span className="st-stat-label">Total akun TU</span>
          <strong className="st-stat-value">{state.loading ? '—' : coverage.totalAccounts}</strong>
          <span className="st-stat-hint">
            {state.mode === 'preview' ? 'Draf pratinjau lokal' : 'Terdaftar di sistem'}
          </span>
        </button>
        <button
          type="button"
          className={`st-stat-card${statusFilter === 'ACTIVE' ? ' is-active' : ''}`}
          aria-pressed={statusFilter === 'ACTIVE'}
          onClick={() => setStatusFilter('ACTIVE')}
        >
          <span className="st-stat-label">Akun TU aktif</span>
          <strong className="st-stat-value">{state.loading ? '—' : coverage.activeAccounts}</strong>
          <span className="st-stat-hint">{coverage.inactiveAccounts} akun nonaktif</span>
        </button>
        <div className="st-stat-card">
          <span className="st-stat-label">Fakultas tercakup TU</span>
          <strong className="st-stat-value">
            {state.loading ? '—' : `${coverage.coveredFaculties} / ${coverage.totalFaculties}`}
          </strong>
          <span className="st-stat-hint">Minimal 1 akun TU aktif per fakultas</span>
        </div>
        <div className="st-stat-card">
          <span className="st-stat-label">Belum punya TU aktif</span>
          <strong className="st-stat-value">
            {state.loading ? '—' : coverage.uncoveredFaculties}
          </strong>
          <span className="st-stat-hint">Perlu penetapan oleh BAUM</span>
        </div>
      </div>

      {/* Cakupan TU per Fakultas */}
      <section className="st-tu-coverage-panel" aria-labelledby="tu-coverage-heading">
        <div className="st-detail-card-head">
          <div>
            <h2 id="tu-coverage-heading">Cakupan penugasan TU per fakultas</h2>
            <p className="st-muted">
              Klik tombol &ldquo;Tetapkan TU&rdquo; pada fakultas yang belum memiliki verifikator
              aktif.
            </p>
          </div>
        </div>
        {state.faculties.length === 0 ? (
          <p className="st-muted">
            {state.loading ? 'Memuat daftar fakultas…' : 'Belum ada data fakultas.'}
          </p>
        ) : (
          <div className="st-tu-faculty-grid">
            {facultyCoverageRows.map(({ faculty, activeCount, inactiveCount }) => {
              const covered = activeCount > 0
              return (
                <article
                  key={faculty.id}
                  className={`st-tu-faculty-card${covered ? ' is-covered' : ' is-missing'}`}
                >
                  <div>
                    <strong>{faculty.nama}</strong>
                    <span className={`st-loan-badge is-${covered ? 'success' : 'warning'}`}>
                      <span aria-hidden="true">{covered ? '✓' : '!'}</span>
                      <span>
                        {covered
                          ? `${activeCount} TU aktif`
                          : 'Belum ada TU aktif'}
                      </span>
                    </span>
                    {inactiveCount > 0 && (
                      <small className="st-muted st-tu-inactive-note">
                        {inactiveCount} akun nonaktif
                      </small>
                    )}
                  </div>
                  <button
                    type="button"
                    className="st-button st-button-secondary st-spike-btn"
                    onClick={() => openCreateModal(faculty.id)}
                  >
                    {covered ? '+ Tambah TU' : 'Tetapkan TU'}
                  </button>
                </article>
              )
            })}
          </div>
        )}
      </section>

      <div className="st-tabs" role="tablist" aria-label="Filter status akun TU">
        {(
          [
            { key: 'ALL', label: 'Semua', count: coverage.totalAccounts },
            { key: 'ACTIVE', label: 'Aktif', count: coverage.activeAccounts },
            { key: 'INACTIVE', label: 'Nonaktif', count: coverage.inactiveAccounts },
          ] as const
        ).map((tab) => {
          const isActive = statusFilter === tab.key
          return (
            <button
              key={tab.key}
              type="button"
              role="tab"
              aria-selected={isActive}
              className={isActive ? 'is-active' : ''}
              onClick={() => setStatusFilter(tab.key)}
            >
              <span>{tab.label}</span>
              <span className="st-tab-count">{tab.count}</span>
            </button>
          )
        })}
      </div>

      <div className="st-toolbar">
        <label className="st-search">
          Cari akun TU
          <input
            type="search"
            value={searchQuery}
            onChange={(event) => setSearchQuery(event.target.value)}
            placeholder="Nama, email institusi, atau nama fakultas…"
          />
        </label>
        <label className="st-search st-notif-status-select">
          Filter fakultas
          <select
            value={facultyFilter}
            onChange={(event) => setFacultyFilter(event.target.value)}
          >
            <option value="ALL">Semua fakultas</option>
            <option value="UNASSIGNED">Belum ditetapkan</option>
            {state.faculties.map((faculty) => (
              <option key={faculty.id} value={faculty.id}>
                {faculty.nama}
              </option>
            ))}
          </select>
        </label>
        {isFiltered && (
          <button
            type="button"
            className="st-button st-button-secondary"
            onClick={() => {
              setStatusFilter('ALL')
              setFacultyFilter('ALL')
              setSearchQuery('')
            }}
          >
            Reset filter
          </button>
        )}
      </div>

      {state.loading ? (
        <div className="st-empty" role="status">
          Memuat daftar akun TU…
        </div>
      ) : state.error ? (
        <div className="st-alert" role="alert">
          <span>{state.error}</span>
          <button
            type="button"
            className="st-button st-button-secondary"
            onClick={() => setRefreshKey((key) => key + 1)}
          >
            Coba lagi
          </button>
        </div>
      ) : filteredAccounts.length === 0 ? (
        <div className="st-empty">
          {state.accounts.length === 0
            ? 'Belum ada akun TU yang tercatat. Klik "Buat akun TU" untuk menambahkan akun dan menetapkan fakultas.'
            : 'Tidak ada akun TU yang cocok dengan filter atau pencarian.'}
        </div>
      ) : (
        <div className="st-table-wrap">
          <table className="st-table st-tu-table">
            <caption className="st-sr-only">Daftar akun TU dan penugasan fakultas</caption>
            <thead>
              <tr>
                <th scope="col">Nama &amp; Email</th>
                <th scope="col">Fakultas Penugasan</th>
                <th scope="col">Status Akun</th>
                <th scope="col">Dibuat</th>
                <th scope="col">Aksi</th>
              </tr>
            </thead>
            <tbody>
              {filteredAccounts.map((account) => {
                const facultyName = account.fakultasId
                  ? (facultyMap.get(account.fakultasId) ?? 'Fakultas tidak ditemukan')
                  : null
                return (
                  <tr key={account.id}>
                    <td>
                      <strong className="st-tu-name">{account.namaLengkap}</strong>
                      <span className="st-muted st-tu-email">{account.email}</span>
                    </td>
                    <td>
                      {facultyName ? (
                        <span className="st-tu-faculty-pill">{facultyName}</span>
                      ) : (
                        <span className="st-loan-badge is-warning">
                          <span aria-hidden="true">!</span>
                          <span>Belum ditetapkan</span>
                        </span>
                      )}
                    </td>
                    <td>
                      <span
                        className={`st-loan-badge is-${account.isActive ? 'success' : 'neutral'}`}
                      >
                        <span aria-hidden="true">{account.isActive ? '●' : '○'}</span>
                        <span>{account.isActive ? 'Aktif' : 'Nonaktif'}</span>
                      </span>
                    </td>
                    <td>
                      <time className="st-muted" dateTime={account.createdAt}>
                        {formatDateTimeId(account.createdAt)}
                      </time>
                    </td>
                    <td>
                      <div className="st-row-actions">
                        <button
                          type="button"
                          className="st-button st-button-secondary"
                          onClick={() => openEditModal(account)}
                        >
                          Ubah fakultas
                        </button>
                        <button
                          type="button"
                          className={
                            account.isActive
                              ? 'st-button st-button-danger'
                              : 'st-button st-button-secondary'
                          }
                          onClick={() => setToggleTarget(account)}
                        >
                          {account.isActive ? 'Nonaktifkan' : 'Aktifkan'}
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

      {/* Modal Buat Akun TU */}
      {createOpen && (
        <div
          className="st-modal-backdrop"
          role="presentation"
          onClick={(event) => {
            if (event.target === event.currentTarget && !creating) setCreateOpen(false)
          }}
        >
          <section
            className="st-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="create-tu-title"
          >
            <button
              type="button"
              className="st-modal-close"
              aria-label="Tutup"
              disabled={creating}
              onClick={() => setCreateOpen(false)}
            >
              ×
            </button>
            <h2 id="create-tu-title">Buat akun TU baru</h2>
            <p className="st-muted">
              Role otomatis ditetapkan sebagai <strong>TU</strong> dan hanya dapat memverifikasi
              pengajuan dari fakultas yang dipilih.
            </p>
            <form className="st-form" onSubmit={(event) => void handleCreateSubmit(event)}>
              <label htmlFor="tu-create-name">
                Nama lengkap
                <input
                  id="tu-create-name"
                  type="text"
                  required
                  maxLength={120}
                  value={createForm.namaLengkap}
                  onChange={(event) =>
                    setCreateForm({ ...createForm, namaLengkap: event.target.value })
                  }
                  placeholder="Nama staf TU"
                />
              </label>

              <label htmlFor="tu-create-email">
                Email institusi
                <input
                  id="tu-create-email"
                  type="email"
                  required
                  maxLength={254}
                  value={createForm.email}
                  onChange={(event) =>
                    setCreateForm({ ...createForm, email: event.target.value })
                  }
                  placeholder="tu.fakultas@ukri.ac.id"
                />
              </label>

              <label htmlFor="tu-create-faculty">
                Fakultas penugasan
                <select
                  id="tu-create-faculty"
                  required
                  value={createForm.fakultasId}
                  onChange={(event) =>
                    setCreateForm({ ...createForm, fakultasId: event.target.value })
                  }
                >
                  <option value="">Pilih fakultas</option>
                  {state.faculties.map((faculty) => (
                    <option key={faculty.id} value={faculty.id}>
                      {faculty.nama}
                    </option>
                  ))}
                </select>
              </label>

              <label htmlFor="tu-create-password">
                Kata sandi awal
                <div className="st-tu-password-row">
                  <input
                    id="tu-create-password"
                    type={showPassword ? 'text' : 'password'}
                    required
                    minLength={8}
                    maxLength={128}
                    autoComplete="new-password"
                    value={createForm.password}
                    onChange={(event) =>
                      setCreateForm({ ...createForm, password: event.target.value })
                    }
                    placeholder="Minimal 8 karakter (huruf & angka)"
                  />
                  <button
                    type="button"
                    className="st-button st-button-secondary st-spike-btn"
                    onClick={() => setShowPassword((visible) => !visible)}
                  >
                    {showPassword ? 'Sembunyikan' : 'Lihat'}
                  </button>
                </div>
              </label>

              <label htmlFor="tu-create-confirm">
                Konfirmasi kata sandi
                <input
                  id="tu-create-confirm"
                  type={showPassword ? 'text' : 'password'}
                  required
                  minLength={8}
                  maxLength={128}
                  autoComplete="new-password"
                  value={createForm.confirmPassword}
                  onChange={(event) =>
                    setCreateForm({ ...createForm, confirmPassword: event.target.value })
                  }
                  placeholder="Ulangi kata sandi"
                />
              </label>

              {state.mode === 'preview' && (
                <p className="st-note">
                  Dalam mode pratinjau lokal, kata sandi hanya divalidasi dan tidak pernah disimpan
                  di browser.
                </p>
              )}

              {createError && (
                <p className="st-form-error" role="alert">
                  {createError}
                </p>
              )}

              <div className="st-row-actions">
                <button
                  type="button"
                  className="st-button st-button-secondary"
                  disabled={creating}
                  onClick={() => setCreateOpen(false)}
                >
                  Batal
                </button>
                <button type="submit" className="st-button" disabled={creating}>
                  {creating ? 'Menyimpan…' : 'Simpan akun TU'}
                </button>
              </div>
            </form>
          </section>
        </div>
      )}

      {/* Modal Ubah / Tetapkan Fakultas TU */}
      {editTarget && (
        <div
          className="st-modal-backdrop"
          role="presentation"
          onClick={(event) => {
            if (event.target === event.currentTarget && !savingEdit) setEditTarget(null)
          }}
        >
          <section
            className="st-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="edit-tu-title"
          >
            <button
              type="button"
              className="st-modal-close"
              aria-label="Tutup"
              disabled={savingEdit}
              onClick={() => setEditTarget(null)}
            >
              ×
            </button>
            <h2 id="edit-tu-title">Ubah penugasan fakultas TU</h2>
            <p className="st-muted">{editTarget.email}</p>
            <form className="st-form" onSubmit={(event) => void handleEditSubmit(event)}>
              <label htmlFor="tu-edit-name">
                Nama lengkap
                <input
                  id="tu-edit-name"
                  type="text"
                  required
                  maxLength={120}
                  value={editName}
                  onChange={(event) => setEditName(event.target.value)}
                />
              </label>

              <label htmlFor="tu-edit-faculty">
                Fakultas penugasan
                <select
                  id="tu-edit-faculty"
                  required
                  value={editFacultyId}
                  onChange={(event) => setEditFacultyId(event.target.value)}
                >
                  <option value="">Pilih fakultas</option>
                  {state.faculties.map((faculty) => (
                    <option key={faculty.id} value={faculty.id}>
                      {faculty.nama}
                    </option>
                  ))}
                </select>
              </label>

              {editError && (
                <p className="st-form-error" role="alert">
                  {editError}
                </p>
              )}

              <div className="st-row-actions">
                <button
                  type="button"
                  className="st-button st-button-secondary"
                  disabled={savingEdit}
                  onClick={() => setEditTarget(null)}
                >
                  Batal
                </button>
                <button type="submit" className="st-button" disabled={savingEdit}>
                  {savingEdit ? 'Menyimpan…' : 'Simpan perubahan'}
                </button>
              </div>
            </form>
          </section>
        </div>
      )}

      {/* Modal Konfirmasi Aktifkan / Nonaktifkan */}
      {toggleTarget && (
        <div
          className="st-modal-backdrop"
          role="presentation"
          onClick={(event) => {
            if (event.target === event.currentTarget && !toggling) setToggleTarget(null)
          }}
        >
          <section
            className="st-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="toggle-tu-title"
          >
            <button
              type="button"
              className="st-modal-close"
              aria-label="Tutup"
              disabled={toggling}
              onClick={() => setToggleTarget(null)}
            >
              ×
            </button>
            <h2 id="toggle-tu-title">
              {toggleTarget.isActive ? 'Nonaktifkan akun TU?' : 'Aktifkan kembali akun TU?'}
            </h2>
            <p className="st-muted">
              Akun <strong>{toggleTarget.namaLengkap}</strong> ({toggleTarget.email}) akan{' '}
              {toggleTarget.isActive
                ? 'dinonaktifkan sehingga tidak dapat melakukan verifikasi pengajuan.'
                : 'diaktifkan kembali untuk memverifikasi pengajuan fakultasnya.'}
            </p>
            <div className="st-row-actions">
              <button
                type="button"
                className="st-button st-button-secondary"
                disabled={toggling}
                onClick={() => setToggleTarget(null)}
              >
                Batal
              </button>
              <button
                type="button"
                className={toggleTarget.isActive ? 'st-button st-button-danger' : 'st-button'}
                disabled={toggling}
                onClick={() => void handleConfirmToggleActive()}
              >
                {toggling
                  ? 'Memproses…'
                  : toggleTarget.isActive
                    ? 'Ya, nonaktifkan'
                    : 'Ya, aktifkan'}
              </button>
            </div>
          </section>
        </div>
      )}
    </section>
  )
}
