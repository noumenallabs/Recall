'use client';

import {Component, type ReactNode} from 'react';

/**
 * Prefetches a dynamic chunk only when the browser is online, swallowing
 * transient/offline errors so the error boundary handles on-render failures.
 */
export function preloadWhenOnline(loader: () => Promise<unknown>): void {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
  void loader().catch(() => {
    // Offline or transient prefetch failure; LazyPanelBoundary handles render-time errors.
  });
}

type LazyPanelBoundaryProps = {
  /** Human-readable panel name shown in the alert fallback when `silent` is false. */
  label?: string;
  /** When true, renders `fallback` (default `null`) instead of an alert message. */
  silent?: boolean;
  /** Optional custom fallback when a chunk fails to load. */
  fallback?: ReactNode;
  /** Optional callback to swap in a fresh dynamic loader on retry. */
  onRetry?: () => void;
  children: ReactNode;
};

/**
 * Error boundary around lazy-loaded practice panels and summary charts so an
 * uncached dynamic chunk on `/offline-practice` degrades safely instead of crashing.
 */
export class LazyPanelBoundary extends Component<LazyPanelBoundaryProps, {failed: boolean}> {
  state = {failed: false};

  static getDerivedStateFromError() {
    return {failed: true};
  }

  private handleRetry = () => {
    this.setState({failed: false});
    this.props.onRetry?.();
  };

  render() {
    if (!this.state.failed) return this.props.children;
    if (this.props.fallback !== undefined) return this.props.fallback;
    if (this.props.silent) return null;

    const label = this.props.label ?? 'This panel';
    const offline = typeof navigator !== 'undefined' && navigator.onLine === false;
    const message = offline
      ? `${label} isn’t cached for offline use yet. Reconnect once to load it.`
      : `Couldn’t load ${label.toLowerCase()}. Check your connection and try again.`;

    return (
      <div className="ui-small student-muted" role="alert">
        <p>{message}</p>
        {this.props.onRetry ? (
          <button
            type="button"
            className="et-tool-fallback__retry"
            onClick={this.handleRetry}
          >
            Try again
          </button>
        ) : null}
      </div>
    );
  }
}
