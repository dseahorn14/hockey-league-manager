import { Component } from 'react'
import { StateCard } from './auth'

export class PageErrorBoundary extends Component {
  state = { failed: false }

  static getDerivedStateFromError() {
    return { failed: true }
  }

  render() {
    if (!this.state.failed) return this.props.children
    return <StateCard title="This page could not be displayed" error>
      <p>Try opening the page again. You can also choose another page from the navigation.</p>
      <button type="button" className="secondary" onClick={() => this.setState({ failed: false })}>Try again</button>
    </StateCard>
  }
}
