import React, { Suspense, lazy } from 'react';
import { StudioProvider, useStudio } from './context/StudioContext';
import { AppShell } from './components/layout/AppShell';
import { VedanshLogo } from './components/VedanshLogo';
import { ErrorState, LoadingState } from './components/ui/Primitives';

// Lazy-load every page route for fast initial load & clean code splitting
const DashboardPage = lazy(() => import('./pages/DashboardPage'));
const NewProjectPage = lazy(() => import('./pages/NewProjectPage'));
const PreviewStudioPage = lazy(() => import('./pages/PreviewStudioPage'));
const ScriptEditorPage = lazy(() => import('./pages/ScriptEditorPage'));
const VoiceStudioPage = lazy(() => import('./pages/VoiceStudioPage'));
const MixExportPage = lazy(() => import('./pages/MixExportPage'));
const HistoryPage = lazy(() => import('./pages/HistoryPage'));
const SettingsPage = lazy(() => import('./pages/SettingsPage'));

class AppErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { hasError: boolean; message: string }
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error) {
    return { hasError: true, message: error?.message || 'An unexpected UI error occurred.' };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="studio-backdrop flex min-h-screen items-center justify-center p-6">
          <div className="w-full max-w-md space-y-6 text-center">
            <div className="flex justify-center text-[#f4f3ef]">
              <VedanshLogo size={36} withWordmark />
            </div>
            <ErrorState
              title="Something went wrong in Vedansh"
              message={this.state.message}
              onRetry={() => {
                this.setState({ hasError: false, message: '' });
                window.location.reload();
              }}
            />
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

function VedanshBootScreen({ error, onRetry }: { error?: string | null; onRetry?: () => void }) {
  return (
    <div className="studio-backdrop flex min-h-screen flex-col items-center justify-center gap-6 px-6 text-[#f4f3ef]">
      <VedanshLogo size={42} withWordmark />
      {error ? (
        <div className="w-full max-w-md">
          <ErrorState
            title="Could not load studio data"
            message={error}
            onRetry={onRetry}
          />
        </div>
      ) : (
        <LoadingState label="Opening Vedansh Studio…" />
      )}
    </div>
  );
}

function StudioRouter() {
  const { route, isHydrating, hydrateError, reloadBootstrap } = useStudio();

  if (isHydrating || hydrateError) {
    return <VedanshBootScreen error={hydrateError} onRetry={reloadBootstrap} />;
  }

  let pageNode: React.ReactNode;
  switch (route.page) {
    case 'dashboard':
      pageNode = <DashboardPage />;
      break;
    case 'new-project':
      pageNode = <NewProjectPage />;
      break;
    case 'preview':
      pageNode = <PreviewStudioPage projectId={route.projectId} />;
      break;
    case 'script':
      pageNode = <ScriptEditorPage projectId={route.projectId} />;
      break;
    case 'voice':
      pageNode = <VoiceStudioPage projectId={route.projectId} />;
      break;
    case 'mix-export':
      pageNode = <MixExportPage projectId={route.projectId} />;
      break;
    case 'history':
      pageNode = <HistoryPage />;
      break;
    case 'settings':
      pageNode = <SettingsPage />;
      break;
  }

  return (
    <AppShell>
      <Suspense fallback={<LoadingState label="Loading page…" />}>
        {pageNode}
      </Suspense>
    </AppShell>
  );
}

export default function App() {
  return (
    <AppErrorBoundary>
      <StudioProvider>
        <StudioRouter />
      </StudioProvider>
    </AppErrorBoundary>
  );
}
