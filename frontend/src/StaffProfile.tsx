import { useEffect, useReducer } from 'react'
import { apiRequest } from './services/api'
import './StaffProfile.css'

type UserProfile = {
  id: string
  email: string
  namaLengkap: string
  role: string
  nim: string | null
  fakultasId: string | null
  programId: string | null
  isActive: boolean
  createdAt: string
  updatedAt: string
}

type State =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ok'; profile: UserProfile }

type Action =
  | { type: 'LOAD' }
  | { type: 'OK'; profile: UserProfile }
  | { type: 'ERR'; message: string }

function reducer(_: State, action: Action): State {
  switch (action.type) {
    case 'LOAD': return { status: 'loading' }
    case 'OK':   return { status: 'ok', profile: action.profile }
    case 'ERR':  return { status: 'error', message: action.message }
  }
}

const roleLabel: Record<string, string> = {
  BAUM_STAFF:   'Staf BAUM',
  KABAG_UMUM:   'Kepala Bagian Umum',
  KABIRO:       'Kepala Biro Umum & Kepegawaian',
  TU:           'Tata Usaha Fakultas',
  MAHASISWA:    'Mahasiswa',
}

function initials(name: string): string {
  return name
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((word) => word[0].toUpperCase())
    .join('')
}

function formatDate(iso: string): string {
  const date = new Date(iso)
  return date.toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' })
}

export default function StaffProfile() {
  const [state, dispatch] = useReducer(reducer, { status: 'loading' })

  function load(controller?: AbortController) {
    dispatch({ type: 'LOAD' })
    apiRequest<UserProfile>('/users/me', { signal: controller?.signal })
      .then((profile) => dispatch({ type: 'OK', profile }))
      .catch((error: unknown) => {
        if (controller?.signal.aborted) return
        const message = error instanceof Error ? error.message : 'Terjadi kesalahan. Silakan coba lagi.'
        dispatch({ type: 'ERR', message })
      })
  }

  useEffect(() => {
    const controller = new AbortController()
    load(controller)
    return () => controller.abort()
  }, [])

  if (state.status === 'loading') {
    return (
      <section className="st-page sp-page" aria-busy="true">
        <div className="sp-state-block" role="status">
          <div className="sp-spinner" aria-hidden="true" />
          <p>Memuat profil… Mohon tunggu.</p>
        </div>
      </section>
    )
  }

  if (state.status === 'error') {
    return (
      <section className="st-page sp-page">
        <div className="sp-state-block" role="alert">
          <p className="sp-state-error">{state.message}</p>
          <button className="st-button" type="button" onClick={() => load()}>
            Coba lagi
          </button>
        </div>
      </section>
    )
  }

  const { profile } = state
  const displayRole = roleLabel[profile.role] ?? profile.role

  return (
    <section className="st-page sp-page">
      <div className="st-heading">
        <div>
          <p className="st-kicker">PROFIL SAYA</p>
          <h1>Informasi akun</h1>
          <p>Data ini diambil langsung dari sistem BAUM.</p>
        </div>
      </div>

      <div className="sp-card">
        {/* Avatar + identitas utama */}
        <div className="sp-identity">
          <div className="sp-avatar" aria-hidden="true">
            {initials(profile.namaLengkap)}
          </div>
          <div className="sp-identity-text">
            <h2 className="sp-name">{profile.namaLengkap}</h2>
            <span className="sp-role-label">{displayRole}</span>
          </div>
        </div>

        {/* Detail akun */}
        <dl className="sp-details">
          <div className="sp-detail-row">
            <dt>Surel</dt>
            <dd>{profile.email}</dd>
          </div>

          <div className="sp-detail-row">
            <dt>Status akun</dt>
            <dd>
              <span className={profile.isActive ? 'sp-status-active' : 'sp-status-inactive'}>
                {profile.isActive ? 'Aktif' : 'Nonaktif'}
              </span>
            </dd>
          </div>

          {profile.nim !== null && (
            <div className="sp-detail-row">
              <dt>NIM</dt>
              <dd>{profile.nim}</dd>
            </div>
          )}

          <div className="sp-detail-row">
            <dt>ID pengguna</dt>
            <dd className="st-muted">{profile.id}</dd>
          </div>

          <div className="sp-detail-row">
            <dt>Terdaftar sejak</dt>
            <dd>{formatDate(profile.createdAt)}</dd>
          </div>

          <div className="sp-detail-row">
            <dt>Terakhir diperbarui</dt>
            <dd>{formatDate(profile.updatedAt)}</dd>
          </div>
        </dl>

        <p className="sp-note">
          Untuk mengubah data profil, hubungi administrator sistem BAUM.
        </p>
      </div>
    </section>
  )
}

