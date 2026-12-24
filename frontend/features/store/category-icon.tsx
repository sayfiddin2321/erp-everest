import { Archive, Armchair, BedDouble, Briefcase, ConciergeBell, FolderOpen, Lamp, type LucideIcon, Monitor, Package, Presentation, RockingChair, Sofa, Table2 } from "lucide-react";

/** Kategoriya nomidagi so'zga qarab belgi. Aniqroq so'zlar birinchi turadi, mos kelmasa umumiy belgi. */
const icons: [string, LucideIcon][] = [
  ["rahbar", Briefcase], ["kompyuter", Monitor], ["konferens", Presentation], ["resepsh", ConciergeBell], ["mehmon", RockingChair],
  ["kreslo", Armchair], ["stul", RockingChair], ["hujjat", FolderOpen], ["javon", FolderOpen], ["shkaf", Archive],
  ["yumshoq", Sofa], ["divan", Sofa], ["yotoq", BedDouble], ["uy", Lamp], ["stol", Table2],
];

export function CategoryIcon({ name, className }: { name: string; className?: string }) {
  const lower = name.toLowerCase();
  const Icon = icons.find(([word]) => lower.includes(word))?.[1] ?? Package;
  return <Icon size={20} strokeWidth={1.75} aria-hidden className={className} />;
}
