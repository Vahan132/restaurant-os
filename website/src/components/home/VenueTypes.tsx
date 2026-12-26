import { useTranslations } from "next-intl";
import { Container } from "@/components/ui/Container";
import { Reveal } from "@/components/ui/Reveal";
import { SectionHeading } from "@/components/ui/Section";
import { ButtonLink } from "@/components/ui/Button";
import { site } from "@/config/site";

/** BIZTYPE-1 — the kinds of places ArtRestOS adapts to (links into signup with the type). */
const TYPES = ["RESTAURANT", "BAR", "ENTERTAINMENT", "MIXED"] as const;

export function VenueTypes() {
  const t = useTranslations("home.venues");
  return (
    <section id="venues" className="py-20 sm:py-28">
      <Container>
        <SectionHeading eyebrow={t("eyebrow")} title={t("title")} intro={t("intro")} />
        <div className="mt-14 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {TYPES.map((type, i) => (
            <Reveal key={type} delay={i}>
              <div className="flex h-full flex-col gap-3 rounded-2xl border border-line bg-paper p-6">
                <h3 className="font-display text-xl">{t(`types.${type}.name`)}</h3>
                <p className="flex-1 text-pretty text-muted">{t(`types.${type}.body`)}</p>
                <ButtonLink href={`${site.routes.signup}?type=${type}`} variant="secondary" size="sm">
                  {t("cta")}
                </ButtonLink>
              </div>
            </Reveal>
          ))}
        </div>
      </Container>
    </section>
  );
}
