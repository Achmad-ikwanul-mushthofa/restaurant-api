"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const client_1 = require("@prisma/client");
const bcryptjs_1 = __importDefault(require("bcryptjs"));
const prisma = new client_1.PrismaClient();
async function main() {
    console.log("🌱 Starting database seed...");
    // PASSWORD
    const hashedPassword = await bcryptjs_1.default.hash("password123", 10);
    // ADMIN
    const admin = await prisma.user.upsert({
        where: {
            email: "admin@restaurant.com",
        },
        update: {
            name: "Admin Resto",
            role: client_1.Role.ADMIN,
            isActive: true,
        },
        create: {
            name: "Admin Resto",
            email: "admin@restaurant.com",
            passwordHash: hashedPassword,
            role: client_1.Role.ADMIN,
            isActive: true,
        },
    });
    // STAFF
    const staff = await prisma.user.upsert({
        where: {
            email: "staff@restaurant.com",
        },
        update: {
            name: "Kasir Staff",
            role: client_1.Role.STAFF,
            isActive: true,
        },
        create: {
            name: "Kasir Staff",
            email: "staff@restaurant.com",
            passwordHash: hashedPassword,
            role: client_1.Role.STAFF,
            isActive: true,
        },
    });
    console.log("✅ Users seeded:", {
        admin: admin.email,
        staff: staff.email,
    });
    // RESTAURANT TABLE
    const tableCount = await prisma.restaurantTable.count();
    if (tableCount === 0) {
        await prisma.restaurantTable.createMany({
            data: [
                {
                    tableNumber: 1,
                    tableToken: "table-demo-001",
                    status: client_1.TableStatus.ACTIVE,
                },
                {
                    tableNumber: 2,
                    tableToken: "table-demo-002",
                    status: client_1.TableStatus.ACTIVE,
                },
                {
                    tableNumber: 3,
                    tableToken: "table-demo-003",
                    status: client_1.TableStatus.ACTIVE,
                },
                {
                    tableNumber: 4,
                    tableToken: "table-demo-004",
                    status: client_1.TableStatus.ACTIVE,
                },
            ],
        });
        console.log("✅ Restaurant tables seeded!");
    }
    else {
        console.log("ℹ️ Restaurant tables already exist");
    }
    // MENU
    const menuCount = await prisma.menuItem.count();
    if (menuCount === 0) {
        await prisma.menuItem.createMany({
            data: [
                {
                    name: "Nasi Goreng Special",
                    description: "Nasi goreng spesial dengan telur dan ayam",
                    category: client_1.MenuCategory.MAKANAN,
                    price: 25000,
                    stockQty: 100,
                    isAvailable: true,
                },
                {
                    name: "Ayam Bakar Madu",
                    description: "Ayam bakar dengan saus madu",
                    category: client_1.MenuCategory.MAKANAN,
                    price: 30000,
                    stockQty: 100,
                    isAvailable: true,
                },
                {
                    name: "Es Teh Manis",
                    description: "Es teh manis segar",
                    category: client_1.MenuCategory.MINUMAN,
                    price: 5000,
                    stockQty: 100,
                    isAvailable: true,
                },
                {
                    name: "Jus Alpukat",
                    description: "Jus alpukat segar",
                    category: client_1.MenuCategory.MINUMAN,
                    price: 12000,
                    stockQty: 100,
                    isAvailable: true,
                },
                {
                    name: "Kentang Goreng",
                    description: "Kentang goreng renyah",
                    category: client_1.MenuCategory.SNACK,
                    price: 15000,
                    stockQty: 100,
                    isAvailable: true,
                },
                {
                    name: "Puding Coklat",
                    description: "Puding coklat lembut",
                    category: client_1.MenuCategory.DESSERT,
                    price: 10000,
                    stockQty: 100,
                    isAvailable: true,
                },
            ],
        });
        console.log("✅ Menu items seeded!");
    }
    else {
        console.log("ℹ️ Menu items already exist");
    }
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
    console.log("TABLE QR TOKEN");
    console.log("Table 1: table-demo-001");
    console.log("Table 2: table-demo-002");
    console.log("Table 3: table-demo-003");
    console.log("Table 4: table-demo-004");
}
main()
    .catch((error) => {
    console.error("❌ Seed failed:");
    console.error(error);
    process.exit(1);
})
    .finally(async () => {
    await prisma.$disconnect();
});
