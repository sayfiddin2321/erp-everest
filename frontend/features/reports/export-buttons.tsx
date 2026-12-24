"use client";

import { useMutation } from "@tanstack/react-query";
import { Download } from "lucide-react";

import { Alert, Button } from "@/components/ui";
import { download, query } from "@/lib/api";

const files = [["xlsx", "Excel"], ["pdf", "PDF"], ["csv", "CSV"]] as const;

export function ExportButtons({ code, params }: { code: string; params: { date_from: string; date_to: string; branch?: string } }) {
  const save = useMutation({
    mutationFn: (file: string) => download(`reports/${code}/export/?${query({ ...params, file })}`, `${code}_${params.date_from}_${params.date_to}.${file}`),
  });
  const ready = Boolean(params.date_from && params.date_to && params.date_from <= params.date_to);
  return (
    <div>
      <div className="flex flex-wrap gap-2">
        {files.map(([file, label]) => (
          <Button key={file} variant="secondary" aria-label={`${label} yuklab olish`} loading={save.isPending && save.variables === file} disabled={save.isPending || !ready} onClick={() => save.mutate(file)}>
            <Download size={16} aria-hidden /> {label}
          </Button>
        ))}
      </div>
      {save.error && <div className="mt-2"><Alert>{save.error.message}</Alert></div>}
    </div>
  );
}
