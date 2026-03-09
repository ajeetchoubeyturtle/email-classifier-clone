/**
 * Migration: Email Classifier & Microsoft Graph Integration
 *
 * New tables:
 * - email_webhook_events: incoming email events for classification
 * - email_classification_results: AI classifier output
 * - email_routing_rules: maps event labels to teams
 * - conversation_assignments: audit log of assignments
 * - conversation_classification_actions: human-in-the-loop decisions
 */
exports.up = async function (knex) {
  // 1. Create enum for email event status
  await knex.raw(`
    DO $$ BEGIN
      CREATE TYPE email_event_status AS ENUM (
        'classification_pending',
        'classification_in_progress',
        'classification_done',
        'classification_failed'
      );
    EXCEPTION
      WHEN duplicate_object THEN NULL;
    END $$;
  `);

  // 2. email_webhook_events
  await knex.schema.createTable('email_webhook_events', (t) => {
    t.bigIncrements('id').primary();
    t.timestamp('created_at').defaultTo(knex.fn.now()).notNullable();
    t.timestamp('updated_at').defaultTo(knex.fn.now()).notNullable();
    t.text('external_id').notNullable().unique();
    t.text('subject').notNullable();
    t.text('body').notNullable();
    t.text('from_address');
    t.text('to_address');
    t.timestamp('picked_up_at');
    t.bigInteger('classification_id'); // FK added after results table
    t.jsonb('meta').defaultTo('{}').notNullable();
  });

  // Add the status column using raw SQL for enum type
  await knex.raw(`
    ALTER TABLE email_webhook_events
    ADD COLUMN status email_event_status DEFAULT 'classification_pending' NOT NULL
  `);

  // Indexes
  await knex.raw(`CREATE INDEX idx_email_webhook_events_status ON email_webhook_events(status)`);
  await knex.raw(`CREATE INDEX idx_email_webhook_events_created_at ON email_webhook_events(created_at)`);

  // 3. email_classification_results
  await knex.schema.createTable('email_classification_results', (t) => {
    t.bigIncrements('id').primary();
    t.timestamp('created_at').defaultTo(knex.fn.now()).notNullable();
    t.timestamp('updated_at').defaultTo(knex.fn.now()).notNullable();
    t.bigInteger('email_event_id').notNullable()
      .references('id').inTable('email_webhook_events')
      .onDelete('CASCADE').onUpdate('CASCADE');
    t.text('event_label').notNullable();
    t.decimal('confidence', 4, 3).notNullable();
    t.text('reasoning');
    t.specificType('pd_numbers', 'TEXT[]').defaultTo('{}');
    t.specificType('irn_numbers', 'TEXT[]').defaultTo('{}');
    t.specificType('patent_numbers', 'TEXT[]').defaultTo('{}');
    t.date('deadline');
    t.jsonb('raw_response').defaultTo('{}').notNullable();
  });

  await knex.raw(`
    CREATE UNIQUE INDEX idx_uniq_classification_event
    ON email_classification_results(email_event_id)
  `);

  // Back-fill FK on email_webhook_events
  await knex.raw(`
    ALTER TABLE email_webhook_events
    ADD CONSTRAINT fk_webhook_events_classification_id
    FOREIGN KEY (classification_id) REFERENCES email_classification_results(id)
    ON DELETE SET NULL ON UPDATE CASCADE
  `);

  // 4. email_routing_rules
  await knex.schema.createTable('email_routing_rules', (t) => {
    t.increments('id').primary();
    t.timestamp('created_at').defaultTo(knex.fn.now()).notNullable();
    t.timestamp('updated_at').defaultTo(knex.fn.now()).notNullable();
    t.text('event_label').notNullable().unique();
    t.text('display_name');
    t.integer('team_id')
      .references('id').inTable('teams')
      .onDelete('SET NULL').onUpdate('CASCADE');
    t.integer('priority_id')
      .references('id').inTable('conversation_priorities')
      .onDelete('SET NULL').onUpdate('CASCADE');
    t.boolean('is_active').defaultTo(true).notNullable();
    t.text('notes');
  });

  await knex.raw(`CREATE INDEX idx_routing_rules_team ON email_routing_rules(team_id)`);
  await knex.raw(`CREATE INDEX idx_routing_rules_active ON email_routing_rules(is_active)`);

  // 5. conversation_assignments (audit log)
  await knex.schema.createTable('conversation_assignments', (t) => {
    t.bigIncrements('id').primary();
    t.timestamp('created_at').defaultTo(knex.fn.now()).notNullable();
    t.bigInteger('conversation_id').notNullable()
      .references('id').inTable('conversations')
      .onDelete('CASCADE').onUpdate('CASCADE');
    t.bigInteger('assigned_by_user_id')
      .references('id').inTable('users')
      .onDelete('SET NULL').onUpdate('CASCADE');
    t.bigInteger('assigned_to_user_id')
      .references('id').inTable('users')
      .onDelete('SET NULL').onUpdate('CASCADE');
    t.bigInteger('assigned_to_team_id')
      .references('id').inTable('teams')
      .onDelete('SET NULL').onUpdate('CASCADE');
    t.bigInteger('routing_rule_id')
      .references('id').inTable('email_routing_rules')
      .onDelete('SET NULL').onUpdate('CASCADE');
  });

  await knex.raw(`CREATE INDEX idx_conv_assignments_conv ON conversation_assignments(conversation_id)`);
  await knex.raw(`CREATE INDEX idx_conv_assignments_team ON conversation_assignments(assigned_to_team_id)`);

  // 6. conversation_classification_actions (human-in-the-loop)
  await knex.schema.createTable('conversation_classification_actions', (t) => {
    t.bigIncrements('id').primary();
    t.timestamp('created_at').defaultTo(knex.fn.now()).notNullable();
    t.timestamp('updated_at').defaultTo(knex.fn.now()).notNullable();
    t.bigInteger('conversation_id').notNullable()
      .references('id').inTable('conversations')
      .onDelete('CASCADE').onUpdate('CASCADE');
    t.text('suggested_team_name').notNullable();
    t.text('event_label').notNullable();
    t.decimal('confidence', 4, 3).notNullable();
    t.text('reasoning');
    t.jsonb('raw_response').defaultTo('{}').notNullable();
    t.text('action'); // 'accepted', 'rejected', 'overridden', or NULL=pending
    t.integer('override_team_id')
      .references('id').inTable('teams')
      .onDelete('SET NULL').onUpdate('CASCADE');
    t.bigInteger('acted_by_user_id')
      .references('id').inTable('users')
      .onDelete('SET NULL').onUpdate('CASCADE');
    t.timestamp('acted_at');
    t.unique('conversation_id');
  });

  await knex.raw(`
    CREATE INDEX idx_conv_classif_actions_conv
    ON conversation_classification_actions(conversation_id)
  `);
  await knex.raw(`
    CREATE INDEX idx_conv_classif_actions_action
    ON conversation_classification_actions(action)
  `);

  // 7. Add auth_type column to inboxes table for Graph/OAuth support
  const hasAuthType = await knex.schema.hasColumn('inboxes', 'auth_type');
  if (!hasAuthType) {
    await knex.schema.alterTable('inboxes', (t) => {
      t.string('auth_type', 50).defaultTo('password'); // 'password', 'oauth2', 'microsoft_graph'
    });
  }
};

exports.down = async function (knex) {
  await knex.schema.dropTableIfExists('conversation_classification_actions');
  await knex.schema.dropTableIfExists('conversation_assignments');
  await knex.schema.dropTableIfExists('email_routing_rules');
  // Remove FK before dropping results
  await knex.raw(`ALTER TABLE email_webhook_events DROP CONSTRAINT IF EXISTS fk_webhook_events_classification_id`);
  await knex.schema.dropTableIfExists('email_classification_results');
  await knex.schema.dropTableIfExists('email_webhook_events');
  await knex.raw(`DROP TYPE IF EXISTS email_event_status CASCADE`);
  // Remove auth_type column
  const hasAuthType = await knex.schema.hasColumn('inboxes', 'auth_type');
  if (hasAuthType) {
    await knex.schema.alterTable('inboxes', (t) => {
      t.dropColumn('auth_type');
    });
  }
};
