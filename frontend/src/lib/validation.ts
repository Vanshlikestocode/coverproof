/** Client-side signup checks. The API re-validates everything; these exist for instant feedback. */

// Deliberately simple: the server does full RFC syntax and DNS checks.
const EMAIL_SHAPE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

const COMMON_DOMAINS = [
  "gmail.com", "yahoo.com", "outlook.com", "hotmail.com", "icloud.com", "proton.me", "protonmail.com",
  "yahoo.co.in", "rediffmail.com", "live.com", "aol.com", "zoho.com",
];

function distance(a: string, b: string): number {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++)
    for (let j = 1; j <= b.length; j++)
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return d[a.length][b.length];
}

export function emailError(email: string): string | null {
  const v = email.trim();
  if (!v) return "Enter your email";
  if (!v.includes("@")) return "An email address needs an @";
  if (!EMAIL_SHAPE.test(v)) return "That doesn't look like a full email address (name@domain.com)";
  return null;
}

/** "jo@gmial.com" -> "jo@gmail.com" when the domain is one or two edits from a common provider. */
export function emailSuggestion(email: string): string | null {
  const [local, domain] = email.trim().toLowerCase().split("@");
  if (!local || !domain || COMMON_DOMAINS.includes(domain)) return null;
  const best = COMMON_DOMAINS.map((d) => [d, distance(domain, d)] as const).sort((a, b) => a[1] - b[1])[0];
  return best[1] > 0 && best[1] <= 2 ? `${local}@${best[0]}` : null;
}

export function passwordRules(password: string, email: string) {
  const local = email.trim().toLowerCase().split("@")[0] ?? "";
  return [
    { label: "At least 8 characters", ok: password.length >= 8 },
    { label: "A letter and a number", ok: /[a-z]/i.test(password) && /\d/.test(password) },
    { label: "Doesn't contain your email", ok: !(local.length >= 3 && password.toLowerCase().includes(local)) },
  ];
}

/** 0-4, for the strength bar only. */
export function passwordStrength(password: string): number {
  let s = 0;
  if (password.length >= 8) s++;
  if (password.length >= 12) s++;
  if (/[a-z]/.test(password) && /[A-Z]/.test(password)) s++;
  if (/\d/.test(password) && /[^a-z0-9]/i.test(password)) s++;
  return s;
}

// --- denial case form: mirrors backend/app/main.py CaseIn ------------------------------------------

export const STATES = (
  "AL AK AZ AR CA CO CT DE DC FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH NJ NM NY NC ND OH OK OR PA " +
  "RI SC SD TN TX UT VT VA WA WV WI WY PR VI GU AS"
).split(" ");

const HCPCS = /^[A-Z0-9]\d{3}[A-Z0-9]$/;
const ICD10 = /^[A-TV-Z]\d[0-9A-Z](\.[0-9A-Z]{1,4})?$/;
const CARC = /^((CO|PR|OA|PI)-?)?[A-Z]?\d{1,3}$/;

export function requiredText(v: string, what: string): string | null {
  const t = v.trim().replace(/\s+/g, " ");
  if (!t) return `Enter the ${what}`;
  if (t.length < 3) return "Describe it in at least 3 characters";
  if (t.length > 300) return "Keep it under 300 characters";
  return null;
}

export function serviceCodeError(v: string): string | null {
  const t = v.trim().toUpperCase();
  if (!t) return null;
  if (t.length !== 5) return "HCPCS/CPT codes are 5 characters, like E0601 or 95810";
  return HCPCS.test(t) ? null : "HCPCS/CPT codes are 5 characters, like E0601 or 95810";
}

export function icdError(v: string): string | null {
  const t = v.trim().toUpperCase();
  if (!t) return null;
  if (/^[A-Z]\d{2}\d/.test(t) && !t.includes(".")) return `Add the dot: ${t.slice(0, 3)}.${t.slice(3)}`;
  return ICD10.test(t) ? null : "ICD-10-CM codes look like G47.33 or M17.11";
}

export function carcError(v: string): string | null {
  const t = v.trim().toUpperCase();
  if (!t) return null;
  return CARC.test(t) ? null : "Denial codes look like CO-50 or 197";
}

export function stateError(v: string): string | null {
  const t = v.trim().toUpperCase();
  if (!t) return null;
  return STATES.includes(t) ? null : "Use a two-letter US state or territory code";
}

const IDENTIFIERS: [string, RegExp][] = [
  ["an email address", /[\w.+-]+@[\w-]+(\.[\w-]+)+/],
  ["a Social Security number", /\b\d{3}-\d{2}-\d{4}\b/],
  ["a Medicare number (MBI)", /\b[1-9][AC-HJKMNP-RT-Y][AC-HJKMNP-RT-Y0-9]\d-?[AC-HJKMNP-RT-Y][AC-HJKMNP-RT-Y0-9]\d-?[AC-HJKMNP-RT-Y]{2}\d{2}\b/i],
  ["a phone number", /(?<!\d)(\+?1[ .-]?)?\(?\d{3}\)?[ .-]\d{3}[ .-]\d{4}(?!\d)/],
  ["a date of birth", /\b(DOB|date of birth|born)\b/i],
];

/** Live PHI hint: the server redacts these anyway, but the user should know before they type more. */
export function identifierHint(v: string): string | null {
  const hit = IDENTIFIERS.find(([, re]) => re.test(v));
  return hit ? `Looks like ${hit[0]}. It will be redacted; letters use placeholders instead.` : null;
}

const REDACT: [string, RegExp][] = [
  ["EMAIL", /(?<![\w.+-])[\w][\w.+-]{0,63}@[\w-]{1,63}(?:\.[\w-]{1,63}){1,8}\b/g],
  ["SSN", /\b\d{3}-\d{2}-\d{4}\b/g],
  ["MBI", /\b[1-9][AC-HJKMNP-RT-Y][AC-HJKMNP-RT-Y0-9]\d-?[AC-HJKMNP-RT-Y][AC-HJKMNP-RT-Y0-9]\d-?[AC-HJKMNP-RT-Y]{2}\d{2}\b/gi],
  ["PHONE", /(?<!\d)(?:\+?1[ .-]?)?(?:\(\d{3}\)\s?|\d{3}[ .-])\d{3}[ .-]\d{4}(?!\d)/g],
  ["DOB", /\b(?:DOB|date of birth|born(?: on)?)\s*[:#]?\s*(?:[A-Za-z]{3,9}\.? \d{1,2},? \d{4}|[\d/.-]{6,10})/gi],
  ["MRN", /\b(?:MRN|medical record (?:number|no\.?)|member id|claim (?:number|no\.?|#))\s*[:#]?\s*[A-Z0-9-]{4,30}/gi],
];

/** Redaction helper for the pre-bill checker. Runs in the browser; names and addresses are not detected. */
export function redactText(v: string): { text: string; count: number } {
  let count = 0;
  let text = v;
  for (const [label, re] of REDACT) text = text.replace(re, () => (count++, `[${label}]`));
  return { text, count };
}
