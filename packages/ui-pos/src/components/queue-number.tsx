import { cn } from '../lib/cn';

export interface QueueNumberProps {
  /** The call number as printed, for example "045" or "P01-12". */
  value: string;
  /** Label above it, for example "Số thứ tự". */
  label: string;
  size?: 'md' | 'lg';
  className?: string;
}

/** The large call number after payment (POS-09). */
export function QueueNumber({ value, label, size = 'lg', className }: QueueNumberProps) {
  return (
    <div className={cn('flex flex-col items-center gap-1', className)}>
      <span className="text-text-muted text-base font-medium">{label}</span>
      <span
        className={cn(
          'text-primary-text font-bold tabular-nums',
          size === 'lg' ? 'text-3xl sm:text-5xl' : 'text-2xl',
        )}
      >
        {value}
      </span>
    </div>
  );
}
