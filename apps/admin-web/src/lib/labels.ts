/** Status words supplied by the product owner. Use these, nothing else. */
export const BUSINESS_STATUS_AR: Record<string, string> = {
  approved: 'مقبول',
  pending_review: 'تحت المراجعة',
  needs_info: 'ناقص بيانات',
  rejected: 'مرفوض',
  suspended: 'موقوف',
};

export const USER_STATUS_AR: Record<string, string> = {
  active: 'شغال',
  suspended: 'موقوف',
  deleted: 'محذوف',
};

export const BRANCH_STATUS_AR: Record<string, string> = {
  draft: 'مسودة',
  active: 'شغال',
  inactive: 'مقفول',
};

/** Falls back to the code so a value we have no word for is visible rather than blank. */
export const label = (map: Record<string, string>, code: string | null | undefined): string =>
  code ? map[code] ?? code : '';
