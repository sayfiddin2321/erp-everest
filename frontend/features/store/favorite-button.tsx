"use client";

import { Heart } from "lucide-react";

import { toast } from "@/components/ui/controls";
import { toggleFavorite, useFavorites } from "@/lib/favorites";

export function FavoriteButton({ id, name, className = "" }: { id: number; name: string; className?: string }) {
  const liked = useFavorites()?.includes(id) ?? false;
  return (
    <button
      type="button"
      aria-label={`${name}: sevimlilarga qo'shish`}
      aria-pressed={liked}
      onClick={() => {
        toggleFavorite(id);
        toast(liked ? "Sevimlilardan olindi" : "Sevimlilarga qo'shildi");
      }}
      className={`grid size-10 place-items-center rounded-full bg-surface/85 text-ink shadow-sm transition-colors hover:text-accent aria-pressed:text-accent ${className}`}
    >
      <Heart size={18} aria-hidden className={liked ? "fill-current" : ""} />
    </button>
  );
}
