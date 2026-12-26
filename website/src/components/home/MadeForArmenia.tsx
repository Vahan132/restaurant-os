import { useTranslations } from "next-intl";
import { Container } from "@/components/ui/Container";
import { Reveal } from "@/components/ui/Reveal";
import { SectionHeading } from "@/components/ui/Section";

/**
 * Replaces the old testimonials block (its quotes, names and venue logos were
 * placeholders, not real customers). States what the product actually does
 * for restaurants here instead.
 */
const ITEMS = [
  {
    key: "hdm",
    icon: "M6 3h12v18l-3-2-3 2-3-2-3 2V3Zm3 5h6M9 12h6",
  },
  {
    key: "lang",
    icon: "M4 5h9M8.5 3v2m2.5 0c-.6 4-3 7-6.5 9m2.5-5c1.2 2 3 3.6 5 4.5M13 21l4-9 4 9m-6.8-3h5.6",
  },
  {
    key: "offline",
    icon: "M4 15a4 4 0 0 1 2.5-7.4A6 6 0 0 1 18 9a3.5 3.5 0 0 1 1.5 6.7M12 12v8m-3-3 3 3 3-3",
  },
  {
    key: "iiko",
    icon: "M4 7h13l-3-3m6 13H7l3 3",
  },
] as const;

export function MadeForArmenia() {
  const t = useTranslations("home.local");
  return (
    <section className="layer-up py-20 sm:py-28">
      <Container>
        <SectionHeading eyebrow={t("eyebrow")} title={t("title")} titleClassName="leading-[1.2] sm:leading-[1.2]" />
        <div className="mt-14 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {ITEMS.map((it, i) => (
            <Reveal
              as="div"
              key={it.key}
              delay={i}
              className="flex h-full min-w-0 flex-col gap-4 rounded-2xl border border-line bg-paper p-6 shadow-sm"
            >
              <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-terracotta-soft text-terracotta-ink">
                <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" aria-hidden>
                  <path d={it.icon} stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </span>
              <h3 className="break-words font-display text-xl leading-[1.25]">{t(`items.${it.key}.title`)}</h3>
              <p className="text-pretty text-sm leading-relaxed text-muted">{t(`items.${it.key}.body`)}</p>
            </Reveal>
          ))}
        </div>
      </Container>
    </section>
  );
}
