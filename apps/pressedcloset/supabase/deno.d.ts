// Minimal Deno typings so the edge function can be type-checked with the app's tsc.
declare const Deno: {
  env: { get(name: string): string | undefined }
  serve(handler: (req: Request) => Response | Promise<Response>): unknown
}
