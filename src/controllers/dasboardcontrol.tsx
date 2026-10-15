import { Request, Response } from "express";
import { prisma } from "../utils/prisma";

export const getDashboard = async (
  req: Request,
  res: Response,
): Promise<void> => {
  try {
    // CEK USER LOGIN
    const userId = (req as any).user?.userId;

    if (!userId) {
      res.status(401).json({
        success: false,
        message: "User tidak terautentikasi",
      });
      return;
    }
    // TANGGAL HARI INI
    const startOfToday = new Date();
    startOfToday.setHours(0, 0, 0, 0);

    const endOfToday = new Date();
    endOfToday.setHours(23, 59, 59, 999);
    // PENJUALAN HARI INI
    const todaySales = await prisma.order.aggregate({
      _sum: {
        totalPrice: true,
      },
      where: {
        paymentStatus: "PAID",
        createdAt: {
          gte: startOfToday,
          lte: endOfToday,
        },
      },
    });
    // PESANAN HARI INI
    const todayOrders = await prisma.order.count({
      where: {
        createdAt: {
          gte: startOfToday,
          lte: endOfToday,
        },
      },
    });
    // ORDER SEDANG DIPROSES
    const preparingOrders = await prisma.order.count({
      where: {
        status: "PREPARING",
      },
    });
    // DATA MENU
    const totalMenus = await prisma.menuItem.count();

    const availableMenus = await prisma.menuItem.count({
      where: {
        isAvailable: true,
      },
    });
    // STATUS ORDER
    const [pending, preparing, ready, served, completed] = await Promise.all([
      prisma.order.count({
        where: {
          status: "PENDING",
        },
      }),

      prisma.order.count({
        where: {
          status: "PREPARING",
        },
      }),

      prisma.order.count({
        where: {
          status: "READY",
        },
      }),

      prisma.order.count({
        where: {
          status: "SERVED",
        },
      }),

      prisma.order.count({
        where: {
          status: "COMPLETED",
        },
      }),
    ]);
    // DATA MEJA
    const totalTables = await prisma.restaurantTable.count();

    const activeTables = await prisma.restaurantTable.count({
      where: {
        status: "ACTIVE",
      },
    });

    const occupiedTables = await prisma.restaurantTable.count({
      where: {
        status: "ACTIVE",
        sessions: {
          some: {
            status: "ACTIVE",
          },
        },
      },
    });

    const emptyTables = Math.max(0, activeTables - occupiedTables);

    const inactiveTables = await prisma.restaurantTable.count({
      where: {
        status: "INACTIVE",
      },
    });
    // SALES CHART 7 HARI
    const salesChart: {
      date: string;
      day: string;
      sales: number;
    }[] = [];

    const dayNames = ["Min", "Sen", "Sel", "Rab", "Kam", "Jum", "Sab"];

    for (let i = 6; i >= 0; i--) {
      const date = new Date();

      date.setDate(date.getDate() - i);

      date.setHours(0, 0, 0, 0);

      const nextDate = new Date(date);

      nextDate.setDate(nextDate.getDate() + 1);

      const sales = await prisma.order.aggregate({
        _sum: {
          totalPrice: true,
        },

        where: {
          paymentStatus: "PAID",

          createdAt: {
            gte: date,
            lt: nextDate,
          },
        },
      });

      salesChart.push({
        date: date.toISOString().split("T")[0],

        day: dayNames[date.getDay()],

        sales: sales._sum.totalPrice ?? 0,
      });
    }
    // MENU POPULER
    const paidOrders = await prisma.order.findMany({
      where: {
        paymentStatus: "PAID",
      },

      select: {
        orderItems: {
          select: {
            quantity: true,

            menuItem: {
              select: {
                id: true,
                name: true,
                price: true,
                category: true,
              },
            },
          },
        },
      },
    });

    const menuSales = new Map<
      string,
      {
        menuId: string;
        name: string;
        category: string;
        price: number;
        totalSold: number;
      }
    >();

    for (const order of paidOrders) {
      for (const item of order.orderItems) {
        const menu = item.menuItem;

        const existing = menuSales.get(menu.id);

        if (existing) {
          existing.totalSold += item.quantity;
        } else {
          menuSales.set(menu.id, {
            menuId: menu.id,
            name: menu.name,
            category: menu.category,
            price: menu.price,
            totalSold: item.quantity,
          });
        }
      }
    }

    const popularMenus = Array.from(menuSales.values())
      .sort((a, b) => b.totalSold - a.totalSold)
      .slice(0, 5);
    // ORDER TERBARU
    const recentOrders = await prisma.order.findMany({
      take: 5,

      orderBy: {
        createdAt: "desc",
      },

      include: {
        customer: {
          select: {
            name: true,
          },
        },

        table: {
          select: {
            id: true,
            tableNumber: true,
            status: true,
          },
        },

        orderItems: {
          include: {
            menuItem: {
              select: {
                name: true,
              },
            },
          },
        },

        payment: true,
      },
    });
    // RESPONSE
    res.status(200).json({
      success: true,

      data: {
        // Penjualan
        todaySales: todaySales._sum.totalPrice ?? 0,

        // Jumlah order
        todayOrders,

        // Order preparing
        preparingOrders,

        // Menu
        menus: {
          total: totalMenus,

          available: availableMenus,

          unavailable: totalMenus - availableMenus,
        },

        // Meja
        tables: {
          total: totalTables,

          active: activeTables,

          occupied: occupiedTables,

          empty: emptyTables,

          inactive: inactiveTables,
        },

        // Grafik penjualan
        salesChart,

        // Status order
        orderStatus: {
          pending,
          preparing,
          ready,
          served,
          completed,
        },

        // Menu populer
        popularMenus,

        // Order terbaru
        recentOrders,
      },
    });
  } catch (error: any) {
    console.error("DASHBOARD ERROR:", error);

    res.status(500).json({
      success: false,

      message: "Gagal mengambil data dashboard",

      error: error.message,
    });
  }
};
