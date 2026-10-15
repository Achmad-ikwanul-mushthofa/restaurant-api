import type { Request, Response } from "express";
import { MenuCategory, Prisma } from "@prisma/client";

import { prisma } from "../utils/prisma";
import { getIO } from "../socket/socket";

// ==========================================
// SOCKET.IO
// ==========================================

type MenuChangeAction = "created" | "updated" | "deleted";

function emitMenuChanged(action: MenuChangeAction, menuId?: string): void {
  try {
    getIO().emit("menu:changed", {
      action,
      menuId,
      timestamp: new Date().toISOString(),
    });
  } catch (error: unknown) {
    // Error Socket.IO tidak membatalkan perubahan database.
    console.error("MENU SOCKET EVENT ERROR:", error);
  }
}

// ==========================================
// HELPER ERROR
// ==========================================

function sendServerError(
  res: Response,
  operation: string,
  error: unknown,
): void {
  console.error(operation, error);

  const messages: Record<string, string> = {
    "GET MENUS ERROR": "Gagal mengambil data menu",
    "GET POPULAR MENUS ERROR": "Gagal mengambil menu terlaris",
    "CREATE MENU ERROR": "Gagal menambahkan menu",
    "UPDATE MENU ERROR": "Gagal memperbarui menu",
    "DELETE MENU ERROR": "Gagal menghapus menu",
    "GET POS MENUS ERROR": "Gagal mengambil menu POS",
  };

  res.status(500).json({
    success: false,
    message: messages[operation] ?? "Terjadi kesalahan pada server",
    ...(process.env.NODE_ENV !== "production" && {
      detail: error instanceof Error ? error.message : String(error),
    }),
  });
}

// ==========================================
// HELPER ID
// ==========================================

function getMenuId(req: Request): string {
  return String(req.params.id ?? "").trim();
}

// ==========================================
// GET ALL MENU
// GET /api/menu
//
// Menampilkan menu yang belum diarsipkan.
// Mendukung pagination, pencarian, kategori, status.
// ==========================================

export const getMenus = async (req: Request, res: Response): Promise<void> => {
  try {
    const page = Math.max(parseInt(String(req.query.page ?? ""), 10) || 1, 1);

    const limit = Math.min(
      Math.max(parseInt(String(req.query.limit ?? ""), 10) || 50, 1),
      50,
    );

    const skip = (page - 1) * limit;
    const search = String(req.query.search ?? "").trim();
    const category = String(req.query.category ?? "").trim();
    const status = String(req.query.status ?? "").trim();

    const where: Prisma.MenuItemWhereInput = {
      isDeleted: false,
    };

    if (search) {
      where.name = {
        contains: search,
        mode: "insensitive",
      };
    }

    if (
      category &&
      category !== "SEMUA" &&
      Object.values(MenuCategory).includes(category as MenuCategory)
    ) {
      where.category = category as MenuCategory;
    }

    if (status === "AVAILABLE") {
      where.isAvailable = true;
    } else if (status === "SOLD_OUT") {
      where.isAvailable = false;
    }

    const [menus, total] = await Promise.all([
      prisma.menuItem.findMany({
        where,
        orderBy: {
          createdAt: "desc",
        },
        skip,
        take: limit,
      }),
      prisma.menuItem.count({
        where,
      }),
    ]);

    const totalPages = Math.ceil(total / limit);

    res.status(200).json({
      success: true,
      data: menus,
      pagination: {
        page,
        limit,
        total,
        totalPages,
        hasNextPage: page < totalPages,
        hasPreviousPage: page > 1,
      },
    });
  } catch (error: unknown) {
    sendServerError(res, "GET MENUS ERROR", error);
  }
};

// ==========================================
// GET POPULAR MENUS
// GET /api/menu/popular
//
// Query OrderItem dan MenuItem secara terpisah
// agar tidak bergantung pada item.menuItem.
// ==========================================

