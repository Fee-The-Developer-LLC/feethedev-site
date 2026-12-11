import type { PortalMessageRow } from '@/lib/db/types';
import { cn } from '@/lib/utils';

const timeFormat = new Intl.DateTimeFormat('en-US', {
  month: 'short',
  day: 'numeric',
  hour: 'numeric',
  minute: '2-digit',
  timeZone: 'America/Chicago',
});

/**
 * One client's conversation with the studio, as chat bubbles.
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
}: {
  messages: PortalMessageRow[];
  viewer: 'client' | 'studio';
  clientLabel: string;
  projectNames: Map<string, string>;
  emptyText: string;
}) {
  if (messages.length === 0) {
    return <p className="mt-4 text-sm leading-7 text-slate-400">{emptyText}</p>;
  }

  return (
    <ol
      aria-label="Messages, newest first"
      className="mt-5 flex max-h-[28rem] flex-col-reverse gap-3 overflow-y-auto pr-1"
    >
      {messages.map((message) => {
        const mine = message.author === viewer;
        const unread = !mine && !message.read_at;
        const project = message.project_id
          ? projectNames.get(message.project_id)
          : undefined;
        const author =
          message.author === 'studio'
            ? 'Fee The Developer'
            : viewer === 'client'
              ? 'You'
              : clientLabel;
        return (
          <li
            key={message.id}
            className={cn('flex', mine ? 'justify-end' : 'justify-start')}
          >
            <div
              className={cn(
                'max-w-[85%] rounded-2xl border px-4 py-3',
                mine
                  ? 'border-electric/30 bg-electric/[0.12]'
                  : 'border-white/10 bg-black/30',
              )}
            >
              <p className="text-xs text-slate-400">
                <span className="font-semibold text-slate-200">{author}</span>
                {' · '}
                {timeFormat.format(new Date(message.created_at))}
                {project ? ` · ${project}` : ''}
                {unread && (
                  <span className="ml-2 rounded-full bg-greenglow/15 px-2 py-0.5 font-semibold text-greenglow">
                    New
                  </span>
                )}
              </p>
              <p className="mt-1.5 whitespace-pre-line break-words text-sm leading-6 text-slate-100">
                {message.body}
              </p>
            </div>
          </li>
        );
      })}
    </ol>
  );
}
