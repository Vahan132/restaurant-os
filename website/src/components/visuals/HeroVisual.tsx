import { useTranslations } from "next-intl";

/**
 * Hero composition: the real product loop in one picture — a POS order on a
 * tablet, the same order arriving on the kitchen screen, the fiscal (HDM)
 * receipt, and today's takings. Built from tokens only (no images), localized,
 * decorative (one aria-label on the wrapper).
 */
const DISHES = [
  { key: "khorovats", price: "4 800" },
  { key: "tolma", price: "3 200" },
  { key: "salad", price: "2 600" },
  { key: "coffee", price: "900" },
] as const;

const ORDER = [
  { key: "khorovats", qty: 2, sum: "9 600" },
  { key: "tolma", qty: 1, sum: "3 200" },
  { key: "coffee", qty: 2, sum: "1 800" },
] as const;

export function HeroVisual() {
  const t = useTranslations("home.visuals.hero");
  const cats = ["grill", "salads", "drinks", "desserts"] as const;

  return (
    <div role="img" aria-label={t("alt")} className="relative mx-auto w-full max-w-[540px] select-none">
      {/* warm stage */}
      <div className="absolute -inset-6 -z-10 rounded-[48px] bg-saffron/15 blur-3xl" aria-hidden />
      <div
        aria-hidden
        className="absolute inset-0 rounded-[36px] border border-line shadow-lg"
        style={{
          background:
            "radial-gradient(90% 70% at 85% 10%, #f6dcc0 0%, rgba(246,220,192,0) 60%), linear-gradient(160deg, #e9b27c 0%, #c9612f 70%, #a44a22 100%)",
        }}
      >
        <div
          className="absolute inset-0 rounded-[36px] opacity-[0.18]"
          style={{
            backgroundImage: "radial-gradient(rgba(255,252,246,.9) 1px, transparent 1.2px)",
            backgroundSize: "18px 18px",
          }}
        />
      </div>

      {/* tablet with the POS */}
      <div className="relative px-5 pb-24 pt-20 sm:px-9">
        <div className="rounded-[22px] border-[6px] border-ink bg-paper shadow-lg">
          <div className="flex items-center justify-between gap-2 border-b border-line px-4 py-2.5">
            <span className="truncate text-2xs font-semibold uppercase tracking-eyebrow text-muted">
              POS · {t("table", { n: 7 })}
            </span>
            <span className="flex shrink-0 gap-1" aria-hidden>
              <span className="h-1.5 w-1.5 rounded-full bg-sage" />
              <span className="h-1.5 w-1.5 rounded-full bg-line" />
            </span>
          </div>

          <div className="grid grid-cols-[1.15fr_1fr] gap-3 p-3 max-[420px]:grid-cols-1">
            {/* menu side */}
            <div className="min-w-0">
              <div className="flex flex-wrap gap-1.5">
                {cats.map((c, i) => (
                  <span
                    key={c}
                    className={`truncate rounded-pill px-2.5 py-1 text-[10px] font-semibold ${
                      i === 0 ? "bg-terracotta text-white" : "bg-sand text-ink-soft"
                    }`}
                  >
                    {t(`categories.${c}`)}
                  </span>
                ))}
              </div>
              <div className="mt-2.5 grid grid-cols-2 gap-2">
                {DISHES.map((d, i) => (
                  <div
                    key={d.key}
                    className={`flex min-h-[64px] min-w-0 flex-col justify-between rounded-xl border p-2 ${
                      i === 0 ? "border-terracotta/40 bg-terracotta-soft" : "border-line bg-cream"
                    }`}
                  >
                    <span className="line-clamp-2 break-words text-[11px] font-semibold leading-tight text-ink">
                      {t(`dishes.${d.key}`)}
                    </span>
                    <span className="text-[10px] tabular-nums text-muted">{d.price} ֏</span>
                  </div>
                ))}
              </div>
            </div>

            {/* order side */}
            <div className="flex min-w-0 flex-col rounded-xl bg-cream p-2.5 max-[420px]:hidden">
              <div className="flex flex-col gap-2">
                {ORDER.map((o) => (
                  <div key={o.key} className="flex items-start justify-between gap-2 text-[11px] leading-tight">
                    <span className="min-w-0 text-ink-soft">
                      <span className="font-semibold text-terracotta-ink">{o.qty}×</span>{" "}
                      <span className="break-words">{t(`dishes.${o.key}`)}</span>
                    </span>
                    <span className="shrink-0 tabular-nums text-muted">{o.sum}</span>
                  </div>
                ))}
              </div>
              <div className="mt-auto flex items-center justify-between gap-2 border-t border-line pt-2 text-xs font-semibold">
                <span className="truncate">{t("total")}</span>
                <span className="shrink-0 tabular-nums text-terracotta-ink">14 600 ֏</span>
              </div>
              <span className="mt-2 rounded-lg bg-terracotta px-2 py-1.5 text-center text-[10px] font-semibold leading-tight text-white">
                {t("send")}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* kitchen ticket */}
      <div
        className="absolute -top-5 right-3 w-[48%] max-w-[220px] rounded-2xl bg-ink p-3.5 text-cream shadow-lg animate-subtle-float sm:-right-5"
        aria-hidden
      >
        <div className="flex items-start justify-between gap-2">
          <span className="min-w-0">
            <span className="block truncate text-xs font-semibold text-cream">{t("kitchen")}</span>
            <span className="block truncate text-[10px] text-cream/60">{t("table", { n: 7 })}</span>
          </span>
          <span className="shrink-0 rounded-pill bg-saffron/90 px-1.5 py-0.5 text-[10px] font-semibold tabular-nums text-ink">
            04:12
          </span>
        </div>
        <ul className="mt-2.5 flex flex-col gap-1.5 text-[11px] leading-tight">
          <li className="flex items-center gap-2">
            <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-sage" />
            <span className="min-w-0 break-words">2× {t("dishes.khorovats")}</span>
          </li>
          <li className="flex items-center gap-2">
            <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-saffron" />
            <span className="min-w-0 break-words">1× {t("dishes.tolma")}</span>
          </li>
        </ul>
      </div>

      {/* fiscal receipt */}
      <div
        className="absolute bottom-7 left-3 w-[46%] max-w-[210px] rounded-2xl border border-line bg-paper p-3 shadow-md animate-subtle-float sm:-left-6"
        style={{ animationDelay: "1.2s" }}
        aria-hidden
      >
        <div className="flex items-center gap-2.5">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-sage-soft text-sage-deep">
            <svg viewBox="0 0 16 16" className="h-4 w-4" fill="none">
              <path d="M3.5 8.4 6.5 11l6-6.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </span>
          <div className="min-w-0">
            <p className="truncate text-[11px] font-semibold text-ink">{t("receipt")}</p>
            <p className="truncate text-[10px] text-muted">{t("printed")} · №000184</p>
          </div>
        </div>
      </div>

      {/* today */}
      <div
        className="absolute -bottom-6 right-5 w-[42%] max-w-[200px] rounded-2xl border border-line bg-paper p-3 shadow-md animate-subtle-float sm:right-10"
        style={{ animationDelay: "2.4s" }}
        aria-hidden
      >
        <p className="truncate text-2xs uppercase tracking-eyebrow text-muted">{t("today")}</p>
        <p className="whitespace-nowrap font-display text-lg tabular-nums leading-tight text-ink sm:text-xl">1 284 000 ֏</p>
        <div className="mt-1.5 flex h-6 items-end gap-1">
          {[38, 52, 46, 64, 58, 80, 92].map((h, i) => (
            <span
              key={i}
              className={`flex-1 rounded-sm ${i === 6 ? "bg-terracotta" : "bg-terracotta/35"}`}
              style={{ height: `${h}%` }}
            />
          ))}
        </div>
      </div>
    </div>
  );
}