export const getPopularMenus = async (
  _req: Request,
  res: Response,
): Promise<void> => {
  try {
    const orderItems = await prisma.orderItem.findMany({
      where: {
        order: {
          status: {
            not: "CANCELLED",
          },
        },
      },
      select: {
        menuItemId: true,
        quantity: true,
        price: true,
      },
    });

    if (orderItems.length === 0) {
      res.status(200).json({
        success: true,
        data: [],
      });
      return;
    }

    const menuIds = [...new Set(orderItems.map((item) => item.menuItemId))];

    const menus = await prisma.menuItem.findMany({
      where: {
        id: {
          in: menuIds,
        },
        isDeleted: false,
      },
      select: {
        id: true,
        name: true,
        category: true,
        imageUrl: true,
      },
    });

    const activeMenuIds = new Set(menus.map((menu) => menu.id));

    const menuMap = new Map<
      string,
      {
        id: string;
        name: string;
        category: MenuCategory;
        sold: number;
        price: number;
        imageUrl: string | null;
      }
    >();

    const menuDetails = new Map(menus.map((menu) => [menu.id, menu]));

    for (const item of orderItems) {
      // Abaikan menu yang sudah diarsipkan.
      if (!activeMenuIds.has(item.menuItemId)) {
        continue;
      }

      const menu = menuDetails.get(item.menuItemId);

      if (!menu) {
        continue;
      }

      const existing = menuMap.get(item.menuItemId);

      if (existing) {
        existing.sold += item.quantity;
      } else {
        menuMap.set(item.menuItemId, {
          id: menu.id,
          name: menu.name,
          category: menu.category,
          sold: item.quantity,
          price: item.price,
          imageUrl: menu.imageUrl,
        });
      }
    }

    const popularMenus = Array.from(menuMap.values())
      .sort((a, b) => b.sold - a.sold)
      .slice(0, 5);

    res.status(200).json({
      success: true,
      data: popularMenus,
    });
  } catch (error: unknown) {
    sendServerError(res, "GET POPULAR MENUS ERROR", error);
  }
};

// ==========================================
// CREATE MENU
// POST /api/menu
//
// Admin hanya mengatur ketersediaan.
// stockQty menggunakan default dari schema.
// ==========================================

export const createMenu = async (
  req: Request,
  res: Response,
): Promise<void> => {
  try {
    const { name, description, price, category, imageUrl, isAvailable } =
      req.body;

    if (typeof name !== "string" || !name.trim()) {
      res.status(400).json({
        success: false,
        message: "Nama menu wajib diisi",
      });
      return;
    }

    const parsedPrice = typeof price === "number" ? price : Number(price);

    if (!Number.isFinite(parsedPrice) || parsedPrice < 0) {
      res.status(400).json({
        success: false,
        message: "Harga menu tidak valid",
      });
      return;
    }

    const menuCategory = category || MenuCategory.MAKANAN;

    if (!Object.values(MenuCategory).includes(menuCategory as MenuCategory)) {
      res.status(400).json({
        success: false,
        message: "Kategori menu tidak valid",
      });
      return;
    }

    if (isAvailable !== undefined && typeof isAvailable !== "boolean") {
      res.status(400).json({
        success: false,
        message: "Status ketersediaan menu tidak valid",
      });
      return;
    }

    if (
      imageUrl !== undefined &&
      imageUrl !== null &&
      typeof imageUrl !== "string"
    ) {
      res.status(400).json({
        success: false,
        message: "Format gambar menu tidak valid",
      });
      return;
    }

    const newMenu = await prisma.menuItem.create({
      data: {
        name: name.trim(),
        description:
          description === undefined ||
          description === null ||
          description === ""
            ? null
            : String(description),
        price: parsedPrice,
        category: menuCategory as MenuCategory,
        imageUrl: imageUrl ? imageUrl : null,
        isAvailable: typeof isAvailable === "boolean" ? isAvailable : true,
        isDeleted: false,
      },
    });

    emitMenuChanged("created", newMenu.id);

    res.status(201).json({
      success: true,
      message: "Menu berhasil ditambahkan",
      data: newMenu,
    });
  } catch (error: unknown) {
    sendServerError(res, "CREATE MENU ERROR", error);
  }
};

// ==========================================
// UPDATE MENU
// PUT /api/menu/:id
//
// Ketersediaan tidak bergantung pada stok.
// ==========================================

