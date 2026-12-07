/**
 * Net 30 account application contract shared by /net-30 and POST /api/net30.
 * Applications persist to Cloudflare D1 `net30_applications`; an optional
 * supporting document goes to the private R2 `UPLOADS` bucket. Fee The
 * Developer LLC decides within DECISION_HOURS of a complete application.
 */

export const DECISION_HOURS = 48;

export const NET30_LIMITS = {
  businessName: 200,
  tradeName: 200,
  businessType: 60,
  contactName: 200,
  contactRole: 200,
  email: 320,
  phone: 40,
  fileBytes: 10 * 1024 * 1024,
  /** File plus the text fields, with headroom for multipart framing. */
  bodyBytes: 10 * 1024 * 1024 + 64 * 1024,
} as const;

export const NET30_SERVICES = [
  { value: 'software', label: 'Software and development' },
  { value: 'hive', label: 'Hive services' },
  { value: 'both', label: 'Both software and Hive' },
] as const;
export type Net30Service = (typeof NET30_SERVICES)[number]['value'];

export const NET30_BUSINESS_TYPES = [
  'LLC',
  'Corporation',
  'S corporation',
  'Partnership',
  'Sole proprietor',
  'Nonprofit',
  'Government entity',
] as const;

export const NET30_FILE_TYPES = {
  'application/pdf': 'pdf',
  'image/png': 'png',
  'image/jpeg': 'jpg',
} as const;
export type Net30FileType = keyof typeof NET30_FILE_TYPES;

export type Net30Application = {
  submissionId: string;
  businessName: string;
  tradeName: string | null;
  businessType: string;
  services: Net30Service;
  /** Nine digits, no punctuation. */
  duns: string | null;
  /** Nine digits, no punctuation. */
  ein: string | null;
  contactName: string;
  contactRole: string | null;
  email: string;
  phone: string | null;
};

export type Net30Validation =
  | { ok: true; application: Net30Application }
  | { ok: false; spam: true }
  | { ok: false; spam: false; errors: string[] };

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function text(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

function digits(value: unknown): string {
  return text(value).replace(/\D/g, '');
}

/** Validates the text fields from either a JSON body or multipart FormData. */
export function validateNet30(input: Record<string, unknown>): Net30Validation {
  // Honeypot: real visitors never see or fill the `website` field.
  if (text(input.website)) return { ok: false, spam: true };

  const services = text(input.services);
  const application: Net30Application = {
    submissionId: text(input.submissionId).toLowerCase(),
    businessName: text(input.businessName),
    tradeName: text(input.tradeName) || null,
    businessType: text(input.businessType),
    services: services as Net30Service,
    duns: digits(input.duns) || null,
    ein: digits(input.ein) || null,
    contactName: text(input.contactName),
    contactRole: text(input.contactRole) || null,
    email: text(input.email).toLowerCase(),
    phone: text(input.phone) || null,
  };

  const errors: string[] = [];
  if (!UUID_PATTERN.test(application.submissionId)) errors.push('submissionId');
  if (
    !application.businessName ||
    application.businessName.length > NET30_LIMITS.businessName
  ) {
    errors.push('businessName');
  }
  if ((application.tradeName?.length ?? 0) > NET30_LIMITS.tradeName) {
    errors.push('tradeName');
  }
  if (
    !(NET30_BUSINESS_TYPES as readonly string[]).includes(
      application.businessType,
    )
  ) {
    errors.push('businessType');
  }
  if (!NET30_SERVICES.some((s) => s.value === application.services)) {
    errors.push('services');
  }
  if (!application.duns && !application.ein) errors.push('businessId');
  if (application.duns && application.duns.length !== 9) errors.push('duns');
  if (application.ein && application.ein.length !== 9) errors.push('ein');
  if (
    !application.contactName ||
    application.contactName.length > NET30_LIMITS.contactName
  ) {
    errors.push('contactName');
  }
  if ((application.contactRole?.length ?? 0) > NET30_LIMITS.contactRole) {
    errors.push('contactRole');
  }
  if (
    application.email.length > NET30_LIMITS.email ||
    !EMAIL_PATTERN.test(application.email)
  ) {
    errors.push('email');
  }
  if ((application.phone?.length ?? 0) > NET30_LIMITS.phone) {
    errors.push('phone');
  }
  return errors.length
    ? { ok: false, spam: false, errors }
    : { ok: true, application };
}

/** Detects the real file type from its first bytes; never trusts the browser. */
export function sniffFileType(bytes: Uint8Array): Net30FileType | null {
  if (
    bytes.length >= 5 &&
    bytes[0] === 0x25 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x44 &&
    bytes[3] === 0x46 &&
    bytes[4] === 0x2d
  ) {
    return 'application/pdf';
  }
  if (
    bytes.length >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return 'image/png';
  }
  if (
    bytes.length >= 3 &&
    bytes[0] === 0xff &&
    bytes[1] === 0xd8 &&
    bytes[2] === 0xff
  ) {
    return 'image/jpeg';
  }
  return null;
}

/** Public reference shown to the applicant, derived from the submission id. */
export function net30Reference(submissionId: string, now = new Date()): string {
  const day = now.toISOString().slice(2, 10).replace(/-/g, '');
  return `N30-${day}-${submissionId.replace(/-/g, '').slice(0, 6).toUpperCase()}`;
}
