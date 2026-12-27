import { CirclePlus, Eye, Trash2 } from "lucide-react";
import { useEffect, useState } from "react";
import { Link } from "react-router";
import { Button, buttonVariants } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { fetchReleases, type ReleasePage, type ReleaseSummary } from "./api";
import { formatDate } from "./dates";
import { DeleteDialog } from "./DeleteDialog";
import { StatusBadge } from "./StatusBadge";

export function ReleaseListPage() {
  const [page, setPage] = useState<ReleasePage | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [attempt, setAttempt] = useState(0);
  const [deleting, setDeleting] = useState<ReleaseSummary | null>(null);

  useEffect(() => {
    let current = true;
    setLoading(true);
    setError(null);
    fetchReleases()
      .then((result) => current && setPage(result))
      .catch((cause: Error) => current && setError(cause.message))
      .finally(() => current && setLoading(false));
    return () => {
      current = false;
    };
  }, [attempt]);

  async function loadMore() {
    if (!page) return;
    setLoading(true);
    setError(null);
    try {
      const next = await fetchReleases(page.endCursor);
      setPage((previous) => {
        const seen = new Set(previous?.nodes.map((release) => release.id));
        return { ...next, nodes: [...(previous?.nodes ?? []), ...next.nodes.filter(({ id }) => !seen.has(id))] };
      });
    } catch (cause) {
      setError((cause as Error).message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <>
      <div className="flex items-center justify-between gap-4 border-b bg-muted/50 px-4 py-3">
        <h2 className="font-medium">All releases</h2>
        <Link to="/releases/new" className={buttonVariants({ size: "lg" })}>
          New release <CirclePlus />
        </Link>
      </div>

      {page && page.nodes.length > 0 && (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="pl-4">Release</TableHead>
              <TableHead className="hidden sm:table-cell">Date</TableHead>
              <TableHead>Status</TableHead>
              <TableHead>
                <span className="sr-only">Actions</span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {page.nodes.map((release) => (
              <TableRow key={release.id}>
                <TableCell className="pl-4 font-medium break-words whitespace-normal">
                  {release.name}
                  <span className="block text-xs font-normal text-muted-foreground sm:hidden">
                    {formatDate(release.date)}
                  </span>
                </TableCell>
                <TableCell className="hidden sm:table-cell">{formatDate(release.date)}</TableCell>
                <TableCell>
                  <StatusBadge status={release.status} />
                </TableCell>
                <TableCell className="pr-3 text-right">
                  <Link
                    to={`/releases/${release.id}`}
                    aria-label={`View ${release.name}`}
                    className={buttonVariants({ variant: "ghost" })}
                  >
                    <span className="hidden sm:inline">View</span> <Eye />
                  </Link>
                  <Button variant="ghost" aria-label={`Delete ${release.name}`} onClick={() => setDeleting(release)}>
                    <span className="hidden sm:inline">Delete</span> <Trash2 />
                  </Button>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}

      {page?.nodes.length === 0 && !page.hasNextPage && (
        <p className="p-10 text-center text-muted-foreground">No releases yet. Create the first one.</p>
      )}
      {error && (
        <div role="alert" className="flex items-center justify-center gap-3 p-4 text-sm text-destructive">
          {error}
          {!page && (
            <Button variant="outline" onClick={() => setAttempt(attempt + 1)}>
              Try again
            </Button>
          )}
        </div>
      )}
      {loading && !page && <p className="p-10 text-center text-muted-foreground">Loading releases...</p>}
      {page?.hasNextPage && (
        <div className="border-t p-3 text-center">
          <Button variant="outline" disabled={loading} onClick={loadMore}>
            {loading ? "Loading..." : "Load more"}
          </Button>
        </div>
      )}

      <DeleteDialog
        release={deleting}
        onClose={() => setDeleting(null)}
        onDeleted={(id) => {
          setDeleting(null);
          setPage((previous) => previous && { ...previous, nodes: previous.nodes.filter((node) => node.id !== id) });
        }}
      />
    </>
  );
}
