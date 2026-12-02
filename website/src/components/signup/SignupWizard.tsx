"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { z } from "zod";
import { useLocale, useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { Container } from "@/components/ui/Container";
import { Button } from "@/components/ui/Button";
import { Field, Input } from "@/components/ui/Field";
import { PasswordInput } from "@/components/ui/PasswordInput";
import { Stepper } from "./Stepper";
import { PasswordStrength } from "@/components/auth/PasswordStrength";
import {
  usePlans,
  useSubdomainAvailability,
  useEmailAvailability,
  useSignup,
  planFeatures,
  type PublicPlanResponse,
} from "@/api/hooks";
import { normalizeError } from "@/api/http-client";
import { ResendVerification } from "@/components/auth/ResendVerification";
import { formatMoney } from "@/lib/money";
import { validateSlugFormat, slugify, SLUG_MIN, SLUG_MAX, type SlugReason } from "@/lib/slug";
import { buildCustomerUrl } from "@/lib/platform";
import { cn } from "@/lib/cn";
import { toast } from "@/lib/toast";
import { useApiError } from "@/hooks/useApiError";

type Data = {
  ownerName: string;
  email: string;
  password: string;
  businessName: string;
  planCode: string;
  restaurantName: string;
  slug: string;
  currency: string;
  defaultLanguage: string;
  timezone: string;
  agreeTerms: boolean;
  /** BIZTYPE-1: kind of place (defaults + wording in the apps). */
  businessType: BusinessType;
};

type BusinessType = "RESTAURANT" | "BAR" | "ENTERTAINMENT" | "MIXED";
const BUSINESS_TYPES: BusinessType[] = ["RESTAURANT", "BAR", "ENTERTAINMENT", "MIXED"];

const EMAIL_FORMAT = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function useDebounced<T>(value: T, delay = 400): T {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), delay);
    return () => clearTimeout(t);
  }, [value, delay]);
  return v;
}

