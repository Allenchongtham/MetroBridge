import { AlertTriangle, RotateCcw } from 'lucide-react';
import { Component, type ErrorInfo, type ReactNode } from 'react';

interface ErrorBoundaryProps {
  /** Region name shown in the fallback ("Map", "Stations"…). */
  region: string;
  children: ReactNode;
  className?: string;
}

interface ErrorBoundaryState {
  error: Error | null;
}

/**
 * Keeps a render error in one region from blanking the whole control room (brief 12, robustness).
 * The rest of the screen keeps updating; "Retry" re-mounts the region.
 */
export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = { error: null };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error(
      `[MetroBridge] ${this.props.region} failed to render`,
      error,
      info.componentStack,
    );
  }

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div
        role="alert"
        className={
          this.props.className ??
          'flex flex-1 flex-col items-center justify-center gap-2 bg-panel p-6 text-center'
        }
      >
        <AlertTriangle className="h-5 w-5 text-amber-400" aria-hidden />
        <div className="text-sm font-semibold text-pri">{this.props.region} could not be shown</div>
        <div className="max-w-xs text-xs text-sec">
          The rest of the control room is still live. Retry to redraw this area.
        </div>
        <button
          onClick={() => this.setState({ error: null })}
          className="mt-1 flex items-center gap-1.5 rounded-md border border-line bg-elevated px-3 py-1.5 text-xs font-medium text-pri hover:border-cyan-500/50"
        >
          <RotateCcw className="h-3.5 w-3.5" aria-hidden /> Retry
        </button>
      </div>
    );
  }
}
