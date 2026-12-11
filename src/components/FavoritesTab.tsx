"use client";

import { useState } from "react";
import type { CatalogShard } from "@/lib/catalog";
import { useCollection } from "@/lib/collection";
import { SHOWCASE_SIZE } from "@/lib/collectionStats";
import { ShardArt, ShardTile } from "./ShardTile";

/**
 * The Favorites tab. `shards` arrive in the user's chosen order. Arrange mode
 * lets them drag plates (or use the arrow buttons, which also work on
 * phones) to change it; every move is saved straight away.
 */
export function FavoritesTab({ shards }: { shards: CatalogShard[] }) {
  const { reorderFavorites } = useCollection();
  const [arranging, setArranging] = useState(false);
  // While dragging, the order on screen; null means "as saved".
  const [dragOrder, setDragOrder] = useState<number[] | null>(null);
  const [dragging, setDragging] = useState<number | null>(null);

  if (shards.length === 0) {
    return (
      <p className="py-16 text-center text-muted">
        No favorites yet. Tap the heart on any shard to make it a favorite.
      </p>
    );
  }

  const byId = new Map(shards.map((s) => [s.shard_id, s]));
  const savedOrder = shards.map((s) => s.shard_id);
  const order = dragOrder ?? savedOrder;

  function move(id: number, to: number) {
    const next = order.filter((x) => x !== id);
    next.splice(Math.max(0, Math.min(to, next.length)), 0, id);
    return next;
  }

  async function save(next: number[]) {
    if (next.join() !== savedOrder.join()) await reorderFavorites(next);
  }

  return (
    <div>
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted">
          {arranging
            ? "Drag plates, or use the arrows, to put them in order. Saved as you go."
            : `Your first ${SHOWCASE_SIZE} favorites appear at the top of your collection.`}
        </p>
        <button
          type="button"
          onClick={() => {
            setArranging((a) => !a);
            setDragOrder(null);
          }}
          className={`h-9 rounded-full px-4 text-sm font-semibold ${
            arranging
              ? "bg-ink text-white hover:bg-ink/85"
              : "border border-ink/15 hover:bg-ink hover:text-white"
          }`}
        >
          {arranging ? "Done" : "Arrange favorites"}
        </button>
      </div>

      {!arranging ? (
        <div className="tile-grid grid grid-cols-3 gap-x-3 gap-y-6 sm:gap-x-5 sm:gap-y-8 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
          {shards.map((s) => (
            <ShardTile key={s.shard_id} shard={s} />
          ))}
        </div>
      ) : (
        <ol className="tile-grid grid grid-cols-3 gap-x-3 gap-y-6 sm:gap-x-5 sm:gap-y-6 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
          {order.map((id, i) => {
            const s = byId.get(id);
            if (!s) return null;
            const onTop = i < SHOWCASE_SIZE;
            return (
              <li
                key={id}
                draggable
                onDragStart={(e) => {
                  e.dataTransfer.effectAllowed = "move";
                  setDragging(id);
                  setDragOrder(order);
                }}
                onDragOver={(e) => {
                  e.preventDefault();
                  if (dragging !== null && dragging !== id) setDragOrder(move(dragging, i));
                }}
                onDrop={(e) => e.preventDefault()}
                onDragEnd={async () => {
                  const next = dragOrder;
                  setDragging(null);
                  if (next) await save(next);
                  setDragOrder(null);
                }}
                className={`relative cursor-grab rounded-2xl p-2 transition active:cursor-grabbing ${
                  onTop ? "bg-accent-soft/50 ring-1 ring-accent/40" : "bg-surface ring-1 ring-line"
                } ${dragging === id ? "opacity-40" : ""}`}
              >
                <span
                  className={`absolute -top-2 -left-2 z-[3] inline-flex h-6 min-w-6 items-center justify-center rounded-full px-1.5 text-xs font-bold tabular-nums shadow ring-2 ring-white ${
                    onTop ? "bg-accent text-white" : "bg-paper text-muted"
                  }`}
                >
                  {i + 1}
                </span>
                <div className="pointer-events-none select-none">
                  <ShardArt shard={s} width={300} />
                </div>
                <p className="mt-2 truncate text-xs font-semibold">{s.display_name}</p>
                <div className="mt-1.5 flex items-center justify-between">
                  <ArrowButton
                    label={`Move ${s.display_name} earlier`}
                    disabled={i === 0}
                    onClick={() => save(move(id, i - 1))}
                    d="M15 6l-6 6 6 6"
                  />
                  {onTop && (
                    <span className="text-[10px] font-semibold uppercase tracking-[0.12em] text-accent">
                      On top
                    </span>
                  )}
                  <ArrowButton
                    label={`Move ${s.display_name} later`}
                    disabled={i === order.length - 1}
                    onClick={() => save(move(id, i + 1))}
                    d="M9 6l6 6-6 6"
                  />
                </div>
              </li>
            );
          })}
        </ol>
      )}
    </div>
  );
}

export function ArrowButton({
  label,
  disabled,
  onClick,
  d,
}: {
  label: string;
  disabled: boolean;
  onClick: () => void;
  d: string;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      disabled={disabled}
      onClick={onClick}
      className="inline-flex h-7 w-7 items-center justify-center rounded-full border border-line bg-surface text-ink hover:bg-ink hover:text-white disabled:opacity-30 disabled:hover:bg-surface disabled:hover:text-ink"
    >
      <svg width="14" height="14" viewBox="0 0 24 24" aria-hidden="true">
        <path d={d} fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </button>
  );
}
