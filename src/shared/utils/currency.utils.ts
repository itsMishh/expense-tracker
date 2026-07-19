let _fmt = buildFmt('CAD', 'en-CA');

function buildFmt(code: string, locale: string): Intl.NumberFormat {
  return new Intl.NumberFormat(locale, { style: 'currency', currency: code });
}

export function setCurrency(code: string, locale: string): void {
  _fmt = buildFmt(code, locale);
}

export function format(amount: number): string {
  return _fmt.format(Math.abs(amount));
}
