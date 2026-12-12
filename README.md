<p align="center">
  <img src="https://raw.githubusercontent.com/Achmad-ikwanul-mushthofa/customer-resto/main/public/logo-restoinnApp.png" alt="RestoinApp logo" width="96">
</p>

<h1 align="center">RestoinApp · REST API</h1>

<p align="center">
  Express + TypeScript backend for RestoinApp, a restaurant ordering and management system.<br>
  <a href="https://restaurant-client-jet.vercel.app"><b>Admin demo</b></a> ·
  <a href="https://customer-resto.vercel.app"><b>Customer demo</b></a> ·
  <a href="https://restaurant-api-ecru.vercel.app/api/test"><b>API status</b></a>
</p>

## Live demo

| App | URL |
| --- | --- |
| Admin dashboard | https://restaurant-client-jet.vercel.app |
| Customer app | https://customer-resto.vercel.app |
| REST API | https://restaurant-api-ecru.vercel.app/api |

Demo login: `admin@restaurant.com` / `password123`

Payments run on the Midtrans **sandbox**, so no real money is involved.

## RestoinApp repositories

I built RestoinApp on my own during the DumbWays Full-Stack Developer program. It is split into four repositories that share this API and one PostgreSQL database.

| Repository | Description |
| --- | --- |
| **restaurant-api** (this repo) | REST API, database schema, payments and real-time events |
| [restaurant-client](https://github.com/Achmad-ikwanul-mushthofa/restaurant-client) | Web admin dashboard for owners and staff |
| [customer-resto](https://github.com/Achmad-ikwanul-mushthofa/customer-resto) | Customer app: scan the table QR code, order and pay |
| [restaurant-mobile-admin](https://github.com/Achmad-ikwanul-mushthofa/restaurant-mobile-admin) | Mobile POS app for cashiers (React Native, Expo) |

## Features

- JWT login for admin and staff accounts. Only admins can create, edit or delete accounts, and the public demo admin account is locked so visitors cannot delete or change it.
- Menu management with categories, stock and availability. Photos are stored as Base64 in the database.
- Restaurant tables with a unique QR token. Scanning a table QR code starts a customer session for that table, and staff can end it when the guests leave.
- Orders from the admin dashboard, the mobile POS and the customer app, with a status history: pending, preparing, ready, served, completed or cancelled.
- Midtrans Snap payments. A webhook receives Midtrans notifications and marks the order as paid. The POS can also record cash and QRIS payments.
- Customers with memberships, a sales report and a top-selling menu report.
- Socket.IO events for new orders, table status, menu and payment changes when the API runs as a normal Node.js server.
- Request validation with Zod and CORS limited to the configured frontend origins.

## Tech stack

Node.js, Express 5, TypeScript, Prisma ORM 6, PostgreSQL (Neon), Socket.IO, Midtrans Snap, JSON Web Token, bcryptjs, Zod. Deployed on Vercel.

## API overview

All routes start with `/api`. Routes marked with 🔒 need a `Bearer` token from `/api/auth/login`.

| Area | Routes |
| --- | --- |
| Auth | `POST /auth/login`, 🔒 `POST /auth/register`, 🔒 `GET /auth/staff`, 🔒 `PUT /auth/staff/:id`, 🔒 `DELETE /auth/staff/:id` (admin role only) |
| Menu | `GET /menu`, `GET /menu/popular`, `GET /menu/pos`, 🔒 `POST /menu`, 🔒 `PUT /menu/:id`, 🔒 `DELETE /menu/:id` |
| Tables | `GET /tables/:tableToken` (validate a scanned QR), 🔒 `GET /tables`, 🔒 `POST /tables`, 🔒 `PATCH /tables/:id/status`, 🔒 `DELETE /tables/:id` |
| Customer sessions | `POST /customer-sessions/start`, `GET /customer-sessions/:sessionToken`, `POST /customer-sessions/:sessionToken/complete`, 🔒 `PATCH /customer-sessions/admin/:sessionId/complete` |
| Orders | `POST /orders/customer`, `GET /orders/customer-session/orders`, `GET /orders/customer/:orderId`, 🔒 `POST /orders`, 🔒 `GET /orders`, 🔒 `PATCH /orders/:id/status`, 🔒 `GET /orders/:id/history` |
| Payments | `POST /payments/snap`, `GET /payments/snap/status/:orderId`, `POST /payments/midtrans/notification`, 🔒 `POST /payments` |
| Customers | 🔒 `POST /customers`, 🔒 `GET /customers`, 🔒 `GET /customers/:id/orders` |
| Reports | `GET /reports`, 🔒 `GET /reports/sales`, 🔒 `GET /reports/top-menu` |

## Run it locally

You need Node.js 20 or newer and a PostgreSQL database (local, or a free [Neon](https://neon.com) project).

```bash
git clone https://github.com/Achmad-ikwanul-mushthofa/restaurant-api.git
cd restaurant-api
npm install
cp .env.example .env    # then fill in the values below
npm run db:deploy       # apply the Prisma migrations
npm run db:seed         # demo accounts, tables 1-4 and a sample menu
npm run dev             # http://localhost:3000
```

Check that it runs: open http://localhost:3000/api/test.

### Environment variables

| Variable | Description |
| --- | --- |
| `DATABASE_URL` | PostgreSQL connection string |
| `JWT_SECRET` | Long random string used to sign login tokens |
| `CORS_ORIGINS` | Comma-separated frontend URLs allowed to call the API, for example `http://localhost:5173,http://localhost:5174` |
| `MIDTRANS_SERVER_KEY` | Midtrans sandbox server key |
| `MIDTRANS_CLIENT_KEY` | Midtrans sandbox client key |
| `MIDTRANS_IS_PRODUCTION` | `false` for the sandbox |
| `CUSTOMER_APP_URL` | URL of the customer app, used for the Midtrans return page |
| `DEMO_LOCKED_EMAILS` | Optional. Comma-separated accounts that cannot be edited or deleted. Defaults to `admin@restaurant.com`; set it to an empty value to turn the lock off |

The seed creates `admin@restaurant.com` and `staff@restaurant.com`, both with the password `password123`.

## Deployment notes

- **Database:** Neon PostgreSQL in Singapore.
- **API:** Vercel with the Express preset, running in the Singapore region (`vercel.json`). On Vercel the Express app is exported as a function instead of calling `listen()`, so Socket.IO is turned off there. The web apps use `VITE_USE_SOCKET=false` and refresh their data every few seconds instead. Run `npm run build && npm start` on a normal Node.js server to get real-time Socket.IO updates.
- **Midtrans:** set the Payment Notification URL in the Midtrans dashboard to `https://<your-api-domain>/api/payments/midtrans/notification`.

## Author

**Achmad Ikwanul Mushthofa**: [Portfolio](https://www.achmadikwanul.my.id) · [LinkedIn](https://www.linkedin.com/in/achmadikwanulmushthofa) · [GitHub](https://github.com/Achmad-ikwanul-mushthofa)
