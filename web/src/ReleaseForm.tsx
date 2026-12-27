import { Check } from "lucide-react";
import { useEffect, useState, type FormEvent, type RefObject } from "react";
import { useBlocker } from "react-router";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import type { Release, ReleaseInput, Step } from "./api";
import { ConfirmDialog } from "./ConfirmDialog";
import { fromLocalInput, toLocalInput } from "./dates";

type Values = { name: string; date: string; additionalInfo: string; steps: Step[] };

type Props = {
  initial: Values;
  submitLabel: string;
  allowLeave: RefObject<boolean>;
  onSubmit: (changes: ReleaseInput) => Promise<Release>;
};

const toForm = (values: Values): Values => ({ ...values, date: values.date && toLocalInput(values.date) });

function diff(before: Values, after: Values): ReleaseInput {
  const changes: ReleaseInput = {};
  if (after.name !== before.name) changes.name = after.name;
  if (after.date !== before.date) changes.date = after.date && fromLocalInput(after.date);
  if (after.additionalInfo !== before.additionalInfo) changes.additionalInfo = after.additionalInfo;
  const steps = after.steps.filter((step, index) => step.completed !== before.steps[index]?.completed);
  if (steps.length) changes.steps = steps.map(({ key, completed }) => ({ key, completed }));
  return changes;
}

export function ReleaseForm({ initial, submitLabel, allowLeave, onSubmit }: Props) {
  const [saved, setSaved] = useState(() => toForm(initial));
  const [values, setValues] = useState(saved);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ kind: "error" | "success"; text: string } | null>(null);

  const changes = diff(saved, values);
  const dirty = Object.keys(changes).length > 0;
  const blocker = useBlocker(() => dirty && !allowLeave.current);

  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  function edit(patch: Partial<Values>) {
    setMessage(null);
    setValues((previous) => ({ ...previous, ...patch }));
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!values.name.trim()) {
      setMessage({ kind: "error", text: "Name is required" });
      return;
    }
    setBusy(true);
    setMessage(null);
    try {
      const release = await onSubmit(changes);
      const next = toForm({ ...release, additionalInfo: release.additionalInfo ?? "" });
      setSaved(next);
      setValues(next);
      setMessage({ kind: "success", text: "Saved" });
    } catch (cause) {
      setMessage({ kind: "error", text: (cause as Error).message });
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="grid gap-6 p-4 sm:p-6">
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="grid gap-2">
          <Label htmlFor="name">Release</Label>
          <Input
            id="name"
            required
            maxLength={200}
            placeholder="Version 1.0.0"
            disabled={busy}
            value={values.name}
            onChange={(event) => edit({ name: event.target.value })}
          />
        </div>
        <div className="grid gap-2">
          <Label htmlFor="date">Date</Label>
          <Input
            id="date"
            type="datetime-local"
            required
            max="9999-12-31T23:59"
            disabled={busy}
            value={values.date}
            onChange={(event) => edit({ date: event.target.value })}
          />
        </div>
      </div>

      <fieldset className="grid gap-3">
        <legend className="mb-3 text-sm font-medium">Steps</legend>
        {values.steps.map((step) => (
          <Label key={step.key} className="w-fit leading-normal font-normal">
            <Checkbox
              checked={step.completed}
              disabled={busy}
              onCheckedChange={(completed) =>
                edit({ steps: values.steps.map((other) => (other.key === step.key ? { ...other, completed } : other)) })
              }
            />
            {step.label}
          </Label>
        ))}
      </fieldset>

      <div className="grid gap-2">
        <Label htmlFor="info">Additional remarks / tasks</Label>
        <Textarea
          id="info"
          rows={7}
          maxLength={10000}
          placeholder="Please enter any other important notes for the release"
          disabled={busy}
          value={values.additionalInfo}
          onChange={(event) => edit({ additionalInfo: event.target.value })}
        />
      </div>

      <div className="flex items-center justify-end gap-4">
        <p role="status" className={message?.kind === "error" ? "text-sm text-destructive" : "text-sm text-emerald-700"}>
          {message?.text}
        </p>
        <Button type="submit" size="lg" disabled={busy || !dirty}>
          {busy ? "Saving..." : submitLabel} <Check />
        </Button>
      </div>

      <ConfirmDialog
        open={blocker.state === "blocked"}
        title="Leave without saving?"
        description="Your changes to this release haven't been saved."
        confirmLabel="Leave"
        cancelLabel="Keep editing"
        onConfirm={() => blocker.proceed?.()}
        onCancel={() => blocker.reset?.()}
      />
    </form>
  );
}
