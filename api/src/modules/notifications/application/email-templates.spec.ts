import {
  escapeHtml,
  passwordResetTemplate,
  testEmailTemplate,
  toEmailLocale,
  verifyEmailTemplate,
} from './email-templates';

describe('EMAIL-1 templates', () => {
  it('maps locales, defaulting to English', () => {
    expect(toEmailLocale('hy')).toBe('hy');
    expect(toEmailLocale('ru-RU')).toBe('ru');
    expect(toEmailLocale('de')).toBe('en');
    expect(toEmailLocale(null)).toBe('en');
  });

  it.each(['en', 'ru', 'hy'] as const)(
    'verification email (%s) carries the link in html + text',
    (locale) => {
      const url = 'https://artrestos.am/hy/verify-email?token=abc123';
      const e = verifyEmailTemplate({
        locale,
        name: 'Anna',
        restaurantName: 'Ararat',
        url,
        ttlHours: 48,
      });
      expect(e.subject.length).toBeGreaterThan(5);
      expect(e.html).toContain(url);
      expect(e.text).toContain(url);
      expect(e.html).toContain(`lang="${locale}"`);
      expect(e.text).toContain('48');
    },
  );

  it.each(['en', 'ru', 'hy'] as const)('reset email (%s) carries the link', (locale) => {
    const url = 'https://artrestos.am/en/reset-password?token=t';
    const e = passwordResetTemplate({ locale, url, ttlMinutes: 60 });
    expect(e.html).toContain(url);
    expect(e.text).toContain('60');
  });

  it('escapes user-provided names', () => {
    const e = verifyEmailTemplate({
      locale: 'en',
      name: '<script>x</script>',
      restaurantName: 'A & B',
      url: 'https://x.am/?a=1&b=2',
      ttlHours: 48,
    });
    expect(e.html).not.toContain('<script>x</script>');
    expect(e.html).toContain('&lt;script&gt;');
    expect(e.html).toContain('A &amp; B');
    expect(e.html).toContain('https://x.am/?a=1&amp;b=2');
  });

  it('test email names the sender', () => {
    expect(testEmailTemplate({ sentBy: 'Support <support@artrestos.am>' }).text).toContain(
      'support@artrestos.am',
    );
    expect(escapeHtml(`"'`)).toBe('&quot;&#39;');
  });
});
