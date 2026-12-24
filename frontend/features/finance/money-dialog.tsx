"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { type FormEvent, type ReactNode, useState } from "react";

import { Alert, Button, Modal } from "@/components/ui";
import { api, ApiError, newKey } from "@/lib/api";

import { moneyKeys } from "./money";

/** Pul amali oynasi: ikki marta bosilsa yoki aloqa uzilsa ham amal bir marta bajariladi. */
export function MoneyDialog({
  title,
  path,
  submitLabel,
  extra,
  prepare = (values) => values,
  onClose,
  onDone,
  children,
}: {
  title: string;
  path: string;
  submitLabel: string;
  extra?: object;
  prepare?: (values: Record<string, unknown>) => object;
  onClose: () => void;
  onDone?: () => void;
  children: (error: ApiError | null) => ReactNode;
}) {
  const queryClient = useQueryClient();
  const [key] = useState(newKey);
  const save = useMutation({
    mutationFn: (body: object) => api(path, { method: "POST", body, key }),
    onSuccess: () => {
      for (const name of moneyKeys) queryClient.invalidateQueries({ queryKey: [name] });
      onDone?.();
      onClose();
    },
  });
  const error = save.error instanceof ApiError ? save.error : null;
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    save.mutate({ ...prepare(Object.fromEntries(new FormData(event.currentTarget))), ...extra });
  }
  return (
    <Modal title={title} onClose={onClose}>
      <form method="post" onSubmit={submit} className="space-y-4">
        {save.error && <Alert>{error?.detail ?? save.error.message}</Alert>}
        {children(error)}
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={onClose}>Bekor qilish</Button>
          <Button type="submit" loading={save.isPending}>{submitLabel}</Button>
        </div>
      </form>
    </Modal>
  );
}
