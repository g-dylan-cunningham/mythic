"use client";

import { useActionState, useState } from "react";
import { PendingSubmitButton } from "@/app/components/pending-submit-button";
import type { DeliveryLocation } from "@/lib/delivery/data";
import type { LocationActionState } from "@/lib/delivery/inputs";
import { createTask, removeFavorite, saveFavorite } from "./actions";
import { buttonClass, fieldClass, primaryClass } from "./components";
import styles from "./delivery-desk.module.css";
import { DeliveryAddressInput } from "./delivery-address-input";

const emptyState: LocationActionState = { message: "" };

export function TaskComposer({ date, locations }: { date: string; locations: DeliveryLocation[] }) {
  const [overview, setOverview] = useState("");
  const [address, setAddress] = useState("");
  const [salesperson, setSalesperson] = useState("");
  const [details, setDetails] = useState("");
  const [type, setType] = useState("errand");
  const [favoriteName, setFavoriteName] = useState("");
  const [selectedLocation, setSelectedLocation] = useState("");
  const [confirmRemoval, setConfirmRemoval] = useState<string | null>(null);
  const [saved, saveAction, saving] = useActionState(saveFavorite, emptyState);
  const [removed, removeAction, removing] = useActionState(removeFavorite, emptyState);
  const [created, createAction, creating] = useActionState(async (previous: { message: string; error?: boolean }, form: FormData) => {
    const result = await createTask(previous, form);
    if (!result.error) {
      setOverview("");
      setAddress("");
      setSalesperson("");
      setDetails("");
      setType("errand");
      setFavoriteName("");
      setSelectedLocation("");
    }
    return result;
  }, { message: "" });
  const favorites = [
    ...locations.filter((location) => location.id !== saved.location?.id),
    ...(saved.location ? [saved.location] : []),
  ].filter((location) => location.id !== removed.removedId)
    .sort((a, b) => a.name.localeCompare(b.name));
  const locationId = favorites.some((location) => location.id === selectedLocation) ? selectedLocation : "";

  function chooseFavorite(location: DeliveryLocation) {
    setAddress(location.address);
    setSelectedLocation(location.id);
    setFavoriteName(location.name);
    if (!overview.trim()) setOverview(location.name);
  }

  return (
    <section className={styles.composer} aria-label="Add delivery task">
      <div className={styles.composerIntro}>
        <p className={styles.eyebrow}>Add delivery task</p>
        <h2>Plan an errand or client stop</h2>
        <p>New tasks enter the unscheduled inbox. Choose a day and delivery run when they are ready.</p>
      </div>
      <div className={styles.composerBody}>
        {/* Controlled draft fields also serve favorite actions; only createAction clears them. */}
        <form action={createAction} onReset={(event) => event.preventDefault()}>
          <input type="hidden" name="date" value={date} />
          <input type="hidden" name="location" value={locationId} />
          <div className={styles.composerGrid}>
            <label className={`${styles.label} ${styles.overviewField}`}>Task overview<input className={fieldClass} name="overview" maxLength={500} placeholder="e.g. Donuts for Acme client visit" value={overview} onChange={(event) => setOverview(event.target.value)} required /></label>
            <label className={`${styles.label} ${styles.salespersonField}`}>Salesperson <span>optional</span><input className={fieldClass} name="salesperson" maxLength={150} placeholder="Who is involved?" value={salesperson} onChange={(event) => setSalesperson(event.target.value)} /></label>
            <label className={`${styles.label} ${styles.detailsField}`}>Other details<textarea className={fieldClass} name="details" rows={1} maxLength={2000} placeholder="Materials, timing, contact, or instructions…" value={details} onChange={(event) => setDetails(event.target.value)} /></label>
            <label className={`${styles.label} ${styles.addressField}`}>Address <span>{type === "delivery" ? "required for delivery" : "full address when provided"}</span><DeliveryAddressInput value={address} onChange={(value) => { setAddress(value); setSelectedLocation(""); }} required={type === "delivery"} helpId="task-address-help" /></label>
            <label className={`${styles.label} ${styles.typeField}`}>Type<select className={fieldClass} name="type" value={type} onChange={(event) => setType(event.target.value)}><option value="errand">Errand</option><option value="pickup">Pickup</option><option value="sales">Sales visit</option><option value="delivery">Delivery</option></select></label>
            <PendingSubmitButton className={`${primaryClass} ${styles.addTask}`} disabled={saving || creating} pendingLabel="Adding…">+ Add to inbox</PendingSubmitButton>
          </div>
          <div className={styles.favoritesRow}>
            <h3>Favorite locations</h3>
            {favorites.length ? <ul className={styles.favoriteList}>{favorites.map((location) => (
              <li key={location.id} className={styles.favoriteChip}>
                <button type="button" title={location.address} onClick={() => chooseFavorite(location)}>{location.name}</button>
                <button type="button" aria-label={`Remove favorite ${location.name}`} onClick={() => setConfirmRemoval(location.id)}>×</button>
              </li>
            ))}</ul> : <p className={styles.emptyFavorites}>Save the addresses you visit often.</p>}
            <details className={styles.favoriteEditor}>
              <summary>☆ Save this address</summary>
              <div className={styles.favoritePopover}>
                <label className={styles.label}>Favorite name<input className={fieldClass} name="favorite_name" maxLength={150} placeholder="e.g. Home Depot" value={favoriteName} onChange={(event) => setFavoriteName(event.target.value)} /></label>
                <PendingSubmitButton formAction={saveAction} formNoValidate className={buttonClass} disabled={saving || creating || !address.trim()} pendingLabel="Saving…">Save favorite</PendingSubmitButton>
              </div>
            </details>
          </div>
          <p id="task-address-help" className={styles.addressHelp}>Include a street number and street, city, state, and ZIP. Use commas to separate the street and city. {type === "delivery" ? "Delivery stops require an address." : "Without an address, this stays on your checklist."} Addresses are checked with Google when saved, and their delivery zones are calculated automatically.</p>
          {saved.message ? <p role={saved.error ? "alert" : "status"} className={`${styles.formStatus} ${saved.error ? styles.formError : ""}`}>{saved.message}</p> : null}
          {created.message ? <p role={created.error ? "alert" : "status"} className={`${styles.formStatus} ${created.error ? styles.formError : ""}`}>{created.message}</p> : null}
        </form>
        {favorites.some((location) => location.id === confirmRemoval) ? (
          <form action={removeAction} className={styles.removeConfirmation}>
            <input type="hidden" name="location_id" value={confirmRemoval || ""} />
            <input type="hidden" name="confirm_remove" value="yes" />
            <p>Remove this favorite? Existing task addresses will stay unchanged.</p>
            <PendingSubmitButton className={buttonClass} disabled={removing} pendingLabel="Removing…">Confirm removal</PendingSubmitButton>
            <button type="button" className={buttonClass} onClick={() => setConfirmRemoval(null)}>Keep favorite</button>
          </form>
        ) : null}
        {removed.message ? <p role={removed.error ? "alert" : "status"} className={`${styles.formStatus} ${removed.error ? styles.formError : ""}`}>{removed.message}</p> : null}
      </div>
    </section>
  );
}
