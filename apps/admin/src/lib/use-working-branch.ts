import { useMe } from '@fnb/api-client';

import { resolveWorkingAccess } from './access';
import { useSelectedBranchId } from './branch-store';

import type { WorkingAccess } from './access';

/** The branch the user works in now and the branches they can switch to. */
export function useWorkingAccess(): WorkingAccess {
  const me = useMe();
  return resolveWorkingAccess(me.data, useSelectedBranchId());
}
