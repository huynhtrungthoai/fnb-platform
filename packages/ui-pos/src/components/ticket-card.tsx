import { cn } from '../lib/cn';
import { Icon } from './icon';
import { Spinner } from './spinner';

/** A line of a kitchen ticket, names already in the screen language. */
export interface TicketCardItem {
  id: string;
  quantity: number;
  name: string;
  /** Options on one line, for example "Size L · Không hành". */
  options?: string;
  note?: string | null;
  state: 'waiting' | 'preparing' | 'done' | 'cancelled';
  /** Accessible name of the line button, for example "2 Hotdog, chờ". */
  label: string;
}

export interface TicketCardProps {
  /** "#038". */
  number: string;
  /** "Ăn tại quán · gọi lúc 19:18". */
  meta: string;
  /** Waiting time, "14:20". */
  elapsed: string;
  /** `waiting` (yellow), `preparing` (orange), `late` (red head) (KDS-22); `done` on the history. */
  tone: 'waiting' | 'preparing' | 'late' | 'done';
  /** The state label of the head, for example "Chờ". */
  stateLabel: string;
  /** Under the head: a new ticket, a rush or a hold (KDS-12, 27). */
  flag?: { kind: 'new' | 'rush' | 'later' | 'warn'; label: string };
  items: readonly TicketCardItem[];
  /** Printed after the note text, for example "Ghi chú: …". */
  noteLabel: (note: string) => string;
  /** Shown on a cancelled line. */
  cancelledLabel: string;
  /** Tapping a line moves it on (KDS-21); without it the lines are read only. */
  onItemToggle?: (id: string) => void;
  /** The main button: start, finish, or undo on the history. */
  action?: { label: string; kind: 'start' | 'done' | 'undo'; onClick: () => void };
  busy?: boolean;
  /** Accessible name of the card. */
  label: string;
}

const HEADS: Record<TicketCardProps['tone'], string> = {
  waiting: 'bg-warning text-warning-fg',
  preparing: 'bg-accent text-accent-fg',
  late: 'bg-danger text-danger-fg',
  done: 'bg-success-subtle text-success-text',
};

const BORDERS: Record<TicketCardProps['tone'], string> = {
  waiting: 'border-warning',
  preparing: 'border-accent',
  late: 'border-danger',
  done: 'border-border',
};

const FLAGS: Record<NonNullable<TicketCardProps['flag']>['kind'], string> = {
  new: 'bg-success-subtle text-success-text',
  rush: 'bg-danger-subtle text-danger-text',
  later: 'bg-info-subtle text-info-text',
  warn: 'bg-warning-subtle text-warning-text',
};

const FLAG_ICONS = { new: 'bell', rush: 'zap', later: 'clock', warn: 'clock' } as const;

const ITEM_ICONS = {
  waiting: 'circle',
  preparing: 'clock',
  done: 'check',
  cancelled: 'ban',
} as const;

const ITEM_COLORS = {
  waiting: 'text-text-subtle',
  preparing: 'text-accent',
  done: 'text-success',
  cancelled: 'text-danger',
} as const;

/**
 * A kitchen ticket on the kitchen screen (mockup `kds-board`, spec `TicketCard`): call number,
 * waiting time and state in a coloured head, lines in large print with options and the note in
 * bold, a tap on a line moves it, one large button for the whole ticket. State is never shown by
 * colour alone: the head has its label and every line its icon.
 */
export function TicketCard({
  number,
  meta,
  elapsed,
  tone,
  stateLabel,
  flag,
  items,
  noteLabel,
  cancelledLabel,
  onItemToggle,
  action,
  busy = false,
  label,
}: TicketCardProps) {
  return (
    <article
      aria-label={label}
      className={cn(
        'bg-bg-subtle flex flex-col overflow-hidden rounded-lg border-2 shadow-sm',
        BORDERS[tone],
      )}
    >
      <div className={cn('flex items-start gap-2 px-4 py-3', HEADS[tone])}>
        <div className="flex min-w-0 flex-1 flex-col">
          <span className="text-3xl leading-tight font-extrabold tabular-nums">{number}</span>
          <span className="text-base font-semibold">{meta}</span>
        </div>
        <div className="flex flex-col items-end gap-1">
          <span className="text-2xl leading-tight font-extrabold tabular-nums">{elapsed}</span>
          <span className="text-sm font-bold uppercase">{stateLabel}</span>
        </div>
      </div>
      {flag ? (
        <div
          className={cn('flex items-center gap-2 px-4 py-2 text-base font-bold', FLAGS[flag.kind])}
        >
          <Icon name={FLAG_ICONS[flag.kind]} size={20} />
          {flag.label}
        </div>
      ) : null}
      <ul className="flex flex-1 flex-col">
        {items.map((item) => {
          const isOff = item.state === 'done' || item.state === 'cancelled';
          const body = (
            <>
              <span className={cn('mt-0.5 shrink-0', ITEM_COLORS[item.state])}>
                <Icon name={ITEM_ICONS[item.state]} size={24} />
              </span>
              <span className="flex min-w-0 flex-1 flex-col gap-0.5 text-left">
                <span
                  className={cn(
                    'text-xl font-semibold',
                    isOff ? 'text-text-subtle line-through' : 'text-text',
                  )}
                >
                  <span className="font-extrabold tabular-nums">{item.quantity}×</span> {item.name}
                </span>
                {item.options ? (
                  <span className="text-text-muted text-base">{item.options}</span>
                ) : null}
                {item.note ? (
                  <span className="text-danger-text text-lg font-extrabold">
                    {noteLabel(item.note)}
                  </span>
                ) : null}
                {item.state === 'cancelled' ? (
                  <span className="text-danger-text text-base font-bold uppercase">
                    {cancelledLabel}
                  </span>
                ) : null}
              </span>
            </>
          );
          return (
            <li key={item.id} className="border-border border-b">
              {onItemToggle && item.state !== 'cancelled' ? (
                <button
                  type="button"
                  aria-label={item.label}
                  disabled={busy}
                  onClick={() => {
                    onItemToggle(item.id);
                  }}
                  className="min-h-touch-pos focus-visible:outline-ring flex w-full items-start gap-3 px-4 py-3 focus-visible:outline-2 focus-visible:-outline-offset-2 disabled:opacity-60"
                >
                  {body}
                </button>
              ) : (
                <div aria-label={item.label} className="flex items-start gap-3 px-4 py-3">
                  {body}
                </div>
              )}
            </li>
          );
        })}
      </ul>
      {action ? (
        <div className="p-3">
          <button
            type="button"
            disabled={busy}
            onClick={action.onClick}
            className={cn(
              'min-h-touch-pos focus-visible:outline-ring inline-flex w-full items-center justify-center gap-2 rounded-md text-lg font-bold focus-visible:outline-2 focus-visible:outline-offset-2 disabled:opacity-60',
              action.kind === 'done'
                ? 'bg-success text-success-fg'
                : 'border-border-strong bg-bg text-text border',
            )}
          >
            {busy ? (
              <Spinner size="sm" />
            ) : (
              <Icon
                name={action.kind === 'undo' ? 'undo' : action.kind === 'done' ? 'check' : 'flame'}
                size={20}
              />
            )}
            {action.label}
          </button>
        </div>
      ) : null}
    </article>
  );
}
