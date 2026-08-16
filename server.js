require("dotenv").config();

const express = require("express");
const session = require("express-session");
const pgSession = require("connect-pg-simple")(session);
const path = require("path");
const { Pool } = require("pg");
const bcrypt = require("bcryptjs");

const app = express();
const PORT = Number(process.env.PORT || 10000);

if (!process.env.DATABASE_URL) {
  console.error("DATABASE_URL is missing.");
  process.exit(1);
}
if (!process.env.SESSION_SECRET) {
  console.error("SESSION_SECRET is missing.");
  process.exit(1);
}

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: process.env.NODE_ENV === "production" ? { rejectUnauthorized: false } : false
});

app.set("view engine", "ejs");
app.set("views", path.join(__dirname, "views"));
app.use(express.urlencoded({ extended: true }));
app.use(express.json());
app.use(express.static(path.join(__dirname, "public")));

app.use(session({
  store: new pgSession({
    pool,
    tableName: "user_sessions",
    createTableIfMissing: true
  }),
  secret: process.env.SESSION_SECRET,
  resave: false,
  saveUninitialized: false,
  cookie: {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    maxAge: 1000 * 60 * 60 * 8
  }
}));

app.locals.mandal = {
  name: process.env.MANDAL_NAME || "सार्वजनिक अंकुर नवरात्रौत्सव मंडळ, बेळगुंदी",
  year: process.env.MANDAL_YEAR || "2026",
  location: process.env.MANDAL_LOCATION || "उगवा, ता. कर्नाटक, जि. कोल्हापूर"
};

function requireAdmin(req, res, next) {
  if (!req.session.admin) return res.redirect("/admin/login");
  next();
}

function clean(value) {
  return String(value ?? "").trim();
}

