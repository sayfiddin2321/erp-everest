"use client";

import { ArrowDownToLine, ArrowLeftRight, ArrowUpFromLine, Banknote, PackageSearch, RotateCcw, ShoppingBag, ShoppingCart, Truck, Users } from "lucide-react";
import Link from "next/link";
import { useState } from "react";

import { Badge, Button, DataState, PageHeader } from "@/components/ui";
import { Amount, StatTile } from "@/components/ui/stat-tile";
import { useCan } from "@/features/auth/auth-provider";
import { formatDateTime, formatMoney, formatNumber } from "@/lib/format";
import type { ActivityBoard, ActivityBranch, ActivityEvent, ActivityPerson } from "@/types/api";

import { ago, useActivity } from "./use-activity";
import { WeekBars } from "./week-bars";

const kinds: Record<ActivityEvent["kind"], { icon: typeof Banknote; style: string }> = {
  sale: { icon: ShoppingBag, style: "bg-teal-soft text-teal-deep" },
  return: { icon: RotateCcw, style: "bg-danger-soft text-danger" },
  receipt: { icon: ArrowDownToLine, style: "bg-sky-soft text-sky" },
  writeoff: { icon: ArrowUpFromLine, style: "bg-gold-soft text-gold" },
  transfer: { icon: ArrowLeftRight, style: "bg-canvas text-ink" },
  order: { icon: ShoppingCart, style: "bg-accent-soft text-accent" },
};

function Change({ now, before }: { now: string; before: string }) {
  const difference = Number(now) - Number(before);
  if (!difference) return <span className="text-muted">Kechagidek</span>;
  return <span className={difference > 0 ? "text-success" : "text-danger"}>Kechadan {formatMoney(Math.abs(difference))} {difference > 0 ? "ko'p" : "kam"}</span>;
}

function BranchCard({ branch, days, active, onPick }: { branch: ActivityBranch; days: string[]; active: boolean; onPick: () => void }) {
  return (
    <button type="button" aria-pressed={active} onClick={onPick} className="glass flex w-full flex-col rounded-card p-5 text-left transition-shadow hover:shadow-lift aria-pressed:border-accent aria-pressed:ring-1 aria-pressed:ring-accent">
      <span className="flex w-full items-start justify-between gap-3">
        <span><b className="font-display text-lg">{branch.name}</b><span className="block text-sm text-muted">{branch.last_sale ? `Oxirgi sotuv ${ago(branch.last_sale)}` : "Bugun sotuv yo'q"}</span></span>
        <Badge tone={branch.online ? "success" : "neutral"}>{branch.online}/{branch.staff} onlayn</Badge>
      </span>
      <span className="mt-4 grid w-full gap-4">
        <span><span className="block font-display text-2xl font-bold tabular-nums"><Amount value={formatMoney(branch.revenue)} /></span><span className="block text-sm"><Change now={branch.revenue} before={branch.yesterday} /></span></span>
        <WeekBars days={days} values={branch.week} />
      </span>
      <span className="mt-4 flex w-full flex-wrap gap-x-5 gap-y-1.5 border-t border-line pt-3 text-sm">
        <span className="flex items-center gap-1.5"><ShoppingBag size={16} className="text-teal" aria-hidden /> {branch.sales} sotuv</span>
        <span className="flex items-center gap-1.5"><ShoppingCart size={16} className="text-accent" aria-hidden /> {branch.orders} buyurtma</span>
        <span className="flex items-center gap-1.5"><Truck size={16} className="text-sky" aria-hidden /> {branch.incoming} yo&apos;lda</span>
        <span className="flex items-center gap-1.5"><PackageSearch size={16} className="text-gold" aria-hidden /> {branch.low_stock} kam qolgan</span>
      </span>
    </button>
  );
}

function People({ people }: { people: ActivityPerson[] }) {
  const high = Math.max(...people.map((person) => Number(person.revenue)), 1);
  return (
    <ul className="divide-y divide-line/70">
      {people.map((person) => (
        <li key={person.id} className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-3 py-3">
          <span className="relative grid size-10 place-items-center rounded-full bg-accent-soft font-display font-bold text-accent-deep">
            <span aria-hidden>{person.name.slice(0, 1).toUpperCase()}</span>
            <span aria-hidden className={`absolute right-0 bottom-0 size-3 rounded-full ring-2 ring-surface ${person.online ? "bg-teal" : "bg-edge"}`} />
          </span>
          <span className="min-w-0">
            <b className="block truncate text-sm">{person.name}</b>
            <span className="block truncate text-sm text-muted">{person.is_admin ? "Super Admin" : person.branches.join(", ")}, {person.online ? "onlayn" : ago(person.last_seen).toLowerCase()}</span>
          </span>
          <span className="text-right text-sm"><b className="block whitespace-nowrap tabular-nums">{formatMoney(person.revenue)}</b><span className="text-muted">{person.sales} sotuv</span></span>
          <span className="col-span-2 col-start-2 mt-1.5 h-1.5 overflow-hidden rounded-r bg-canvas"><span className="block h-full rounded-r bg-teal" style={{ width: `${(Number(person.revenue) / high) * 100}%` }} /></span>
        </li>
      ))}
    </ul>
  );
}

