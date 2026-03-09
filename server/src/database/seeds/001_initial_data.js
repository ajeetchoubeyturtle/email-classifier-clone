const { hash } = require('@node-rs/bcrypt');

/**
 * Seed default data: roles, statuses, priorities, admin user, AI prompts
 * Idempotent — safe to run multiple times.
 */
exports.seed = async function(knex) {
  // ========== ROLES ==========
  let adminRole = await knex('roles').where({ name: 'Admin' }).first();
  if (!adminRole) {
    [adminRole] = await knex('roles').insert({
      name: 'Admin',
      description: 'Full access to all features',
      permissions: [
        'conversations:read_all', 'conversations:read_assigned', 'conversations:write',
        'conversations:update_assignee', 'conversations:update_status', 'conversations:update_priority',
        'conversations:update_tags', 'conversations:delete',
        'messages:read', 'messages:write', 'messages:write_private',
        'contacts:read', 'contacts:write', 'contacts:delete', 'contacts:block',
        'agents:read', 'agents:write', 'agents:delete', 'agents:import',
        'teams:read', 'teams:write', 'teams:delete',
        'roles:read', 'roles:write', 'roles:delete',
        'tags:read', 'tags:write', 'tags:delete',
        'inboxes:read', 'inboxes:write', 'inboxes:delete',
        'templates:read', 'templates:write', 'templates:delete',
        'automations:read', 'automations:write', 'automations:delete',
        'macros:read', 'macros:write', 'macros:delete',
        'webhooks:read', 'webhooks:write', 'webhooks:delete',
        'views:read', 'views:write', 'views:delete',
        'views:read_shared', 'views:write_shared',
        'custom_attributes:read', 'custom_attributes:write', 'custom_attributes:delete',
        'oidc:read', 'oidc:write', 'oidc:delete',
        'settings:read', 'settings:write',
        'activity_logs:read',
        'ai:read', 'ai:write', 'ai:use',
      ],
    }).returning('*');
  }

  const agentRole = await knex('roles').where({ name: 'Agent' }).first();
  if (!agentRole) {
    await knex('roles').insert({
      name: 'Agent',
      description: 'Standard agent with conversation handling permissions',
      permissions: [
        'conversations:read_assigned', 'conversations:write',
        'conversations:update_assignee', 'conversations:update_status', 'conversations:update_priority',
        'conversations:update_tags',
        'messages:read', 'messages:write', 'messages:write_private',
        'contacts:read', 'contacts:write',
        'agents:read',
        'teams:read',
        'tags:read',
        'inboxes:read',
        'templates:read',
        'macros:read', 'macros:write',
        'views:read', 'views:write',
        'custom_attributes:read',
        'ai:use',
      ],
    });
  }

  // ========== CONVERSATION STATUSES ==========
  const existingStatuses = await knex('conversation_statuses').count('id as c').first();
  if (parseInt(existingStatuses.c) === 0) {
    await knex('conversation_statuses').insert([
      { name: 'Open', color: '#3B82F6', is_default: true, sort_order: 1 },
      { name: 'Snoozed', color: '#F59E0B', is_default: false, sort_order: 2 },
      { name: 'Resolved', color: '#10B981', is_default: false, sort_order: 3 },
      { name: 'Closed', color: '#6B7280', is_default: false, sort_order: 4 },
    ]);
  }

  // ========== CONVERSATION PRIORITIES ==========
  const existingPriorities = await knex('conversation_priorities').count('id as c').first();
  if (parseInt(existingPriorities.c) === 0) {
    await knex('conversation_priorities').insert([
      { name: 'Low', color: '#6B7280', sort_order: 1 },
      { name: 'Medium', color: '#F59E0B', sort_order: 2 },
      { name: 'High', color: '#EF4444', sort_order: 3 },
    ]);
  }

  // ========== DEFAULT ADMIN USER ==========
  const existingAdmin = await knex('users').where({ email: 'admin@libredesk.local' }).first();
  if (!existingAdmin) {
    const hashedPassword = await hash('admin123', 12);
    const [adminUser] = await knex('users').insert({
      user_type: 'agent',
      email: 'admin@libredesk.local',
      password_hash: hashedPassword,
      first_name: 'Admin',
      last_name: 'User',
      availability_status: 'online',
      is_active: true,
    }).returning('id');

    await knex('user_roles').insert({
      user_id: adminUser.id,
      role_id: adminRole.id,
    });
  }

  // ========== DEFAULT SETTINGS ==========
  const existingSettings = await knex('settings').count('id as c').first();
  if (parseInt(existingSettings.c) === 0) {
    await knex('settings').insert([
      { key: 'app.site_name', value: JSON.stringify('LibreDesk') },
      { key: 'app.logo_url', value: JSON.stringify('') },
      { key: 'app.favicon_url', value: JSON.stringify('') },
      { key: 'app.timezone', value: JSON.stringify('UTC') },
      { key: 'app.locale', value: JSON.stringify('en') },
      { key: 'upload.max_size', value: JSON.stringify(10485760) },
      { key: 'upload.provider', value: JSON.stringify('filesystem') },
      { key: 'notification.smtp_host', value: JSON.stringify('') },
      { key: 'notification.smtp_port', value: JSON.stringify(587) },
      { key: 'notification.smtp_user', value: JSON.stringify(''), is_encrypted: false },
      { key: 'notification.smtp_password', value: JSON.stringify(''), is_encrypted: true },
      { key: 'notification.smtp_from_email', value: JSON.stringify('') },
      { key: 'notification.smtp_from_name', value: JSON.stringify('LibreDesk') },
    ]);
  }

  // ========== AI PROMPTS ==========
  const existingPrompts = await knex('ai_prompts').count('id as c').first();
  if (parseInt(existingPrompts.c) === 0) {
    await knex('ai_prompts').insert([
      {
        name: 'Make Friendly',
        key: 'make_friendly',
        prompt: 'Rewrite the following customer support message to be more friendly and approachable while maintaining the same meaning. Keep it professional.',
        sort_order: 1,
      },
      {
        name: 'Make Concise',
        key: 'make_concise',
        prompt: 'Rewrite the following customer support message to be shorter and more concise while maintaining all important information.',
        sort_order: 2,
      },
      {
        name: 'Add Empathy',
        key: 'add_empathy',
        prompt: 'Rewrite the following customer support message to show more empathy and understanding toward the customer while keeping the same core message.',
        sort_order: 3,
      },
      {
        name: 'Positive Tone',
        key: 'positive_tone',
        prompt: 'Rewrite the following customer support message with a more positive and optimistic tone while maintaining accuracy.',
        sort_order: 4,
      },
      {
        name: 'Make Professional',
        key: 'make_professional',
        prompt: 'Rewrite the following customer support message in a more professional and formal tone while keeping the same meaning.',
        sort_order: 5,
      },
    ]);
  }

  // ========== DEFAULT TEMPLATES ==========
  const existingTemplates = await knex('templates').count('id as c').first();
  if (parseInt(existingTemplates.c) === 0) {
    await knex('templates').insert([
      {
        name: 'Default Outgoing Email',
        type: 'outgoing',
        subject: 'Re: {{subject}}',
        body: `<!DOCTYPE html>
<html>
<body style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; color: #333;">
  <div style="max-width: 600px; margin: 0 auto;">
    {{content}}
    <hr style="border: none; border-top: 1px solid #e5e7eb; margin: 20px 0;" />
    <p style="font-size: 12px; color: #9ca3af;">
      Sent via {{site_name}}
    </p>
  </div>
</body>
</html>`,
        is_default: true,
      },
      {
        name: 'New Conversation Notification',
        type: 'notification',
        subject: 'New conversation: {{subject}}',
        body: `<!DOCTYPE html>
<html>
<body style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; color: #333;">
  <div style="max-width: 600px; margin: 0 auto;">
    <h2>New Conversation Assigned</h2>
    <p>A new conversation has been assigned to you:</p>
    <p><strong>Subject:</strong> {{subject}}</p>
    <p><strong>From:</strong> {{contact_name}} ({{contact_email}})</p>
    <p><a href="{{conversation_url}}">View Conversation</a></p>
  </div>
</body>
</html>`,
        is_default: true,
      },
    ]);
  }
};
