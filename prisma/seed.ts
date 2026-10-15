import {
  PrismaClient,
  Role,
  MenuCategory,
  TableStatus,
} from "@prisma/client";
import bcrypt from "bcryptjs";

const prisma = new PrismaClient();

async function main() {
  console.log("🌱 Starting database seed...");

  // =========================
  // PASSWORD
  // =========================
  const hashedPassword = await bcrypt.hash("password123", 10);

  // =========================
  // ADMIN
  // =========================
  const admin = await prisma.user.upsert({
    where: {
      email: "admin@restaurant.com",
    },
    update: {
      name: "Admin Resto",
      role: Role.ADMIN,
      isActive: true,
    },
    create: {
      name: "Admin Resto",
      email: "admin@restaurant.com",
      passwordHash: hashedPassword,
      role: Role.ADMIN,
      isActive: true,
    },
  });

  // =========================
  // STAFF
  // =========================
  const staff = await prisma.user.upsert({
    where: {
      email: "staff@restaurant.com",
    },
    update: {
      name: "Kasir Staff",
      role: Role.STAFF,
      isActive: true,
    },
    create: {
      name: "Kasir Staff",
      email: "staff@restaurant.com",
      passwordHash: hashedPassword,
      role: Role.STAFF,
      isActive: true,
    },
  });

  console.log("✅ Users seeded:", {
    admin: admin.email,
    staff: staff.email,
  });

  // =========================
  // RESTAURANT TABLE
  // =========================
  console.log("🪑 Checking restaurant tables...");

  for (let tableNumber = 1; tableNumber <= 4; tableNumber++) {
    const existingTable = await prisma.restaurantTable.findUnique({
      where: {
        tableNumber: tableNumber,
      },
    });

    if (existingTable) {
      // Pertahankan token yang sudah tersimpan.
      // Jangan mengganti token jika QR lama masih digunakan.
      await prisma.restaurantTable.update({
        where: {
          tableNumber: tableNumber,
        },
        data: {
          status: TableStatus.ACTIVE,
        },
      });

      console.log(`✅ Table ${tableNumber} already exists`);
    } else {
      // Gunakan token unik tanpa modul crypto.
      const tableToken = `table-${tableNumber}-${Date.now()}-${Math.random()
        .toString(36)
        .slice(2, 12)}`;

      await prisma.restaurantTable.create({
        data: {
          tableNumber: tableNumber,
          tableToken: tableToken,
          status: TableStatus.ACTIVE,
        },
      });

      console.log(`✅ Table ${tableNumber} created`);
    }
  }

  // =========================
  // MENU
  // =========================
  const menuCount = await prisma.menuItem.count();

  if (menuCount === 0) {
    await prisma.menuItem.createMany({
      data: [
        {
          name: "Nasi Goreng Special",
          description: "Nasi goreng spesial dengan telur dan ayam",
          category: MenuCategory.MAKANAN,
          price: 25000,
          stockQty: 100,
          isAvailable: true,
        },
        {
          name: "Ayam Bakar Madu",
          description: "Ayam bakar dengan saus madu",
          category: MenuCategory.MAKANAN,
          price: 30000,
          stockQty: 100,
          isAvailable: true,
        },
        {
          name: "Es Teh Manis",
          description: "Es teh manis segar",
          category: MenuCategory.MINUMAN,
          price: 5000,
          stockQty: 100,
          isAvailable: true,
        },
        {
          name: "Jus Alpukat",
          description: "Jus alpukat segar",
          category: MenuCategory.MINUMAN,
          price: 12000,
          stockQty: 100,
          isAvailable: true,
        },
        {
          name: "Kentang Goreng",
          description: "Kentang goreng renyah",
          category: MenuCategory.SNACK,
          price: 15000,
          stockQty: 100,
          isAvailable: true,
        },
        {
          name: "Puding Coklat",
          description: "Puding coklat lembut",
          category: MenuCategory.DESSERT,
          price: 10000,
          stockQty: 100,
          isAvailable: true,
        },
      ],
    });

    console.log("✅ Menu items seeded!");
  } else {
    console.log("ℹ️ Menu items already exist");
  }

  // =========================
  // SUMMARY
  // =========================
  console.log("");
  console.log("🎉 Database seed completed!");
  console.log("");
  console.log("LOGIN");
  console.log("Admin:");
  console.log("Email: admin@restaurant.com");
  console.log("Password: password123");
  console.log("");
  console.log("Staff:");
  console.log("Email: staff@restaurant.com");
  console.log("Password: password123");
  console.log("");
  console.log("CATATAN:");
  console.log("Meja 1-4 telah diperiksa dan dipastikan ACTIVE.");
  console.log("Token lama dipertahankan agar QR yang sudah dicetak tetap berlaku.");
}


main()
  .catch((error: unknown) => {
    console.error("❌ Seed failed:");
    console.error(error);
    throw error;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
