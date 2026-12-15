import { db } from './db';
import { adminTable } from './db/schema';
import { hashPassword } from './services/auth.service';
import { env } from './env';

export async function seedInitialAdmin() {
  try {
    const existing = await db.select().from(adminTable).limit(1);
    if (existing.length === 0) {
      const email = process.env.ADMIN_INITIAL_EMAIL;
      const password = process.env.ADMIN_INITIAL_PASSWORD;

      if (env.NODE_ENV === 'production') {
        if (!email || !password || password === 'admin123') {
          throw new Error(
            'Refusing to boot in production without ADMIN_INITIAL_EMAIL and a strong ADMIN_INITIAL_PASSWORD.'
          );
        }
      }

      const finalEmail = email || 'admin@example.com';
      const finalPassword = password || 'admin123';
      if (finalPassword === 'admin123') {
        console.warn('[Seed] WARNING: Using default development admin credentials. Change immediately before deploying.');
      }

      const passwordHash = await hashPassword(finalPassword);
      await db.insert(adminTable).values({
        email: finalEmail,
        passwordHash,
      });
      console.log(`[Seed] Initialized primary admin account: ${finalEmail}`);
    }
  } catch (err) {
    if (env.NODE_ENV === 'production') {
      throw err;
    }
    console.warn('[Seed] Could not check or seed admin user:', err);
  }
}

// Allow direct CLI execution: node dist/seed.js
if (typeof require !== 'undefined' && require.main === module) {
  seedInitialAdmin().catch(err => {
    console.error(err);
    process.exit(1);
  });
}
