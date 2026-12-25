import React from 'react';
import { AlertTriangle, RefreshCw } from 'lucide-react';

interface ViewErrorBoundaryProps {
  sectionKey: string;
  children: React.ReactNode;
}

interface ViewErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ViewErrorBoundary extends React.Component<
  ViewErrorBoundaryProps,
  ViewErrorBoundaryState
> {
  constructor(props: ViewErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): ViewErrorBoundaryState {
    return {
      hasError: true,
      message: error?.message || 'Unerwarteter Darstellungsfehler in dieser Ansicht.',
    };
  }

  componentDidUpdate(prevProps: ViewErrorBoundaryProps) {
    if (prevProps.sectionKey !== this.props.sectionKey && this.state.hasError) {
      this.setState({ hasError: false, message: '' });
    }
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="p-6 rounded-xl bg-white dark:bg-[#0A0A0A] border border-rose-500/30 space-y-3">
          <div className="flex items-center gap-2.5 text-rose-600 dark:text-rose-400">
            <AlertTriangle className="w-5 h-5 shrink-0" />
            <h2 className="text-sm font-semibold">Ansicht konnte nicht gerendert werden</h2>
          </div>
          <p className="text-xs font-mono text-slate-600 dark:text-slate-400 break-all">
            {this.state.message}
          </p>
          <button
            type="button"
            onClick={() => this.setState({ hasError: false, message: '' })}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg text-white bg-[#0067C0] hover:bg-[#00549e] dark:bg-[#0078D4] dark:hover:bg-[#1890EB]"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Ansicht neu laden
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}
