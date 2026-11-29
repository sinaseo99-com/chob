declare module "@embedded-app" {
  export const embeddedInject: null | ((o: { method: string; url: string; headers: Record<string, string>; payload?: Buffer }) => Promise<{ statusCode: number; headers: Record<string, unknown>; rawPayload: Buffer }>);
}
