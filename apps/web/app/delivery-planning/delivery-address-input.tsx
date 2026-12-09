"use client";

import { useEffect, useId, useRef, useState } from "react";
import { deliveryAddressError } from "@/lib/delivery/address";
import styles from "./delivery-desk.module.css";

export function DeliveryAddressInput({ value, onChange, required = false, helpId }: { value: string; onChange: (value: string) => void; required?: boolean; helpId?: string }) {
  const input = useRef<HTMLInputElement>(null);
  const errorId = useId();
  const [touched, setTouched] = useState(false);
  const error = deliveryAddressError(value, required);
  const showError = touched && !!error;

  useEffect(() => { input.current?.setCustomValidity(error); }, [error]);

  return <>
    <input ref={input} className={styles.field} name="address" aria-label={`Delivery address · ${required ? "required" : "optional"}`} maxLength={800} placeholder="2015 E 3rd Street, Tulsa, OK 74104" value={value} required={required}
      onChange={(event) => { event.currentTarget.setCustomValidity(deliveryAddressError(event.target.value, required)); onChange(event.target.value); }}
      onBlur={() => setTouched(true)} onInvalid={() => setTouched(true)} aria-invalid={showError || undefined} aria-describedby={[helpId, showError ? errorId : null].filter(Boolean).join(" ") || undefined} />
    {showError ? <span id={errorId} role="alert" className={styles.addressError}>{error}</span> : null}
  </>;
}
