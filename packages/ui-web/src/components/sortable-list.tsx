import {
  closestCenter,
  DndContext,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
} from '@dnd-kit/core';
import {
  arrayMove,
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { useTranslation } from 'react-i18next';

import { cn } from '../lib/cn';
import { Icon } from './icon';

import type { Announcements, DragEndEvent, UniqueIdentifier } from '@dnd-kit/core';
import type { ReactNode } from 'react';

/** What a row of `SortableList` gets to render itself. */
export interface SortableRowProps {
  /** The drag handle: a button that also moves the row with Space and the arrow keys. */
  handle: ReactNode;
  isDragging: boolean;
}

export interface SortableListProps<T> {
  items: readonly T[];
  getId: (item: T) => string;
  /** Name read out by screen readers and on the handle ("Move Drinks"). */
  getLabel: (item: T) => string;
  /** Called once a row is dropped at a new place, with every id in the new order. */
  onReorder: (ids: string[]) => void;
  renderItem: (item: T, row: SortableRowProps) => ReactNode;
  /** No dragging, for example while the new order is being saved or without permission. */
  disabled?: boolean;
  /** Names the list for screen readers. */
  label: string;
  className?: string;
}

interface SortableRowItemProps {
  id: string;
  label: string;
  disabled: boolean;
  children: (row: SortableRowProps) => ReactNode;
}

function SortableRowItem({ id, label, disabled, children }: SortableRowItemProps) {
  const { t } = useTranslation('common');
  const {
    attributes,
    listeners,
    setNodeRef,
    setActivatorNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id, disabled });
  const handle = (
    <button
      ref={setActivatorNodeRef}
      type="button"
      aria-label={t('sortable.handle', { name: label })}
      disabled={disabled}
      className={cn(
        'text-text-subtle hover:text-text-muted flex h-9 w-6 shrink-0 items-center justify-center rounded-sm',
        'focus-visible:outline-ring focus-visible:outline-2',
        disabled ? 'cursor-not-allowed opacity-40' : 'cursor-grab active:cursor-grabbing',
      )}
      {...attributes}
      {...listeners}
    >
      <Icon name="grip" size={20} />
    </button>
  );
  return (
    <li
      ref={setNodeRef}
      // The position while dragging is computed per frame by dnd-kit; there is no token for it.
      // eslint-disable-next-line no-restricted-syntax -- runtime drag transform, not a design value
      style={{ transform: CSS.Translate.toString(transform), transition }}
      className={cn('relative list-none', isDragging ? 'z-dropdown' : '')}
    >
      {children({ handle, isDragging })}
    </li>
  );
}

/**
 * A vertical list reordered by dragging the handle of a row, with the mouse, by touch, or with
 * the keyboard (Space to pick up, arrows to move, Space to drop, Escape to cancel). Moves are
 * read out to screen readers. The parent keeps the order and saves it in `onReorder`.
 */
export function SortableList<T>({
  items,
  getId,
  getLabel,
  onReorder,
  renderItem,
  disabled = false,
  label,
  className,
}: SortableListProps<T>) {
  const { t } = useTranslation('common');
  const sensors = useSensors(
    // A short distance before dragging starts keeps clicks on the handle from moving rows.
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );
  const ids = items.map(getId);
  const labelOf = (id: UniqueIdentifier): string => {
    const item = items.find((candidate) => getId(candidate) === id);
    return item === undefined ? '' : getLabel(item);
  };
  const positionOf = (id: UniqueIdentifier | undefined): number =>
    id === undefined ? 0 : ids.indexOf(String(id)) + 1;
  const announcements: Announcements = {
    onDragStart: ({ active }) =>
      t('sortable.pickedUp', { name: labelOf(active.id), position: positionOf(active.id) }),
    onDragOver: ({ active, over }) =>
      over
        ? t('sortable.movedTo', { name: labelOf(active.id), position: positionOf(over.id) })
        : undefined,
    onDragEnd: ({ active, over }) =>
      t('sortable.dropped', {
        name: labelOf(active.id),
        position: positionOf(over?.id ?? active.id),
      }),
    onDragCancel: ({ active }) => t('sortable.cancelled', { name: labelOf(active.id) }),
  };

  const handleDragEnd = ({ active, over }: DragEndEvent) => {
    if (!over || active.id === over.id) {
      return;
    }
    const from = ids.indexOf(String(active.id));
    const to = ids.indexOf(String(over.id));
    if (from >= 0 && to >= 0) {
      onReorder(arrayMove(ids, from, to));
    }
  };

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={closestCenter}
      onDragEnd={handleDragEnd}
      accessibility={{
        announcements,
        screenReaderInstructions: { draggable: t('sortable.instructions') },
      }}
    >
      <SortableContext items={ids} strategy={verticalListSortingStrategy}>
        <ul aria-label={label} className={cn('flex flex-col', className)}>
          {items.map((item) => (
            <SortableRowItem
              key={getId(item)}
              id={getId(item)}
              label={getLabel(item)}
              disabled={disabled}
            >
              {(row) => renderItem(item, row)}
            </SortableRowItem>
          ))}
        </ul>
      </SortableContext>
    </DndContext>
  );
}
