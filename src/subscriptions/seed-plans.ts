import { neon } from '@neondatabase/serverless';
import { drizzle } from 'drizzle-orm/neon-http';
import { eq } from 'drizzle-orm';
import { config } from 'dotenv';
import { subscriptionPlans } from '../database/schema/subscriptions.js';

config();

const PLANS = [
  {
    name: 'free',
    priceAmount: 0,
    priceCurrency: 'NGN',
    interval: 'monthly',
    features: {
      ttsCredits: 36000,
      maxDocuments: 5,
      voiceTier: 'free',
    },
    isActive: true,
  },
  {
    name: 'plus',
    priceAmount: 2500,
    priceCurrency: 'NGN',
    interval: 'monthly',
    features: {
      ttsCredits: 360000,
      maxDocuments: -1,
      voiceTier: 'plus',
    },
    isActive: true,
  },
  {
    name: 'ultra',
    priceAmount: 5500,
    priceCurrency: 'NGN',
    interval: 'monthly',
    features: {
      ttsCredits: -1,
      maxDocuments: -1,
      voiceTier: 'ultra',
    },
    isActive: true,
  },
];

async function seedPlans() {
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) {
    throw new Error('DATABASE_URL environment variable is not set.');
  }

  const sql = neon(databaseUrl);
  const db = drizzle(sql);

  console.log('Seeding subscription plans...');

  for (const plan of PLANS) {
    // Check if plan already exists
    const existing = await db
      .select({ id: subscriptionPlans.id })
      .from(subscriptionPlans)
      .where(eq(subscriptionPlans.name, plan.name))
      .limit(1);

    if (existing.length > 0) {
      console.log(`  Plan "${plan.name}" already exists — skipping.`);
      continue;
    }

    await db.insert(subscriptionPlans).values(plan);
    console.log(`  Created plan: ${plan.name}`);
  }

  console.log('Done seeding subscription plans.');
}

seedPlans().catch((err) => {
  console.error('Failed to seed plans:', err);
  process.exit(1);
});
