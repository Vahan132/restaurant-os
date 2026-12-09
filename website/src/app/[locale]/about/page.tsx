import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Container } from "@/components/ui/Container";
import { Reveal } from "@/components/ui/Reveal";
import { Section, SectionHeading } from "@/components/ui/Section";
import { ButtonLink } from "@/components/ui/Button";
import { site } from "@/config/site";
import { localizedAlternates } from "@/i18n/metadata";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "metadata.about" });
  return {
    title: t("title"),
    description: t("description"),
    alternates: localizedAlternates(locale, "/about"),
  };
}

const valueKeys = ["craft", "calm", "fast", "honest"] as const;
const flowSteps = [
  { key: "qr", time: "19:02" },
  { key: "pos", time: "19:03" },
  { key: "kitchen", time: "19:03" },
  { key: "receipt", time: "20:41" },
  { key: "reports", time: "20:41" },
] as const;

export default async function AboutPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("about");

  return (
    <>
      {/* Hero */}
      <section className="wash-warm layer-up pb-8 pt-20 sm:pt-28">
        <Container>
          <div className="grid items-center gap-12 lg:grid-cols-[1.1fr_0.9fr]">
            <div className="flex flex-col items-start gap-6">
              <Reveal trigger="mount">
                <span className="eyebrow">{t("eyebrow")}</span>
              </Reveal>
              <Reveal trigger="mount" delay={1}>
                <h1 className="text-balance font-display leading-[1.2] text-[clamp(2.125rem,calc(16px+4.8vw),3.25rem)]">
                  {t("title")}
                </h1>
              </Reveal>
              <Reveal trigger="mount" delay={2}>
                <p className="max-w-xl text-pretty text-muted text-[clamp(0.9375rem,calc(10px+1.333vw),1.25rem)]">
                  {t("lead", { brand: site.name })}
                </p>
              </Reveal>
            </div>
            <Reveal delay={2} className="relative">
              <div
                role="img"
                aria-label={t("heroImageAlt")}
                className="relative mx-auto w-full max-w-md overflow-hidden rounded-[32px] border border-line p-6 shadow-lg sm:p-8"
                style={{
                  background:
                    "radial-gradient(90% 70% at 90% 0%, #f6dcc0 0%, rgba(246,220,192,0) 60%), linear-gradient(160deg, #e9b27c 0%, #c9612f 72%, #a44a22 100%)",
                }}
              >
                <div className="rounded-2xl bg-paper/95 p-5 shadow-md backdrop-blur-sm sm:p-6">
                  <p className="text-2xs font-semibold uppercase tracking-eyebrow text-terracotta-ink">
                    {t("flow.title")}
                  </p>
                  <ol className="relative mt-5 flex flex-col gap-5">
                    <span aria-hidden className="absolute bottom-3 left-[15px] top-3 w-px bg-line" />
                    {flowSteps.map((step, i) => (
                      <li key={step.key} className="relative flex items-start gap-4">
                        <span
                          className={`relative z-10 flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs font-semibold ${
                            i === flowSteps.length - 1
                              ? "bg-terracotta text-white"
                              : "border border-line bg-cream text-ink-soft"
                          }`}
                        >
                          {i + 1}
                        </span>
                        <div className="flex min-w-0 flex-1 items-baseline justify-between gap-3 pt-1">
                          <span className="min-w-0 break-words text-sm font-medium leading-snug text-ink">
                            {t(`flow.steps.${step.key}`)}
                          </span>
                          <span className="shrink-0 text-2xs tabular-nums text-muted">{step.time}</span>
                        </div>
                      </li>
                    ))}
                  </ol>
                </div>
              </div>
            </Reveal>
          </div>
        </Container>
      </section>

      {/* Mission */}
      <Section>
        <div className="mx-auto max-w-3xl text-center">
          <Reveal>
            <span className="eyebrow">{t("missionEyebrow")}</span>
          </Reveal>
          <Reveal delay={1}>
            <p className="mt-5 text-balance font-display font-[480] leading-[1.2] text-ink text-[clamp(1.5rem,calc(7px+4.53vw),2.25rem)]">
              {t("mission")}
            </p>
          </Reveal>
        </div>
      </Section>

      {/* Values */}
      <Section tone="sand">
        <SectionHeading
          eyebrow={t("valuesEyebrow")}
          title={t("valuesTitle")}
          titleClassName="leading-[1.2] sm:leading-[1.2]"
        />
        <div className="mt-14 grid grid-cols-1 gap-6 md:grid-cols-2">
          {valueKeys.map((k, i) => (
            <Reveal
              as="div"
              key={k}
              delay={i}
              className="rounded-2xl border border-line bg-paper p-7 shadow-sm"
            >
              <h3 className="font-display text-2xl leading-[1.2]">{t(`values.${k}.title`)}</h3>
              <p className="mt-3 text-pretty text-muted">{t(`values.${k}.body`)}</p>
            </Reveal>
          ))}
        </div>
      </Section>

      {/* CTA */}
      <Section tone="sand">
        <Reveal className="flex flex-col items-center gap-6 text-center">
          <h2 className="text-balance font-display text-4xl leading-[1.2] sm:text-5xl/[1.2]">{t("ctaTitle")}</h2>
          <p className="max-w-xl text-pretty text-lg text-muted">{t("ctaBody")}</p>
          <div className="flex flex-col gap-3 sm:flex-row">
            <ButtonLink href={site.routes.signup} size="lg">
              {t("ctaPrimary")}
            </ButtonLink>
            <ButtonLink href="/pricing" variant="secondary" size="lg">
              {t("ctaSecondary")}
            </ButtonLink>
          </div>
        </Reveal>
      </Section>
    </>
  );
}
