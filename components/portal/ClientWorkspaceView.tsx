'use client';

import Image from 'next/image';
import Link from 'next/link';
import { useState } from 'react';

import {
  sendClientMessage,
  submitChangeRequest,
  uploadClientFiles,
} from '@/app/dashboard/actions';
import { BookingModal } from '@/components/BookingModal';
import type {
  PortalClientRow,
  PortalProjectRow,
  PortalRequestStatus,
} from '@/lib/db/types';
import { mediaKind } from '@/lib/portal/media';
import type { ClientWorkspace, PortalThread } from '@/lib/portal/server';
import {
  PORTAL_LIMITS,
  PRIORITY_LABELS,
  PROJECT_STAGES,
  REQUEST_STATUS_LABELS,
  STAGE_GUIDE,
  UPDATE_KIND_LABELS,
  UPLOAD_ACCEPT,
  formatBytes,
  type ProjectInsight,
} from '@/lib/portal/shared';
import { siteConfig } from '@/lib/site-config';
import { cn } from '@/lib/utils';

import { MediaUploader } from './MediaUploader';
import { MessagesWorkspace } from './MessagesWorkspace';
import { MessageThread } from './MessageThread';
import { PortalForm, fieldClass, portalLabelClass } from './PortalForm';
import {
  AnalyticsIcon,
  ArrowIcon,
  CalendarIcon,
  CheckCircleIcon,
  ChevronDownIcon,
  DownloadIcon,
  EditNoteIcon,
  ExternalLinkIcon,
  FilesIcon,
  MailIcon,
  MessagesIcon,
  OverviewIcon,
  PhoneIcon,
  ProjectsIcon,
  RequestsIcon,
  SendIcon,
  ShieldIcon,
  SupportIcon,
  UpdatesIcon,
  UploadCloudIcon,
} from './PortalIcons';
import { PortalTabBar, type PortalTabId } from './PortalTabBar';
import { SiteHubPanels } from './SiteHubPanels';

export { ArrowIcon };

const dateFormat = new Intl.DateTimeFormat('en-US', {
  month: 'short',
  day: 'numeric',
  year: 'numeric',
  timeZone: 'America/Chicago',
});

function formatDate(value: string): string {
  // Plain dates (YYYY-MM-DD) are calendar days, not instants.
  const date = /^\d{4}-\d{2}-\d{2}$/.test(value)
    ? new Date(`${value}T12:00:00Z`)
    : new Date(value);
  return dateFormat.format(date);
}

const cardClass =
  'aether-card p-5 sm:p-6 shadow-[0_12px_32px_rgba(0,0,0,0.28)]';

const requestTone: Record<PortalRequestStatus, string> = {
  submitted: 'border-white/15 bg-white/[0.06] text-slate-200',
  in_review: 'border-plasma/35 bg-plasma/10 text-plasma',
  scheduled: 'border-electric/40 bg-electric/15 text-blue-200',
  in_progress: 'border-electric/40 bg-electric/20 text-blue-100',
  done: 'border-emerald/35 bg-emerald/10 text-emerald',
  declined: 'border-coral/30 bg-coral/10 text-coral',
};

function SignalRail({ project }: { project: PortalProjectRow }) {
  const current = Math.max(
    0,
    PROJECT_STAGES.findIndex((s) => s.id === project.status),
  );
  const activeStage = PROJECT_STAGES[current] ?? PROJECT_STAGES[0];
  const stageNumber = String(current + 1).padStart(2, '0');

  return (
    <section
      aria-labelledby="signal-rail-heading"
      className={cn(cardClass, 'scroll-mt-24')}
    >
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2
            id="signal-rail-heading"
            className="font-display text-lg font-semibold text-silver"
          >
            Project Signal Rail
          </h2>
          <p className="mt-0.5 text-xs text-muted">{project.name}</p>
        </div>
        <span className="font-mono text-[11px] font-medium uppercase tracking-[0.08em] text-plasma">
          Stage {stageNumber} / {String(PROJECT_STAGES.length).padStart(2, '0')}{' '}
          {'//'} {activeStage.label}
        </span>
      </div>

      <div
        className="overflow-x-auto pb-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-plasma"
        role="region"
        aria-label="Project stages"
        tabIndex={0}
      >
        <ol className="grid min-w-[420px] grid-cols-6 gap-2 sm:gap-3">
          {PROJECT_STAGES.map((stage, index) => {
            const state =
              index < current ? 'done' : index === current ? 'current' : 'next';
            return (
              <li
                key={stage.id}
                aria-current={state === 'current' ? 'step' : undefined}
                className="flex flex-col gap-2"
              >
                <div
                  aria-hidden="true"
                  className={cn(
                    'h-1.5 rounded-full transition-colors',
                    state === 'done' && 'bg-emerald',
                    state === 'current' &&
                      'bg-plasma shadow-[0_0_12px_rgba(0,240,255,0.55)]',
                    state === 'next' && 'bg-white/10',
                  )}
                />
                <div className="flex items-center justify-between gap-1">
                  <span
                    className={cn(
                      'truncate font-mono text-[10px] uppercase tracking-[0.06em] sm:text-[11px]',
                      state === 'current'
                        ? 'font-semibold text-plasma'
                        : state === 'done'
                          ? 'text-slate-300'
                          : 'text-steel',
                    )}
                  >
                    {stage.label}
                  </span>
                  {state === 'done' && (
                    <CheckCircleIcon className="h-3.5 w-3.5 shrink-0 text-emerald" />
                  )}
                  {state === 'current' && (
                    <span
                      aria-hidden="true"
                      className="h-2 w-2 shrink-0 rounded-full bg-plasma"
                    />
                  )}
                  <span className="sr-only">
                    {state === 'current'
                      ? ' (current stage)'
                      : state === 'done'
                        ? ' (complete)'
                        : ' (up next)'}
                  </span>
                </div>
              </li>
            );
          })}
        </ol>
      </div>

      <div className="mt-5 grid gap-4 border-t border-white/[0.08] pt-4 sm:grid-cols-2">
        <div className="rounded-xl border border-white/[0.06] bg-void/60 p-3.5">
          <h3 className="font-mono text-[11px] font-medium uppercase tracking-[0.08em] text-emerald">
            What Fee is doing now
          </h3>
          <p className="mt-1.5 text-sm leading-6 text-slate-300">
            {STAGE_GUIDE[project.status].fee}
          </p>
        </div>
        <div className="rounded-xl border border-white/[0.06] bg-void/60 p-3.5">
          <h3 className="font-mono text-[11px] font-medium uppercase tracking-[0.08em] text-plasma">
            What we need from you
          </h3>
          <p className="mt-1.5 text-sm leading-6 text-slate-300">
            {STAGE_GUIDE[project.status].you}
          </p>
        </div>
      </div>
    </section>
  );
}

