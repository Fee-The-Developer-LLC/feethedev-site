'use client';

import { useMemo, useState } from 'react';

import { sendClientMessage } from '@/app/dashboard/actions';
import type { PortalClientRow, PortalProjectRow } from '@/lib/db/types';
import type { PortalThread } from '@/lib/portal/server';
import { PROJECT_STAGES } from '@/lib/portal/shared';
import { siteConfig } from '@/lib/site-config';
import { cn } from '@/lib/utils';

import { MessageThread } from './MessageThread';
import { PortalForm, fieldClass, portalLabelClass } from './PortalForm';
import {
  ArrowIcon,
  SearchIcon,
  SendIcon,
  TerminalIcon,
  UploadCloudIcon,
} from './PortalIcons';

const shortTimeFormat = new Intl.DateTimeFormat('en-US', {
  month: 'short',
  day: 'numeric',
  timeZone: 'America/Chicago',
});

type ChannelKey = 'all' | 'general' | string;

type ChannelItem = {
  id: ChannelKey;
  title: string;
  subtitle: string;
  tag: string;
  latestBody: string | null;
  latestAt: string | null;
  unread: number;
  count: number;
};

const panelClass =
  'rounded-xl border border-white/[0.08] bg-card/85 backdrop-blur-md';

/**
 * Dedicated Stitch Messages split-pane workspace (12-column split: left
 * channel/topic list derived strictly from the client's real projects and
 * messages + right conversation stream & keyboard-friendly composer).
 */
