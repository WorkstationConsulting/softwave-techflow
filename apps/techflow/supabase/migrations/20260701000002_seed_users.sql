-- TechFlow — Seed users (real SoftWave TRT staff roster)
-- PINs are bcrypt-hashed via pgcrypto. Note: PINs are attribution-only on the
-- shared-workstation auth model, not the real security boundary (Supabase
-- Auth + RLS is) — see check_tech_pin_rpc.sql and docs/CLAUDE_CONTEXT.md §5.

INSERT INTO users (name, initials, legacy_code, pin, role, active, can_room_qc, can_final_qc, color_index) VALUES
  ('Magen',    'MA', 'MS',  crypt('1111', gen_salt('bf')), 'tech',    TRUE, FALSE, FALSE, 0),
  ('Isaac',    'IS', 'IN',  crypt('2222', gen_salt('bf')), 'tech',    TRUE, FALSE, FALSE, 1),
  ('Terrance', 'TE', 'TS',  crypt('3333', gen_salt('bf')), 'tech',    TRUE, FALSE, FALSE, 2),
  ('Nick',     'NI', 'NL',  crypt('4444', gen_salt('bf')), 'tech',    TRUE, FALSE, FALSE, 3),
  ('Robert',   'RO', 'RA',  crypt('5555', gen_salt('bf')), 'tech',    TRUE, FALSE, FALSE, 4),
  ('Danny',    'DA', 'DC',  crypt('6666', gen_salt('bf')), 'tech',    TRUE, FALSE, FALSE, 5),
  ('Jeiden',   'JE', 'JMS', crypt('7777', gen_salt('bf')), 'tech',    TRUE, FALSE, FALSE, 6),
  ('Taylor',   'TA', NULL,  crypt('8888', gen_salt('bf')), 'admin',   TRUE, TRUE,  FALSE, 7),
  ('Terence',  'TR', 'TS',  crypt('9999', gen_salt('bf')), 'admin',   TRUE, TRUE,  FALSE, 8),
  ('Leithan',  'LE', NULL,  crypt('0000', gen_salt('bf')), 'billing', TRUE, FALSE, TRUE,  9),
  ('Perry',    'PE', NULL,  crypt('1212', gen_salt('bf')), 'tech',    TRUE, TRUE,  TRUE,  10),
  ('Alex',     'AL', NULL,  crypt('3434', gen_salt('bf')), 'tech',    TRUE, TRUE,  FALSE, 11),
  ('Kevin',    'KE', NULL,  crypt('1122', gen_salt('bf')), 'cs',      TRUE, FALSE, FALSE, 12),
  ('Aiden',    'AI', NULL,  crypt('2233', gen_salt('bf')), 'cs',      TRUE, FALSE, FALSE, 13),
  ('Erica',    'ER', NULL,  crypt('3344', gen_salt('bf')), 'cs',      TRUE, FALSE, FALSE, 14);
