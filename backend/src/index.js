const path = require('path');
const express = require('express');
const { Pool } = require('pg');

const app = express();
const PORT = Number(process.env.PORT) || 3000;

function parseSslConfig(sslEnv) {
  const normalized = String(sslEnv || '').trim().toLowerCase();
  if (normalized === 'true' || normalized === '1' || normalized === 'require') {
    return { rejectUnauthorized: false };
  }
  return false;
}

const pool = new Pool({
  host: process.env.DB_HOST || 'localhost',
  port: Number(process.env.DB_PORT) || 5432,
  user: process.env.DB_USER || 'postgres',
  password: process.env.DB_PASSWORD || '',
  database: process.env.DB_NAME || 'hotel_db',
  ssl: parseSslConfig(process.env.DB_SSL),
  connectionTimeoutMillis: 5000,
});

const CREATE_RESERVATIONS_TABLE_SQL = `
  CREATE TABLE IF NOT EXISTS reservations (
    id SERIAL PRIMARY KEY,
    guest_name VARCHAR(120) NOT NULL,
    room_type VARCHAR(60) NOT NULL,
    check_in DATE NOT NULL,
    check_out DATE NOT NULL,
    guests INTEGER NOT NULL DEFAULT 1 CHECK (guests >= 1),
    notes TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  );
`;

let dbInitialized = false;

function formatDbError(err) {
  if (!err) return 'Kesalahan database tidak diketahui';
  if (err.message) return err.message;
  if (Array.isArray(err.errors) && err.errors.length > 0) {
    return err.errors.map((e) => e.message || e.code).filter(Boolean).join('; ');
  }
  return err.code || String(err);
}

async function ensureDatabaseReady() {
  if (dbInitialized) return;
  await pool.query(CREATE_RESERVATIONS_TABLE_SQL);
  dbInitialized = true;
}

app.use(express.json());

// Sajikan halaman frontend secara statis untuk pengujian lokal di http://localhost:3000
const frontendDir = path.resolve(__dirname, '..', '..', 'frontend');
app.use(express.static(frontendDir));

app.get('/health', async (_req, res) => {
  try {
    await pool.query('SELECT 1');
    if (!dbInitialized) {
      await ensureDatabaseReady();
    }
    res.status(200).json({
      status: 'ok',
      database: 'connected',
      service: 'hotel-reservation-api',
      timestamp: new Date().toISOString(),
    });
  } catch (err) {
    res.status(503).json({
      status: 'error',
      database: 'disconnected',
      service: 'hotel-reservation-api',
      error: formatDbError(err),
      timestamp: new Date().toISOString(),
    });
  }
});

app.get('/api/reservations', async (_req, res) => {
  try {
    await ensureDatabaseReady();
    const result = await pool.query(`
      SELECT
        id,
        guest_name,
        room_type,
        TO_CHAR(check_in, 'YYYY-MM-DD') AS check_in,
        TO_CHAR(check_out, 'YYYY-MM-DD') AS check_out,
        guests,
        notes,
        created_at
      FROM reservations
      ORDER BY created_at DESC, id DESC
    `);

    res.status(200).json({
      data: result.rows,
      count: result.rowCount,
    });
  } catch (err) {
    console.error('Gagal mengambil daftar reservasi:', formatDbError(err));
    res.status(500).json({
      error: 'Gagal mengambil data reservasi dari database.',
    });
  }
});

