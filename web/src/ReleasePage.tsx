import { ChevronRight, Trash2 } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { Button } from "@/components/ui/button";
import { createRelease, fetchRelease, fetchSteps, updateRelease, type Release, type StepDefinition } from "./api";
import { DeleteDialog } from "./DeleteDialog";
import { ReleaseForm } from "./ReleaseForm";
import { StatusBadge } from "./StatusBadge";

function useLoad<T>(load: () => Promise<T>, key: string) {
  const [state, setState] = useState<{ data?: T; error?: string }>({});
  useEffect(() => {
    let current = true;
    setState({});
    load()
      .then((data) => current && setState({ data }))
      .catch((cause: Error) => current && setState({ error: cause.message }));
    return () => {
      current = false;
    };
  }, [key]);
  return { ...state, setData: (data: T) => setState({ data }) };
}

function Toolbar({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="flex min-h-15 items-center justify-between gap-4 border-b bg-muted/50 px-4 py-3">
      <nav aria-label="Breadcrumb" className="flex min-w-0 items-center gap-2">
        <Link to="/" className="shrink-0 font-medium text-primary underline-offset-4 hover:underline">
          All releases
        </Link>
        <ChevronRight className="size-4 shrink-0" aria-hidden />
        <span className="truncate text-muted-foreground">{title}</span>
      </nav>
      {children}
    </div>
  );
}

const Message = ({ children }: { children: ReactNode }) => (
  <p className="p-10 text-center text-muted-foreground">{children}</p>
);

export function NewReleasePage() {
  const navigate = useNavigate();
  const allowLeave = useRef(false);
  const { data: steps, error } = useLoad<StepDefinition[]>(fetchSteps, "steps");

  return (
    <>
      <Toolbar title="New release" />
      {error && <Message>{error}</Message>}
      {!steps && !error && <Message>Loading...</Message>}
      {steps && (
        <ReleaseForm
          initial={{ name: "", date: "", additionalInfo: "", steps: steps.map((step) => ({ ...step, completed: false })) }}
          submitLabel="Create release"
          allowLeave={allowLeave}
          onSubmit={async (input) => {
            const release = await createRelease(input);
            allowLeave.current = true;
            await navigate(`/releases/${release.id}`, { replace: true });
            return release;
          }}
        />
      )}
    </>
  );
}

export function ReleasePage() {
  const { id = "" } = useParams();
  const navigate = useNavigate();
  const allowLeave = useRef(false);
  const { data: release, error, setData } = useLoad<Release | null>(() => fetchRelease(id), id);
  const [deleting, setDeleting] = useState(false);

  return (
    <>
      <Toolbar title={release?.name ?? "Release"}>
        {release && (
          <div className="flex shrink-0 items-center gap-3">
            <StatusBadge status={release.status} />
            <Button size="lg" variant="destructive" aria-label="Delete" onClick={() => setDeleting(true)}>
              <span className="hidden sm:inline">Delete</span> <Trash2 />
            </Button>
          </div>
        )}
      </Toolbar>
      {error && <Message>{error}</Message>}
      {release === undefined && !error && <Message>Loading...</Message>}
      {release === null && <Message>This release doesn't exist or has been deleted.</Message>}
      {release && (
        <ReleaseForm
          initial={{ ...release, additionalInfo: release.additionalInfo ?? "" }}
          submitLabel="Save"
          allowLeave={allowLeave}
          onSubmit={async (changes) => {
            const updated = await updateRelease(release.id, changes);
            setData(updated);
            return updated;
          }}
        />
      )}
      <DeleteDialog
        release={deleting && release ? release : null}
        onClose={() => setDeleting(false)}
        onDeleted={() => {
          allowLeave.current = true;
          navigate("/", { replace: true });
        }}
      />
    </>
  );
}
