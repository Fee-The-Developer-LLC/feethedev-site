import type { PortalMessageRow } from '@/lib/db/types';
import { cn } from '@/lib/utils';

const timeFormat = new Intl.DateTimeFormat('en-US', {
  hour: 'numeric',
  minute: '2-digit',
  timeZone: 'America/Chicago',
});

const dayKeyFormat = new Intl.DateTimeFormat('en-CA', {
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  timeZone: 'America/Chicago',
});

const dayLabelFormat = new Intl.DateTimeFormat('en-US', {
  month: 'short',
  day: 'numeric',
  year: 'numeric',
  timeZone: 'America/Chicago',
});

function dayKey(iso: string): string {
  return dayKeyFormat.format(new Date(iso));
}

/**
 * One client's conversation with the studio, as structured console messages.
 *
 * `messages` comes newest first. The list uses flex-col-reverse so the newest
 * message sits at the bottom and the scroll box opens there without any
 * client script, while screen readers hear the newest message first.
 */
export function MessageThread({
  messages,
  viewer,
  clientLabel,
  projectNames,
  emptyText,
  className,
  maxHeightClass = 'max-h-[28rem]',
}: {
  messages: PortalMessageRow[];
  viewer: 'client' | 'studio';
  clientLabel: string;
  projectNames: Map<string, string>;
  emptyText: string;
  className?: string;
  maxHeightClass?: string;
}) {
  if (messages.length === 0) {
    return (
      <div className="mt-4 rounded-xl border border-white/[0.07] bg-void/60 px-4 py-6 text-center">
        <p className="text-sm leading-6 text-muted">{emptyText}</p>
      </div>
    );
  }

  return (
    <ol
      aria-label="Messages, newest first"
      className={cn(
        'mt-4 flex flex-col-reverse gap-4 overflow-y-auto pr-1',
        maxHeightClass,
        className,
      )}
    >
      {messages.map((message, index) => {
        const mine = message.author === viewer;
        const unread = !mine && !message.read_at;
        const project = message.project_id
          ? projectNames.get(message.project_id)
          : undefined;
        const isStudio = message.author === 'studio';
        const author = isStudio
          ? 'Fee The Developer'
          : viewer === 'client'
            ? 'You'
            : clientLabel;
        const currentDay = dayKey(message.created_at);
        const olderMessage = messages[index + 1];
        const showDateDivider =
          !olderMessage || dayKey(olderMessage.created_at) !== currentDay;

        return (
          <li key={message.id} className="space-y-3">
            {showDateDivider && (
              <div className="flex items-center gap-3 pt-1">
                <span
                  aria-hidden="true"
                  className="h-px flex-1 bg-white/[0.08]"
                />
                <span className="font-mono text-[11px] font-medium uppercase tracking-[0.08em] text-steel">
                  {dayLabelFormat.format(new Date(message.created_at))}
                </span>
                <span
                  aria-hidden="true"
                  className="h-px flex-1 bg-white/[0.08]"
                />
              </div>
            )}
            <div
              className={cn(
                'flex flex-col gap-1.5',
                mine ? 'items-end' : 'items-start',
              )}
            >
              <div
                className={cn(
                  'flex flex-wrap items-center gap-2 text-xs',
                  mine && 'flex-row-reverse',
                )}
              >
                <span className="font-medium text-silver">{author}</span>
                <span
                  className={cn(
                    'rounded px-1.5 py-0.5 font-mono text-[10px] font-medium uppercase tracking-[0.08em]',
                    isStudio
                      ? 'border border-plasma/30 bg-plasma/10 text-plasma'
                      : 'border border-electric/30 bg-electric/15 text-blue-200',
                  )}
                >
                  {isStudio ? 'Studio' : 'Client'}
                </span>
                <span className="font-mono text-[11px] tabular-nums text-steel">
                  {timeFormat.format(new Date(message.created_at))}
                </span>
                {project && (
                  <span className="rounded border border-white/10 bg-white/[0.04] px-1.5 py-0.5 font-mono text-[10px] text-muted">
                    {project}
                  </span>
                )}
                {unread && (
                  <span className="rounded border border-emerald/35 bg-emerald/15 px-1.5 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-[0.08em] text-emerald">
                    New
                  </span>
                )}
              </div>
              <div
                className={cn(
                  'max-w-[90%] rounded-xl border px-4 py-3 sm:max-w-[82%]',
                  mine
                    ? 'rounded-tr-sm border-electric/30 bg-electric/[0.12]'
                    : 'rounded-tl-sm border-white/[0.09] bg-void/85',
                )}
              >
                <p className="whitespace-pre-line break-words text-sm leading-6 text-silver">
                  {message.body}
                </p>
              </div>
            </div>
          </li>
        );
      })}
    </ol>
  );
}
