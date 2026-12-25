import argon2 from 'argon2';
import pg from 'pg';
import { randomBytes } from 'node:crypto';
import { writeFile } from 'node:fs/promises';

const email='oscar@arxsable.ai';
const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
const file = 'OWNER_CREDENTIALS.txt';

try {
  const found = await pool.query('SELECT id FROM users WHERE email=$1', [email]);
  if (found.rowCount) throw new Error('Owner already exists. No credentials generated.');

  const password = randomBytes(18).toString('base64url');
  const hash = await argon2.hash(password, {
    type: argon2.argon2id, memoryCost: 65536, timeCost: 3, parallelism: 1,
  });
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await client.query(
      'INSERT INTO users(email,password_hash) VALUES($1,$2) RETURNING id',
      [email, hash],
    );
    await client.query('INSERT INTO brains(user_id,name) VALUES($1,$2)', [result.rows[0].id, 'default']);
    // Fail before commit if a private handoff file cannot be created exclusively.
    await writeFile(file, 'Email: ' + email + '\nPassword: ' + password + '\nURL: https://brain.arxsable.ai/login\n', {
      flag: 'wx', mode: 0o600,
    });
    await client.query('COMMIT');
    console.log('Owner created. Move OWNER_CREDENTIALS.txt to your password manager and remove the file.');
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
} finally {
  await pool.end();
}
