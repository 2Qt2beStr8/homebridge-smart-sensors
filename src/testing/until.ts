/** Waits until the condition is true. */
export async function until(condition: () => boolean, what: string): Promise<void> {
  const end = Date.now() + 5_000;
  while (!condition()) {
    if (Date.now() > end) {
      throw new Error(`Timeout: ${what}`);
    }
    await new Promise(resolve => setTimeout(resolve, 5));
  }
}
