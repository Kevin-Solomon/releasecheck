import { useState } from "react";
import { deleteRelease } from "./api";
import { ConfirmDialog } from "./ConfirmDialog";

type Props = {
  release: { id: string; name: string } | null;
  onClose: () => void;
  onDeleted: (id: string) => void;
};

export function DeleteDialog({ release, onClose, onDeleted }: Props) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function confirm() {
    if (!release) return;
    setBusy(true);
    setError(null);
    try {
      await deleteRelease(release.id);
      onDeleted(release.id);
    } catch (cause) {
      setError((cause as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <ConfirmDialog
      open={release !== null}
      title="Delete this release?"
      description={`${release?.name ?? "It"} will disappear from the list. You can't undo this here.`}
      confirmLabel={busy ? "Deleting..." : "Delete"}
      busy={busy}
      error={error}
      onConfirm={confirm}
      onCancel={() => {
        setError(null);
        onClose();
      }}
    />
  );
}
