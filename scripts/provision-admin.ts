/**
 * Secure Administrator Provisioning Script
 *
 * Provisions an administrator in Supabase Auth, ensures a `profiles` record linked
 * via `auth_user_id`, assigns the requested RBAC role in `user_roles`, and records
 * an audit log entry. Never uses hardcoded passwords or automatic promotion.
 *
 * Usage:
 *   PROVISION_ADMIN_EMAIL="admin@example.org" \
 *   PROVISION_ADMIN_NAME="Campaign Director" \
 *   PROVISION_ADMIN_ROLE="SUPER_ADMIN" \
 *   PROVISION_ADMIN_PASSWORD="..." \
 *   npm run provision:admin
 */
import { createClient } from '@supabase/supabase-js';
import readline from 'readline';
import { loadEnvFiles, resolveServerConfig } from '../server/env';
import { ADMIN_ROLES, type AdminRole } from '../server/types';

function promptHidden(question: string): Promise<string> {
  return new Promise((resolve) => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
    rl.question(question, (answer) => {
      rl.close();
      resolve(answer.trim());
    });
  });
}

async function main() {
  loadEnvFiles();
  const cfg = resolveServerConfig();

  if (!cfg.supabaseUrl || !cfg.supabaseServiceRoleKey) {
    throw new Error('SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY must be configured.');
  }

  const email = (process.env.PROVISION_ADMIN_EMAIL || (await promptHidden('Admin email: '))).toLowerCase();
  const fullName = process.env.PROVISION_ADMIN_NAME || (await promptHidden('Full name: '));
  const roleInput = (process.env.PROVISION_ADMIN_ROLE || 'SUPER_ADMIN').toUpperCase() as AdminRole;
  const password = process.env.PROVISION_ADMIN_PASSWORD || (await promptHidden('Password (min 12 chars): '));

  if (!email || !email.includes('@')) {
    throw new Error('A valid email address is required.');
  }
  if (!fullName) {
    throw new Error('Full name is required.');
  }
  if (!ADMIN_ROLES.includes(roleInput)) {
    throw new Error(`Invalid role "${roleInput}". Allowed: ${ADMIN_ROLES.join(', ')}`);
  }
  if (!password || password.length < 12) {
    throw new Error('Administrator password must be at least 12 characters long.');
  }

  const supabase = createClient(cfg.supabaseUrl, cfg.supabaseServiceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  // 1. Check if Supabase Auth user already exists by email
  const { data: usersPage, error: listErr } = await supabase.auth.admin.listUsers();
  if (listErr) {
    throw new Error(`Failed to query Supabase Auth users: ${listErr.message}`);
  }

  const usersList = (usersPage?.users || []) as Array<{ id: string; email?: string }>;
  let authUser = usersList.find((u) => u.email?.toLowerCase() === email);
  if (!authUser) {
    const { data: createdUser, error: createErr } = await supabase.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: { full_name: fullName },
    });
    if (createErr || !createdUser.user) {
      throw new Error(`Failed to create Supabase Auth user: ${createErr?.message}`);
    }
    authUser = createdUser.user;
    console.log(`Created Supabase Auth user for ${email} (${authUser.id}).`);
  } else {
    console.log(`Found existing Supabase Auth user for ${email} (${authUser.id}).`);
  }

  // 2. Upsert profile linked to auth_user_id
  const { data: profile, error: profErr } = await supabase
    .from('profiles')
    .upsert(
      {
        email,
        full_name: fullName,
        auth_user_id: authUser.id,
        is_active: true,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'email' }
    )
    .select('id, email, full_name')
    .single();

  if (profErr || !profile) {
    throw new Error(`Failed to upsert profile: ${profErr?.message}`);
  }

  // 3. Assign role
  const { error: roleErr } = await supabase
    .from('user_roles')
    .upsert(
      {
        profile_id: profile.id,
        role_id: roleInput,
      },
      { onConflict: 'profile_id,role_id' }
    );

  if (roleErr) {
    throw new Error(`Failed to assign role ${roleInput}: ${roleErr.message}`);
  }

  // 4. Write audit log
  await supabase.from('audit_logs').insert({
    actor: 'CLI_PROVISIONING',
    role: 'SYSTEM',
    action: 'ADMIN_PROVISIONED',
    resource: 'USER_ROLES',
    resource_id: profile.id,
    details: `Provisioned ${email} with role ${roleInput}.`,
    status: 'SUCCESS',
  });

  console.log(`Successfully provisioned ${email} with role ${roleInput}.`);
}

main().catch((err) => {
  console.error('Provisioning failed:', err instanceof Error ? err.message : err);
  process.exit(1);
});
