export const MAX_FILE_SIZE_MB = 20;
export const MAX_FILE_SIZE_BYTES = MAX_FILE_SIZE_MB * 1024 * 1024;
export const AUTO_DELETE_MINUTES = 30;
export const AUTO_DELETE_MS = AUTO_DELETE_MINUTES * 60 * 1000;

export const SITE_CONFIG = {
  name: 'FreePDF',
  tagline: 'Edit & convert PDF files for free. Unlimited tasks & pages.',
  privacyLine1: `Files stay private. Automatically deleted after ${AUTO_DELETE_MINUTES} minutes.`,
  privacyLine2: `Free unlimited tasks for documents up to ${MAX_FILE_SIZE_MB} MB.`,
  unlimitedBadge: 'UNLIMITED',
  unlimitedBannerText: 'No sign-up, no hourly task limits, 100% private in-browser processing ›',
};
