"use client";

import { useId, useRef, useState, useTransition } from "react";
import { runQualifier } from "@/lib/delivery/run-names";
import { updateDeliveryRunField } from "./actions";
import styles from "./delivery-desk.module.css";

type Props = { runId: string; updatedAt: string; field: "run_name" | "driver_name"; value: string | null };
export function InlineRunField({ runId, updatedAt, field, value }: Props) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(field === "run_name" ? runQualifier(value || "") : value || "");
  const [editVersion, setEditVersion] = useState(updatedAt);
  const [error, setError] = useState("");
  const [pending, startTransition] = useTransition();
  const input = useRef<HTMLInputElement>(null), editButton = useRef<HTMLButtonElement>(null);
  const errorId = useId();
  const label = field === "run_name" ? "Run qualifier (optional)" : "Driver";
  const close = () => { setEditing(false); setError(""); requestAnimationFrame(() => editButton.current?.focus()); };
  function save() {
    if (pending || !input.current?.reportValidity()) return;
    startTransition(async () => {
      try {
        const result = await updateDeliveryRunField(runId, editVersion, field, draft);
        if (result.error) setError(result.message); else close();
      } catch { setError("This change could not be saved. Your text is still here; try again."); }
    });
  }
  return <span className={styles.inlineRunField} data-run-field={field} onClick={event => event.stopPropagation()} onKeyDown={event => event.stopPropagation()}>
    {editing ? <span className={styles.inlineRunEditor}>
      <input ref={input} className={styles.inlineRunInput} aria-label={label} aria-invalid={!!error} aria-describedby={error ? errorId : undefined} value={draft} maxLength={field === "run_name" ? 60 : 150} disabled={pending} autoFocus
        onChange={event => { setDraft(event.target.value); setError(""); }}
        onKeyDown={event => { if (event.key === "Enter") { event.preventDefault(); save(); } if (event.key === "Escape" && !pending) { event.preventDefault(); close(); } }} />
      <button type="button" className={styles.inlineRunSave} disabled={pending} onClick={event => { event.preventDefault(); save(); }}>{pending ? "Saving…" : "Save"}</button>
      <button type="button" className={styles.inlineRunCancel} disabled={pending} onClick={event => { event.preventDefault(); close(); }}>Cancel</button>
      {error ? <span id={errorId} role="alert" className={styles.inlineRunError}>{error}</span> : null}
    </span> : <button ref={editButton} type="button" className={styles.inlineRunButton} aria-label={field === "run_name" ? `Edit qualifier for ${value}` : value ? `Change driver ${value}` : "Assign driver"} onClick={event => { event.preventDefault(); setDraft(field === "run_name" ? runQualifier(value || "") : value || ""); setEditVersion(updatedAt); setError(""); setEditing(true); }}>{value || "Driver unassigned"}<span aria-hidden="true" className={styles.inlineRunPencil}>✎</span></button>}
  </span>;
}