async function ensureDatabase() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS admins (
      id SERIAL PRIMARY KEY,
      mobile VARCHAR(20) UNIQUE NOT NULL,
      password_hash TEXT NOT NULL,
      created_at TIMESTAMPTZ DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS members (
      id SERIAL PRIMARY KEY,
      name VARCHAR(120) NOT NULL,
      mobile VARCHAR(20),
      role VARCHAR(100),
      address TEXT,
      created_at TIMESTAMPTZ DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS donations (
      id SERIAL PRIMARY KEY,
      donor_name VARCHAR(120) NOT NULL,
      amount NUMERIC(12,2) NOT NULL CHECK (amount >= 0),
      payment_mode VARCHAR(50) DEFAULT 'Cash',
      note TEXT,
      donated_at DATE DEFAULT CURRENT_DATE,
      created_at TIMESTAMPTZ DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS events (
      id SERIAL PRIMARY KEY,
      title VARCHAR(180) NOT NULL,
      description TEXT,
      event_date DATE NOT NULL,
      event_time VARCHAR(20),
      location VARCHAR(180),
      created_at TIMESTAMPTZ DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS notices (
      id SERIAL PRIMARY KEY,
      title VARCHAR(180) NOT NULL,
      content TEXT NOT NULL,
      published_at TIMESTAMPTZ DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS gallery (
      id SERIAL PRIMARY KEY,
      title VARCHAR(180) NOT NULL,
      image_url TEXT NOT NULL,
      created_at TIMESTAMPTZ DEFAULT NOW()
    );
  `);

  const adminMobile = clean(process.env.ADMIN_MOBILE);
  const adminPassword = process.env.ADMIN_PASSWORD || "";

  if (adminMobile && adminPassword) {
    const existing = await pool.query("SELECT id FROM admins WHERE mobile=$1", [adminMobile]);
    if (existing.rowCount === 0) {
      const hash = await bcrypt.hash(adminPassword, 12);
      await pool.query(
        "INSERT INTO admins (mobile, password_hash) VALUES ($1,$2)",
        [adminMobile, hash]
      );
      console.log(`Initial admin created for ${adminMobile}`);
    }
  }
}

app.get("/", async (req, res) => {
  const [events, notices, members] = await Promise.all([
    pool.query("SELECT * FROM events ORDER BY event_date ASC LIMIT 4"),
    pool.query("SELECT * FROM notices ORDER BY published_at DESC LIMIT 4"),
    pool.query("SELECT COUNT(*)::int AS count FROM members")
  ]);
  res.render("index", {
    events: events.rows,
    notices: notices.rows,
    memberCount: members.rows[0].count
  });
});

app.get("/events", async (req, res) => {
  const result = await pool.query("SELECT * FROM events ORDER BY event_date ASC");
  res.render("events", { events: result.rows });
});

app.get("/notices", async (req, res) => {
  const result = await pool.query("SELECT * FROM notices ORDER BY published_at DESC");
  res.render("notices", { notices: result.rows });
});

app.get("/gallery", async (req, res) => {
  const result = await pool.query("SELECT * FROM gallery ORDER BY created_at DESC");
  res.render("gallery", { gallery: result.rows });
});

app.get("/admin/login", (req, res) => {
  if (req.session.admin) return res.redirect("/admin");
  res.render("admin/login", { error: null });
});

app.post("/admin/login", async (req, res) => {
  const mobile = clean(req.body.mobile);
  const password = String(req.body.password || "");

  try {
    const result = await pool.query("SELECT * FROM admins WHERE mobile=$1", [mobile]);
    const admin = result.rows[0];
    if (!admin || !(await bcrypt.compare(password, admin.password_hash))) {
      return res.status(401).render("admin/login", { error: "मोबाईल नंबर किंवा पासवर्ड चुकीचा आहे." });
    }

    req.session.admin = { id: admin.id, mobile: admin.mobile };
    res.redirect("/admin");
  } catch (err) {
    console.error(err);
    res.status(500).render("admin/login", { error: "सर्व्हरमध्ये समस्या आली." });
  }
});

app.post("/admin/logout", (req, res) => {
  req.session.destroy(() => res.redirect("/admin/login"));
});

app.get("/admin", requireAdmin, async (req, res) => {
  const [members, donations, events, notices] = await Promise.all([
    pool.query("SELECT COUNT(*)::int AS count FROM members"),
    pool.query("SELECT COALESCE(SUM(amount),0)::numeric AS total FROM donations"),
    pool.query("SELECT COUNT(*)::int AS count FROM events"),
    pool.query("SELECT COUNT(*)::int AS count FROM notices")
  ]);
  res.render("admin/dashboard", {
    stats: {
      members: members.rows[0].count,
      donations: donations.rows[0].total,
      events: events.rows[0].count,
      notices: notices.rows[0].count
    }
  });
});

app.get("/admin/members", requireAdmin, async (req, res) => {
  const result = await pool.query("SELECT * FROM members ORDER BY id DESC");
  res.render("admin/members", { members: result.rows });
});

app.post("/admin/members", requireAdmin, async (req, res) => {
  await pool.query(
    "INSERT INTO members (name,mobile,role,address) VALUES ($1,$2,$3,$4)",
    [clean(req.body.name), clean(req.body.mobile), clean(req.body.role), clean(req.body.address)]
  );
  res.redirect("/admin/members");
});

app.post("/admin/members/:id/delete", requireAdmin, async (req, res) => {
  await pool.query("DELETE FROM members WHERE id=$1", [req.params.id]);
  res.redirect("/admin/members");
});

app.get("/admin/donations", requireAdmin, async (req, res) => {
  const result = await pool.query("SELECT * FROM donations ORDER BY donated_at DESC, id DESC");
  const total = await pool.query("SELECT COALESCE(SUM(amount),0)::numeric AS total FROM donations");
  res.render("admin/donations", { donations: result.rows, total: total.rows[0].total });
});

app.post("/admin/donations", requireAdmin, async (req, res) => {
  await pool.query(
    "INSERT INTO donations (donor_name,amount,payment_mode,note,donated_at) VALUES ($1,$2,$3,$4,$5)",
    [
      clean(req.body.donor_name),
      Number(req.body.amount),
      clean(req.body.payment_mode) || "Cash",
      clean(req.body.note),
      req.body.donated_at || new Date().toISOString().slice(0, 10)
    ]
  );
  res.redirect("/admin/donations");
});

app.post("/admin/donations/:id/delete", requireAdmin, async (req, res) => {
  await pool.query("DELETE FROM donations WHERE id=$1", [req.params.id]);
  res.redirect("/admin/donations");
});

app.get("/admin/events", requireAdmin, async (req, res) => {
  const result = await pool.query("SELECT * FROM events ORDER BY event_date ASC");
  res.render("admin/events", { events: result.rows });
});

app.post("/admin/events", requireAdmin, async (req, res) => {
  await pool.query(
    "INSERT INTO events (title,description,event_date,event_time,location) VALUES ($1,$2,$3,$4,$5)",
    [
      clean(req.body.title), clean(req.body.description), req.body.event_date,
      clean(req.body.event_time), clean(req.body.location)
    ]
  );
  res.redirect("/admin/events");
});

app.post("/admin/events/:id/delete", requireAdmin, async (req, res) => {
  await pool.query("DELETE FROM events WHERE id=$1", [req.params.id]);
  res.redirect("/admin/events");
});

app.get("/admin/notices", requireAdmin, async (req, res) => {
  const result = await pool.query("SELECT * FROM notices ORDER BY published_at DESC");
  res.render("admin/notices", { notices: result.rows });
});

app.post("/admin/notices", requireAdmin, async (req, res) => {
  await pool.query(
    "INSERT INTO notices (title,content) VALUES ($1,$2)",
    [clean(req.body.title), clean(req.body.content)]
  );
  res.redirect("/admin/notices");
});

app.post("/admin/notices/:id/delete", requireAdmin, async (req, res) => {
  await pool.query("DELETE FROM notices WHERE id=$1", [req.params.id]);
  res.redirect("/admin/notices");
});

app.get("/admin/gallery", requireAdmin, async (req, res) => {
  const result = await pool.query("SELECT * FROM gallery ORDER BY created_at DESC");
  res.render("admin/gallery", { gallery: result.rows });
});

app.post("/admin/gallery", requireAdmin, async (req, res) => {
  await pool.query(
    "INSERT INTO gallery (title,image_url) VALUES ($1,$2)",
    [clean(req.body.title), clean(req.body.image_url)]
  );
  res.redirect("/admin/gallery");
});

app.post("/admin/gallery/:id/delete", requireAdmin, async (req, res) => {
  await pool.query("DELETE FROM gallery WHERE id=$1", [req.params.id]);
  res.redirect("/admin/gallery");
});

app.use((req, res) => res.status(404).render("404"));

ensureDatabase()
  .then(() => {
    app.listen(PORT, "0.0.0.0", () => {
      console.log(`Ekdant Mandal running on port ${PORT}`);
    });
  })
  .catch((err) => {
    console.error("Database initialization failed:", err);
    process.exit(1);
  });
