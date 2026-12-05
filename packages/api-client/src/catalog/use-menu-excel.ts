import { useMutation, useQueryClient } from '@tanstack/react-query';

import { useApi } from '../provider';
import { queryKeys } from '../query-keys';

import type { MenuImportMode } from '@fnb/contract';

/** MENU-17: checks (`preview`) or writes (`apply`) a menu workbook; a write reloads the menu. */
export function useImportMenu() {
  const { menuExcel } = useApi();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ file, mode }: { file: Blob; mode: MenuImportMode }) =>
      menuExcel.importMenu(file, mode),
    onSuccess: (result) => {
      if (result.isApplied) {
        void queryClient.invalidateQueries({ queryKey: queryKeys.catalog.all });
      }
    },
  });
}