function Feed({ events }: { events: ActivityEvent[] }) {
  const [shown, setShown] = useState(12);
  if (!events.length) return <p className="py-8 text-center text-sm text-muted">Oxirgi kunlarda voqea yo&apos;q.</p>;
  return (
    <>
    <ol className="divide-y divide-line/70">
      {events.slice(0, shown).map((event, index) => {
        const { icon: Icon, style } = kinds[event.kind];
        const content = (
          <>
            <span className={`grid size-10 shrink-0 place-items-center rounded-xl ${style}`}><Icon size={18} aria-hidden /></span>
            <span className="min-w-0 flex-1 text-sm">
              <span className="block"><b>{event.actor}</b> {event.text.charAt(0).toLowerCase() + event.text.slice(1)}</span>
              <span className="block text-muted">{[event.branch_name, event.number].filter(Boolean).join(", ")}</span>
            </span>
            <span className="shrink-0 text-right text-sm">
              {event.amount !== null && <b className="block whitespace-nowrap tabular-nums">{formatMoney(event.amount)}</b>}
              <time dateTime={event.at} title={formatDateTime(event.at)} className="whitespace-nowrap text-muted">{ago(event.at)}</time>
            </span>
          </>
        );
        const row = "flex items-center gap-3 py-3";
        return <li key={`${event.kind}-${event.number}-${event.at}-${index}`}>{event.path ? <Link href={event.path} className={`${row} -mx-2 rounded-control px-2 hover:bg-accent-soft/40`}>{content}</Link> : <div className={row}>{content}</div>}</li>;
      })}
    </ol>
    {events.length > shown && <Button variant="secondary" className="mt-3 w-full" onClick={() => setShown(events.length)}>Yana ko&apos;rsatish</Button>}
    </>
  );
}

function Board({ data }: { data: ActivityBoard }) {
  const [picked, setPicked] = useState<number | null>(null);
  const reports = useCan("report.view");
  const total = (pick: (branch: ActivityBranch) => number) => data.branches.reduce((sum, branch) => sum + pick(branch), 0);
  const people = picked === null ? data.people : data.people.filter((person) => person.branch_ids.includes(picked));
  const feed = picked === null ? data.feed : data.feed.filter((event) => event.branch === picked);
  const name = data.branches.find((branch) => branch.id === picked)?.name;
  const link = "flex min-h-11 items-center text-sm font-semibold text-accent";
  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        <StatTile label="Bugungi tushum" icon={Banknote} tone="brand" value={formatMoney(total((branch) => Number(branch.revenue)))} />
        <StatTile label="Bugungi sotuvlar" icon={ShoppingBag} tone="teal" value={formatNumber(total((branch) => branch.sales))} />
        <StatTile label="Hozir onlayn" icon={Users} tone="sky" value={`${data.people.filter((person) => person.online).length} / ${data.people.length}`} />
        <StatTile label="Ochiq buyurtmalar" icon={ShoppingCart} tone="gold" value={formatNumber(data.new_orders + total((branch) => branch.orders))} />
      </div>
      <section aria-labelledby="shops">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
          <h2 id="shops" className="text-lg font-bold">Do&apos;konlar</h2>
          {picked !== null && <button type="button" onClick={() => setPicked(null)} className={link}>Hammasini ko&apos;rsatish</button>}
        </div>
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {data.branches.map((branch) => <BranchCard key={branch.id} branch={branch} days={data.days} active={picked === branch.id} onPick={() => setPicked(picked === branch.id ? null : branch.id)} />)}
        </div>
      </section>
      <div className="grid items-start gap-6 xl:grid-cols-[1.25fr_1fr]">
        <section aria-labelledby="feed" className="glass rounded-card p-5 sm:p-6">
          <h2 id="feed" className="mb-2 text-lg font-bold">So&apos;nggi voqealar{name && `: ${name}`}</h2>
          <Feed events={feed} />
        </section>
        <section aria-labelledby="people" className="glass rounded-card p-5 sm:p-6">
          <div className="mb-1 flex items-center justify-between gap-3">
            <h2 id="people" className="text-lg font-bold">Xodimlar bugun</h2>
            {reports && <Link href="/erp/reports?report=staff-work" className={link}>Hisobot</Link>}
          </div>
          <People people={people} />
        </section>
      </div>
    </div>
  );
}

export function ActivityPage() {
  const query = useActivity();
  return (
    <>
      <PageHeader title="Kuzatuv" action={<p className="flex items-center gap-2 text-sm text-muted"><span aria-hidden className="size-2.5 animate-pulse rounded-full bg-teal" /> O&apos;zi yangilanib turadi</p>} />
      <DataState query={query} empty={query.data?.branches.length === 0 && "Sizga filial biriktirilmagan."}>{query.data && <Board data={query.data} />}</DataState>
    </>
  );
}
