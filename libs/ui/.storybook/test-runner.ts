import type { TestRunnerConfig } from '@storybook/test-runner';

/**
 * The sheet primitives' stories set the Storybook viewport global (390 × 844 by default, 768 for
 * "Dialog at 768 px"); the test runner does not apply it, so size the page the same way before
 * each of those stories renders. Other stories keep Playwright's default.
 */
const PHONE_TITLES = new Set(['Patterns/Sheet', 'Primitives/Option row', 'Primitives/Avatar', 'Primitives/Selector pill', 'Patterns/Child switcher sheet', 'Patterns/Recipient sheet']);

const config: TestRunnerConfig = {
  async preVisit(page, context) {
    if (!PHONE_TITLES.has(context.title)) return;
    const wide = context.name === 'Dialog at 768 px';
    await page.setViewportSize(wide ? { width: 768, height: 1024 } : { width: 390, height: 844 });
  },
};

export default config;