function ProjectPickerField({
  projects,
  selectedProjectId,
}: {
  projects: PortalProjectRow[];
  selectedProjectId: string;
}) {
  if (projects.length === 1) {
    return <input type="hidden" name="projectId" value={projects[0].id} />;
  }
  return (
    <label className={portalLabelClass}>
      Project
      <select
        key={selectedProjectId}
        name="projectId"
        defaultValue={selectedProjectId}
        required
        className={fieldClass}
      >
        {projects.map((project) => (
          <option key={project.id} value={project.id}>
            {project.name}
          </option>
        ))}
      </select>
    </label>
  );
}

export function ClientWorkspaceView({
  client,
  firstName,
  workspace,
  insights,
  thread,
  isAdmin,
}: {
  client: PortalClientRow;
  firstName: string | null;
  workspace: ClientWorkspace;
  insights: Record<string, ProjectInsight>;
  thread: PortalThread;
  isAdmin: boolean;
}) {
  const { projects, updates, requests, files } = workspace;
  const premium = client.tier === 'premium';
  const projectNames = new Map(projects.map((p) => [p.id, p.name]));
  const openRequests = requests.filter(
    (r) => r.status !== 'done' && r.status !== 'declined',
  ).length;
  const greetingName = firstName || client.display_name.split(' ')[0];
  const newMessages = thread.messages.filter(
    (m) => m.author === 'studio' && !m.read_at,
  ).length;

  const [view, setView] = useState<'overview' | 'messages'>('overview');
  const [activeTab, setActiveTab] = useState<PortalTabId>('overview');
  const [selectedProjectId, setSelectedProjectId] = useState<string>(
    projects[0]?.id ?? '',
  );

  const activeProject =
    projects.find((p) => p.id === selectedProjectId) ?? projects[0] ?? null;

  const jumpToOverviewSection = (sectionId: string, tab?: PortalTabId) => {
    setView('overview');
    if (tab) setActiveTab(tab);
    requestAnimationFrame(() => {
      const target = document.getElementById(sectionId);
      target?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  };

  const openMessagesView = () => {
    setView('messages');
    setActiveTab('messages');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleMobileTab = (id: PortalTabId) => {
    setActiveTab(id);
    if (id === 'messages') {
      // Keep Overview accessible on mobile while also letting users jump straight to #messages
      if (view === 'messages') return;
    } else if (view === 'messages') {
      setView('overview');
      requestAnimationFrame(() => {
        const targetId = id === 'overview' ? 'overview' : id;
        document
          .getElementById(targetId)
          ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      });
    }
  };

  return (
    <main
      id="main-content"
      className="min-h-screen bg-void pb-24 text-silver lg:pb-12"
    >
      <div className="mx-auto flex w-full max-w-[90rem] gap-6 px-4 py-6 sm:px-6 lg:px-8">
        {/* Persistent Left SideNavBar (Desktop lg+, Stitch zip0 & zip1) */}
        <aside
          aria-label="Portal navigation"
          className="hidden w-60 shrink-0 lg:block"
        >
          <div className="sticky top-20 flex max-h-[calc(100vh-6rem)] flex-col justify-between overflow-y-auto rounded-[1.25rem] border border-white/[0.08] bg-card/85 p-4 backdrop-blur-xl">
            <div className="space-y-6">
              {/* Studio Emblem & Brand */}
              <div className="flex items-center gap-3 px-2">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-white/15 bg-void">
                  <Image
                    src="/brand/ftd-icon-192.png"
                    alt="Fee The Developer emblem"
                    width={36}
                    height={36}
                    className="h-full w-full object-cover"
                  />
                </div>
                <div className="min-w-0">
                  <p className="truncate font-display text-sm font-semibold text-silver">
                    Fee The Developer
                  </p>
                  <p className="font-mono text-[10px] uppercase tracking-[0.08em] text-muted">
                    Client portal
                  </p>
                </div>
              </div>

              {/* Primary Navigation */}
              <nav aria-label="Portal sections" className="space-y-1">
                <button
                  type="button"
                  aria-current={view === 'overview' ? 'page' : undefined}
                  onClick={() => jumpToOverviewSection('overview', 'overview')}
                  className={cn(
                    'flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-plasma',
                    view === 'overview'
                      ? 'border border-plasma/25 bg-plasma/10 font-semibold text-plasma'
                      : 'border border-transparent text-muted hover:bg-white/[0.05] hover:text-silver',
                  )}
                >
                  <OverviewIcon className="h-[18px] w-[18px] shrink-0" />
                  <span>Overview</span>
                </button>

                <button
                  type="button"
                  aria-current={view === 'messages' ? 'page' : undefined}
                  onClick={openMessagesView}
                  className={cn(
                    'flex w-full items-center justify-between gap-2 rounded-lg px-3 py-2.5 text-left text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-plasma',
                    view === 'messages'
                      ? 'border border-plasma/25 bg-plasma/10 font-semibold text-plasma'
                      : 'border border-transparent text-muted hover:bg-white/[0.05] hover:text-silver',
                  )}
                >
                  <span className="flex items-center gap-3">
                    <MessagesIcon className="h-[18px] w-[18px] shrink-0" />
                    <span>Messages</span>
                  </span>
                  {newMessages > 0 && (
                    <span className="rounded bg-plasma/15 px-1.5 py-0.5 font-mono text-[11px] font-semibold text-plasma">
                      {newMessages}
                    </span>
                  )}
                </button>

                <a
                  href="#projects"
                  onClick={(event) => {
                    if (view !== 'overview') {
                      event.preventDefault();
                      jumpToOverviewSection('projects', 'projects');
                    }
                  }}
                  className="flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm text-muted transition-colors hover:bg-white/[0.05] hover:text-silver focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-plasma"
                >
                  <ProjectsIcon className="h-[18px] w-[18px] shrink-0" />
                  <span>Projects</span>
                </a>

                <a
                  href="#updates"
                  onClick={(event) => {
                    if (view !== 'overview') {
                      event.preventDefault();
                      jumpToOverviewSection('updates', 'overview');
                    }
                  }}
                  className="flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm text-muted transition-colors hover:bg-white/[0.05] hover:text-silver focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-plasma"
                >
                  <UpdatesIcon className="h-[18px] w-[18px] shrink-0" />
                  <span>Updates</span>
                </a>

                <a
                  href="#requests"
                  onClick={(event) => {
                    if (view !== 'overview') {
                      event.preventDefault();
                      jumpToOverviewSection('requests', 'overview');
                    }
                  }}
                  className="flex items-center justify-between gap-2 rounded-lg px-3 py-2.5 text-sm text-muted transition-colors hover:bg-white/[0.05] hover:text-silver focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-plasma"
                >
                  <span className="flex items-center gap-3">
                    <RequestsIcon className="h-[18px] w-[18px] shrink-0" />
                    <span>Requests</span>
                  </span>
                  {openRequests > 0 && (
                    <span className="font-mono text-[11px] tabular-nums text-steel">
                      {openRequests}
                    </span>
                  )}
                </a>

                <a
                  href="#files"
                  onClick={(event) => {
                    if (view !== 'overview') {
                      event.preventDefault();
                      jumpToOverviewSection('files', 'files');
                    }
                  }}
                  className="flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm text-muted transition-colors hover:bg-white/[0.05] hover:text-silver focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-plasma"
                >
                  <FilesIcon className="h-[18px] w-[18px] shrink-0" />
                  <span>Files</span>
                </a>

                {projects.length > 0 && (
                  <a
                    href="#upload-files"
                    onClick={(event) => {
                      if (view !== 'overview') {
                        event.preventDefault();
                        jumpToOverviewSection('upload-files', 'files');
                      }
                    }}
                    className="flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm text-muted transition-colors hover:bg-white/[0.05] hover:text-silver focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-plasma"
                  >
                    <UploadCloudIcon className="h-[18px] w-[18px] shrink-0" />
                    <span>Media</span>
                  </a>
                )}

                {activeProject && (
                  <a
                    href="#analytics"
                    onClick={(event) => {
                      if (view !== 'overview') {
                        event.preventDefault();
                        jumpToOverviewSection('analytics', 'overview');
                      }
                    }}
                    className="flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm text-muted transition-colors hover:bg-white/[0.05] hover:text-silver focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-plasma"
                  >
                    <AnalyticsIcon className="h-[18px] w-[18px] shrink-0" />
                    <span>Analytics</span>
                  </a>
                )}
              </nav>
            </div>

            {/* Footer Nav */}
            <div className="mt-6 space-y-1 border-t border-white/[0.08] pt-4">
              <a
                href="#support"
                onClick={(event) => {
                  if (view !== 'overview') {
                    event.preventDefault();
                    jumpToOverviewSection('support', 'support');
                  }
                }}
                className="flex items-center gap-3 rounded-lg px-3 py-2 text-sm text-muted transition-colors hover:bg-white/[0.05] hover:text-silver focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-plasma"
              >
                <SupportIcon className="h-[18px] w-[18px] shrink-0" />
                <span>Support</span>
              </a>
              {isAdmin && (
                <Link
                  href="/dashboard/admin"
                  className="flex items-center gap-3 rounded-lg px-3 py-2 text-sm text-coral transition-colors hover:bg-coral/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-plasma"
                >
                  <ShieldIcon className="h-[18px] w-[18px] shrink-0" />
                  <span>Studio admin</span>
                </Link>
              )}
            </div>
          </div>
        </aside>

        {/* Main Workspace Canvas */}
        <div id="overview" className="min-w-0 flex-1 scroll-mt-24">
          {view === 'messages' ? (
            <MessagesWorkspace
              client={client}
              greetingName={greetingName}
              projects={projects}
              thread={thread}
              projectNames={projectNames}
              newMessages={newMessages}
              onBackToOverview={() =>
                jumpToOverviewSection('overview', 'overview')
              }
              onGoToMedia={() => jumpToOverviewSection('upload-files', 'files')}
            />
          ) : (
            <div className="space-y-6">
              {/* Compact Console Header: Status, Greeting, Project Picker, Unread Badge */}
              <section
                aria-label="Client context"
                className="flex flex-col gap-4 border-b border-white/[0.08] pb-5 md:flex-row md:items-end md:justify-between"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <span className="status-chip">
                      <span aria-hidden="true" className="pulse-dot" />
                      Client workspace connected
                    </span>
                    {premium && (
                      <span className="rounded-full border border-coral/40 bg-coral/10 px-2.5 py-1 font-mono text-[11px] font-medium uppercase tracking-[0.08em] text-coral">
                        Premium client
                      </span>
                    )}
                    {isAdmin && (
                      <Link
                        href="/dashboard/admin"
                        className="rounded-full border border-coral/35 bg-coral/10 px-2.5 py-1 font-mono text-[11px] font-medium uppercase tracking-[0.08em] text-coral hover:bg-coral/20 lg:hidden"
                      >
                        Studio admin
                      </Link>
                    )}
                  </div>
                  <p className="mt-3 font-mono text-[11px] uppercase tracking-[0.08em] text-muted">
                    Client console {'//'} Overview
                  </p>
                  <h1 className="mt-1 font-display text-2xl font-semibold text-silver sm:text-3xl">
                    Welcome back, {greetingName}
                  </h1>
                  {client.company && (
                    <p className="mt-1 text-sm text-muted">{client.company}</p>
                  )}
                </div>

                {/* Project Picker + Unread Messages Badge */}
                <div className="flex flex-wrap items-center gap-2.5">
                  {projects.length > 1 ? (
                    <div className="relative">
                      <label
                        htmlFor="portal-project-switcher"
                        className="sr-only"
                      >
                        Active project
                      </label>
                      <span
                        aria-hidden="true"
                        className="pointer-events-none absolute left-3 top-1/2 h-2 w-2 -translate-y-1/2 rounded-full bg-plasma"
                      />
                      <select
                        id="portal-project-switcher"
                        value={activeProject?.id ?? ''}
                        onChange={(event) =>
                          setSelectedProjectId(event.target.value)
                        }
                        className="min-h-10 appearance-none rounded-lg border border-white/15 bg-card/90 py-2 pl-7 pr-9 text-sm font-medium text-silver transition hover:border-plasma/50 focus:border-plasma focus:outline-none focus:ring-2 focus:ring-plasma/40"
                      >
                        {projects.map((project) => (
                          <option key={project.id} value={project.id}>
                            {project.name}
                          </option>
                        ))}
                      </select>
                      <ChevronDownIcon className="pointer-events-none absolute right-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
                    </div>
                  ) : (
                    activeProject && (
                      <div className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-white/10 bg-card/85 px-3.5 py-2 text-sm font-medium text-silver">
                        <span
                          aria-hidden="true"
                          className="h-2 w-2 rounded-full bg-emerald"
                        />
                        <span className="max-w-[14rem] truncate">
                          {activeProject.name}
                        </span>
                      </div>
                    )
                  )}

                  <button
                    type="button"
                    onClick={openMessagesView}
                    className={cn(
                      'inline-flex min-h-10 items-center gap-2 rounded-lg border px-3.5 py-2 font-mono text-xs font-medium uppercase tracking-[0.06em] transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-plasma',
                      newMessages > 0
                        ? 'border-plasma/35 bg-plasma/10 text-plasma hover:bg-plasma/15'
                        : 'border-white/15 bg-card/85 text-slate-200 hover:border-plasma/40 hover:text-plasma',
                    )}
                  >
                    <MessagesIcon className="h-4 w-4" />
                    <span>
                      {newMessages > 0 ? `${newMessages} unread` : 'Messages'}
                    </span>
                  </button>
                </div>
              </section>

              {/* Mobile-Only Quick Actions Row (Stitch zip2) */}
              {projects.length > 0 && (
                <section
                  aria-label="Quick actions"
                  className="grid grid-cols-3 gap-2.5 lg:hidden"
                >
                  <a
                    href="#request-change"
                    className="aether-card flex min-h-20 flex-col items-center justify-center gap-2 p-3 text-center transition-colors hover:border-plasma/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-plasma"
                  >
                    <EditNoteIcon className="h-5 w-5 text-plasma" />
                    <span className="text-xs font-medium leading-tight text-silver">
                      Request a change
                    </span>
                  </a>
                  <a
                    href="#upload-files"
                    className="aether-card flex min-h-20 flex-col items-center justify-center gap-2 p-3 text-center transition-colors hover:border-plasma/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-plasma"
                  >
                    <UploadCloudIcon className="h-5 w-5 text-electric" />
                    <span className="text-xs font-medium leading-tight text-silver">
                      Upload files
                    </span>
                  </a>
                  <BookingModal
                    label={
                      <span className="flex flex-col items-center justify-center gap-2">
                        <CalendarIcon className="h-5 w-5 text-emerald" />
                        <span className="text-xs font-medium leading-tight text-silver">
                          Book time
                        </span>
                      </span>
                    }
                    className="aether-card flex min-h-20 flex-col items-center justify-center p-3 text-center transition-colors hover:border-plasma/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-plasma"
                  />
                </section>
              )}

              {/* Two-Column Console Grid (Desktop 8 + 4 cols, Mobile single-column) */}
              <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
                {/* LEFT COLUMN (Wider: 8 cols) */}
                <div className="min-w-0 space-y-6 lg:col-span-8">
                  {/* 1. Project Signal Rail & Project Center */}
                  <div id="projects" className="scroll-mt-24 space-y-4">
                    {projects.length === 0 ? (
                      <section className={cardClass}>
                        <p className="font-mono text-[11px] uppercase tracking-[0.08em] text-plasma">
                          Project center
                        </p>
                        <h2 className="mt-2 font-display text-xl font-semibold text-silver">
                          Your project is being set up
                        </h2>
                        <p className="mt-2 text-sm leading-6 text-muted">
                          Your account is attached. Your project timeline will
                          appear here as soon as Fee The Developer opens it.
                        </p>
                      </section>
                    ) : (
                      <>
                        {activeProject && (
                          <SignalRail project={activeProject} />
                        )}

                        <section
                          aria-labelledby="project-center-heading"
                          className={cn(
                            'grid grid-cols-1 gap-4',
                            projects.length > 1 && 'md:grid-cols-2',
                          )}
                        >
                          <h2 id="project-center-heading" className="sr-only">
                            Project center
                          </h2>
                          {projects.map((project) => {
                            const isFocused = project.id === activeProject?.id;
                            const stageLabel =
                              PROJECT_STAGES.find(
                                (s) => s.id === project.status,
                              )?.label ?? project.status;
                            const stageTone =
                              project.status === 'live' ||
                              project.status === 'care'
                                ? 'border-emerald/35 bg-emerald/10 text-emerald'
                                : 'border-electric/35 bg-electric/15 text-blue-200';
                            return (
                              <article
                                key={project.id}
                                className={cn(
                                  cardClass,
                                  'flex flex-col justify-between gap-4',
                                  isFocused &&
                                    projects.length > 1 &&
                                    'border-plasma/35',
                                )}
                              >
                                <div className="space-y-3">
                                  <div className="flex items-start justify-between gap-3">
                                    <div className="min-w-0">
                                      <p className="font-mono text-[11px] uppercase tracking-[0.08em] text-muted">
                                        Project
                                      </p>
                                      <h3 className="mt-1 font-display text-lg font-semibold text-silver">
                                        {project.name}
                                      </h3>
                                    </div>
                                    <span
                                      className={cn(
                                        'shrink-0 rounded border px-2 py-0.5 font-mono text-[11px] font-medium uppercase tracking-[0.06em]',
                                        stageTone,
                                      )}
                                    >
                                      {stageLabel}
                                    </span>
                                  </div>
                                  {project.summary && (
                                    <p className="whitespace-pre-line text-sm leading-6 text-slate-300">
                                      {project.summary}
                                    </p>
                                  )}
                                </div>

                                <div className="space-y-3 border-t border-white/[0.08] pt-3">
                                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                                    <span className="font-mono text-muted">
                                      Next milestone:{' '}
                                      <span className="text-silver">
                                        {project.next_milestone ??
                                          'To be scheduled'}
                                      </span>
                                    </span>
                                    {project.next_milestone_due && (
                                      <span className="rounded border border-white/10 bg-void/70 px-2 py-0.5 font-mono text-[11px] uppercase text-muted">
                                        Target{' '}
                                        {formatDate(project.next_milestone_due)}
                                      </span>
                                    )}
                                  </div>
                                  <div className="flex flex-wrap items-center justify-between gap-3">
                                    {project.site_url ? (
                                      <a
                                        href={project.site_url}
                                        target="_blank"
                                        rel="noreferrer"
                                        className="inline-flex items-center gap-1.5 font-mono text-xs text-plasma hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-plasma"
                                      >
                                        <span className="max-w-[14rem] truncate">
                                          {project.site_url.replace(
                                            /^https?:\/\//,
                                            '',
                                          )}
                                        </span>
                                        <ExternalLinkIcon className="h-3.5 w-3.5 shrink-0" />
                                        <span className="sr-only">
                                          (opens in a new tab)
                                        </span>
                                      </a>
                                    ) : (
                                      <span className="font-mono text-xs text-steel">
                                        Link shared at launch
                                      </span>
                                    )}
                                    {projects.length > 1 && !isFocused && (
                                      <button
                                        type="button"
                                        onClick={() =>
                                          setSelectedProjectId(project.id)
                                        }
                                        className="font-mono text-[11px] font-medium uppercase tracking-[0.06em] text-plasma hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-plasma"
                                      >
                                        Inspect project →
                                      </button>
                                    )}
                                  </div>
                                </div>
                              </article>
                            );
                          })}
                        </section>
                      </>
                    )}
                  </div>

                  {/* 2. Messages Card (Overview Preview + Quick Thread) */}
                  <section
                    id="messages"
                    aria-labelledby="messages-heading"
                    className={cn(cardClass, 'scroll-mt-24')}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="flex items-center gap-2.5">
                        <h2
                          id="messages-heading"
                          className="font-display text-lg font-semibold text-silver"
                        >
                          Messages
                        </h2>
                        {newMessages > 0 && (
                          <span className="rounded border border-plasma/35 bg-plasma/15 px-2 py-0.5 font-mono text-[11px] font-medium uppercase tracking-[0.06em] text-plasma">
                            {newMessages} new
                          </span>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={openMessagesView}
                        className="inline-flex items-center gap-1.5 rounded font-mono text-xs font-medium uppercase tracking-[0.06em] text-plasma hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-plasma"
                      >
                        <span>Open full thread</span>
                        <ArrowIcon className="h-3.5 w-3.5" />
                      </button>
                    </div>

                    {thread.ready ? (
                      <>
                        <p className="mt-2 text-xs leading-5 text-muted">
                          Direct thread with Fee The Developer. On the go? You
                          can also{' '}
                          <a
                            className="font-medium text-emerald underline hover:text-silver"
                            href={siteConfig.whatsappUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                          >
                            message us on WhatsApp
                          </a>
                          .
                        </p>
                        <MessageThread
                          messages={thread.messages}
                          viewer="client"
                          clientLabel={client.display_name}
                          projectNames={projectNames}
                          maxHeightClass="max-h-72"
                          emptyText="No messages yet. Say hello or ask anything about your project."
                        />
                        <div className="mt-4 border-t border-white/[0.08] pt-4">
                          <PortalForm
                            action={sendClientMessage}
                            submitLabel="Send message"
                            variant="plasma"
                            submitOnModEnter
                            footerHint="⌘ + ENTER TO SEND"
                            submitIcon={<SendIcon className="h-4 w-4" />}
                          >
                            {projects.length === 1 && (
                              <input
                                type="hidden"
                                name="projectId"
                                value={projects[0].id}
                              />
                            )}
                            {projects.length > 1 && (
                              <label className={portalLabelClass}>
                                About
                                <select
                                  key={activeProject?.id ?? 'general'}
                                  name="projectId"
                                  defaultValue={activeProject?.id ?? ''}
                                  className={fieldClass}
                                >
                                  <option value="">General</option>
                                  {projects.map((project) => (
                                    <option key={project.id} value={project.id}>
                                      {project.name}
                                    </option>
                                  ))}
                                </select>
                              </label>
                            )}
                            <label className={portalLabelClass}>
                              Quick reply
                              <textarea
                                name="body"
                                required
                                maxLength={4000}
                                rows={3}
                                placeholder="Write a message to Fee The Developer..."
                                className={fieldClass}
                              />
                            </label>
                          </PortalForm>
                        </div>
                      </>
                    ) : (
                      <p className="mt-3 text-sm leading-6 text-slate-300">
                        Messaging is being switched on. Until then, email{' '}
                        <a
                          className="font-semibold text-plasma underline"
                          href={`mailto:${siteConfig.email}`}
                        >
                          {siteConfig.email}
                        </a>{' '}
                        or book a call.
                      </p>
                    )}
                  </section>

                  {/* 3. Updates from the Studio */}
                  <section
                    id="updates"
                    aria-labelledby="updates-heading"
                    className={cn(cardClass, 'scroll-mt-24')}
                  >
                    <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                      <h2
                        id="updates-heading"
                        className="font-display text-lg font-semibold text-silver"
                      >
                        Updates from the Studio
                      </h2>
                      <span className="font-mono text-[11px] uppercase tracking-[0.08em] text-muted">
                        Chronological log
                      </span>
                    </div>
                    {updates.length === 0 ? (
                      <p className="text-sm leading-6 text-muted">
                        No updates yet. Progress notes, previews, and launch
                        news will show up here.
                      </p>
                    ) : (
                      <ol className="ml-2 space-y-5 border-l border-white/15 pl-5">
                        {updates.map((update) => (
                          <li key={update.id} className="relative">
                            <span
                              aria-hidden="true"
                              className={cn(
                                'absolute -left-[25px] top-1.5 h-2 w-2 rounded-full ring-4 ring-card',
                                update.kind === 'launch' ||
                                  update.kind === 'milestone'
                                  ? 'bg-emerald'
                                  : update.kind === 'update'
                                    ? 'bg-electric'
                                    : 'bg-steel',
                              )}
                            />
                            <div className="flex flex-col gap-1 sm:flex-row sm:items-baseline sm:justify-between">
                              <h3 className="text-sm font-semibold text-silver">
                                {update.title}
                              </h3>
                              <span className="shrink-0 font-mono text-xs tabular-nums text-muted">
                                {formatDate(update.created_at)}
                              </span>
                            </div>
                            <p className="mt-0.5 font-mono text-[10px] uppercase tracking-[0.08em] text-steel">
                              {UPDATE_KIND_LABELS[update.kind]}
                              {projects.length > 1 &&
                                ` · ${projectNames.get(update.project_id) ?? ''}`}
                            </p>
                            <p className="mt-2 whitespace-pre-line text-sm leading-6 text-slate-300">
                              {update.body}
                            </p>
                          </li>
                        ))}
                      </ol>
                    )}
                  </section>

                  {/* 4. Change Requests List */}
                  <section
                    id="requests"
                    aria-labelledby="requests-heading"
                    className={cn(cardClass, 'scroll-mt-24')}
                  >
                    <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                      <h2
                        id="requests-heading"
                        className="font-display text-lg font-semibold text-silver"
                      >
                        Change Requests
                      </h2>
                      <span
                        className={cn(
                          'inline-flex items-center gap-1.5 rounded border px-2 py-0.5 font-mono text-[11px] font-medium uppercase tracking-[0.06em]',
                          openRequests > 0
                            ? 'border-electric/35 bg-electric/15 text-blue-200'
                            : 'border-emerald/35 bg-emerald/10 text-emerald',
                        )}
                      >
                        <span
                          aria-hidden="true"
                          className={cn(
                            'h-1.5 w-1.5 rounded-full',
                            openRequests > 0 ? 'bg-electric' : 'bg-emerald',
                          )}
                        />
                        {openRequests} open
                      </span>
                    </div>
                    {requests.length === 0 ? (
                      <p className="text-sm leading-6 text-muted">
                        Nothing requested yet. Use &ldquo;Request a
                        change&rdquo; and it will be tracked here from received
                        to done.
                      </p>
                    ) : (
                      <ul className="divide-y divide-white/[0.08]">
                        {requests.map((request) => (
                          <li
                            key={request.id}
                            className="py-3.5 first:pt-0 last:pb-0"
                          >
                            <div className="flex flex-wrap items-start justify-between gap-3">
                              <div className="min-w-0">
                                <h3 className="text-sm font-semibold text-silver">
                                  {request.title}
                                </h3>
                                <p className="mt-0.5 font-mono text-xs text-muted">
                                  Sent {formatDate(request.created_at)} ·{' '}
                                  Priority: {PRIORITY_LABELS[request.priority]}
                                  {projects.length > 1 &&
                                    ` · ${projectNames.get(request.project_id) ?? ''}`}
                                </p>
                              </div>
                              <span
                                className={cn(
                                  'shrink-0 rounded border px-2 py-0.5 font-mono text-[11px] font-medium uppercase tracking-[0.06em]',
                                  requestTone[request.status],
                                )}
                              >
                                {REQUEST_STATUS_LABELS[request.status]}
                              </span>
                            </div>
                            <p className="mt-2 line-clamp-3 whitespace-pre-line text-sm leading-6 text-slate-300">
                              {request.details}
                            </p>
                            {request.studio_note && (
                              <p className="mt-2.5 rounded-lg border border-emerald/25 bg-emerald/[0.06] px-3 py-2 text-xs leading-5 text-slate-200">
                                <span className="font-mono font-semibold uppercase tracking-[0.06em] text-emerald">
                                  Studio note:{' '}
                                </span>
                                {request.studio_note}
                              </p>
                            )}
                          </li>
                        ))}
                      </ul>
                    )}
                  </section>

                  {/* 5. Shared Files List */}
                  <section
                    id="files"
                    aria-labelledby="files-heading"
                    className={cn(cardClass, 'scroll-mt-24')}
                  >
                    <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                      <h2
                        id="files-heading"
                        className="font-display text-lg font-semibold text-silver"
                      >
                        Shared Files
                      </h2>
                      <span className="font-mono text-[11px] uppercase tracking-[0.08em] text-muted">
                        {files.length} {files.length === 1 ? 'file' : 'files'}
                      </span>
                    </div>
                    {files.length === 0 ? (
                      <p className="text-sm leading-6 text-muted">
                        Logos, photos, copy, and documents you share, plus
                        anything the studio sends you, will be listed here.
                      </p>
                    ) : (
                      <ul className="divide-y divide-white/[0.08]">
                        {files.map((file) => {
                          const kind = mediaKind(file.file_name);
                          return (
                            <li
                              key={file.id}
                              className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-0 last:pb-0"
                            >
                              <div className="flex min-w-0 items-center gap-3">
                                <span
                                  aria-hidden="true"
                                  className={cn(
                                    'flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-white/10 bg-void/70',
                                    kind === 'video'
                                      ? 'text-plasma'
                                      : kind === 'still'
                                        ? 'text-emerald'
                                        : 'text-electric',
                                  )}
                                >
                                  <FilesIcon className="h-4 w-4" />
                                </span>
                                <div className="min-w-0">
                                  <p className="truncate text-sm font-medium text-silver">
                                    {file.file_name}
                                  </p>
                                  <p className="mt-0.5 font-mono text-xs text-muted">
                                    {file.uploaded_by === 'studio'
                                      ? 'Studio'
                                      : 'You'}{' '}
                                    · {formatBytes(file.size_bytes)} ·{' '}
                                    {formatDate(file.created_at)}
                                    {file.note ? ` · ${file.note}` : ''}
                                  </p>
                                </div>
                              </div>
                              {file.downloadUrl ? (
                                <a
                                  href={file.downloadUrl}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-lg border border-white/15 bg-white/[0.05] px-3 py-1.5 text-xs font-semibold text-silver transition hover:border-plasma/50 hover:text-plasma focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-plasma"
                                >
                                  <DownloadIcon className="h-3.5 w-3.5" />
                                  <span>Download</span>
                                  <span className="sr-only">
                                    {' '}
                                    {file.file_name}
                                  </span>
                                </a>
                              ) : (
                                <span className="font-mono text-xs text-steel">
                                  Unavailable
                                </span>
                              )}
                            </li>
                          );
                        })}
                      </ul>
                    )}
                  </section>
                </div>

                {/* RIGHT COLUMN (Rail: 4 cols) */}
                <aside
                  className="min-w-0 space-y-5 lg:col-span-4"
                  aria-label="Client actions and site status"
                >
                  {/* 1. Request a Change Form */}
                  {projects.length > 0 && activeProject && (
                    <section
                      id="request-change"
                      aria-labelledby="request-change-heading"
                      className={cn(cardClass, 'scroll-mt-24')}
                    >
                      <h2
                        id="request-change-heading"
                        className="font-display text-lg font-semibold text-silver"
                      >
                        Request a Change
                      </h2>
                      <PortalForm
                        action={submitChangeRequest}
                        submitLabel="Submit request"
                        variant="plasma"
                        fullWidthSubmit
                        className="mt-4"
                      >
                        <ProjectPickerField
                          projects={projects}
                          selectedProjectId={activeProject.id}
                        />
                        <label className={portalLabelClass}>
                          Title
                          <input
                            name="title"
                            required
                            minLength={3}
                            maxLength={PORTAL_LIMITS.titleChars}
                            placeholder="e.g. Update hours on the contact page"
                            className={fieldClass}
                          />
                        </label>
                        <label className={portalLabelClass}>
                          Description
                          <textarea
                            name="details"
                            required
                            minLength={10}
                            maxLength={PORTAL_LIMITS.detailsChars}
                            rows={4}
                            placeholder="New wording, what to replace, anything we should know..."
                            className={fieldClass}
                          />
                        </label>
                        <label className={portalLabelClass}>
                          Page link{' '}
                          <span className="font-sans normal-case tracking-normal text-steel">
                            (optional)
                          </span>
                          <input
                            name="pageUrl"
                            type="url"
                            inputMode="url"
                            placeholder="https://"
                            className={fieldClass}
                          />
                        </label>
                        <label className={portalLabelClass}>
                          Priority
                          <select
                            name="priority"
                            defaultValue="normal"
                            className={fieldClass}
                          >
                            <option value="low">
                              Low: whenever convenient
                            </option>
                            <option value="normal">Normal</option>
                            <option value="high">High</option>
                            {premium && (
                              <option value="urgent">Urgent (premium)</option>
                            )}
                          </select>
                        </label>
                        <label className={portalLabelClass}>
                          Attachments{' '}
                          <span className="font-sans normal-case tracking-normal text-steel">
                            (optional, up to {PORTAL_LIMITS.filesPerSubmission})
                          </span>
                          <input
                            name="attachments"
                            type="file"
                            multiple
                            accept={UPLOAD_ACCEPT}
                            className={cn(
                              fieldClass,
                              'file:mr-3 file:rounded-md file:border-0 file:bg-white/10 file:px-3 file:py-1 file:text-xs file:font-semibold file:text-silver',
                            )}
                          />
                        </label>
                      </PortalForm>
                    </section>
                  )}

                  {/* 2. Media and Uploads Center */}
                  {projects.length > 0 && activeProject && (
                    <section
                      id="upload-files"
                      aria-labelledby="upload-heading"
                      className={cn(cardClass, 'scroll-mt-24')}
                    >
                      <div className="mb-4 flex items-center justify-between gap-2">
                        <h2
                          id="upload-heading"
                          className="font-display text-lg font-semibold text-silver"
                        >
                          Media and uploads center
                        </h2>
                        <span className="font-mono text-[10px] uppercase tracking-[0.08em] text-muted">
                          Media queue
                        </span>
                      </div>
                      <PortalForm
                        action={uploadClientFiles}
                        submitLabel="Upload files"
                        busyLabel="Uploading…"
                        variant="plasma"
                        fullWidthSubmit
                      >
                        <ProjectPickerField
                          projects={projects}
                          selectedProjectId={activeProject.id}
                        />
                        <MediaUploader />
                        <label className={portalLabelClass}>
                          Upload note{' '}
                          <span className="font-sans normal-case tracking-normal text-steel">
                            (optional)
                          </span>
                          <input
                            name="note"
                            maxLength={PORTAL_LIMITS.noteChars}
                            placeholder="Add context for these assets..."
                            className={fieldClass}
                          />
                        </label>
                      </PortalForm>
                    </section>
                  )}

                  {/* 3. SiteHub Panels: Website, Site Wellness, Data Analytics, Shared Folder */}
                  {activeProject && (
                    <SiteHubPanels
                      project={activeProject}
                      insight={insights[activeProject.id]}
                      showProjectTag={projects.length > 1}
                    />
                  )}

                  {/* 4. Book Time CTA */}
                  <BookingModal
                    label={
                      <>
                        <CalendarIcon className="h-4 w-4" />
                        <span>Book time</span>
                      </>
                    }
                    className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-plasma px-4 py-3 font-display text-sm font-semibold text-void shadow-[0_0_24px_rgba(0,240,255,0.22)] transition hover:bg-plasma/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-plasma focus-visible:ring-offset-2 focus-visible:ring-offset-void"
                  />

                  {/* 5. Talk to a Person Card */}
                  <section
                    id="support"
                    aria-labelledby="support-heading"
                    className={cn(
                      cardClass,
                      premium && 'aether-card--coral',
                      'scroll-mt-24',
                    )}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <h2
                        id="support-heading"
                        className="font-display text-base font-semibold text-silver"
                      >
                        Talk to a person
                      </h2>
                      <span
                        className={cn(
                          'font-mono text-[10px] uppercase tracking-[0.08em]',
                          premium ? 'text-coral' : 'text-emerald',
                        )}
                      >
                        {premium ? 'Premium support' : 'Direct support'}
                      </span>
                    </div>
                    <p className="mt-1.5 text-xs leading-5 text-muted">
                      Direct line to Fee The Developer.
                    </p>
                    <div className="mt-4 space-y-2.5">
                      <a
                        className="flex items-center gap-2.5 rounded-lg px-1 py-1 font-mono text-xs text-silver transition hover:text-plasma focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-plasma"
                        href={`mailto:${siteConfig.email}`}
                      >
                        <MailIcon className="h-4 w-4 shrink-0 text-plasma" />
                        <span className="truncate">{siteConfig.email}</span>
                      </a>
                      <a
                        className="flex items-center gap-2.5 rounded-lg px-1 py-1 font-mono text-xs text-silver transition hover:text-plasma focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-plasma"
                        href={`tel:${siteConfig.phone}`}
                      >
                        <PhoneIcon className="h-4 w-4 shrink-0 text-plasma" />
                        <span>{siteConfig.phoneDisplay}</span>
                      </a>
                      <a
                        className="flex items-center gap-2.5 rounded-lg px-1 py-1 font-mono text-xs text-emerald transition hover:text-silver focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-plasma"
                        href={siteConfig.whatsappUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        <MessagesIcon className="h-4 w-4 shrink-0 text-emerald" />
                        <span>WhatsApp</span>
                        <span className="sr-only">(opens in a new tab)</span>
                      </a>
                    </div>
                  </section>

                  <p className="px-1 text-xs leading-5 text-steel">
                    Signed in as {client.email}. Files are stored privately and
                    download links expire after 30 minutes.
                  </p>
                </aside>
              </div>
            </div>
          )}
        </div>
      </div>

      <PortalTabBar
        newMessages={newMessages}
        activeTab={view === 'messages' ? 'messages' : activeTab}
        onSelectTab={handleMobileTab}
      />
    </main>
  );
}
