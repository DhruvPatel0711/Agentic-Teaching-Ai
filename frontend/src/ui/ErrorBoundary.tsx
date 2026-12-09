import { Component, type ReactNode } from 'react'
import { ErrorNote } from './ErrorNote'

/** Catches a part of the page that throws while drawing, so only that part shows an error (with
 *  Retry) instead of the whole app going blank. Moving to another page clears it. */
export class ErrorBoundary extends Component<{ children: ReactNode; what?: string }, { error: Error | null }> {
  state: { error: Error | null } = { error: null }

  static getDerivedStateFromError(error: Error) {
    return { error }
  }

  private reset = () => this.setState({ error: null })

  componentDidMount() {
    addEventListener('hashchange', this.reset)
  }

  componentWillUnmount() {
    removeEventListener('hashchange', this.reset)
  }

  render() {
    const { error } = this.state
    if (!error) return this.props.children
    return <ErrorNote message={error.message || String(error)} plain={`${this.props.what ?? 'This part of the page'} could not be shown.`} onRetry={this.reset} />
  }
}