export function SignupWizard() {
  const t = useTranslations("signup");
  const tv = useTranslations("validation");
  const params = useSearchParams();
  const locale = useLocale();
  // SIGNUP-VERIFY-1: after a successful signup we show "check your inbox".
  const [sentTo, setSentTo] = useState<string | null>(null);
  const signup = useSignup();
  const { message: errorMessage, toastError } = useApiError();

  const tv2 = useTranslations("home.venues");
  const STEPS = [t("steps.account"), t("steps.plan"), t("steps.restaurant")];

  const accountSchema = useMemo(
    () =>
      z.object({
        ownerName: z.string().min(2, tv("ownerName")),
        email: z.string().min(1, tv("email.required")).email(tv("email.invalid")),
        password: z.string().min(8, tv("password.min8")),
        businessName: z.string().min(2, tv("businessName")),
      }),
    [tv],
  );
  const restaurantSchema = useMemo(
    () =>
      z.object({
        restaurantName: z.string().min(2, tv("restaurantName")),
        currency: z.string().min(1),
        defaultLanguage: z.string().min(1),
        timezone: z.string().min(1, tv("timezone")),
      }),
    [tv],
  );

  const [step, setStep] = useState(0);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [data, setData] = useState<Data>(() => ({
    ownerName: "",
    email: "",
    password: "",
    businessName: "",
    planCode: params.get("plan") ?? "",
    restaurantName: "",
    slug: "",
    currency: "USD",
    defaultLanguage: "en",
    timezone: "UTC",
    agreeTerms: false,
    businessType:
      BUSINESS_TYPES.find((b) => b === params.get("type")?.toUpperCase()) ?? "RESTAURANT",
  }));

  const set = (patch: Partial<Data>) => {
    setData((d) => ({ ...d, ...patch }));
    setErrors((prev) => {
      const touched = Object.keys(patch).filter((k) => prev[k]);
      if (!touched.length) return prev;
      const next = { ...prev };
      for (const k of touched) delete next[k];
      return next;
    });
  };

  useEffect(() => {
    setData((d) => ({ ...d, timezone: detectTimezone() }));
  }, []);

  // --- Plans -------------------------------------------------------------
  const plansQuery = usePlans();
  const plans = (
    Array.isArray(plansQuery.data)
      ? plansQuery.data
      : (plansQuery.data as { data?: PublicPlanResponse[] } | undefined)?.data ?? []
  ) as PublicPlanResponse[];

  useEffect(() => {
    if (!data.planCode && plans.length) {
      const fromQuery = params.get("plan");
      const match = plans.find((p) => p.code === fromQuery);
      if (match) set({ planCode: match.code });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [plans.length]);

  // --- Subdomain availability -------------------------------------------
  const slugFormat = validateSlugFormat(data.slug);
  const debouncedSlug = useDebounced(data.slug);
  const checkEnabled = slugFormat.valid && debouncedSlug === data.slug && debouncedSlug.length >= 3;
  const availabilityQuery = useSubdomainAvailability(debouncedSlug, checkEnabled);

  const slugState = useMemo(() => {
    if (!data.slug) return { kind: "idle" as const };
    if (!slugFormat.valid) return { kind: "invalid" as const, reason: slugFormat.reason };
    if (debouncedSlug !== data.slug || availabilityQuery.isFetching)
      return { kind: "checking" as const };
    if (availabilityQuery.data) {
      return availabilityQuery.data.available
        ? { kind: "available" as const }
        : { kind: "unavailable" as const, reason: availabilityQuery.data.reason ?? "taken" };
    }
    return { kind: "idle" as const };
  }, [data.slug, slugFormat, debouncedSlug, availabilityQuery.isFetching, availabilityQuery.data]);

  const emailFormatValid = EMAIL_FORMAT.test(data.email.trim());
  const debouncedEmail = useDebounced(data.email);
  const emailCheckEnabled = emailFormatValid && debouncedEmail === data.email;
  const emailQuery = useEmailAvailability(debouncedEmail.trim().toLowerCase(), emailCheckEnabled);

  const emailState = useMemo<EmailStateValue>(() => {
    if (!data.email || !emailFormatValid) return { kind: "idle" };
    if (debouncedEmail !== data.email || emailQuery.isFetching) return { kind: "checking" };
    if (emailQuery.data) {
      return emailQuery.data.available ? { kind: "available" } : { kind: "unavailable" };
    }
    return { kind: "idle" };
  }, [data.email, emailFormatValid, debouncedEmail, emailQuery.isFetching, emailQuery.data]);

  // --- Step navigation ---------------------------------------------------
  function validateStep(target: number): boolean {
    setErrors({});
    if (step === 0) {
      const r = accountSchema.safeParse(data);
      if (!r.success) {
        setErrors(fieldErrors(r.error));
        return false;
      }
      if (emailState.kind !== "available") {
        return false;
      }
      if (!data.agreeTerms) {
        setErrors({ agreeTerms: tv("agreeTerms") });
        return false;
      }
    }
    if (step === 1) {
      if (!data.planCode) {
        setErrors({ planCode: t("plan.chooseToContinue") });
        return false;
      }
    }
    if (step === 2 && target > 2) {
      const r = restaurantSchema.safeParse(data);
      if (!r.success) {
        setErrors(fieldErrors(r.error));
        return false;
      }
      if (slugState.kind !== "available") {
        setErrors({ slug: t("slug.pick") });
        return false;
      }
    }
    return true;
  }

  function next() {
    if (!validateStep(step + 1)) return;
    setStep((s) => Math.min(s + 1, STEPS.length - 1));
  }
  function back() {
    setErrors({});
    setStep((s) => Math.max(s - 1, 0));
  }

  async function submit() {
    if (!validateStep(3)) return;
    try {
      const res = await signup.mutateAsync({
        data: {
          ownerName: data.ownerName,
          email: data.email,
          password: data.password,
          businessName: data.businessName,
          planCode: data.planCode,
          restaurantName: data.restaurantName,
          slug: data.slug,
          currency: data.currency,
          defaultLanguage: data.defaultLanguage,
          timezone: data.timezone,
          locale: (["hy", "ru", "en"] as const).find((l) => l === locale),
          // Sent beside the generated DTO fields (the client predates it).
          ...({ businessType: data.businessType } as object),
        },
      });
      toast.success(t("toastSuccess"), { description: t("toastSuccessDesc") });
      setSentTo(res.email);
      window.scrollTo({ top: 0 });
    } catch (err) {
      const { code } = normalizeError(err);
      if (code === "EMAIL_TAKEN") {
        setErrors({ email: errorMessage(err) });
        setStep(0);
        return;
      }
      if (code === "SLUG_TAKEN" || code === "INVALID_SLUG") {
        setErrors({ slug: errorMessage(err) });
        setStep(2);
        return;
      }
      toastError(err, t("toastError"));
    }
  }

  if (sentTo) {
    return (
      <Container size="default" className="layer-up py-14 sm:py-20">
        <div className="mx-auto max-w-md rounded-2xl border border-line bg-paper p-8 text-center shadow-sm sm:p-10">
          <h1 className="font-display text-2xl min-[425px]:text-3xl">{t("checkEmail.title")}</h1>
          <p className="mt-3 text-pretty text-muted">
            {t.rich("checkEmail.body", {
              email: () => <span className="font-semibold text-ink">{sentTo}</span>,
            })}
          </p>
          <p className="mt-3 text-sm font-medium text-ink">{t("checkEmail.trial")}</p>
          <p className="mt-3 text-sm text-muted">{t("checkEmail.spam")}</p>
          <div className="mt-7 flex flex-col gap-3">
            <ResendVerification email={sentTo} startCoolingDown />
            <Link
              href={`/login?email=${encodeURIComponent(sentTo)}`}
              className="text-sm font-semibold text-terracotta-ink hover:underline"
            >
              {t("checkEmail.signIn")}
            </Link>
          </div>
        </div>
      </Container>
    );
  }

  return (
    <Container size="default" className="layer-up py-14 sm:py-20">
      <div className="mx-auto max-w-2xl">
        <div className="mb-10 flex flex-col items-center gap-6 text-center">
          <span className="eyebrow">{t("eyebrow")}</span>
          <Stepper steps={STEPS} current={step} />
        </div>

        <div className="rounded-2xl border border-line bg-paper p-6 shadow-sm sm:p-9">
          {step === 0 && (
            <div className="flex flex-col gap-5">
              <h1 className="font-display text-2xl">{t("account.title")}</h1>
              <div className="grid gap-5 sm:grid-cols-2">
                <Field label={t("account.name")} htmlFor="ownerName" error={errors.ownerName} required>
                  <Input
                    id="ownerName"
                    value={data.ownerName}
                    invalid={!!errors.ownerName}
                    autoComplete="name"
                    onChange={(e) => set({ ownerName: e.target.value })}
                  />
                </Field>
                <Field
                  label={t("account.businessName")}
                  htmlFor="businessName"
                  error={errors.businessName}
                  required
                >
                  <Input
                    id="businessName"
                    value={data.businessName}
                    invalid={!!errors.businessName}
                    autoComplete="organization"
                    onChange={(e) => set({ businessName: e.target.value })}
                  />
                </Field>
              </div>
              <Field label={t("account.email")} htmlFor="email" error={errors.email} required>
                <Input
                  id="email"
                  type="email"
                  value={data.email}
                  invalid={!!errors.email || emailState.kind === "unavailable"}
                  autoComplete="email"
                  onChange={(e) => set({ email: e.target.value })}
                />
                <EmailStatus state={emailState} />
              </Field>
              <Field
                label={t("account.password")}
                htmlFor="password"
                error={errors.password}
                hint={t("account.passwordHint")}
                required
              >
                <PasswordInput
                  id="password"
                  value={data.password}
                  invalid={!!errors.password}
                  autoComplete="new-password"
                  onChange={(e) => set({ password: e.target.value })}
                />
                <div className="mt-2">
                  <PasswordStrength value={data.password} />
                </div>
              </Field>

              <div className="flex flex-col gap-1.5">
                <label htmlFor="agreeTerms" className="flex items-start gap-3 text-sm text-ink-soft">
                  <input
                    id="agreeTerms"
                    type="checkbox"
                    checked={data.agreeTerms}
                    aria-invalid={!!errors.agreeTerms || undefined}
                    onChange={(e) => set({ agreeTerms: e.target.checked })}
                    className="mt-0.5 h-4 w-4 shrink-0 cursor-pointer rounded border-line text-terracotta accent-terracotta focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-terracotta"
                  />
                  <span>
                    {t.rich("account.agree", {
                      terms: (chunks) => (
                        <Link
                          href="/legal/terms"
                          target="_blank"
                          className="font-semibold text-terracotta-ink hover:underline"
                        >
                          {chunks}
                        </Link>
                      ),
                      privacy: (chunks) => (
                        <Link
                          href="/legal/privacy"
                          target="_blank"
                          className="font-semibold text-terracotta-ink hover:underline"
                        >
                          {chunks}
                        </Link>
                      ),
                    })}
                  </span>
                </label>
                {errors.agreeTerms ? (
                  <p className="text-xs font-medium text-terracotta-ink" role="alert">
                    {errors.agreeTerms}
                  </p>
                ) : null}
              </div>
            </div>
          )}

          {step === 1 && (
            <div className="flex flex-col gap-5">
              <h1 className="font-display text-2xl">{t("plan.title")}</h1>
              <p className="text-sm text-muted">{t("plan.trialNote")}</p>
              {plansQuery.isLoading ? (
                <PlanSkeleton />
              ) : plansQuery.isError ? (
                <ErrorRetry onRetry={() => plansQuery.refetch()} />
              ) : (
                <div className="flex flex-col gap-3">
                  {plans.map((plan) => (
                    <PlanOption
                      key={plan.code}
                      plan={plan}
                      selected={data.planCode === plan.code}
                      invalid={!!errors.planCode}
                      onSelect={() => {
                        set({ planCode: plan.code });
                        if (errors.planCode) setErrors({});
                      }}
                    />
                  ))}
                </div>
              )}
              {errors.planCode ? (
                <p className="text-xs font-medium text-terracotta-ink" role="alert">
                  {errors.planCode}
                </p>
              ) : null}
            </div>
          )}

          {step === 2 && (
            <div className="flex flex-col gap-5">
              <h1 className="font-display text-2xl">{t("restaurant.title")}</h1>
              <div className="flex flex-col gap-2">
                <span className="text-sm font-medium">{t("restaurant.businessType")}</span>
                <div className="grid gap-2 sm:grid-cols-2">
                  {BUSINESS_TYPES.map((b) => (
                    <button
                      key={b}
                      type="button"
                      onClick={() => set({ businessType: b })}
                      aria-pressed={data.businessType === b}
                      className={`rounded-xl border p-3 text-left transition-colors ${
                        data.businessType === b
                          ? "border-terracotta bg-terracotta-soft/40"
                          : "border-line hover:border-terracotta/40"
                      }`}
                    >
                      <span className="block font-medium">{tv2(`types.${b}.name`)}</span>
                      <span className="block text-xs text-muted">{tv2(`types.${b}.body`)}</span>
                    </button>
                  ))}
                </div>
                <span className="text-xs text-muted">{t("restaurant.businessTypeHint")}</span>
              </div>
              <Field
                label={t("restaurant.name")}
                htmlFor="restaurantName"
                error={errors.restaurantName}
                required
              >
                <Input
                  id="restaurantName"
                  value={data.restaurantName}
                  invalid={!!errors.restaurantName}
                  onChange={(e) => {
                    const name = e.target.value;
                    set(data.slug ? { restaurantName: name } : { restaurantName: name, slug: slugify(name) });
                  }}
                />
              </Field>

              <Field
                label={t("restaurant.subdomain")}
                htmlFor="slug"
                error={errors.slug}
                hint={t.rich("restaurant.subdomainHint", {
                  url: () => (
                    <span className="font-medium text-ink-soft">
                      {buildCustomerUrl(data.slug || t("restaurant.placeholder"))}
                    </span>
                  ),
                })}
                required
              >
                <Input
                  id="slug"
                  value={data.slug}
                  invalid={slugState.kind === "invalid" || slugState.kind === "unavailable"}
                  placeholder={t("restaurant.placeholder")}
                  autoCapitalize="none"
                  spellCheck={false}
                  onChange={(e) => set({ slug: slugify(e.target.value) })}
                />
                <SlugStatus state={slugState} />
              </Field>

              <div className="grid gap-5 sm:grid-cols-3">
                <Field label={t("restaurant.currency")} htmlFor="currency">
                  <Select
                    id="currency"
                    value={data.currency}
                    onChange={(v) => set({ currency: v })}
                    options={[
                      ["USD", "USD ($)"],
                      ["EUR", "EUR (€)"],
                      ["GBP", "GBP (£)"],
                      ["AMD", "AMD (֏)"],
                      ["RUB", "RUB (₽)"],
                    ]}
                  />
                </Field>
                <Field label={t("restaurant.language")} htmlFor="defaultLanguage">
                  <Select
                    id="defaultLanguage"
                    value={data.defaultLanguage}
                    onChange={(v) => set({ defaultLanguage: v })}
                    options={[
                      ["en", "English"],
                      ["hy", "Հայերեն"],
                      ["ru", "Русский"],
                    ]}
                  />
                </Field>
                <Field label={t("restaurant.timezone")} htmlFor="timezone" error={errors.timezone}>
                  <Select
                    id="timezone"
                    value={data.timezone}
                    onChange={(v) => set({ timezone: v })}
                    options={TIMEZONE_OPTIONS}
                  />
                </Field>
              </div>
            </div>
          )}

          {/* Nav */}
          <div className="mt-9 flex items-center justify-between gap-3">
            {step > 0 ? (
              <Button variant="ghost" onClick={back} type="button">
                ← {t("nav.back")}
              </Button>
            ) : (
              <span />
            )}
            {step < STEPS.length - 1 ? (
              <Button onClick={next} type="button">
                {t("nav.continue")}
              </Button>
            ) : (
              <Button onClick={submit} type="button" disabled={signup.isPending}>
                {signup.isPending ? t("nav.creating") : t("nav.create")}
              </Button>
            )}
          </div>
        </div>

        <p className="mt-6 text-center text-sm text-muted">
          {t.rich("signin", {
            link: (chunks) => (
              <Link href="/login" className="font-semibold text-terracotta-ink hover:underline">
                {chunks}
              </Link>
            ),
          })}
        </p>
      </div>
    </Container>
  );
}

/* ------------------------------ pieces --------------------------------- */

function fieldErrors(error: z.ZodError): Record<string, string> {
  const out: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = String(issue.path[0] ?? "");
    if (key && !out[key]) out[key] = issue.message;
  }
  return out;
}

function PlanOption({
  plan,
  selected,
  invalid,
  onSelect,
}: {
  plan: PublicPlanResponse;
  selected: boolean;
  invalid?: boolean;
  onSelect: () => void;
}) {
  const t = useTranslations("signup.plan");
  const ti = useTranslations("common");
  const locale = useLocale();
  return (
    <button
      type="button"
      onClick={onSelect}
      aria-pressed={selected}
      className={cn(
        "flex w-full items-start justify-between gap-4 rounded-xl border p-4 text-left transition-all",
        selected
          ? "border-terracotta bg-terracotta-soft/50 shadow-sm"
          : invalid
            ? "border-terracotta bg-cream"
            : "border-line bg-cream hover:border-terracotta/40",
      )}
    >
      <div>
        <div className="flex items-center gap-2">
          <span className="font-display text-lg text-ink">{plan.name}</span>
          {selected ? (
            <span className="rounded-pill bg-terracotta px-2 py-0.5 text-2xs font-semibold text-white">
              {t("selected")}
            </span>
          ) : null}
        </div>
        <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted">
          {planFeatures(plan)
            .slice(0, 4)
            .map((f) => (
              <li key={f} className="flex items-center gap-1.5">
                <span className="h-1 w-1 rounded-full bg-terracotta/60" />
                {f}
              </li>
            ))}
        </ul>
      </div>
      <div className="shrink-0 text-right">
        <div className="font-display text-2xl text-ink">
          {formatMoney(plan.priceAmount, plan.currency, locale)}
        </div>
        <div className="text-xs text-muted">
          {plan.interval ? ti("interval", { interval: plan.interval }) : null}
        </div>
      </div>
    </button>
  );
}

function PlanSkeleton() {
  return (
    <div className="flex flex-col gap-3">
      {[0, 1, 2].map((i) => (
        <div key={i} className="h-20 animate-pulse rounded-xl border border-line bg-cream" />
      ))}
    </div>
  );
}

function ErrorRetry({ onRetry }: { onRetry: () => void }) {
  const t = useTranslations("signup.plan");
  const tc = useTranslations("account.query");
  return (
    <div className="flex flex-col items-start gap-3 rounded-xl border border-line bg-cream p-5">
      <p className="text-sm text-muted">{t("loadError")}</p>
      <Button variant="secondary" size="sm" onClick={onRetry} type="button">
        {tc("retry")}
      </Button>
    </div>
  );
}

type EmailStateValue =
  | { kind: "idle" }
  | { kind: "checking" }
  | { kind: "available" }
  | { kind: "unavailable" };

function EmailStatus({ state }: { state: EmailStateValue }) {
  const t = useTranslations("signup.email");
  const tv = useTranslations("validation.email");
  if (state.kind === "idle") return null;

  let text = "";
  let cls = "text-terracotta-ink";
  if (state.kind === "checking") {
    text = t("checking");
    cls = "text-muted";
  } else if (state.kind === "available") {
    text = t("available");
    cls = "text-sage-deep";
  } else {
    text = tv("taken");
  }
  return <p className={cn("mt-1.5 text-xs font-medium", cls)}>{text}</p>;
}

type SlugStateValue =
  | { kind: "idle" }
  | { kind: "checking" }
  | { kind: "available" }
  | { kind: "invalid"; reason?: SlugReason }
  | { kind: "unavailable"; reason?: string };

function SlugStatus({ state }: { state: SlugStateValue }) {
  const t = useTranslations("signup.slug");
  const tv = useTranslations("validation.slug");
  if (state.kind === "idle") return null;

  let text = "";
  let cls = "text-terracotta-ink";
  if (state.kind === "checking") {
    text = t("checking");
    cls = "text-muted";
  } else if (state.kind === "available") {
    text = t("available");
    cls = "text-sage-deep";
  } else if (state.kind === "invalid" && state.reason) {
    text = tv(state.reason, { min: SLUG_MIN, max: SLUG_MAX });
  } else if (state.kind === "unavailable") {
    const reason = state.reason === "reserved" || state.reason === "invalid" ? state.reason : "taken";
    text = tv(reason);
  }
  return <p className={cn("mt-1.5 text-xs font-medium", cls)}>{text}</p>;
}

function Select({
  id,
  value,
  onChange,
  options,
}: {
  id: string;
  value: string;
  onChange: (value: string) => void;
  options: [string, string][];
}) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const activeRef = useRef<HTMLButtonElement>(null);
  const selected = options.find(([v]) => v === value);

  useEffect(() => {
    if (!open) return;
    activeRef.current?.scrollIntoView({ block: "nearest" });
    const onPointerDown = (e: MouseEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  return (
    <div ref={rootRef} className="relative">
      <button
        id={id}
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className={cn(
          "flex w-full items-center justify-between gap-2 rounded-md border border-line bg-paper py-2.5 pl-3.5 pr-3 text-left text-base text-ink",
          "transition-colors duration-fast hover:border-terracotta/40",
          "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-terracotta",
        )}
      >
        <span className="truncate">{selected?.[1] ?? value}</span>
        <svg
          aria-hidden
          viewBox="0 0 24 24"
          fill="none"
          className={cn(
            "h-4 w-4 shrink-0 text-muted transition-transform duration-fast",
            open && "rotate-180",
          )}
        >
          <path
            d="m6 9 6 6 6-6"
            stroke="currentColor"
            strokeWidth="1.75"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </button>

      <div
        role="listbox"
        className={cn(
          "absolute left-0 top-full z-50 mt-2 max-h-44 w-full overflow-y-auto rounded-lg border border-line bg-paper p-1 shadow-lg",
          "origin-top transition-all duration-fast ease-out-soft",
          open
            ? "pointer-events-auto scale-100 opacity-100"
            : "pointer-events-none scale-95 opacity-0",
        )}
      >
        {options.map(([v, label]) => {
          const active = v === value;
          return (
            <button
              key={v}
              ref={active ? activeRef : undefined}
              type="button"
              role="option"
              aria-selected={active}
              onClick={() => {
                onChange(v);
                setOpen(false);
              }}
              className={cn(
                "flex w-full items-center justify-between gap-3 rounded-md px-3 py-2 text-left text-sm transition-colors duration-fast",
                active
                  ? "bg-sand/60 font-semibold text-terracotta-ink"
                  : "text-ink-soft hover:bg-sand/60 hover:text-ink",
              )}
            >
              <span>{label}</span>
              <svg
                aria-hidden
                viewBox="0 0 24 24"
                fill="none"
                className={cn("h-4 w-4 shrink-0 text-terracotta", !active && "opacity-0")}
              >
                <path
                  d="m5 13 4 4L19 7"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            </button>
          );
        })}
      </div>
    </div>
  );
}

function detectTimezone(): string {
  const hours = Math.round(-new Date().getTimezoneOffset() / 60);
  return offsetToZone(Math.max(-12, Math.min(14, hours)));
}

function offsetToZone(hours: number): string {
  if (hours === 0) return "UTC";
  // IANA "Etc/GMT±N" (sign inverted by POSIX convention) — NO spaces, or every
  // Intl/DB time-zone use of the restaurant fails ("Invalid time zone").
  return `Etc/GMT${hours > 0 ? "-" : "+"}${Math.abs(hours)}`;
}

const TIMEZONE_OPTIONS: [string, string][] = (() => {
  const out: [string, string][] = [];
  for (let h = 14; h >= -12; h--) {
    const label = h === 0 ? "0 UTC" : `${h > 0 ? "+ " : "- "}${Math.abs(h)} UTC`;
    out.push([offsetToZone(h), label]);
  }
  return out;
})();
