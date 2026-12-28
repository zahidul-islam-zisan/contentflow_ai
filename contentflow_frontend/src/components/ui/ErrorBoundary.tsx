import { Component, type ErrorInfo, type ReactNode } from 'react'

interface Props {
  children: ReactNode
}

interface State {
  error: Error | null
}

export class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null }

  static getDerivedStateFromError(error: Error): State {
    return { error }
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Unhandled application render error:', error, info.componentStack)
  }

  render() {
    if (this.state.error) {
      return (
        <div role="alert" className="mx-auto my-12 max-w-xl rounded-2xl border border-danger/30 bg-surface p-6 text-ink shadow-card">
          <h2 className="font-display text-lg font-bold text-danger">
            Something went wrong rendering this view
          </h2>
          <p className="mt-2 font-mono text-xs text-muted break-words">
            {this.state.error.message}
          </p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="mt-4 rounded-lg bg-brand px-4 py-2 text-xs font-semibold text-white"
          >
            Reload application
          </button>
        </div>
      )
    }
    return this.props.children
  }
}
