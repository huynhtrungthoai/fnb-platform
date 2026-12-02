import { createFileRoute } from '@tanstack/react-router';

import { NotePresetsPage } from '../../features/note-presets/note-presets-page';
import { PermissionGate } from '../../shared-components/permission-gate';

function NotePresetsRoute() {
  return (
    <PermissionGate permission="menu.view">
      <NotePresetsPage />
    </PermissionGate>
  );
}

export const Route = createFileRoute('/_app/note-presets')({
  component: NotePresetsRoute,
});
