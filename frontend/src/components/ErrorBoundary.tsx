import { Component, type ReactNode } from 'react'

type ErrorBoundaryProps = {
  children: ReactNode
}

type ErrorBoundaryState = {
  hasError: boolean
}

export default class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = { hasError: false }

  static getDerivedStateFromError(): ErrorBoundaryState {
    return { hasError: true }
  }

  private handleReload = () => {
    window.location.reload()
  }

  render() {
    if (this.state.hasError) {
      return (
        <main className="st-error-boundary" role="alert">
          <section className="st-error-boundary-card">
            <p className="st-kicker">GANGGUAN TAMPILAN</p>
            <h1>Terjadi kendala saat menampilkan halaman</h1>
            <p>
              Aplikasi mengalami kesalahan tak terduga. Muat ulang halaman untuk melanjutkan. Data
              yang sudah tersimpan di server tetap aman.
            </p>
            <button type="button" className="st-button" onClick={this.handleReload}>
              Muat ulang halaman
            </button>
          </section>
        </main>
      )
    }

    return this.props.children
  }
}
