/** ساخت عادی: ورودی API هم‌مبدأ وجود ندارد؛ دسترسی سروری از طریق API_ORIGIN انجام می‌شود. */
export const embeddedInject: null | ((o: { method: string; url: string; headers: Record<string, string>; payload?: Buffer }) => Promise<{ statusCode: number; headers: Record<string, unknown>; rawPayload: Buffer }>) = null;
