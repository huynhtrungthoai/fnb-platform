import type { ReactNode } from 'react';

export interface ItemTotalsProps {
  /** "Tổng món cần làm". */
  title: string;
  /** "Gộp từ các phiếu chưa xong". */
  description?: string;
  /** Lines still to make, summed by name (KDS-23), most first. */
  items: readonly { name: string; quantity: number }[];
  /** Shown when nothing is left to make. */
  emptyLabel: string;
  /** Buttons under the list, for example "Báo tạm hết món" (KDS-26). */
  footer?: ReactNode;
}

/** The aggregate column of the kitchen screen (KDS-23, mockup `kds-board`). */
export function ItemTotals({ title, description, items, emptyLabel, footer }: ItemTotalsProps) {
  return (
    <aside
      aria-label={title}
      className="border-border bg-bg-subtle max-w-dialog-sm flex w-full shrink-0 flex-col border-l"
    >
      <div className="flex flex-col gap-0.5 px-5 pt-5 pb-3">
        <h2 className="text-xl font-bold">{title}</h2>
        {description ? <span className="text-text-muted text-base">{description}</span> : null}
      </div>
      <ul className="flex-1 overflow-auto">
        {items.length === 0 ? (
          <li className="text-text-muted px-5 py-3 text-base">{emptyLabel}</li>
        ) : (
          items.map((item) => (
            <li
              key={item.name}
              className="border-border flex items-center gap-3 border-t px-5 py-3"
            >
              <span className="bg-bg-muted inline-flex min-h-12 min-w-12 items-center justify-center rounded-md text-2xl font-extrabold tabular-nums">
                {item.quantity}
              </span>
              <span className="flex-1 text-lg font-semibold">{item.name}</span>
            </li>
          ))
        )}
      </ul>
      {footer ? (
        <div className="border-border flex flex-col gap-2 border-t p-4">{footer}</div>
      ) : null}
    </aside>
  );
}
