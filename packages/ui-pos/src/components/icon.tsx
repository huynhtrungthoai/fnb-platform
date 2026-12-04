import {
  ArrowDownToLine,
  Ban,
  Bell,
  Circle,
  Flame,
  History,
  Undo2,
  Zap,
  ArrowUpFromLine,
  Banknote,
  Check,
  ChevronLeft,
  ChevronRight,
  CircleAlert,
  CircleCheck,
  Clock,
  CloudOff,
  CreditCard,
  Delete,
  Ellipsis,
  Inbox,
  Info,
  Languages,
  LayoutGrid,
  List,
  LoaderCircle,
  Lock,
  LogOut,
  Menu,
  Minus,
  Monitor,
  Moon,
  NotebookPen,
  Pencil,
  Percent,
  Plus,
  Printer,
  QrCode,
  Receipt,
  RefreshCw,
  RotateCw,
  Search,
  Settings,
  ShoppingBag,
  Store,
  Sun,
  Tag,
  Trash2,
  TriangleAlert,
  Truck,
  User,
  UserPlus,
  Users,
  UtensilsCrossed,
  Wallet,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';

import { cn } from '../lib/cn';

import type { LucideIcon } from 'lucide-react';

/**
 * The icons the platform uses, by stable name. Screens never import the icon library directly;
 * add an entry here when a new icon is needed (plans/03-design-system.md section 6).
 */
const ICONS = {
  backspace: Delete,
  ban: Ban,
  bell: Bell,
  circle: Circle,
  flame: Flame,
  history: History,
  undo: Undo2,
  zap: Zap,
  banknote: Banknote,
  card: CreditCard,
  check: Check,
  'chevron-left': ChevronLeft,
  'chevron-right': ChevronRight,
  'circle-alert': CircleAlert,
  'circle-check': CircleCheck,
  clock: Clock,
  'cloud-off': CloudOff,
  delivery: Truck,
  'dine-in': UtensilsCrossed,
  grid: LayoutGrid,
  inbox: Inbox,
  info: Info,
  languages: Languages,
  list: List,
  loader: LoaderCircle,
  lock: Lock,
  'log-out': LogOut,
  menu: Menu,
  minus: Minus,
  monitor: Monitor,
  moon: Moon,
  more: Ellipsis,
  note: NotebookPen,
  'pay-in': ArrowDownToLine,
  'pay-out': ArrowUpFromLine,
  pencil: Pencil,
  percent: Percent,
  plus: Plus,
  printer: Printer,
  qr: QrCode,
  receipt: Receipt,
  refresh: RefreshCw,
  retry: RotateCw,
  search: Search,
  settings: Settings,
  store: Store,
  sun: Sun,
  tag: Tag,
  takeaway: ShoppingBag,
  trash: Trash2,
  'triangle-alert': TriangleAlert,
  user: User,
  'user-plus': UserPlus,
  users: Users,
  wallet: Wallet,
  wifi: Wifi,
  'wifi-off': WifiOff,
  x: X,
} as const satisfies Record<string, LucideIcon>;

/** Name of an icon available in this component set. */
export type IconName = keyof typeof ICONS;

/** Icon size in px; the three sizes of the design system. */
export type IconSize = 16 | 20 | 24;

const SIZE_CLASSES: Record<IconSize, string> = {
  16: 'size-icon-sm',
  20: 'size-icon-md',
  24: 'size-icon-lg',
};

export interface IconProps {
  name: IconName;
  size?: IconSize;
  /** Accessible name. Leave it out when the icon sits next to text that says the same thing. */
  label?: string;
  className?: string;
}

/** An icon from the shared set, sized by token. Decorative unless `label` is given. */
export function Icon({ name, size = 24, label, className }: IconProps) {
  const Glyph = ICONS[name];
  return (
    <Glyph
      className={cn('shrink-0', SIZE_CLASSES[size], className)}
      aria-hidden={label ? undefined : true}
      aria-label={label}
      role={label ? 'img' : undefined}
    />
  );
}
