import type { AuthUserContext } from '../auth.guard';
import { DEFAULT_LANGUAGE, Language, resolveLanguage } from '../language/language';
import type { PrismaService } from '../prisma.service';
import { languageFromHeader } from './accept-language';

export type LanguageRequest = {
  headers: { 'accept-language'?: unknown };
  user?: Pick<AuthUserContext, 'language' | 'organizationId'>;
};

/**
 * BR-LOC-001.11: the language of an answer to this request. The header, else the user's own choice, else
 * their active organization's default, else Spanish. `prisma` is read only when the last step needs it.
 */
export async function requestLanguage(
  request: LanguageRequest,
  prisma: () => Pick<PrismaService, 'organization'>,
): Promise<Language> {
  const fromHeader = languageFromHeader(request.headers['accept-language']);
  if (fromHeader) return fromHeader;
  const { user } = request;
  if (user?.language) return user.language;
  if (!user?.organizationId) return DEFAULT_LANGUAGE;
  try {
    const organization = await prisma().organization.findUnique({
      where: { id: user.organizationId },
      select: { defaultLanguage: true },
    });
    return resolveLanguage(null, organization?.defaultLanguage);
  } catch {
    return DEFAULT_LANGUAGE;
  }
}
