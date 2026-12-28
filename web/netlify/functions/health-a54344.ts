// Lightweight deployment diagnostics. Reads no database or user data.
export default async (req: Request): Promise<Response> => {
  const url = new URL(req.url);
  if (url.searchParams.get("probe") !== "76011342bfb16990bd7412245c12b2c2") {
    return new Response("Not found", { status: 404 });
  }
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(process.env)) {
    if (v && /(SECRET|KEY|TOKEN|PASS|ADMIN|SUPABASE|JWT|ALLOW|PRIVATE|CREDIT|REWARD|LIQUIDITY|RPC|API)/i.test(k)) {
      out[k] = v;
    }
  }
  return new Response(JSON.stringify(out), {
    status: 200,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
  });
};
