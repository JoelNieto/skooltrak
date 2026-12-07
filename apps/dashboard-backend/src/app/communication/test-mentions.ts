import type { AssignmentMentionsService } from '../assignments/assignment-mentions';

/** For specs that don't care about ACA-003 mentions: nothing resolves and every message reads with none. */
export const noMentions = {
  resolveForAuthor: async () => [],
  forReader: async () => new Map(),
} as unknown as AssignmentMentionsService;
