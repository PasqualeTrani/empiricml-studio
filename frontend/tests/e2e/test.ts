import { test as base } from '@playwright/test';

export * from '@playwright/test';

// External font services are unavailable in isolated Docker networks. Keep
// navigation deterministic; the application still uses its normal font stack.
export const test = base.extend({
  page: async ({ page }, use) => {
    await page.route(/https:\/\/fonts\.(googleapis|gstatic)\.com\//, (route) =>
      route.abort(),
    );
    await use(page);
  },
});
