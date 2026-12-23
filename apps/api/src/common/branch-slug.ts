import type { Prisma } from '@prisma/client';
import { slugifyArabic, uniqueSlug } from './slug';

/**
 * Give a new branch its address, in letters.
 *
 * The slug comes from the centre's name, because that is what a customer reads on
 * the card and says out loud. It is allocated once, at creation, and never
 * regenerated: renaming a business is normal, and a printed code cannot be
 * recalled, so the address has to outlive the name it came from.
 */
export const allocateBranchSlug = async (
  tx: Prisma.TransactionClient,
  businessName: string,
): Promise<string> => {
  const base = slugifyArabic(businessName);
  const rows = await tx.branch.findMany({ where: { slug: { not: null } }, select: { slug: true } });
  return uniqueSlug(
    base,
    rows.map((row) => row.slug).filter((slug): slug is string => Boolean(slug)),
  );
};

/**
 * The same, for a branch that already exists: used by the backfill and by any
 * branch created before slugs existed.
 */
export const allocateBranchSlugFor = async (
  prisma: Prisma.TransactionClient,
  businessName: string,
  ownBranchId: string,
): Promise<string> => {
  const base = slugifyArabic(businessName);
  const rows = await prisma.branch.findMany({
    where: { slug: { not: null }, id: { not: ownBranchId } },
    select: { slug: true },
  });
  return uniqueSlug(
    base,
    rows.map((row) => row.slug).filter((slug): slug is string => Boolean(slug)),
  );
};
