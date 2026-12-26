/*
 * Copyright (c) 2026 Vedansh Mandloi
 * See LICENSE for terms of use.
 */

import React, { useState } from 'react';
import {
  ChevronRight,
  Clock,
  FileText,
  Film,
  LayoutDashboard,
  Menu,
  Mic,
  Plus,
  Settings,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import { VedanshLogo } from '../VedanshLogo';
import { SaveIndicator } from '../ui/Primitives';
import { useStudio } from '../../context/StudioContext';
import { isProjectPage } from '../../lib/router';
import type { AppRoute } from '../../lib/router';

interface NavLinkItem {
  label: string;
  shortLabel: string;
  route: AppRoute;
  icon: React.ComponentType<{ className?: string }>;
  active: boolean;
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const {
    route,
    navigate,
    projects,
    activeProjectId,
    saveState,
    retryFailedSave,
  } = useStudio();
  const [drawerOpen, setDrawerOpen] = useState(false);

  const currentProjectId = 'projectId' in route ? route.projectId : activeProjectId;
  const currentProject = projects.find((p) => p.id === currentProjectId) ?? projects[0] ?? null;
  const hasProject = Boolean(currentProject);

  const go = async (next: AppRoute) => {
    setDrawerOpen(false);
    await navigate(next);
  };

  const primaryNav: NavLinkItem[] = [
    {
      label: 'Dashboard',
      shortLabel: 'Home',
      route: { page: 'dashboard' },
      icon: LayoutDashboard,
      active: route.page === 'dashboard',
    },
    {
      label: 'Create Project',
      shortLabel: 'New',
      route: { page: 'new-project' },
      icon: Plus,
      active: route.page === 'new-project',
    },
  ];

  const workspaceNav: NavLinkItem[] = currentProject
    ? [
        {
          label: 'Preview Studio',
          shortLabel: 'Preview',
          route: { page: 'preview', projectId: currentProject.id },
          icon: Film,
          active: route.page === 'preview',
        },
        {
          label: 'Script Editor',
          shortLabel: 'Script',
          route: { page: 'script', projectId: currentProject.id },
          icon: FileText,
          active: route.page === 'script',
        },
        {
          label: 'Voice Studio',
          shortLabel: 'Voice',
          route: { page: 'voice', projectId: currentProject.id },
          icon: Mic,
          active: route.page === 'voice',
        },
        {
          label: 'Mix & Export',
          shortLabel: 'Export',
          route: { page: 'mix-export', projectId: currentProject.id },
          icon: SlidersHorizontal,
          active: route.page === 'mix-export',
        },
      ]
    : [];

  const libraryNav: NavLinkItem[] = [
    {
      label: 'History',
      shortLabel: 'History',
      route: { page: 'history' },
      icon: Clock,
      active: route.page === 'history',
    },
    {
      label: 'Settings',
      shortLabel: 'Settings',
      route: { page: 'settings' },
      icon: Settings,
      active: route.page === 'settings',
    },
  ];

  const renderNavButton = (item: NavLinkItem) => {
    const Icon = item.icon;
    return (
      <button
        key={item.label}
        type="button"
        onClick={() => go(item.route)}
        aria-current={item.active ? 'page' : undefined}
        className={`flex w-full items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-all duration-150 ${
          item.active
            ? 'bg-white/[0.08] text-[#f4f3ef]'
            : 'text-[#a1a1aa] hover:bg-white/[0.04] hover:text-[#f4f3ef]'
        }`}
      >
        <Icon
          className={`h-4 w-4 shrink-0 ${item.active ? 'text-[#e06834]' : 'text-[#767681]'}`}
          aria-hidden="true"
        />
        <span className="truncate whitespace-nowrap">{item.label}</span>
      </button>
    );
  };

  // Build clean breadcrumbs
  const pageTitleMap: Record<AppRoute['page'], string> = {
    dashboard: 'Dashboard',
    'new-project': 'New Project',
    preview: 'Preview Studio',
    script: 'Script Editor',
    voice: 'Voice Studio',
    'mix-export': 'Mix & Export',
    history: 'History',
    settings: 'Settings',
  };

  const sidebarContent = (
    <div className="flex h-full flex-col">
      {/* Brand header */}
      <div className="flex h-16 items-center justify-between px-4 border-b border-white/[0.07]">
        <button
          type="button"
          onClick={() => go({ page: 'dashboard' })}
          className="flex items-center rounded-md text-[#f4f3ef] focus-visible:outline-[#e06834]"
        >
          <VedanshLogo size={28} withWordmark />
        </button>
        <button
          type="button"
          onClick={() => setDrawerOpen(false)}
          aria-label="Close navigation menu"
          className="inline-flex h-8 w-8 items-center justify-center rounded-md text-[#a1a1aa] hover:bg-white/[0.06] hover:text-[#f4f3ef] lg:hidden"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>

      {/* Nav sections */}
      <nav aria-label="Main navigation" className="flex-1 overflow-y-auto px-3 py-4 space-y-6">
        <div className="space-y-1">
          {primaryNav.map(renderNavButton)}
        </div>

        {hasProject && (
          <div className="space-y-1">
            <div className="px-3 pb-1.5">
              <p className="text-[11px] font-medium tracking-wide text-[#767681]">
                Active Project
              </p>
              <p className="mt-0.5 truncate text-xs font-medium text-[#c8bba8]">
                {currentProject?.title}
              </p>
            </div>
            {workspaceNav.map(renderNavButton)}
          </div>
        )}

        <div className="space-y-1 border-t border-white/[0.06] pt-4">
          {libraryNav.map(renderNavButton)}
        </div>
      </nav>

      {/* Subtle brand & licensing footer */}
      <div className="border-t border-white/[0.07] px-4 py-3 space-y-1">
        <p className="text-[11.5px] font-medium text-[#b4b4bc]">
          Create. Narrate. Bring Stories to Life.
        </p>
        <p className="text-[10.5px] leading-relaxed text-[#767681]">
          © 2026 Vedansh Mandloi. Non-commercial use under license.
        </p>
      </div>
    </div>
  );

  const mobileTabs: NavLinkItem[] = [
    primaryNav[0],
    primaryNav[1],
    ...(currentProject
      ? [
          {
            label: 'Studio',
            shortLabel: 'Studio',
            route: { page: 'preview', projectId: currentProject.id } as AppRoute,
            icon: Film,
            active: isProjectPage(route.page),
          },
        ]
      : []),
    libraryNav[0],
    libraryNav[1],
  ];

  return (
    <div className="studio-backdrop min-h-screen w-full text-[#f4f3ef]">
      {/* Desktop Fixed Sidebar */}
      <aside className="glass-shell fixed inset-y-0 left-0 z-30 hidden w-[248px] border-r border-white/[0.07] lg:block">
        {sidebarContent}
      </aside>

      {/* Mobile / Tablet Navigation Drawer */}
      {drawerOpen && (
        <div className="fixed inset-0 z-50 lg:hidden" role="presentation">
          <div
            className="absolute inset-0 bg-black/65 backdrop-blur-xs"
            onClick={() => setDrawerOpen(false)}
          />
          <aside className="glass-shell relative h-full w-[264px] max-w-[82vw] border-r border-white/10 shadow-2xl">
            {sidebarContent}
          </aside>
        </div>
      )}

      {/* Main Column */}
      <div className="flex min-h-screen flex-col lg:pl-[248px]">
        {/* Clean Contextual Top Bar */}
        <header className="glass-shell sticky top-0 z-20 flex h-14 items-center justify-between gap-4 border-b border-white/[0.07] px-4 sm:px-6 lg:px-8">
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              aria-label="Open navigation menu"
              className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-white/10 bg-[#161619] text-[#a1a1aa] hover:text-[#f4f3ef] lg:hidden"
            >
              <Menu className="h-4 w-4" aria-hidden="true" />
            </button>

            <div className="lg:hidden shrink-0">
              <button
                type="button"
                onClick={() => go({ page: 'dashboard' })}
                className="flex items-center text-[#f4f3ef]"
                aria-label="Vedansh Dashboard"
              >
                <VedanshLogo size={24} withWordmark={false} />
              </button>
            </div>

            <nav aria-label="Breadcrumb" className="hidden min-w-0 items-center gap-1.5 text-sm sm:flex">
              <button
                type="button"
                onClick={() => go({ page: 'dashboard' })}
                className="text-[#a1a1aa] whitespace-nowrap shrink-0 transition-colors hover:text-[#f4f3ef]"
              >
                Vedansh
              </button>
              {isProjectPage(route.page) && currentProject && (
                <>
                  <ChevronRight className="h-3.5 w-3.5 shrink-0 text-[#52525b]" aria-hidden="true" />
                  <button
                    type="button"
                    onClick={() => go({ page: 'preview', projectId: currentProject.id })}
                    className="max-w-[180px] truncate text-[#a1a1aa] transition-colors hover:text-[#f4f3ef]"
                  >
                    {currentProject.title}
                  </button>
                </>
              )}
              <ChevronRight className="h-3.5 w-3.5 shrink-0 text-[#52525b]" aria-hidden="true" />
              <span className="truncate font-medium text-[#f4f3ef]">
                {pageTitleMap[route.page]}
              </span>
            </nav>

            <span className="truncate text-sm font-medium text-[#f4f3ef] sm:hidden">
              {pageTitleMap[route.page]}
            </span>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            {isProjectPage(route.page) && (
              <SaveIndicator state={saveState} onRetry={retryFailedSave} />
            )}

            {route.page !== 'new-project' && (
              <button
                type="button"
                onClick={() => go({ page: 'new-project' })}
                className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-[#e06834] px-3 text-xs font-semibold text-[#fffaf7] whitespace-nowrap shrink-0 transition-colors hover:bg-[#eb7846]"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                <span className="hidden sm:inline">New Project</span>
                <span className="sm:hidden">New</span>
              </button>
            )}
          </div>
        </header>

        {/* Sub-nav strip for active project on mobile/tablet */}
        {isProjectPage(route.page) && currentProject && (
          <div className="flex items-center gap-1 overflow-x-auto border-b border-white/[0.06] bg-[#111113]/80 px-4 py-2 lg:hidden">
            {workspaceNav.map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.label}
                  type="button"
                  onClick={() => go(item.route)}
                  aria-current={item.active ? 'page' : undefined}
                  className={`inline-flex h-8 shrink-0 items-center gap-1.5 rounded-md px-3 text-xs font-medium whitespace-nowrap transition-colors ${
                    item.active
                      ? 'bg-white/[0.1] text-[#f4f3ef]'
                      : 'text-[#a1a1aa] hover:text-[#f4f3ef]'
                  }`}
                >
                  <Icon
                    className={`h-3.5 w-3.5 ${item.active ? 'text-[#e06834]' : 'text-[#767681]'}`}
                    aria-hidden="true"
                  />
                  {item.shortLabel}
                </button>
              );
            })}
          </div>
        )}

        {/* Main View */}
        <main className="mx-auto w-full max-w-[1280px] flex-1 px-4 pt-6 pb-24 sm:px-6 lg:px-8 lg:pb-12">
          <div key={`${route.page}-${'projectId' in route ? route.projectId : ''}`} className="animate-page-in">
            {children}
          </div>
        </main>
      </div>

      {/* Compact Mobile Bottom Nav */}
      <nav
        aria-label="Mobile quick navigation"
        className="glass-shell fixed inset-x-0 bottom-0 z-30 flex h-16 items-center justify-around border-t border-white/[0.08] px-1 lg:hidden"
      >
        {mobileTabs.map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.shortLabel}
              type="button"
              onClick={() => go(item.route)}
              aria-current={item.active ? 'page' : undefined}
              className={`flex min-w-[56px] flex-col items-center justify-center gap-1 rounded-lg px-2 py-1.5 text-[11px] font-medium transition-colors ${
                item.active ? 'text-[#f4f3ef]' : 'text-[#767681]'
              }`}
            >
              <Icon
                className={`h-4 w-4 ${item.active ? 'text-[#e06834]' : 'text-[#767681]'}`}
                aria-hidden="true"
              />
              <span className="whitespace-nowrap">{item.shortLabel}</span>
            </button>
          );
        })}
      </nav>
    </div>
  );
}