export const updateMenu = async (
  req: Request,
  res: Response,
): Promise<void> => {
  try {
    const id = getMenuId(req);

    if (!id) {
      res.status(400).json({
        success: false,
        message: "ID menu wajib diisi",
      });
      return;
    }

    const existingMenu = await prisma.menuItem.findUnique({
      where: {
        id,
      },
    });

    if (!existingMenu || existingMenu.isDeleted) {
      res.status(404).json({
        success: false,
        message: "Menu tidak ditemukan atau sudah diarsipkan",
      });
      return;
    }

    const { name, description, price, category, imageUrl, isAvailable } =
      req.body;

    const updateData: Prisma.MenuItemUpdateInput = {};

    // NAMA
    if (name !== undefined) {
      if (typeof name !== "string" || !name.trim()) {
        res.status(400).json({
          success: false,
          message: "Nama menu tidak boleh kosong",
        });
        return;
      }

      updateData.name = name.trim();
    }

    // DESKRIPSI
    if (description !== undefined) {
      if (description !== null && typeof description !== "string") {
        res.status(400).json({
          success: false,
          message: "Format deskripsi tidak valid",
        });
        return;
      }

      updateData.description =
        description === null || description === "" ? null : description;
    }

    // HARGA
    if (price !== undefined && price !== "") {
      const parsedPrice = typeof price === "number" ? price : Number(price);

      if (!Number.isFinite(parsedPrice) || parsedPrice < 0) {
        res.status(400).json({
          success: false,
          message: "Harga menu tidak valid",
        });
        return;
      }

      updateData.price = parsedPrice;
    }

    // KATEGORI
    if (category !== undefined) {
      if (!Object.values(MenuCategory).includes(category as MenuCategory)) {
        res.status(400).json({
          success: false,
          message: "Kategori menu tidak valid",
        });
        return;
      }

      updateData.category = category as MenuCategory;
    }

    // GAMBAR
    if (imageUrl !== undefined) {
      if (imageUrl !== null && typeof imageUrl !== "string") {
        res.status(400).json({
          success: false,
          message: "Format gambar menu tidak valid",
        });
        return;
      }

      updateData.imageUrl =
        imageUrl === null || imageUrl === "" ? null : imageUrl;
    }

    // KETERSEDIAAN
    if (isAvailable !== undefined) {
      if (typeof isAvailable !== "boolean") {
        res.status(400).json({
          success: false,
          message: "Status ketersediaan menu tidak valid",
        });
        return;
      }

      updateData.isAvailable = isAvailable;
    }

    const updatedMenu = await prisma.menuItem.update({
      where: {
        id,
      },
      data: updateData,
    });

    emitMenuChanged("updated", updatedMenu.id);

    res.status(200).json({
      success: true,
      message: "Menu berhasil diperbarui",
      data: updatedMenu,
    });
  } catch (error: unknown) {
    sendServerError(res, "UPDATE MENU ERROR", error);
  }
};

// ==========================================
// DELETE MENU
// DELETE /api/menu/:id
//
// Menu dengan riwayat transaksi diarsipkan.
// Menu tanpa transaksi dihapus permanen.
// ==========================================

export const deleteMenu = async (
  req: Request,
  res: Response,
): Promise<void> => {
  try {
    const id = getMenuId(req);

    if (!id) {
      res.status(400).json({
        success: false,
        message: "ID menu wajib diisi",
      });
      return;
    }

    const existingMenu = await prisma.menuItem.findUnique({
      where: {
        id,
      },
      include: {
        _count: {
          select: {
            orderItems: true,
          },
        },
      },
    });

    if (!existingMenu || existingMenu.isDeleted) {
      res.status(404).json({
        success: false,
        message: "Menu tidak ditemukan atau sudah diarsipkan",
      });
      return;
    }

    // Menu dengan riwayat transaksi diarsipkan.
    // Stok tidak diubah karena bukan fitur yang dikelola admin.
    if (existingMenu._count.orderItems > 0) {
      const archivedMenu = await prisma.menuItem.update({
        where: {
          id,
        },
        data: {
          isDeleted: true,
          isAvailable: false,
        },
      });

      emitMenuChanged("deleted", archivedMenu.id);

      res.status(200).json({
        success: true,
        action: "archived",
        message:
          "Menu berhasil diarsipkan. Riwayat transaksi tetap dipertahankan.",
        data: archivedMenu,
      });
      return;
    }

    // Menu tanpa riwayat transaksi dapat dihapus permanen.
    await prisma.menuItem.delete({
      where: {
        id,
      },
    });

    emitMenuChanged("deleted", id);

    res.status(200).json({
      success: true,
      action: "deleted",
      message: "Menu berhasil dihapus permanen",
      data: {
        id,
      },
    });
  } catch (error: unknown) {
    sendServerError(res, "DELETE MENU ERROR", error);
  }
};

// ==========================================
// GET POS MENUS
//
// Hanya menu tersedia yang belum diarsipkan.
// Tidak menggunakan stockQty sebagai filter.
// ==========================================

export const getPOSMenus = async (
  _req: Request,
  res: Response,
): Promise<void> => {
  try {
    const menus = await prisma.menuItem.findMany({
      where: {
        isDeleted: false,
        isAvailable: true,
      },
      orderBy: [
        {
          category: "asc",
        },
        {
          createdAt: "desc",
        },
      ],
    });

    res.status(200).json({
      success: true,
      data: menus,
    });
  } catch (error: unknown) {
    sendServerError(res, "GET POS MENUS ERROR", error);
  }
};
