/**
 * EMAIL-1 — transactional email templates (hy / ru / en). Pure functions: each
 * returns { subject, html, text }. Brand palette from the ArtRestOS logo kit.
 */

export type EmailLocale = 'hy' | 'ru' | 'en';

export interface RenderedEmail {
  subject: string;
  html: string;
  text: string;
}

export function toEmailLocale(value: string | null | undefined): EmailLocale {
  const v = (value ?? '').trim().toLowerCase().slice(0, 2);
  return v === 'hy' || v === 'ru' ? v : 'en';
}

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

const INK = '#23201A';
const TERRACOTTA = '#BE4D2B';
const CREAM = '#FAF6EE';

interface Layout {
  lang: EmailLocale;
  heading: string;
  paragraphs: string[];
  button?: { label: string; url: string };
  footnote?: string;
  footer: string;
}

function layout(l: Layout): string {
  const p = l.paragraphs
    .map(
      (t) =>
        `<p style="margin:0 0 14px;font-size:15px;line-height:1.55;color:${INK}">${escapeHtml(t)}</p>`,
    )
    .join('');
  const button = l.button
    ? `<p style="margin:24px 0"><a href="${escapeHtml(l.button.url)}" style="display:inline-block;background:${TERRACOTTA};color:#ffffff;text-decoration:none;font-weight:600;font-size:15px;padding:12px 22px;border-radius:8px">${escapeHtml(l.button.label)}</a></p>
<p style="margin:0 0 14px;font-size:12px;line-height:1.5;color:#6b665c;word-break:break-all">${escapeHtml(l.button.url)}</p>`
    : '';
  const footnote = l.footnote
    ? `<p style="margin:18px 0 0;font-size:13px;line-height:1.5;color:#6b665c">${escapeHtml(l.footnote)}</p>`
    : '';
  return `<!doctype html><html lang="${l.lang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeHtml(l.heading)}</title></head>
<body style="margin:0;padding:0;background:${CREAM};font-family:-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${CREAM};padding:32px 12px"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#ffffff;border-radius:12px;border:1px solid #ece6da">
<tr><td style="background:${INK};border-radius:12px 12px 0 0;padding:18px 28px;color:#ffffff;font-size:18px;font-weight:700;letter-spacing:.3px">Art<span style="color:#E8875F">Rest</span>OS</td></tr>
<tr><td style="padding:28px">
<h1 style="margin:0 0 18px;font-size:21px;line-height:1.3;color:${INK}">${escapeHtml(l.heading)}</h1>
${p}${button}${footnote}
</td></tr></table>
<p style="max-width:520px;margin:16px auto 0;font-size:12px;line-height:1.5;color:#8a8478">${escapeHtml(l.footer)}</p>
</td></tr></table></body></html>`;
}

function text(l: Layout): string {
  return [
    l.heading,
    '',
    ...l.paragraphs,
    ...(l.button ? ['', `${l.button.label}: ${l.button.url}`] : []),
    ...(l.footnote ? ['', l.footnote] : []),
    '',
    '— ArtRestOS',
  ].join('\n');
}

function render(subject: string, l: Layout): RenderedEmail {
  return { subject, html: layout(l), text: text(l) };
}

const FOOTER: Record<EmailLocale, string> = {
  en: 'ArtRestOS — restaurant operating system. This is an automated message; replies are not monitored.',
  ru: 'ArtRestOS — система управления рестораном. Это автоматическое письмо, отвечать на него не нужно.',
  hy: 'ArtRestOS — ռեստորանի կառավարման համակարգ։ Սա ավտոմատ նամակ է, պատասխանելու կարիք չկա։',
};

/** Signup: confirm the owner's email address. */
export function verifyEmailTemplate(input: {
  locale: EmailLocale;
  name: string;
  restaurantName: string;
  url: string;
  ttlHours: number;
}): RenderedEmail {
  const { locale: lang, name, restaurantName, url, ttlHours } = input;
  if (lang === 'hy') {
    return render('Հաստատեք ձեր էլ. հասցեն — ArtRestOS', {
      lang,
      heading: `Բարի գալուստ, ${name}`,
      paragraphs: [
        `«${restaurantName}»-ի ArtRestOS հաշիվը գրեթե պատրաստ է։ Մուտք գործելու համար հաստատեք ձեր էլ. հասցեն։`,
      ],
      button: { label: 'Հաստատել էլ. հասցեն', url },
      footnote: `Հղումը գործում է ${ttlHours} ժամ։ Եթե դուք չեք գրանցվել, պարզապես անտեսեք այս նամակը։`,
      footer: FOOTER.hy,
    });
  }
  if (lang === 'ru') {
    return render('Подтвердите email — ArtRestOS', {
      lang,
      heading: `Добро пожаловать, ${name}`,
      paragraphs: [
        `Аккаунт ArtRestOS для «${restaurantName}» почти готов. Подтвердите адрес почты, чтобы войти.`,
      ],
      button: { label: 'Подтвердить email', url },
      footnote: `Ссылка действует ${ttlHours} ч. Если вы не регистрировались, просто проигнорируйте это письмо.`,
      footer: FOOTER.ru,
    });
  }
  return render('Confirm your email — ArtRestOS', {
    lang,
    heading: `Welcome, ${name}`,
    paragraphs: [
      `Your ArtRestOS account for “${restaurantName}” is almost ready. Confirm your email address to sign in.`,
    ],
    button: { label: 'Confirm email', url },
    footnote: `The link works for ${ttlHours} hours. If you didn't sign up, you can ignore this email.`,
    footer: FOOTER.en,
  });
}

