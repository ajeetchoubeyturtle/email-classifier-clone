/**
 * LibreDesk Database Schema Migration
 * Creates all core tables (excludes SLA, CSAT, Business Hours, Reports)
 */
exports.up = async function(knex) {
  // Enable extensions
  await knex.raw('CREATE EXTENSION IF NOT EXISTS "uuid-ossp"');
  await knex.raw('CREATE EXTENSION IF NOT EXISTS "pg_trgm"');

  // ===================== ENUMS =====================
  await knex.raw(`
    DO $$ BEGIN
      CREATE TYPE user_type AS ENUM ('agent', 'contact');
    EXCEPTION WHEN duplicate_object THEN null;
    END $$;
  `);
  await knex.raw(`
    DO $$ BEGIN
      CREATE TYPE user_availability_status AS ENUM ('online', 'away', 'away_manual', 'offline', 'away_and_reassigning');
    EXCEPTION WHEN duplicate_object THEN null;
    END $$;
  `);
  await knex.raw(`
    DO $$ BEGIN
      CREATE TYPE channel_type AS ENUM ('email');
    EXCEPTION WHEN duplicate_object THEN null;
    END $$;
  `);
  await knex.raw(`
    DO $$ BEGIN
      CREATE TYPE message_type AS ENUM ('incoming', 'outgoing', 'activity');
    EXCEPTION WHEN duplicate_object THEN null;
    END $$;
  `);
  await knex.raw(`
    DO $$ BEGIN
      CREATE TYPE message_status AS ENUM ('received', 'sent', 'failed', 'pending');
    EXCEPTION WHEN duplicate_object THEN null;
    END $$;
  `);
  await knex.raw(`
    DO $$ BEGIN
      CREATE TYPE automation_execution_mode AS ENUM ('all', 'first_match');
    EXCEPTION WHEN duplicate_object THEN null;
    END $$;
  `);
  await knex.raw(`
    DO $$ BEGIN
      CREATE TYPE webhook_event AS ENUM (
        'conversation.created', 'conversation.status_changed', 'conversation.tags_changed',
        'conversation.assigned', 'conversation.unassigned', 'message.created', 'message.updated'
      );
    EXCEPTION WHEN duplicate_object THEN null;
    END $$;
  `);

  // ===================== ROLES =====================
  await knex.schema.createTable('roles', (t) => {
    t.increments('id').primary();
    t.string('name', 100).notNullable().unique();
    t.text('description');
    t.specificType('permissions', 'text[]').defaultTo('{}');
    t.timestamp('created_at').defaultTo(knex.fn.now());
    t.timestamp('updated_at').defaultTo(knex.fn.now());
  });

  // ===================== USERS (agents + contacts) =====================
  await knex.schema.createTable('users', (t) => {
    t.increments('id').primary();
    t.uuid('uuid').defaultTo(knex.raw('uuid_generate_v4()')).notNullable().unique();
    t.specificType('user_type', 'user_type').notNullable().defaultTo('contact');
    t.string('email', 255).notNullable();
    t.string('password_hash', 255);
    t.string('first_name', 100).notNullable();
    t.string('last_name', 100).defaultTo('');
    t.string('avatar_url', 500);
    t.string('phone', 50);
    t.specificType('availability_status', 'user_availability_status').defaultTo('offline');
    t.integer('auto_assign_capacity').defaultTo(0);
    t.boolean('is_blocked').defaultTo(false);
    t.boolean('is_active').defaultTo(true);
    t.string('api_key', 64);
    t.string('api_secret_hash', 255);
    t.timestamp('api_key_last_used_at');
    t.jsonb('custom_attributes').defaultTo('{}');
    t.timestamp('last_login_at');
    t.timestamp('created_at').defaultTo(knex.fn.now());
    t.timestamp('updated_at').defaultTo(knex.fn.now());

    t.index('email');
    t.index('user_type');
    t.index('uuid');
  });

  // ===================== USER ROLES =====================
  await knex.schema.createTable('user_roles', (t) => {
    t.increments('id').primary();
    t.integer('user_id').unsigned().notNullable().references('id').inTable('users').onDelete('CASCADE');
    t.integer('role_id').unsigned().notNullable().references('id').inTable('roles').onDelete('CASCADE');
    t.timestamp('created_at').defaultTo(knex.fn.now());

    t.unique(['user_id', 'role_id']);
  });

  // ===================== TEAMS =====================
  await knex.schema.createTable('teams', (t) => {
    t.increments('id').primary();
    t.string('name', 200).notNullable().unique();
    t.text('description');
    t.string('assignment_type', 20).defaultTo('manual'); // manual, round_robin
    t.boolean('is_active').defaultTo(true);
    t.timestamp('created_at').defaultTo(knex.fn.now());
    t.timestamp('updated_at').defaultTo(knex.fn.now());
  });

  // ===================== TEAM MEMBERS =====================
  await knex.schema.createTable('team_members', (t) => {
    t.increments('id').primary();
    t.integer('team_id').unsigned().notNullable().references('id').inTable('teams').onDelete('CASCADE');
    t.integer('user_id').unsigned().notNullable().references('id').inTable('users').onDelete('CASCADE');
    t.timestamp('created_at').defaultTo(knex.fn.now());

    t.unique(['team_id', 'user_id']);
  });

  // ===================== CONVERSATION STATUSES =====================
  await knex.schema.createTable('conversation_statuses', (t) => {
    t.increments('id').primary();
    t.string('name', 100).notNullable().unique();
    t.string('color', 20);
    t.boolean('is_default').defaultTo(false);
    t.integer('sort_order').defaultTo(0);
    t.timestamp('created_at').defaultTo(knex.fn.now());
    t.timestamp('updated_at').defaultTo(knex.fn.now());
  });

  // ===================== CONVERSATION PRIORITIES =====================
  await knex.schema.createTable('conversation_priorities', (t) => {
    t.increments('id').primary();
    t.string('name', 100).notNullable().unique();
    t.string('color', 20);
    t.integer('sort_order').defaultTo(0);
    t.timestamp('created_at').defaultTo(knex.fn.now());
    t.timestamp('updated_at').defaultTo(knex.fn.now());
  });

  // ===================== TAGS =====================
  await knex.schema.createTable('tags', (t) => {
    t.increments('id').primary();
    t.string('name', 100).notNullable().unique();
    t.string('color', 20).defaultTo('#6B7280');
    t.timestamp('created_at').defaultTo(knex.fn.now());
    t.timestamp('updated_at').defaultTo(knex.fn.now());
  });

  // ===================== INBOXES =====================
  await knex.schema.createTable('inboxes', (t) => {
    t.increments('id').primary();
    t.string('name', 200).notNullable();
    t.specificType('channel', 'channel_type').notNullable().defaultTo('email');
    t.jsonb('config').defaultTo('{}'); // IMAP/SMTP config etc
    t.boolean('is_active').defaultTo(true);
    t.string('from_email', 255);
    t.string('from_name', 200);
    t.timestamp('created_at').defaultTo(knex.fn.now());
    t.timestamp('updated_at').defaultTo(knex.fn.now());
  });

  // ===================== CONVERSATIONS =====================
  await knex.schema.createTable('conversations', (t) => {
    t.increments('id').primary();
    t.uuid('uuid').defaultTo(knex.raw('uuid_generate_v4()')).notNullable().unique();
    t.bigInteger('reference_number').notNullable().unique();
    t.string('subject', 500);
    t.integer('status_id').unsigned().references('id').inTable('conversation_statuses');
    t.integer('priority_id').unsigned().references('id').inTable('conversation_priorities');
    t.integer('inbox_id').unsigned().references('id').inTable('inboxes');
    t.integer('contact_id').unsigned().references('id').inTable('users');
    t.integer('assigned_user_id').unsigned().references('id').inTable('users');
    t.integer('assigned_team_id').unsigned().references('id').inTable('teams');
    t.text('last_message_preview');
    t.timestamp('last_message_at');
    t.timestamp('first_reply_at');
    t.timestamp('snoozed_until');
    t.integer('message_count').defaultTo(0);
    t.jsonb('custom_attributes').defaultTo('{}');
    t.jsonb('meta').defaultTo('{}'); // email headers etc
    t.timestamp('created_at').defaultTo(knex.fn.now());
    t.timestamp('updated_at').defaultTo(knex.fn.now());

    t.index('uuid');
    t.index('reference_number');
    t.index('status_id');
    t.index('assigned_user_id');
    t.index('assigned_team_id');
    t.index('inbox_id');
    t.index('contact_id');
    t.index('last_message_at');
    t.index('created_at');
  });

  // ===================== CONVERSATION MESSAGES =====================
  await knex.schema.createTable('conversation_messages', (t) => {
    t.increments('id').primary();
    t.uuid('uuid').defaultTo(knex.raw('uuid_generate_v4()')).notNullable().unique();
    t.integer('conversation_id').unsigned().notNullable().references('id').inTable('conversations').onDelete('CASCADE');
    t.specificType('type', 'message_type').notNullable().defaultTo('incoming');
    t.specificType('status', 'message_status').notNullable().defaultTo('received');
    t.text('content'); // HTML content
    t.text('content_text'); // Plain text for search
    t.boolean('is_private').defaultTo(false); // Private notes
    t.integer('sender_id').unsigned().references('id').inTable('users');
    t.string('sender_type', 20); // agent or contact
    t.string('source_id', 500); // external message ID (email Message-ID etc)
    t.jsonb('meta').defaultTo('{}'); // email headers, cc, bcc
    t.jsonb('attachments').defaultTo('[]');
    t.timestamp('created_at').defaultTo(knex.fn.now());
    t.timestamp('updated_at').defaultTo(knex.fn.now());

    t.index('conversation_id');
    t.index('uuid');
    t.index('sender_id');
    t.index('created_at');
  });

  // ===================== CONVERSATION TAGS =====================
  await knex.schema.createTable('conversation_tags', (t) => {
    t.increments('id').primary();
    t.integer('conversation_id').unsigned().notNullable().references('id').inTable('conversations').onDelete('CASCADE');
    t.integer('tag_id').unsigned().notNullable().references('id').inTable('tags').onDelete('CASCADE');
    t.timestamp('created_at').defaultTo(knex.fn.now());

    t.unique(['conversation_id', 'tag_id']);
  });

  // ===================== CONVERSATION PARTICIPANTS =====================
  await knex.schema.createTable('conversation_participants', (t) => {
    t.increments('id').primary();
    t.integer('conversation_id').unsigned().notNullable().references('id').inTable('conversations').onDelete('CASCADE');
    t.integer('user_id').unsigned().notNullable().references('id').inTable('users').onDelete('CASCADE');
    t.timestamp('created_at').defaultTo(knex.fn.now());

    t.unique(['conversation_id', 'user_id']);
  });

  // ===================== CONVERSATION MENTIONS =====================
  await knex.schema.createTable('conversation_mentions', (t) => {
    t.increments('id').primary();
    t.integer('conversation_id').unsigned().notNullable().references('id').inTable('conversations').onDelete('CASCADE');
    t.integer('message_id').unsigned().notNullable().references('id').inTable('conversation_messages').onDelete('CASCADE');
    t.integer('mentioned_user_id').unsigned().notNullable().references('id').inTable('users').onDelete('CASCADE');
    t.timestamp('created_at').defaultTo(knex.fn.now());

    t.index(['mentioned_user_id', 'conversation_id']);
  });

  // ===================== CONVERSATION LAST SEEN =====================
  await knex.schema.createTable('conversation_last_seen', (t) => {
    t.increments('id').primary();
    t.integer('conversation_id').unsigned().notNullable().references('id').inTable('conversations').onDelete('CASCADE');
    t.integer('user_id').unsigned().notNullable().references('id').inTable('users').onDelete('CASCADE');
    t.timestamp('last_seen_at').defaultTo(knex.fn.now());

    t.unique(['conversation_id', 'user_id']);
  });

  // ===================== CONVERSATION DRAFTS =====================
  await knex.schema.createTable('conversation_drafts', (t) => {
    t.increments('id').primary();
    t.integer('conversation_id').unsigned().notNullable().references('id').inTable('conversations').onDelete('CASCADE');
    t.integer('user_id').unsigned().notNullable().references('id').inTable('users').onDelete('CASCADE');
    t.text('content');
    t.jsonb('meta').defaultTo('{}');
    t.timestamp('created_at').defaultTo(knex.fn.now());
    t.timestamp('updated_at').defaultTo(knex.fn.now());

    t.unique(['conversation_id', 'user_id']);
  });

  // ===================== CONTACT CHANNELS =====================
  await knex.schema.createTable('contact_channels', (t) => {
    t.increments('id').primary();
    t.integer('contact_id').unsigned().notNullable().references('id').inTable('users').onDelete('CASCADE');
    t.integer('inbox_id').unsigned().notNullable().references('id').inTable('inboxes').onDelete('CASCADE');
    t.string('identifier', 500).notNullable(); // email address, etc
    t.string('name', 200);
    t.jsonb('meta').defaultTo('{}');
    t.timestamp('created_at').defaultTo(knex.fn.now());

    t.index(['identifier', 'inbox_id']);
    t.index('contact_id');
  });

  // ===================== CONTACT NOTES =====================
  await knex.schema.createTable('contact_notes', (t) => {
    t.increments('id').primary();
    t.integer('contact_id').unsigned().notNullable().references('id').inTable('users').onDelete('CASCADE');
    t.integer('user_id').unsigned().notNullable().references('id').inTable('users');
    t.text('content').notNullable();
    t.timestamp('created_at').defaultTo(knex.fn.now());
    t.timestamp('updated_at').defaultTo(knex.fn.now());
  });

  // ===================== AUTOMATION RULES =====================
  await knex.schema.createTable('automation_rules', (t) => {
    t.increments('id').primary();
    t.string('name', 200).notNullable();
    t.text('description');
    t.specificType('execution_mode', 'automation_execution_mode').defaultTo('all');
    t.jsonb('rules').notNullable().defaultTo('[]'); // conditions + actions
    t.boolean('is_active').defaultTo(true);
    t.integer('sort_order').defaultTo(0);
    t.timestamp('created_at').defaultTo(knex.fn.now());
    t.timestamp('updated_at').defaultTo(knex.fn.now());
  });

  // ===================== MACROS =====================
  await knex.schema.createTable('macros', (t) => {
    t.increments('id').primary();
    t.string('name', 200).notNullable();
    t.text('description');
    t.jsonb('actions').notNullable().defaultTo('[]');
    t.string('visibility', 20).defaultTo('all'); // all, team, user
    t.integer('user_id').unsigned().references('id').inTable('users').onDelete('SET NULL');
    t.integer('team_id').unsigned().references('id').inTable('teams').onDelete('SET NULL');
    t.boolean('is_active').defaultTo(true);
    t.timestamp('created_at').defaultTo(knex.fn.now());
    t.timestamp('updated_at').defaultTo(knex.fn.now());
  });

  // ===================== TEMPLATES =====================
  await knex.schema.createTable('templates', (t) => {
    t.increments('id').primary();
    t.string('name', 200).notNullable();
    t.string('type', 50).notNullable(); // outgoing, notification
    t.string('subject', 500);
    t.text('body').notNullable();
    t.boolean('is_default').defaultTo(false);
    t.timestamp('created_at').defaultTo(knex.fn.now());
    t.timestamp('updated_at').defaultTo(knex.fn.now());
  });

  // ===================== MEDIA =====================
  await knex.schema.createTable('media', (t) => {
    t.increments('id').primary();
    t.uuid('uuid').defaultTo(knex.raw('uuid_generate_v4()')).notNullable().unique();
    t.string('filename', 500).notNullable();
    t.string('content_type', 200);
    t.bigInteger('size').defaultTo(0);
    t.string('provider', 50).defaultTo('filesystem'); // filesystem, s3
    t.string('storage_key', 500); // path or S3 key
    t.jsonb('meta').defaultTo('{}');
    t.integer('uploaded_by').unsigned().references('id').inTable('users');
    t.timestamp('created_at').defaultTo(knex.fn.now());

    t.index('uuid');
  });

  // ===================== SETTINGS =====================
  await knex.schema.createTable('settings', (t) => {
    t.increments('id').primary();
    t.string('key', 200).notNullable().unique();
    t.jsonb('value').notNullable();
    t.boolean('is_encrypted').defaultTo(false);
    t.timestamp('updated_at').defaultTo(knex.fn.now());
  });

  // ===================== OIDC PROVIDERS =====================
  await knex.schema.createTable('oidc', (t) => {
    t.increments('id').primary();
    t.string('name', 200).notNullable();
    t.string('provider_url', 500).notNullable();
    t.string('client_id', 500).notNullable();
    t.string('client_secret', 500).notNullable();
    t.boolean('is_active').defaultTo(true);
    t.timestamp('created_at').defaultTo(knex.fn.now());
    t.timestamp('updated_at').defaultTo(knex.fn.now());
  });

  // ===================== VIEWS =====================
  await knex.schema.createTable('views', (t) => {
    t.increments('id').primary();
    t.string('name', 200).notNullable();
    t.string('type', 20).defaultTo('user'); // user, shared
    t.integer('user_id').unsigned().references('id').inTable('users').onDelete('CASCADE');
    t.jsonb('filters').notNullable().defaultTo('{}');
    t.jsonb('sort').defaultTo('{}');
    t.integer('sort_order').defaultTo(0);
    t.timestamp('created_at').defaultTo(knex.fn.now());
    t.timestamp('updated_at').defaultTo(knex.fn.now());
  });

  // ===================== CUSTOM ATTRIBUTE DEFINITIONS =====================
  await knex.schema.createTable('custom_attribute_definitions', (t) => {
    t.increments('id').primary();
    t.string('name', 200).notNullable();
    t.string('key', 200).notNullable().unique();
    t.string('data_type', 50).notNullable(); // text, number, list, date, checkbox, link
    t.string('applies_to', 50).notNullable(); // conversation, contact
    t.text('description');
    t.jsonb('options').defaultTo('[]'); // for list type
    t.string('regex_pattern', 500);
    t.string('regex_hint', 500);
    t.boolean('is_required').defaultTo(false);
    t.integer('sort_order').defaultTo(0);
    t.timestamp('created_at').defaultTo(knex.fn.now());
    t.timestamp('updated_at').defaultTo(knex.fn.now());
  });

  // ===================== ACTIVITY LOGS =====================
  await knex.schema.createTable('activity_logs', (t) => {
    t.increments('id').primary();
    t.integer('user_id').unsigned().references('id').inTable('users').onDelete('SET NULL');
    t.string('action', 200).notNullable();
    t.string('entity_type', 100);
    t.integer('entity_id');
    t.jsonb('meta').defaultTo('{}');
    t.string('ip_address', 50);
    t.timestamp('created_at').defaultTo(knex.fn.now());

    t.index('user_id');
    t.index('action');
    t.index('created_at');
  });

  // ===================== WEBHOOKS =====================
  await knex.schema.createTable('webhooks', (t) => {
    t.increments('id').primary();
    t.string('name', 200).notNullable();
    t.string('url', 1000).notNullable();
    t.string('secret', 255);
    t.specificType('events', 'webhook_event[]').defaultTo('{}');
    t.boolean('is_active').defaultTo(true);
    t.integer('max_retries').defaultTo(3);
    t.timestamp('last_triggered_at');
    t.timestamp('created_at').defaultTo(knex.fn.now());
    t.timestamp('updated_at').defaultTo(knex.fn.now());
  });

  // ===================== USER NOTIFICATIONS =====================
  await knex.schema.createTable('user_notifications', (t) => {
    t.increments('id').primary();
    t.integer('user_id').unsigned().notNullable().references('id').inTable('users').onDelete('CASCADE');
    t.string('type', 100).notNullable(); // mention, assignment, etc
    t.string('title', 500);
    t.text('content');
    t.jsonb('meta').defaultTo('{}');
    t.boolean('is_read').defaultTo(false);
    t.timestamp('read_at');
    t.timestamp('created_at').defaultTo(knex.fn.now());

    t.index(['user_id', 'is_read']);
    t.index('created_at');
  });

  // ===================== AI CONFIG =====================
  await knex.schema.createTable('ai_providers', (t) => {
    t.increments('id').primary();
    t.string('name', 200).notNullable();
    t.string('provider', 50).notNullable().defaultTo('custom'); // custom
    t.string('api_url', 500).notNullable();
    t.string('api_key', 500);
    t.jsonb('config').defaultTo('{}');
    t.boolean('is_active').defaultTo(true);
    t.timestamp('created_at').defaultTo(knex.fn.now());
    t.timestamp('updated_at').defaultTo(knex.fn.now());
  });

  await knex.schema.createTable('ai_prompts', (t) => {
    t.increments('id').primary();
    t.string('name', 200).notNullable();
    t.string('key', 100).notNullable().unique();
    t.text('prompt').notNullable();
    t.boolean('is_active').defaultTo(true);
    t.integer('sort_order').defaultTo(0);
    t.timestamp('created_at').defaultTo(knex.fn.now());
    t.timestamp('updated_at').defaultTo(knex.fn.now());
  });

  // ===================== TRIGRAM INDEXES for search =====================
  await knex.raw('CREATE INDEX IF NOT EXISTS idx_conversations_subject_trgm ON conversations USING gin (subject gin_trgm_ops)');
  await knex.raw('CREATE INDEX IF NOT EXISTS idx_messages_content_trgm ON conversation_messages USING gin (content_text gin_trgm_ops)');
  await knex.raw('CREATE INDEX IF NOT EXISTS idx_users_email_trgm ON users USING gin (email gin_trgm_ops)');
  await knex.raw('CREATE INDEX IF NOT EXISTS idx_users_name_trgm ON users USING gin (first_name gin_trgm_ops)');
};

