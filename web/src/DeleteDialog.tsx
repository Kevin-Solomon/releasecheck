import { ConfirmDialog } from "./ConfirmDialog";
import { useDeleteRelease } from "./queries";

type Props = {
  release: { id: string; name: string } | null;
  onClose: () => void;
  onDeleted: () => void;
};

export function DeleteDialog({ release, onClose, onDeleted }: Props) {
  const { mutate, isPending, error, reset } = useDeleteRelease();

  return (
    <ConfirmDialog
      open={release !== null}
      title="Delete this release?"
      description={`${release?.name ?? "It"} will disappear from the list. You can't undo this here.`}
      confirmLabel={isPending ? "Deleting..." : "Delete"}
      busy={isPending}
      error={error?.message}
      onConfirm={() => release && mutate(release.id, { onSuccess: onDeleted })}
      onCancel={() => {
        reset();
        onClose();
      }}
    />
  );
}
