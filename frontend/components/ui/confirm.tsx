"use client";

import { useSyncExternalStore } from "react";

import { Button, Modal } from "./index";

interface Question {
  text: string;
  action: () => void;
}

let current: Question | null = null;
const listeners = new Set<() => void>();

function show(next: Question | null) {
  current = next;
  listeners.forEach((notify) => notify());
}

function subscribe(notify: () => void) {
  listeners.add(notify);
  return () => {
    listeners.delete(notify);
  };
}

/** Qaytarib bo'lmaydigan amaldan oldingi savol. Brauzerning confirm() oynasi Mini App'da doim ham chiqmaydi. */
export const confirmThen = (text: string, action: () => void) => show({ text, action });

/** ERP qobig'ida bitta turadi. */
export function ConfirmHost() {
  const question = useSyncExternalStore(subscribe, () => current, () => null);
  if (!question) return null;
  const close = () => show(null);
  return (
    <Modal title="Tasdiqlang" onClose={close}>
      <p className="leading-relaxed">{question.text}</p>
      <div className="mt-6 flex justify-end gap-2">
        <Button variant="secondary" onClick={close}>Yo&apos;q</Button>
        <Button data-autofocus onClick={() => { close(); question.action(); }}>Ha</Button>
      </div>
    </Modal>
  );
}
