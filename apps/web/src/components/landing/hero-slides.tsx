"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { motion } from "framer-motion";
import type { FeaturedCard } from "@/lib/featured";

export function HeroArt({ cards: initial = [] }: { cards?: FeaturedCard[] }) {
  const [cards, setCards] = useState<FeaturedCard[]>(initial);

  useEffect(() => {
    setCards(initial);
  }, [initial]);

  useEffect(() => {
    const id = window.setInterval(() => {
      fetch("/api/v1/featured")
        .then((response) => response.json())
        .then((body) => {
          if (!Array.isArray(body.cards) || body.cards.length === 0) return;
          const next = body.cards.slice(0, 4) as FeaturedCard[];
          setCards((prev) => {
            const same =
              prev.length === next.length &&
              prev.every((card, index) => card.slug === next[index]?.slug && card.value === next[index]?.value);
            return same ? prev : next;
          });
        })
        .catch(() => undefined);
    }, 15_000);
    return () => window.clearInterval(id);
  }, []);

  return (
    <motion.div
      className="iso-stage relative h-[540px] w-full max-sm:overflow-hidden"
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
    >
      <div className="iso-plane absolute inset-x-8 top-10 bottom-0">
        {(cards.length
          ? cards
          : [{ slug: "/markets", title: "Live markets", source: "polymarket", imageUrl: null, label: "To win", value: 0, tag: "Polymarket", spark: [] }]
        ).map((card, index) => (
          <motion.div
            key={`${card.slug}-${index}`}
            initial={{ opacity: 0, y: 28, rotateX: 8 }}
            animate={{ opacity: 1, y: 0, rotateX: 0 }}
            transition={{ delay: index * 0.12, type: "spring", stiffness: 120, damping: 18 }}
            whileHover={{ y: -10, scale: 1.02 }}
            className="absolute left-6 right-6 h-[132px] overflow-hidden rounded-2xl border border-white/10 px-5 py-4 text-white shadow-[0_20px_50px_rgba(0,0,0,0.45)]"
            style={{
              bottom: 36 + index * 36,
              transform: `translateZ(${index * 24}px)`,
              background: index < 2 ? "linear-gradient(180deg,#9b8cff,#7c6bff)" : "#16161a",
            }}
          >
            <Link href={card.slug.startsWith("/") ? card.slug : `/markets/${card.slug}`} className="block h-full">
              <div className="flex items-start justify-between gap-3 text-sm opacity-90">
                <span className="flex min-w-0 items-center gap-2">
                  {card.imageUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={card.imageUrl} alt="" className="h-6 w-6 rounded-full object-cover" />
                  ) : null}
                  <span className="truncate">{card.label}</span>
                </span>
                <span className="rounded-full bg-black/20 px-2 py-0.5 text-xs">{card.tag}</span>
              </div>
              <div className="mt-2 flex items-end justify-between gap-3">
                <div className="mt-1 text-3xl font-semibold tracking-tight">{card.value ? `${card.value}%` : "—"}</div>
                {card.spark.length > 1 ? (
                  <svg viewBox="0 0 72 28" className="h-7 w-16 opacity-80" aria-hidden>
                    <polyline
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                      points={card.spark
                        .slice(-24)
                        .map((price, index, all) => {
                          const min = Math.min(...all);
                          const max = Math.max(...all);
                          const span = Math.max(1, max - min);
                          const x = (index * 72) / Math.max(1, all.length - 1);
                          const y = 26 - ((price - min) / span) * 22;
                          return `${x.toFixed(1)},${y.toFixed(1)}`;
                        })
                        .join(" ")}
                    />
                  </svg>
                ) : null}
              </div>
              <p className="mt-1 truncate text-xs text-white/70">{card.title}</p>
            </Link>
          </motion.div>
        ))}
      </div>
    </motion.div>
  );
}

export function TileField({ cards: initial = [] }: { cards?: FeaturedCard[] }) {
  const [cards, setCards] = useState<FeaturedCard[]>(initial);

  useEffect(() => {
    setCards(initial);
  }, [initial]);

  useEffect(() => {
    const id = window.setInterval(() => {
      fetch("/api/v1/featured")
        .then((response) => response.json())
        .then((body) => {
          if (!Array.isArray(body.cards) || body.cards.length === 0) return;
          const next = body.cards.slice(0, 8) as FeaturedCard[];
          setCards((prev) => {
            const same =
              prev.length === next.length &&
              prev.every((card, index) => card.slug === next[index]?.slug && card.value === next[index]?.value);
            return same ? prev : next;
          });
        })
        .catch(() => undefined);
    }, 15_000);
    return () => window.clearInterval(id);
  }, []);

  const tiles = cards.length
    ? cards
    : [
        { slug: "fed", title: "Fed", label: "Fed", value: 0, tag: "Polymarket", source: "polymarket", imageUrl: null, spark: [] },
      ];

  return (
    <div className="iso-stage relative h-[460px] max-sm:overflow-hidden">
      <div className="iso-plane absolute inset-0" style={{ transform: "rotateX(58deg) rotateZ(-42deg) scale(0.92)" }}>
        <div className="grid grid-cols-4 gap-3">
          {tiles.map((tile, index) => (
            <motion.div
              key={tile.slug + index}
              initial={{ opacity: 0, scale: 0.85 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ delay: index * 0.05 }}
              whileHover={{ scale: 1.08, zIndex: 2 }}
              className={`flex h-24 w-24 flex-col justify-between rounded-2xl border border-white/10 p-3 text-sm ${index === 2 || index === 5 || index === 7 ? "bg-[#7c6bff] text-white" : "bg-[#16161a]"}`}
            >
              <span className="flex items-center gap-1 truncate text-xs opacity-80">
                {tile.imageUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={tile.imageUrl} alt="" className="h-4 w-4 rounded-full object-cover" />
                ) : null}
                <span className="truncate">{tile.label}</span>
              </span>
              <span className="text-lg font-semibold">{tile.value ? `${tile.value}%` : "—"}</span>
            </motion.div>
          ))}
        </div>
      </div>
    </div>
  );
}