app.post('/api/reservations', async (req, res) => {
  const { guest_name, room_type, check_in, check_out, guests = 1, notes = '' } = req.body || {};

  const trimmedName = typeof guest_name === 'string' ? guest_name.trim() : '';
  const trimmedRoom = typeof room_type === 'string' ? room_type.trim() : '';
  const trimmedNotes = typeof notes === 'string' ? notes.trim() : '';
  const guestCount = Number(guests);

  if (!trimmedName) {
    return res.status(400).json({ error: 'Nama tamu (guest_name) wajib diisi.' });
  }
  if (!trimmedRoom) {
    return res.status(400).json({ error: 'Tipe kamar (room_type) wajib dipilih.' });
  }

  const datePattern = /^\d{4}-\d{2}-\d{2}$/;
  if (!datePattern.test(String(check_in || '')) || !datePattern.test(String(check_out || ''))) {
    return res.status(400).json({ error: 'Tanggal check_in dan check_out harus berformat YYYY-MM-DD.' });
  }

  const checkInDate = new Date(`${check_in}T00:00:00Z`);
  const checkOutDate = new Date(`${check_out}T00:00:00Z`);
  if (Number.isNaN(checkInDate.getTime()) || Number.isNaN(checkOutDate.getTime())) {
    return res.status(400).json({ error: 'Tanggal check_in atau check_out tidak valid.' });
  }
  if (checkOutDate <= checkInDate) {
    return res.status(400).json({ error: 'Tanggal check-out harus setelah tanggal check-in.' });
  }

  if (!Number.isInteger(guestCount) || guestCount < 1 || guestCount > 20) {
    return res.status(400).json({ error: 'Jumlah tamu (guests) harus berupa angka bulat antara 1 sampai 20.' });
  }

  try {
    await ensureDatabaseReady();
    const result = await pool.query(
      `
        INSERT INTO reservations (guest_name, room_type, check_in, check_out, guests, notes)
        VALUES ($1, $2, $3, $4, $5, $6)
        RETURNING
          id,
          guest_name,
          room_type,
          TO_CHAR(check_in, 'YYYY-MM-DD') AS check_in,
          TO_CHAR(check_out, 'YYYY-MM-DD') AS check_out,
          guests,
          notes,
          created_at
      `,
      [trimmedName, trimmedRoom, check_in, check_out, guestCount, trimmedNotes || null]
    );

    res.status(201).json({
      message: 'Reservasi berhasil dibuat.',
      data: result.rows[0],
    });
  } catch (err) {
    console.error('Gagal membuat reservasi:', formatDbError(err));
    res.status(500).json({
      error: 'Gagal menyimpan reservasi ke database.',
    });
  }
});

app.delete('/api/reservations/:id', async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    return res.status(400).json({ error: 'ID reservasi tidak valid.' });
  }

  try {
    await ensureDatabaseReady();
    const result = await pool.query(
      `
        DELETE FROM reservations
        WHERE id = $1
        RETURNING
          id,
          guest_name,
          room_type,
          TO_CHAR(check_in, 'YYYY-MM-DD') AS check_in,
          TO_CHAR(check_out, 'YYYY-MM-DD') AS check_out,
          guests,
          notes,
          created_at
      `,
      [id]
    );

    if (result.rowCount === 0) {
      return res.status(404).json({ error: 'Reservasi tidak ditemukan.' });
    }

    res.status(200).json({
      message: 'Reservasi berhasil dihapus.',
      data: result.rows[0],
    });
  } catch (err) {
    console.error('Gagal menghapus reservasi:', formatDbError(err));
    res.status(500).json({
      error: 'Gagal menghapus reservasi dari database.',
    });
  }
});

async function startServer() {
  try {
    await ensureDatabaseReady();
    console.log('Database terhubung dan tabel "reservations" siap digunakan.');
  } catch (err) {
    console.warn(
      `Peringatan: gagal menginisialisasi database saat start (${formatDbError(err)}). ` +
        'Pastikan PostgreSQL berjalan dan konfigurasi di .env sudah benar.'
    );
  }

  const server = app.listen(PORT, () => {
    console.log(`Server Sistem Reservasi Hotel Mini berjalan di http://localhost:${PORT}`);
  });

  const shutdown = async (signal) => {
    console.log(`\nMenerima sinyal ${signal}, menutup server...`);
    server.close(async () => {
      await pool.end();
      process.exit(0);
    });
  };

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

startServer();