export function MessagesWorkspace({
  client,
  greetingName,
  projects,
  thread,
  projectNames,
  newMessages,
  onBackToOverview,
  onGoToMedia,
}: {
  client: PortalClientRow;
  greetingName: string;
  projects: PortalProjectRow[];
  thread: PortalThread;
  projectNames: Map<string, string>;
  newMessages: number;
  onBackToOverview: () => void;
  onGoToMedia: () => void;
}) {
  const [selectedChannel, setSelectedChannel] = useState<ChannelKey>('all');
  const [query, setQuery] = useState('');

  const channels = useMemo<ChannelItem[]>(() => {
    const allLatest = thread.messages[0] ?? null;
    const list: ChannelItem[] = [
      {
        id: 'all',
        title: 'All Studio Messages',
        subtitle: client.company
          ? `Fee The Developer · ${client.company}`
          : 'Fee The Developer · Direct studio channel',
        tag: thread.ready ? 'LIVE' : 'OFFLINE',
        latestBody: allLatest?.body ?? null,
        latestAt: allLatest?.created_at ?? null,
        unread: newMessages,
        count: thread.messages.length,
      },
    ];

    for (const project of projects) {
      const projectMessages = thread.messages.filter(
        (m) => m.project_id === project.id,
      );
      const latest = projectMessages[0] ?? null;
      const unread = projectMessages.filter(
        (m) => m.author === 'studio' && !m.read_at,
      ).length;
      const stageLabel =
        PROJECT_STAGES.find((s) => s.id === project.status)?.label ??
        project.status;
      list.push({
        id: project.id,
        title: project.name,
        subtitle: `Fee The Developer · ${project.name}`,
        tag: stageLabel.toUpperCase(),
        latestBody: latest?.body ?? null,
        latestAt: latest?.created_at ?? null,
        unread,
        count: projectMessages.length,
      });
    }

    const generalMessages = thread.messages.filter((m) => !m.project_id);
    if (generalMessages.length > 0 || projects.length > 1) {
      const latest = generalMessages[0] ?? null;
      const unread = generalMessages.filter(
        (m) => m.author === 'studio' && !m.read_at,
      ).length;
      list.push({
        id: 'general',
        title: 'General Channel',
        subtitle: 'Fee The Developer · Account & general questions',
        tag: 'GENERAL',
        latestBody: latest?.body ?? null,
        latestAt: latest?.created_at ?? null,
        unread,
        count: generalMessages.length,
      });
    }

    return list;
  }, [client.company, newMessages, projects, thread.messages, thread.ready]);

  const normalizedQuery = query.trim().toLowerCase();

  const visibleChannels = useMemo(() => {
    if (!normalizedQuery) return channels;
    return channels.filter(
      (channel) =>
        channel.title.toLowerCase().includes(normalizedQuery) ||
        (channel.latestBody?.toLowerCase().includes(normalizedQuery) ?? false),
    );
  }, [channels, normalizedQuery]);

  const activeChannel =
    channels.find((c) => c.id === selectedChannel) ?? channels[0];

  const filteredMessages = useMemo(() => {
    const byChannel =
      selectedChannel === 'all'
        ? thread.messages
        : selectedChannel === 'general'
          ? thread.messages.filter((m) => !m.project_id)
          : thread.messages.filter((m) => m.project_id === selectedChannel);

    if (!normalizedQuery) return byChannel;
    return byChannel.filter((m) =>
      m.body.toLowerCase().includes(normalizedQuery),
    );
  }, [normalizedQuery, selectedChannel, thread.messages]);

  const lockedProjectId =
    selectedChannel !== 'all' && selectedChannel !== 'general'
      ? selectedChannel
      : projects.length === 1
        ? projects[0].id
        : null;

  return (
    <div className="space-y-6">
      {siteConfig.studioNotice && (
        <p
          role="note"
          className="rounded-lg border border-plasma/30 bg-plasma/10 px-4 py-3 text-sm leading-6 text-silver"
        >
          {siteConfig.studioNotice}
        </p>
      )}
      {/* Compact Messages Header */}
      <section className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="font-mono text-[11px] font-medium uppercase tracking-[0.08em] text-muted">
            Client console {'//'} Messages
          </p>
          <div className="mt-1 flex flex-wrap items-center gap-3">
            <h1 className="font-display text-2xl font-semibold text-silver sm:text-[2rem] sm:leading-tight">
              Messages
            </h1>
            {newMessages > 0 && (
              <span className="rounded border border-plasma/35 bg-plasma/15 px-2 py-0.5 font-mono text-[11px] font-medium uppercase tracking-[0.08em] text-plasma">
                {newMessages} unread
              </span>
            )}
          </div>
          <p className="mt-1 text-sm text-muted">
            Welcome back, {greetingName} — direct studio channel with Fee The
            Developer.
          </p>
        </div>
        <button
          type="button"
          onClick={onBackToOverview}
          className="inline-flex min-h-10 w-fit items-center gap-2 rounded-lg border border-white/15 bg-card/85 px-3.5 py-2 text-xs font-semibold text-silver transition hover:border-plasma/50 hover:text-plasma focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-plasma"
        >
          <span aria-hidden="true">←</span>
          <span>Back to overview</span>
        </button>
      </section>

      {/* 12-Column Split Workspace */}
      <section
        aria-label="Messages workspace"
        className="grid grid-cols-1 gap-6 lg:min-h-[38rem] lg:grid-cols-12"
      >
        {/* Left Thread / Channel List (4 cols) */}
        <div
          className={cn(
            panelClass,
            'flex flex-col overflow-hidden lg:col-span-4',
          )}
        >
          <div className="border-b border-white/[0.08] p-4">
            <label htmlFor="portal-channel-search" className="sr-only">
              Filter channels or messages
            </label>
            <div className="relative">
              <SearchIcon className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-steel" />
              <input
                id="portal-channel-search"
                type="search"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Filter studio channels..."
                className="w-full rounded-lg border border-white/10 bg-void/90 py-2 pl-9 pr-3 text-sm text-silver placeholder:text-steel focus:border-plasma/70 focus:outline-none focus:ring-2 focus:ring-plasma/30"
              />
            </div>
          </div>

          <div className="flex items-center justify-between px-4 pb-2 pt-3">
            <span className="font-mono text-[11px] uppercase tracking-[0.08em] text-muted">
              Studio channels
            </span>
            <span className="font-mono text-[11px] tabular-nums text-steel">
              {visibleChannels.length} active
            </span>
          </div>

          <div
            role="listbox"
            aria-label="Studio channels"
            className="flex flex-1 flex-col gap-1 overflow-y-auto p-2"
          >
            {visibleChannels.length === 0 ? (
              <p className="px-3 py-4 text-xs text-muted">
                No channels match &ldquo;{query}&rdquo;.
              </p>
            ) : (
              visibleChannels.map((channel) => {
                const isSelected = channel.id === activeChannel.id;
                return (
                  <button
                    key={channel.id}
                    type="button"
                    role="option"
                    aria-selected={isSelected}
                    onClick={() => setSelectedChannel(channel.id)}
                    className={cn(
                      'w-full rounded-lg border p-3 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-plasma',
                      isSelected
                        ? 'border-plasma/35 bg-white/[0.06]'
                        : 'border-transparent bg-transparent hover:bg-white/[0.04]',
                    )}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex min-w-0 items-center gap-2">
                        <span
                          aria-hidden="true"
                          className={cn(
                            'h-2 w-2 shrink-0 rounded-full',
                            channel.unread > 0 || isSelected
                              ? 'bg-plasma'
                              : 'bg-white/20',
                          )}
                        />
                        <span className="truncate font-display text-sm font-semibold text-silver">
                          {channel.title}
                        </span>
                      </div>
                      {channel.latestAt && (
                        <span className="shrink-0 font-mono text-[11px] tabular-nums text-steel">
                          {shortTimeFormat.format(new Date(channel.latestAt))}
                        </span>
                      )}
                    </div>
                    <p className="mt-1 line-clamp-2 pl-4 text-xs leading-5 text-muted">
                      {channel.latestBody ?? 'No messages in this channel yet.'}
                    </p>
                    <div className="mt-2 flex items-center justify-between pl-4">
                      <span className="font-mono text-[10px] uppercase tracking-[0.08em] text-emerald">
                        {channel.tag}
                      </span>
                      {channel.unread > 0 ? (
                        <span className="rounded bg-plasma/15 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-plasma">
                          {channel.unread}
                        </span>
                      ) : (
                        <span className="font-mono text-[10px] tabular-nums text-steel">
                          {channel.count}
                        </span>
                      )}
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>

        {/* Right Conversation Pane (8 cols) */}
        <div
          className={cn(
            panelClass,
            'flex flex-col justify-between overflow-hidden lg:col-span-8',
          )}
        >
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.08] bg-white/[0.02] px-6 py-4">
            <div className="flex min-w-0 items-center gap-3">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-white/10 bg-white/[0.05] text-plasma">
                <TerminalIcon className="h-5 w-5" />
              </span>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="truncate font-display text-base font-semibold text-silver">
                    {activeChannel.title}
                  </h2>
                  <span
                    className={cn(
                      'rounded border px-2 py-0.5 font-mono text-[10px] font-medium uppercase tracking-[0.08em]',
                      thread.ready
                        ? 'border-emerald/35 bg-emerald/10 text-emerald'
                        : 'border-coral/35 bg-coral/10 text-coral',
                    )}
                  >
                    {thread.ready ? 'Connected' : 'Setting up'}
                  </span>
                </div>
                <p className="truncate text-xs text-muted">
                  {activeChannel.subtitle}
                </p>
              </div>
            </div>
            <a
              href={siteConfig.whatsappUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-white/10 bg-void/70 px-3 py-1.5 font-mono text-[11px] uppercase tracking-[0.06em] text-emerald transition hover:border-emerald/40 hover:bg-emerald/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-plasma"
            >
              <span>WhatsApp</span>
              <ArrowIcon className="h-3.5 w-3.5" />
              <span className="sr-only">(opens in a new tab)</span>
            </a>
          </div>

          {thread.ready ? (
            <>
              <div className="flex-1 px-6 py-4">
                <MessageThread
                  messages={filteredMessages}
                  viewer="client"
                  clientLabel={client.display_name}
                  projectNames={projectNames}
                  maxHeightClass="max-h-[28rem]"
                  emptyText={
                    normalizedQuery
                      ? `No messages match "${query}".`
                      : 'No messages yet. Say hello or ask anything about your project.'
                  }
                />
              </div>

              <div className="border-t border-white/[0.08] bg-white/[0.02] px-6 py-4">
                <PortalForm
                  action={sendClientMessage}
                  submitLabel="Send"
                  busyLabel="Sending…"
                  variant="plasma"
                  submitOnModEnter
                  footerHint="⌘ + ENTER TO SEND"
                  submitIcon={<SendIcon className="h-4 w-4" />}
                >
                  {lockedProjectId ? (
                    <input
                      type="hidden"
                      name="projectId"
                      value={lockedProjectId}
                    />
                  ) : selectedChannel === 'general' ? (
                    <input type="hidden" name="projectId" value="" />
                  ) : (
                    projects.length > 1 && (
                      <label className={portalLabelClass}>
                        Project topic
                        <select
                          name="projectId"
                          defaultValue=""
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
                    )
                  )}
                  <label className={portalLabelClass}>
                    Message
                    <textarea
                      name="body"
                      required
                      maxLength={4000}
                      rows={3}
                      placeholder="Write a message to Fee The Developer studio..."
                      className={cn(fieldClass, 'resize-y')}
                    />
                  </label>
                </PortalForm>
                {projects.length > 0 && (
                  <div className="mt-3 flex items-center justify-between gap-2 border-t border-white/[0.06] pt-3">
                    <span className="text-xs text-steel">
                      Need to share videos, photos, or documents?
                    </span>
                    <button
                      type="button"
                      onClick={onGoToMedia}
                      className="inline-flex items-center gap-1.5 font-mono text-[11px] font-medium uppercase tracking-[0.06em] text-plasma hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-plasma"
                    >
                      <UploadCloudIcon className="h-3.5 w-3.5" />
                      <span>Open media center</span>
                    </button>
                  </div>
                )}
              </div>
            </>
          ) : (
            <div className="px-6 py-8">
              <p className="text-sm leading-7 text-slate-300">
                Messaging is being switched on. Until then, email{' '}
                <a
                  className="font-semibold text-plasma underline"
                  href={`mailto:${siteConfig.email}`}
                >
                  {siteConfig.email}
                </a>{' '}
                or book a call from Overview.
              </p>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
