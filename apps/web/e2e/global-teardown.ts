/**
 * Global teardown for E2E tests. Runs once after all tests; nothing to
 * clean up at the moment (test data is reset by the seeds in global setup).
 */
async function globalTeardown() {
  console.log('Running global teardown...');
}

export default globalTeardown;