exports.down = async function(knex) {
  // Drop in reverse order of creation
  const tables = [
    'ai_prompts', 'ai_providers',
    'user_notifications', 'webhooks', 'activity_logs',
    'custom_attribute_definitions', 'views', 'oidc', 'settings', 'media',
    'templates', 'macros', 'automation_rules',
    'contact_notes', 'contact_channels',
    'conversation_drafts', 'conversation_last_seen', 'conversation_mentions',
    'conversation_participants', 'conversation_tags', 'conversation_messages',
    'conversations', 'tags', 'conversation_priorities', 'conversation_statuses',
    'inboxes', 'team_members', 'teams', 'user_roles', 'users', 'roles',
  ];

  for (const table of tables) {
    await knex.schema.dropTableIfExists(table);
  }

  await knex.raw('DROP TYPE IF EXISTS webhook_event CASCADE');
  await knex.raw('DROP TYPE IF EXISTS automation_execution_mode CASCADE');
  await knex.raw('DROP TYPE IF EXISTS message_status CASCADE');
  await knex.raw('DROP TYPE IF EXISTS message_type CASCADE');
  await knex.raw('DROP TYPE IF EXISTS channel_type CASCADE');
  await knex.raw('DROP TYPE IF EXISTS user_availability_status CASCADE');
  await knex.raw('DROP TYPE IF EXISTS user_type CASCADE');
};
