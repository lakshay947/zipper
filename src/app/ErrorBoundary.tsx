import { Component } from 'react';
import type { ErrorInfo, ReactNode } from 'react';

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = { hasError: false, message: '' };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error.message || 'An unexpected rendering error occurred.'
    };
  }

  componentDidCatch(_error: Error, _info: ErrorInfo): void {
    // Kept silent in production; error boundary UI exposes recovery action.
  }

  render() {
    if (this.state.hasError) {
      return (
        <main className="page-content">
          <div className="empty-state" role="alert">
            <h1>Something went wrong</h1>
            <p>{this.state.message}</p>
            <button
              type="button"
              className="btn btn--primary"
              onClick={() => {
                this.setState({ hasError: false, message: '' });
                window.location.assign('/');
              }}
            >
              Reload ZIPPER
            </button>
          </div>
        </main>
      );
    }
    return this.props.children;
  }
}
