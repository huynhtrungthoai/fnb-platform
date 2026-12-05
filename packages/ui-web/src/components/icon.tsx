import {
  ArrowDownToLine,
  ArrowLeftRight,
  ArrowUpFromLine,
  Ban,
  BookOpen,
  ChartColumn,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronsUpDown,
  ClipboardList,
  CircleAlert,
  CircleCheck,
  Clock,
  Copy,
  CreditCard,
  Download,
  Ellipsis,
  FileText,
  Flame,
  Folder,
  GitCompare,
  GripVertical,
  History,
  House,
  ImageIcon,
  Inbox,
  Info,
  KeyRound,
  Languages,
  Layers,
  List,
  ListChecks,
  LoaderCircle,
  Lock,
  LockOpen,
  LogOut,
  Menu,
  Minus,
  Monitor,
  Moon,
  Package,
  Pencil,
  Plus,
  Printer,
  Receipt,
  RotateCcw,
  RotateCw,
  ScrollText,
  Search,
  ShieldCheck,
  SlidersHorizontal,
  Smartphone,
  StickyNote,
  Store,
  Sun,
  Tag,
  TrendingDown,
  TrendingUp,
  Trash2,
  TriangleAlert,
  Undo2,
  Upload,
  User,
  Users,
  Utensils,
  Wallet,
  X,
} from 'lucide-react';

import { cn } from '../lib/cn';

import type { LucideIcon } from 'lucide-react';

/**
 * The icons the platform uses, by stable name. Screens never import the icon library directly;
 * add an entry here when a new icon is needed (plans/03-design-system.md section 6).
 */
const ICONS = {
  'arrow-in': ArrowDownToLine,
  'arrow-out': ArrowUpFromLine,
  ban: Ban,
  box: Package,
  book: BookOpen,
  card: CreditCard,
  chart: ChartColumn,
  check: Check,
  'chevron-down': ChevronDown,
  'chevron-left': ChevronLeft,
  'chevron-right': ChevronRight,
  'chevrons-up-down': ChevronsUpDown,
  clipboard: ClipboardList,
  'circle-alert': CircleAlert,
  'circle-check': CircleCheck,
  clock: Clock,
  compare: GitCompare,
  copy: Copy,
  download: Download,
  device: Smartphone,
  edit: Pencil,
  file: FileText,
  flame: Flame,
  folder: Folder,
  grip: GripVertical,
  history: History,
  home: House,
  image: ImageIcon,
  inbox: Inbox,
  info: Info,
  key: KeyRound,
  languages: Languages,
  layers: Layers,
  list: List,
  'list-check': ListChecks,
  loader: LoaderCircle,
  lock: Lock,
  'log-out': LogOut,
  menu: Menu,
  minus: Minus,
  monitor: Monitor,
  moon: Moon,
  more: Ellipsis,
  note: StickyNote,
  plus: Plus,
  printer: Printer,
  receipt: Receipt,
  restore: RotateCcw,
  retry: RotateCw,
  'scroll-text': ScrollText,
  search: Search,
  shield: ShieldCheck,
  sliders: SlidersHorizontal,
  store: Store,
  sun: Sun,
  tag: Tag,
  transfer: ArrowLeftRight,
  trash: Trash2,
  'triangle-alert': TriangleAlert,
  'trending-down': TrendingDown,
  'trending-up': TrendingUp,
  undo: Undo2,
  unlock: LockOpen,
  upload: Upload,
  user: User,
  users: Users,
  utensils: Utensils,
  wallet: Wallet,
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
export function Icon({ name, size = 20, label, className }: IconProps) {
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
