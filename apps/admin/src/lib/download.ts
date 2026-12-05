/** Saves a file the API sent (an Excel export) under a name, through a temporary link. */
export function saveBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
  // Revoke on the next tick: some browsers start the download after the click returns.
  setTimeout(() => {
    URL.revokeObjectURL(url);
  }, 0);
}
