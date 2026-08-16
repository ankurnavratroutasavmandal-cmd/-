# सार्वजनिक अंकुर नवरात्रौत्सव मंडळ, बेळगुंदी 2026

Marathi मंडळ management website inspired by the supplied screenshot.

## Stack
- Node.js + Express
- EJS templates
- PostgreSQL
- express-session + connect-pg-simple
- bcryptjs password hashing
- Responsive CSS

## Local setup

1. Install Node.js 20+.
2. Create a PostgreSQL database.
3. Copy `.env.example` to `.env` and update values.
4. Run:

```bash
npm install
npm run db:init
npm start
```

Open `http://localhost:10000`.

Admin login:
- Mobile: value of `ADMIN_MOBILE`
- Password: value of `ADMIN_PASSWORD`

Never commit `.env`.

## Render setup

Recommended:
1. Push this project to GitHub.
2. Create a Render Postgres database.
3. Create a Render Web Service from the GitHub repo.
4. Set Build Command to `npm install`.
5. Set Start Command to `npm start`.
6. Add environment variables:
   - `NODE_ENV=production`
   - `SESSION_SECRET=<long random secret>`
   - `ADMIN_MOBILE=<your admin mobile>`
   - `ADMIN_PASSWORD=<strong admin password>`
   - `MANDAL_NAME=सार्वजनिक अंकुर नवरात्रौत्सव मंडळ, बेळगुंदी`
   - `MANDAL_YEAR=2026`
   - `MANDAL_LOCATION=उगवा, ता. कर्नाटक, जि. कोल्हापूर`
   - `DATABASE_URL` = Render Postgres internal connection string
7. Run the database initializer once from Render Shell:
   `npm run db:init`
8. Deploy.

The app also runs `ensureDatabase()` on startup, but the explicit init command is useful for a first deployment.

## Main routes

Public:
- `/`
- `/events`
- `/notices`
- `/gallery`

Admin:
- `/admin/login`
- `/admin`
- `/admin/members`
- `/admin/donations`
- `/admin/events`
- `/admin/notices`
- `/admin/gallery`
- `/admin/logout`

## Important
The login credentials shown in the supplied screenshot should not be reused. Use new credentials in environment variables.
