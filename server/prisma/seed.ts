import 'dotenv/config';
import bcrypt from 'bcryptjs';
import { CategoryType, HouseType, PrismaClient, Role, UserStatus } from '@prisma/client';

const prisma = new PrismaClient();

const INCOME_CATEGORIES = ['Egg sales', 'Chick sales', 'Training', 'Incubation'];
const EXPENSE_CATEGORIES = ['Feed', 'Medicine', 'Labor', 'Utilities', 'Transport'];

const DEFAULT_HOUSES: { code: string; name: string; type: HouseType; capacity: number }[] = [
  { code: 'H1', name: 'House 1 — Layers', type: HouseType.LAYERS, capacity: 1500 },
  { code: 'H2', name: 'House 2 — Layers', type: HouseType.LAYERS, capacity: 1200 },
  { code: 'H3', name: 'House 3 — Chicks', type: HouseType.CHICKS, capacity: 1000 },
  { code: 'H4', name: 'House 4 — Layers', type: HouseType.LAYERS, capacity: 1000 },
  { code: 'H5', name: 'House 5 — Broilers', type: HouseType.BROILERS, capacity: 1200 },
  { code: 'H6', name: 'House 6 — Breeders', type: HouseType.BREEDERS, capacity: 800 },
];

async function main() {
  const adminName = process.env.SEED_ADMIN_NAME?.trim();
  const adminEmail = process.env.SEED_ADMIN_EMAIL?.trim().toLowerCase();
  const adminPassword = process.env.SEED_ADMIN_PASSWORD;

  if (!adminName || !adminEmail || !adminPassword) {
    throw new Error('SEED_ADMIN_NAME, SEED_ADMIN_EMAIL, and SEED_ADMIN_PASSWORD must be set in .env');
  }

  const existingAdmin = await prisma.user.findUnique({
    where: { email: adminEmail },
  });

  if (!existingAdmin) {
    const passwordHash = await bcrypt.hash(adminPassword, 12);
    await prisma.user.create({
      data: {
        fullName: adminName,
        email: adminEmail,
        passwordHash,
        role: Role.ADMIN,
        status: UserStatus.ACTIVE,
        mustChangePassword: false,
      },
    });
  }

  for (const name of INCOME_CATEGORIES) {
    await prisma.financeCategory.upsert({
      where: { name_type: { name, type: CategoryType.INCOME } },
      update: {},
      create: { name, type: CategoryType.INCOME },
    });
  }

  for (const name of EXPENSE_CATEGORIES) {
    await prisma.financeCategory.upsert({
      where: { name_type: { name, type: CategoryType.EXPENSE } },
      update: {},
      create: { name, type: CategoryType.EXPENSE },
    });
  }

  for (const house of DEFAULT_HOUSES) {
    const existingHouse = await prisma.house.findUnique({
      where: { code: house.code },
    });
    if (!existingHouse) {
      await prisma.house.create({
        data: house,
      });
    }
  }
}

main()
  .catch((error) => {
    console.error('Seed failed:', error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
