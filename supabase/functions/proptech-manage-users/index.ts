import { createClient } from "npm:@supabase/supabase-js@2.95.0";

const APP_ORIGIN = "https://ahmedjamil0504-bot.github.io";
const APP_REDIRECT = "https://ahmedjamil0504-bot.github.io/proptech-backlog/";
const ROLES = new Set(["admin", "editor", "viewer"]);
const BANK_EMAIL = /^[a-z0-9._%+-]+@swedbank\.(?:se|com|ee|lv|lt)$/i;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const cors = {
  "Access-Control-Allow-Origin": APP_ORIGIN,
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "authorization, apikey, x-client-info, content-type",
  "Vary": "Origin",
};
function respond(status, data) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...cors, "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" },
  });
}
function fail(error, fallback) {
  const message = error instanceof Error ? error.message : String(error || fallback);
  throw new Error(message || fallback);
}
async function registeredAccount(client, email) {
  for (let page = 1; page <= 10; page++) {
    const { data, error } = await client.auth.admin.listUsers({ page, perPage: 200 });
    if (error) fail(error, "Unable to check existing accounts");
    const users = data?.users ?? [];
    const match = users.find((item) => item.email?.toLowerCase() === email);
    if (match) return match;
    if (users.length < 200) break;
  }
  return null;
}
async function listMembers(client) {
  const { data: memberships, error } = await client
    .from("members").select("user_id,role,created_at").order("created_at", { ascending: true });
  if (error) fail(error, "Unable to list authorized members");
  const results = await Promise.all((memberships ?? []).map(async (membership) => {
    const { data, error: accountError } = await client.auth.admin.getUserById(membership.user_id);
    const user = !accountError ? data?.user : null;
    return {
      id: membership.user_id,
      email: user?.email ?? "",
      role: membership.role,
      added_at: membership.created_at,
      last_sign_in_at: user?.last_sign_in_at ?? null,
      invited_at: user?.invited_at ?? null,
      confirmed_at: user?.email_confirmed_at ?? null,
    };
  }));
  return results.sort((a, b) => a.email.localeCompare(b.email));
}

Deno.serve(async (req) => {
  const origin = req.headers.get("Origin");
  if (origin && origin !== APP_ORIGIN) return respond(403, { error: "Origin is not allowed" });
  if (req.method === "OPTIONS") return new Response("ok", { status: 200, headers: cors });
  if (req.method !== "POST") return respond(405, { error: "Method not allowed" });
  try {
    const authHeader = req.headers.get("Authorization") ?? "";
    const match = /^Bearer\s+(.+)$/i.exec(authHeader);
    if (!match) return respond(401, { error: "Please sign in first" });

    const url = Deno.env.get("SUPABASE_URL");
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    if (!url || !serviceKey) return respond(503, { error: "Administrative backend configuration is missing" });
    // The secret stays in the Edge Function environment; never send it to the browser.
    const adminClient = createClient(url, serviceKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { data: verified, error: authError } = await adminClient.auth.getUser(match[1]);
    if (authError || !verified?.user) return respond(401, { error: "Your session has expired. Sign in again." });
    const actor = verified.user.id;
    const { data: membership, error: memberError } = await adminClient
      .from("members").select("role").eq("user_id", actor).maybeSingle();
    if (memberError) fail(memberError, "Cannot verify permissions");
    if (membership?.role !== "admin") return respond(403, { error: "Only administrators can manage users" });

    const bodyText = await req.text();
    if (bodyText.length > 4096) return respond(413, { error: "Request is too large" });
    let payload;
    try { payload = JSON.parse(bodyText); }
    catch { return respond(400, { error: "Invalid request data" }); }
    const action = payload?.action;
    if (action === "list") {
      return respond(200, { users: await listMembers(adminClient) });
    }
    if (action === "invite") {
      const email = String(payload.email ?? "").trim().toLowerCase();
      const role = String(payload.role ?? "").trim().toLowerCase();
      if (email.length > 250 || !BANK_EMAIL.test(email)) {
        return respond(400, { error: "Use a company address ending in swedbank.se, .com, .ee, .lv or .lt" });
      }
      if (!ROLES.has(role)) return respond(400, { error: "Choose admin, editor or viewer" });

      let account = await registeredAccount(adminClient, email);
      let invited = false;
      if (!account) {
        const { data, error } = await adminClient.auth.admin.inviteUserByEmail(email, {
          redirectTo: APP_REDIRECT,
        });
        if (error) fail(error, "Could not send invitation");
        account = data?.user;
        invited = true;
      }
      if (!account?.id) return respond(500, { error: "Invitation did not produce an account" });
      if (!invited) {
        const { data: alreadyMember, error: existingError } = await adminClient
          .from("members").select("role").eq("user_id", account.id).maybeSingle();
        if (existingError) fail(existingError, "Cannot verify existing access");
        if (alreadyMember) return respond(409, {
          error: "This user already has backlog access. Use Save role in the user list to change their role.",
        });
      }
      const { error: grantError } = await adminClient.rpc("proptech_admin_set_access", {
        p_actor: actor, p_target: account.id, p_action: "set_role", p_role: role,
      });
      if (grantError) {
        return respond(500, { error: "Account was found or invited, but access setup failed: " + grantError.message });
      }
      return respond(200, { success: true, invited, email, role,
        message: invited ? "Invitation sent and role assigned" : "Existing account granted access; they can sign in or reset their password" });
    }
    if (action === "set_role" || action === "remove") {
      const userId = String(payload.user_id ?? "").trim();
      if (!UUID.test(userId)) return respond(400, { error: "Invalid user ID" });
      const role = action === "set_role" ? String(payload.role ?? "").trim().toLowerCase() : null;
      if (action === "set_role" && !ROLES.has(role)) return respond(400, { error: "Invalid role" });
      const { data: target, error: targetError } = await adminClient
        .from("members").select("user_id").eq("user_id", userId).maybeSingle();
      if (targetError) fail(targetError, "Cannot verify target account");
      if (!target) return respond(404, { error: "This account is not an authorized member" });
      const { error } = await adminClient.rpc("proptech_admin_set_access", {
        p_actor: actor, p_target: userId, p_action: action, p_role: role,
      });
      if (error) return respond(409, { error: error.message });
      return respond(200, { success: true, message: action === "remove" ? "Access removed" : "Role updated" });
    }
    return respond(400, { error: "Unknown action" });
  } catch (error) {
    // All requests above have already been checked for signed-in admin access.
    return respond(500, { error: (error instanceof Error ? error.message : "Unexpected server error") });
  }
});