/** Forgot password: reset link. */
export function passwordResetTemplate(input: {
  locale: EmailLocale;
  url: string;
  ttlMinutes: number;
}): RenderedEmail {
  const { locale: lang, url, ttlMinutes } = input;
  if (lang === 'hy') {
    return render('Գաղտնաբառի վերականգնում — ArtRestOS', {
      lang,
      heading: 'Վերականգնել գաղտնաբառը',
      paragraphs: ['Ստացել ենք ձեր ArtRestOS հաշվի գաղտնաբառը վերականգնելու հարցում։'],
      button: { label: 'Սահմանել նոր գաղտնաբառ', url },
      footnote: `Հղումը գործում է ${ttlMinutes} րոպե և մեկ անգամ։ Եթե դուք չեք խնդրել, անտեսեք այս նամակը. գաղտնաբառը չի փոխվի։`,
      footer: FOOTER.hy,
    });
  }
  if (lang === 'ru') {
    return render('Сброс пароля — ArtRestOS', {
      lang,
      heading: 'Сброс пароля',
      paragraphs: ['Мы получили запрос на сброс пароля для вашего аккаунта ArtRestOS.'],
      button: { label: 'Задать новый пароль', url },
      footnote: `Ссылка действует ${ttlMinutes} минут и только один раз. Если вы не запрашивали сброс, проигнорируйте письмо — пароль не изменится.`,
      footer: FOOTER.ru,
    });
  }
  return render('Reset your password — ArtRestOS', {
    lang,
    heading: 'Reset your password',
    paragraphs: ['We received a request to reset the password for your ArtRestOS account.'],
    button: { label: 'Choose a new password', url },
    footnote: `The link works once, for ${ttlMinutes} minutes. If you didn't ask for this, ignore this email — your password won't change.`,
    footer: FOOTER.en,
  });
}

/** Platform Admin → Email → "Send test email". */
export function testEmailTemplate(input: { sentBy: string }): RenderedEmail {
  return render('ArtRestOS test email', {
    lang: 'en',
    heading: 'Email is working',
    paragraphs: [
      'This test message was sent from Platform Admin → Email settings.',
      `Requested by ${input.sentBy}.`,
    ],
    footer: FOOTER.en,
  });
}

/** SIGNUP-APPROVAL-1 — to the owner: the account was approved, trial started. */
export function accountApprovedTemplate(input: {
  locale: EmailLocale;
  name: string;
  restaurantName: string;
  adminUrl: string;
  trialDays: number;
}): RenderedEmail {
  const { locale: lang, name, restaurantName, adminUrl, trialDays } = input;
  if (lang === 'hy') {
    return render('Ձեր հաշիվը հաստատված է — ArtRestOS', {
      lang,
      heading: `Բարի գալուստ, ${name}`,
      paragraphs: [
        `«${restaurantName}»-ի ArtRestOS հաշիվը հաստատված է։ ${trialDays}-օրյա անվճար փորձաշրջանն սկսվել է։`,
        'Մուտք գործեք ձեր էլ. հասցեով և գաղտնաբառով։',
      ],
      button: { label: 'Մուտք ադմին վահանակ', url: adminUrl },
      footer: FOOTER.hy,
    });
  }
  if (lang === 'ru') {
    return render('Ваш аккаунт одобрен — ArtRestOS', {
      lang,
      heading: `Добро пожаловать, ${name}`,
      paragraphs: [
        `Аккаунт ArtRestOS для «${restaurantName}» одобрен. ${trialDays}-дневный бесплатный пробный период начался.`,
        'Войдите с вашим email и паролем.',
      ],
      button: { label: 'Открыть админ-панель', url: adminUrl },
      footer: FOOTER.ru,
    });
  }
  return render('Your account is approved — ArtRestOS', {
    lang,
    heading: `Welcome, ${name}`,
    paragraphs: [
      `Your ArtRestOS account for “${restaurantName}” has been approved. Your ${trialDays}-day free trial has started.`,
      'Sign in with your email and password.',
    ],
    button: { label: 'Open the admin panel', url: adminUrl },
    footer: FOOTER.en,
  });
}

/** SIGNUP-APPROVAL-1 — to support@: a confirmed signup is waiting for approval. */
export function signupAwaitingApprovalTemplate(input: {
  organizationName: string;
  restaurantName: string;
  slug: string;
  ownerName: string;
  ownerEmail: string;
  planName: string;
  reviewUrl: string;
}): RenderedEmail {
  return render(`New signup to approve: ${input.restaurantName}`, {
    lang: 'en',
    heading: 'A new restaurant is waiting for approval',
    paragraphs: [
      `${input.restaurantName} (${input.organizationName}) — ${input.slug}`,
      `Owner: ${input.ownerName} <${input.ownerEmail}> — email confirmed.`,
      `Plan: ${input.planName}. The trial starts when you approve.`,
    ],
    button: { label: 'Review in Platform Admin', url: input.reviewUrl },
    footer: FOOTER.en,
  });
}
