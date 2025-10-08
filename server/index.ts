// index.ts
import express from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import { neon } from '@neondatabase/serverless';
import fetch from 'node-fetch';
import bcrypt from 'bcrypt';

dotenv.config();

const app = express();
const PORT = parseInt(process.env.PORT || '8000', 10);

// Middleware
app.use(cors({
  origin: process.env.FRONTEND_ORIGIN ?? true, // set FRONTEND_ORIGIN in production
}));
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Database configuration using Neon serverless
const DATABASE_URL = process.env.DATABASE_URL || process.env.NEON_DATABASE_URL || null;

let sql: any = null;
let dbAvailable = false;

async function initDatabase() {
  if (!DATABASE_URL) {
    console.warn('⚠️  DATABASE_URL not set — DB routes will return 503 (service unavailable).');
    dbAvailable = false;
    return;
  }

  try {
    sql = neon(DATABASE_URL);
    // test simple query (Neon tag template)
    await sql`SELECT 1`;
    dbAvailable = true;
    console.log('✅ Connected to PostgreSQL (Neon) database');
  } catch (error) {
    dbAvailable = false;
    console.error('❌ Database connection failed:', error);
    // Do not exit — allow server to start but respond gracefully on DB endpoints.
  }
}

function ensureDb(res: express.Response) {
  if (!dbAvailable || !sql) {
    res.status(503).json({
      success: false,
      message: 'Database not available. Please configure DATABASE_URL and restart.',
    });
    return false;
  }
  return true;
}

// Health check endpoint
app.get('/api', (req, res) => {
  res.json({
    status: 'OK',
    message: 'API is running',
    timestamp: new Date().toISOString()
  });
});

// Auth endpoints
app.post('/api/auth/login', async (req, res) => {
  try {
    if (!ensureDb(res)) return;
    const { username, password } = req.body;

    if (!username || !password) {
      return res.status(400).json({
        success: false,
        message: 'Username and password are required'
      });
    }

    // Query user from database - using email as username
    const users = await sql`
      SELECT * FROM users 
      WHERE email = ${username}
      LIMIT 1
    `;

    if (!users || users.length === 0) {
      return res.status(401).json({
        success: false,
        message: 'Invalid credentials'
      });
    }

    const user = users[0];

    // If stored password looks like a bcrypt hash (starts with $2), compare with bcrypt
    const stored = user.password || '';
    let passwordMatch = false;
    try {
      if (typeof stored === 'string' && stored.startsWith('$2')) {
        passwordMatch = await bcrypt.compare(password, stored);
      } else {
        // Fallback: plain text comparison (not recommended). Log a warning.
        console.warn('⚠️  User has non-hashed password in DB (insecure). Consider hashing passwords with bcrypt.');
        passwordMatch = password === stored;
      }
    } catch (err) {
      console.error('Password compare error:', err);
      passwordMatch = false;
    }

    if (!passwordMatch) {
      return res.status(401).json({
        success: false,
        message: 'Invalid credentials'
      });
    }

    // TODO: issue JWT here in production
    res.json({
      success: true,
      message: 'Login successful',
      data: {
        id: user.id,
        username: user.email,
        email: user.email,
        role: user.role
      }
    });
  } catch (error) {
    console.error('Login error:', error);
    res.status(500).json({
      success: false,
      message: 'Internal server error'
    });
  }
});

// Get user profile (stubbed — replace with JWT validation in production)
app.get('/api/auth/me', async (req, res) => {
  try {
    res.json({
      success: true,
      data: {
        id: 1,
        username: 'admin',
        email: 'admin@example.com',
        role: 'admin'
      }
    });
  } catch (error) {
    console.error('Get user error:', error);
    res.status(500).json({
      success: false,
      message: 'Internal server error'
    });
  }
});

app.get('/api/auth/user', async (req, res) => {
  try {
    res.json({
      success: true,
      data: {
        id: 1,
        username: 'admin',
        email: 'admin@example.com',
        role: 'admin'
      }
    });
  } catch (error) {
    console.error('Get user error:', error);
    res.status(500).json({
      success: false,
      message: 'Internal server error'
    });
  }
});

// --- LICENSES ---
app.get('/api/licenses', async (req, res) => {
  try {
    if (!ensureDb(res)) return;

    const licenses = await sql`
      SELECT 
        lp.id,
        lp.serial_no,
        lp.invoice_no,
        lp.client_id,
        lp.tool_id,
        lp.user_id,
        lp.purchase_date,
        lp.expiry_date as expiration_date,
        lp.number_of_users as quantity,
        lp.cost_per_user,
        lp.total_cost,
        lp.total_cost_inr,
        lp.status,
        lp.notes,
        lp.make,
        lp.model,
        lp.version,
        lp.vendor,
        lp.created_at,
        lp.updated_at,
        t.name as tool_name,
        c.name as client_name,
        cur.code as currency_code,
        cur.symbol as currency_symbol
      FROM license_purchases lp
      LEFT JOIN tools t ON lp.tool_id = t.id
      LEFT JOIN clients c ON lp.client_id = c.id
      LEFT JOIN currencies cur ON lp.currency_id = cur.id
      ORDER BY lp.created_at DESC
    `;

    res.json({
      success: true,
      data: licenses
    });
  } catch (error) {
    console.error('Get licenses error:', error);
    res.status(500).json({
      success: false,
      message: 'Internal server error'
    });
  }
});

app.post('/api/licenses', async (req, res) => {
  try {
    if (!ensureDb(res)) return;

    const {
      client_id,
      vendor_id,
      invoice_number,
      tool_name,
      make,
      model,
      version,
      cost_per_user,
      quantity,
      total_cost,
      total_cost_inr,
      purchase_date,
      expiration_date,
      currency_code,
      original_amount
    } = req.body;

    // Find a user to attach as created_by (temporary)
    const users = await sql`SELECT id FROM users LIMIT 1`;
    const user_id = users[0]?.id ?? null;

    // Get or create tool
    let tool_id: any = null;
    if (tool_name) {
      const existingTools = await sql`SELECT id FROM tools WHERE name = ${tool_name} LIMIT 1`;
      if (existingTools.length > 0) {
        tool_id = existingTools[0].id;
        if (vendor_id) {
          await sql`
            UPDATE tools 
            SET vendor_id = ${vendor_id}, updated_at = CURRENT_TIMESTAMP
            WHERE id = ${tool_id}
          `;
        }
      } else {
        const newTool = await sql`
          INSERT INTO tools (name, description, vendor_id, cost_per_user) 
          VALUES (${tool_name}, ${`${make || ''} ${model || ''} ${version || ''}`.trim()}, ${vendor_id || null}, ${cost_per_user || null})
          RETURNING id
        `;
        tool_id = newTool[0]?.id ?? null;
      }
    }

    // currency
    let currency_id = null;
    if (currency_code) {
      const currencies = await sql`SELECT id FROM currencies WHERE code = ${currency_code} LIMIT 1`;
      if (currencies.length === 0) {
        return res.status(400).json({
          success: false,
          message: `Invalid currency code: ${currency_code}`
        });
      }
      currency_id = currencies[0].id;
    } else {
      const currencies = await sql`SELECT id FROM currencies WHERE is_default = true LIMIT 1`;
      currency_id = currencies[0]?.id ?? null;
    }

    // vendor name if vendor_id passed
    let vendor_name = 'Unknown';
    if (vendor_id) {
      const vendors = await sql`SELECT name FROM vendors WHERE id = ${vendor_id} LIMIT 1`;
      if (vendors.length > 0) vendor_name = vendors[0].name;
    }

    // serial generation
    const countResult = await sql`SELECT COUNT(*) as count FROM license_purchases`;
    const nextNumber = parseInt(countResult[0].count) + 1;
    const serial_no = `LIC-${String(nextNumber).padStart(6, '0')}`;

    const result = await sql`
      INSERT INTO license_purchases (
        serial_no,
        client_id, 
        tool_id, 
        user_id, 
        purchase_date, 
        expiry_date, 
        number_of_users, 
        cost_per_user, 
        total_cost, 
        currency_id,
        status,
        invoice_no,
        make,
        model,
        version,
        vendor,
        total_cost_inr
      ) VALUES (
        ${serial_no},
        ${client_id || null},
        ${tool_id},
        ${user_id},
        ${purchase_date || null},
        ${expiration_date || null},
        ${quantity || null},
        ${cost_per_user || null},
        ${total_cost || null},
        ${currency_id},
        'active',
        ${invoice_number || null},
        ${make || null},
        ${model || null},
        ${version || null},
        ${vendor_name},
        ${total_cost_inr || total_cost || null}
      )
      RETURNING *
    `;

    res.json({
      success: true,
      data: result[0]
    });
  } catch (error) {
    console.error('Create license error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to create license purchase',
      error: error instanceof Error ? error.message : 'Unknown error'
    });
  }
});

app.put('/api/licenses/:id', async (req, res) => {
  try {
    if (!ensureDb(res)) return;

    const { id } = req.params;
    const {
      client_id,
      invoice_no,
      make,
      model,
      version,
      vendor,
      expiration_date
    } = req.body;

    const result = await sql`
      UPDATE license_purchases 
      SET 
        client_id = ${client_id || null},
        invoice_no = ${invoice_no || null},
        make = ${make || null},
        model = ${model || null},
        version = ${version || null},
        vendor = ${vendor || null},
        expiry_date = ${expiration_date || null},
        updated_at = CURRENT_TIMESTAMP
      WHERE id = ${id}
      RETURNING *
    `;

    if (!result || result.length === 0) {
      return res.status(404).json({
        success: false,
        message: 'License not found'
      });
    }

    res.json({
      success: true,
      data: result[0]
    });
  } catch (error) {
    console.error('Update license error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to update license',
      error: error instanceof Error ? error.message : 'Unknown error'
    });
  }
});

// --- Currencies ---
app.get('/api/currencies', async (req, res) => {
  try {
    if (!ensureDb(res)) return;

    const currencies = await sql`
      SELECT * FROM currencies 
      ORDER BY is_default DESC, code ASC
    `;

    res.json({
      success: true,
      data: currencies
    });
  } catch (error) {
    console.error('Get currencies error:', error);
    res.status(500).json({
      success: false,
      message: 'Internal server error'
    });
  }
});

// --- Clients ---
app.get('/api/clients', async (req, res) => {
  try {
    if (!ensureDb(res)) return;

    const clients = await sql`
      SELECT * FROM clients 
      ORDER BY created_at DESC
    `;

    res.json({
      success: true,
      data: clients
    });
  } catch (error) {
    console.error('Get clients error:', error);
    res.status(500).json({
      success: false,
      message: 'Internal server error'
    });
  }
});

app.post('/api/clients', async (req, res) => {
  try {
    if (!ensureDb(res)) return;

    const { name, phone, email } = req.body;
    const users = await sql`SELECT id FROM users LIMIT 1`;
    const user_id = users[0]?.id ?? null;

    const result = await sql`
      INSERT INTO clients (user_id, name, phone, email) 
      VALUES (${user_id}, ${name}, ${phone || null}, ${email || null})
      RETURNING *
    `;

    res.json({
      success: true,
      data: result[0]
    });
  } catch (error) {
    console.error('Create client error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to create client',
      error: error instanceof Error ? error.message : 'Unknown error'
    });
  }
});

app.put('/api/clients/:id', async (req, res) => {
  try {
    if (!ensureDb(res)) return;

    const { id } = req.params;
    const { name, phone, email } = req.body;

    const result = await sql`
      UPDATE clients 
      SET name = ${name}, 
          phone = ${phone || null}, 
          email = ${email || null},
          updated_at = CURRENT_TIMESTAMP
      WHERE id = ${id}
      RETURNING *
    `;

    res.json({
      success: true,
      data: result[0]
    });
  } catch (error) {
    console.error('Update client error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to update client',
      error: error instanceof Error ? error.message : 'Unknown error'
    });
  }
});

app.get('/api/clients/:id', async (req, res) => {
  try {
    if (!ensureDb(res)) return;

    const { id } = req.params;

    const clients = await sql`
      SELECT * FROM clients 
      WHERE id = ${id}
      LIMIT 1
    `;

    if (!clients || clients.length === 0) {
      return res.status(404).json({
        success: false,
        message: 'Client not found'
      });
    }

    const licenses = await sql`
      SELECT 
        lp.*,
        t.name as tool_name,
        t.description as tool_description,
        t.vendor as tool_vendor,
        c.code as currency_code,
        c.symbol as currency_symbol
      FROM license_purchases lp
      LEFT JOIN tools t ON lp.tool_id = t.id
      LEFT JOIN currencies c ON lp.currency_id = c.id
      WHERE lp.client_id = ${id}
      ORDER BY lp.created_at DESC
    `;

    const client = clients[0];

    res.json({
      success: true,
      data: {
        client,
        licenses,
        stats: {
          total_licenses: licenses.length,
          active_licenses: licenses.filter((l: any) => l.status === 'active').length,
          expired_licenses: licenses.filter((l: any) => l.status === 'expired').length,
          total_cost: licenses.reduce((sum: number, l: any) => sum + parseFloat(l.total_cost || 0), 0)
        }
      }
    });
  } catch (error) {
    console.error('Get client details error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch client details',
      error: error instanceof Error ? error.message : 'Unknown error'
    });
  }
});

app.delete('/api/clients', async (req, res) => {
  try {
    if (!ensureDb(res)) return;

    const { id } = req.body;

    await sql`
      DELETE FROM clients 
      WHERE id = ${id}
    `;

    res.json({
      success: true,
      message: 'Client deleted successfully'
    });
  } catch (error) {
    console.error('Delete client error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to delete client',
      error: error instanceof Error ? error.message : 'Unknown error'
    });
  }
});

// --- Vendors ---
app.get('/api/vendors', async (req, res) => {
  try {
    if (!ensureDb(res)) return;

    const vendors = await sql`
      SELECT 
        v.*,
        c.code as currency_code,
        c.name as currency_name,
        c.symbol as currency_symbol,
        c.exchange_rate_to_inr
      FROM vendors v
      LEFT JOIN currencies c ON v.currency_id = c.id
      ORDER BY v.created_at DESC
    `;

    const vendorsWithConversion = vendors.map((vendor: any) => {
      const exchangeRate = parseFloat(vendor.exchange_rate_to_inr || '1');
      const amount = parseFloat(vendor.amount || '0');
      const amountInINR = amount * exchangeRate;

      return {
        ...vendor,
        amount_inr: amountInINR,
        amount_formatted: vendor.currency_symbol ? `${vendor.currency_symbol}${amount.toFixed(2)}` : `₹${amount.toFixed(2)}`,
        amount_inr_formatted: `₹${amountInINR.toFixed(2)}`
      };
    });

    res.json({
      success: true,
      data: vendorsWithConversion
    });
  } catch (error) {
    console.error('Get vendors error:', error);
    res.status(500).json({
      success: false,
      message: 'Internal server error'
    });
  }
});

app.post('/api/vendors', async (req, res) => {
  try {
    if (!ensureDb(res)) return;

    const { 
      name, 
      contact_person, 
      email, 
      phone, 
      address, 
      company_name,
      gst_treatment,
      source_of_supply,
      pan,
      currency_id,
      mode_of_payment,
      amount,
      quantity
    } = req.body;

    if (pan && (pan.length !== 10 || pan !== pan.toUpperCase())) {
      return res.status(400).json({
        success: false,
        message: 'PAN must be exactly 10 uppercase characters',
        error: 'Invalid PAN format'
      });
    }

    const result = await sql`
      INSERT INTO vendors (
        name, 
        contact_person, 
        email, 
        phone, 
        address, 
        company_name,
        gst_treatment,
        source_of_supply,
        pan,
        currency_id,
        mode_of_payment,
        amount,
        quantity
      ) 
      VALUES (
        ${name}, 
        ${contact_person || null}, 
        ${email || null}, 
        ${phone || null}, 
        ${address || null}, 
        ${company_name || null},
        ${gst_treatment || null},
        ${source_of_supply || null},
        ${pan || null},
        ${currency_id || null},
        ${mode_of_payment || null},
        ${amount || null},
        ${quantity || null}
      )
      RETURNING *
    `;

    res.json({
      success: true,
      data: result[0]
    });
  } catch (error) {
    console.error('Create vendor error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to create vendor',
      error: error instanceof Error ? error.message : 'Unknown error'
    });
  }
});

app.put('/api/vendors/:id', async (req, res) => {
  try {
    if (!ensureDb(res)) return;

    const { id } = req.params;
    const { 
      name, 
      contact_person, 
      email, 
      phone, 
      address, 
      company_name,
      gst_treatment,
      source_of_supply,
      pan,
      currency_id,
      mode_of_payment,
      amount,
      quantity
    } = req.body;

    if (pan && (pan.length !== 10 || pan !== pan.toUpperCase())) {
      return res.status(400).json({
        success: false,
        message: 'PAN must be exactly 10 uppercase characters',
        error: 'Invalid PAN format'
      });
    }

    const result = await sql`
      UPDATE vendors 
      SET name = ${name}, 
          contact_person = ${contact_person || null}, 
          email = ${email || null}, 
          phone = ${phone || null}, 
          address = ${address || null}, 
          company_name = ${company_name || null},
          gst_treatment = ${gst_treatment || null},
          source_of_supply = ${source_of_supply || null},
          pan = ${pan || null},
          currency_id = ${currency_id || null},
          mode_of_payment = ${mode_of_payment || null},
          amount = ${amount || null},
          quantity = ${quantity || null},
          updated_at = CURRENT_TIMESTAMP
      WHERE id = ${id}
      RETURNING *
    `;

    res.json({
      success: true,
      data: result[0]
    });
  } catch (error) {
    console.error('Update vendor error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to update vendor',
      error: error instanceof Error ? error.message : 'Unknown error'
    });
  }
});

app.delete('/api/vendors', async (req, res) => {
  try {
    if (!ensureDb(res)) return;

    const { id } = req.body;

    await sql`
      DELETE FROM vendors 
      WHERE id = ${id}
    `;

    res.json({
      success: true,
      message: 'Vendor deleted successfully'
    });
  } catch (error) {
    console.error('Delete vendor error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to delete vendor',
      error: error instanceof Error ? error.message : 'Unknown error'
    });
  }
});

// --- User Roles & Dashboard & Notifications (kept as before, with DB checks) ---

app.get('/api/user-roles/:userId', async (req, res) => {
  try {
    if (!ensureDb(res)) return;
    const { userId } = req.params;

    const roles = await sql`
      SELECT * FROM user_roles 
      WHERE user_id = ${userId}
    `;

    res.json({
      success: true,
      data: roles
    });
  } catch (error) {
    console.error('Get user roles error:', error);
    res.status(500).json({
      success: false,
      message: 'Internal server error'
    });
  }
});

app.post('/api/user-roles', async (req, res) => {
  try {
    if (!ensureDb(res)) return;

    const { user_id, role_type, can_create, can_read, can_update, can_delete } = req.body;

    const result = await sql`
      INSERT INTO user_roles (user_id, role_type, can_create, can_read, can_update, can_delete) 
      VALUES (${user_id}, ${role_type}, ${can_create || false}, ${can_read ?? true}, ${can_update || false}, ${can_delete || false})
      ON CONFLICT (user_id, role_type) 
      DO UPDATE SET 
        can_create = ${can_create || false},
        can_read = ${can_read ?? true},
        can_update = ${can_update || false},
        can_delete = ${can_delete || false},
        updated_at = CURRENT_TIMESTAMP
      RETURNING *
    `;

    res.json({
      success: true,
      data: result[0]
    });
  } catch (error) {
    console.error('Create/update user role error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to create/update user role',
      error: error instanceof Error ? error.message : 'Unknown error'
    });
  }
});

app.delete('/api/user-roles', async (req, res) => {
  try {
    if (!ensureDb(res)) return;
    const { id } = req.body;

    await sql`
      DELETE FROM user_roles 
      WHERE id = ${id}
    `;

    res.json({
      success: true,
      message: 'User role deleted successfully'
    });
  } catch (error) {
    console.error('Delete user role error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to delete user role',
      error: error instanceof Error ? error.message : 'Unknown error'
    });
  }
});

// Dashboard stats
app.get('/api/dashboard/stats', async (req, res) => {
  try {
    if (!ensureDb(res)) return;

    const totalLicenses = await sql`SELECT COUNT(*) as count FROM license_purchases`;
    const totalClients = await sql`SELECT COUNT(*) as count FROM clients`;
    const activeLicenses = await sql`SELECT COUNT(*) as count FROM license_purchases WHERE status = 'active'`;
    const expiredLicenses = await sql`SELECT COUNT(*) as count FROM license_purchases WHERE status = 'expired'`;

    res.json({
      success: true,
      data: {
        totalLicenses: parseInt(totalLicenses[0].count),
        totalClients: parseInt(totalClients[0].count),
        activeLicenses: parseInt(activeLicenses[0].count),
        expiredLicenses: parseInt(expiredLicenses[0].count)
      }
    });
  } catch (error) {
    console.error('Get dashboard stats error:', error);
    res.status(500).json({
      success: false,
      message: 'Internal server error'
    });
  }
});

// Notification Settings & Email sending (kept mostly as-is)
app.get('/api/notification-settings', async (req, res) => {
  try {
    if (!ensureDb(res)) return;

    const users = await sql`SELECT id FROM users LIMIT 1`;
    const user_id = users[0]?.id;

    if (!user_id) {
      return res.status(404).json({
        success: false,
        message: 'User not found'
      });
    }

    const settings = await sql`
      SELECT * FROM notification_settings 
      WHERE user_id = ${user_id}
      LIMIT 1
    `;

    if (settings.length === 0) {
      const defaultSettings = await sql`
        INSERT INTO notification_settings (
          user_id, 
          notify_45_days,
          notify_30_days, 
          notify_15_days, 
          notify_5_days, 
          notify_1_day, 
          notify_on_expiry,
          notify_post_expiry,
          email_enabled
        ) VALUES (
          ${user_id}, 
          true,
          true, 
          true, 
          true, 
          true, 
          true,
          true,
          true
        )
        RETURNING *
      `;

      return res.json({
        success: true,
        data: {
          email_notifications_enabled: defaultSettings[0].email_enabled,
          notification_days: [
            defaultSettings[0].notify_45_days ? 45 : null,
            defaultSettings[0].notify_30_days ? 30 : null,
            defaultSettings[0].notify_15_days ? 15 : null,
            defaultSettings[0].notify_5_days ? 5 : null,
            defaultSettings[0].notify_1_day ? 1 : null,
            defaultSettings[0].notify_on_expiry ? 0 : null
          ].filter((d: any) => d !== null),
          notification_time: '09:00',
          timezone: 'UTC'
        }
      });
    }

    const setting = settings[0];
    res.json({
      success: true,
      data: {
        email_notifications_enabled: setting.email_enabled,
        notification_days: [
          setting.notify_45_days ? 45 : null,
          setting.notify_30_days ? 30 : null,
          setting.notify_15_days ? 15 : null,
          setting.notify_5_days ? 5 : null,
          setting.notify_1_day ? 1 : null,
          setting.notify_on_expiry ? 0 : null
        ].filter((d: any) => d !== null),
        notification_time: '09:00',
        timezone: 'UTC'
      }
    });
  } catch (error) {
    console.error('Get notification settings error:', error);
    res.status(500).json({
      success: false,
      message: 'Internal server error'
    });
  }
});

app.post('/api/notification-settings', async (req, res) => {
  try {
    if (!ensureDb(res)) return;

    const { email_notifications_enabled, notification_days } = req.body;

    const users = await sql`SELECT id FROM users LIMIT 1`;
    const user_id = users[0]?.id;

    if (!user_id) {
      return res.status(404).json({
        success: false,
        message: 'User not found'
      });
    }

    const notify_45_days = notification_days?.includes(45) ?? true;
    const notify_30_days = notification_days?.includes(30) ?? true;
    const notify_15_days = notification_days?.includes(15) ?? true;
    const notify_5_days = notification_days?.includes(5) ?? true;
    const notify_1_day = notification_days?.includes(1) ?? true;
    const notify_on_expiry = notification_days?.includes(0) ?? true;

    const existingSettings = await sql`
      SELECT id FROM notification_settings 
      WHERE user_id = ${user_id}
      LIMIT 1
    `;

    if (existingSettings.length === 0) {
      await sql`
        INSERT INTO notification_settings (
          user_id, 
          notify_45_days,
          notify_30_days, 
          notify_15_days, 
          notify_5_days, 
          notify_1_day, 
          notify_on_expiry,
          notify_post_expiry,
          email_enabled
        ) VALUES (
          ${user_id}, 
          ${notify_45_days},
          ${notify_30_days}, 
          ${notify_15_days}, 
          ${notify_5_days}, 
          ${notify_1_day}, 
          ${notify_on_expiry},
          true,
          ${email_notifications_enabled ?? true}
        )
      `;
    } else {
      await sql`
        UPDATE notification_settings 
        SET 
          notify_45_days = ${notify_45_days},
          notify_30_days = ${notify_30_days},
          notify_15_days = ${notify_15_days},
          notify_5_days = ${notify_5_days},
          notify_1_day = ${notify_1_day},
          notify_on_expiry = ${notify_on_expiry},
          email_enabled = ${email_notifications_enabled ?? true},
          updated_at = CURRENT_TIMESTAMP
        WHERE user_id = ${user_id}
      `;
    }

    res.json({
      success: true,
      message: 'Notification settings updated successfully'
    });
  } catch (error) {
    console.error('Update notification settings error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to update notification settings',
      error: error instanceof Error ? error.message : 'Unknown error'
    });
  }
});

// Email notification helpers
async function sendExpiryEmail(recipientEmail: string, licenseInfo: any, daysUntilExpiry: number): Promise<boolean> {
  const xReplitToken = process.env.REPL_IDENTITY
    ? "repl " + process.env.REPL_IDENTITY
    : process.env.WEB_REPL_RENEWAL
      ? "depl " + process.env.WEB_REPL_RENEWAL
      : null;

  if (!xReplitToken) {
    console.error('No authentication token found for email sending');
    return false;
  }

  const subject = daysUntilExpiry === 0
    ? `License Expiring Today - ${licenseInfo.tool_name}`
    : daysUntilExpiry < 0
      ? `License Expired ${Math.abs(daysUntilExpiry)} days ago - ${licenseInfo.tool_name}`
      : `License Expiring in ${daysUntilExpiry} days - ${licenseInfo.tool_name}`;

  const expiryMessage = daysUntilExpiry === 0
    ? 'is expiring today'
    : daysUntilExpiry < 0
      ? `expired ${Math.abs(daysUntilExpiry)} days ago`
      : `will expire in ${daysUntilExpiry} days`;

  const text = `
License Expiry Notification

Dear User,

Your license for ${licenseInfo.tool_name} ${expiryMessage}.

License Details:
- Serial Number: ${licenseInfo.serial_no || 'N/A'}
- Tool: ${licenseInfo.tool_name}
- Client: ${licenseInfo.client_name || 'N/A'}
- Number of Users: ${licenseInfo.quantity || 'N/A'}
- Expiry Date: ${licenseInfo.expiration_date ? new Date(licenseInfo.expiration_date).toLocaleDateString() : 'N/A'}

Please take necessary action to renew this license.

Best regards,
License Management System
  `;

  try {
    const response = await fetch(
      "https://connectors.replit.com/api/v2/mailer/send",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X_REPLIT_TOKEN": xReplitToken,
        },
        body: JSON.stringify({
          to: recipientEmail,
          subject: subject,
          text: text
        }),
      }
    );

    if (!response.ok) {
      const error = await response.text();
      console.error('Failed to send email:', error);
      return false;
    } else {
      console.log(`✅ Email sent to ${recipientEmail} for license ${licenseInfo.serial_no}`);
      return true;
    }
  } catch (error) {
    console.error('Error sending email:', error);
    return false;
  }
}

app.post('/api/notifications/check-expiring-licenses', async (req, res) => {
  try {
    if (!ensureDb(res)) return;

    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const users = await sql`SELECT id FROM users LIMIT 1`;
    const user_id = users[0]?.id;

    if (!user_id) {
      return res.status(404).json({
        success: false,
        message: 'User not found'
      });
    }

    const settings = await sql`
      SELECT * FROM notification_settings 
      WHERE user_id = ${user_id}
      LIMIT 1
    `;

    if (settings.length === 0 || !settings[0].email_enabled) {
      return res.json({
        success: true,
        message: 'Email notifications are disabled',
        emailsSent: 0
      });
    }

    const notificationSettings = settings[0];
    const daysToCheck = [];

    if (notificationSettings.notify_45_days) daysToCheck.push(45);
    if (notificationSettings.notify_30_days) daysToCheck.push(30);
    if (notificationSettings.notify_15_days) daysToCheck.push(15);
    if (notificationSettings.notify_5_days) daysToCheck.push(5);
    if (notificationSettings.notify_1_day) daysToCheck.push(1);
    if (notificationSettings.notify_on_expiry) daysToCheck.push(0);

    const licenses = await sql`
      SELECT 
        lp.id,
        lp.serial_no,
        lp.expiry_date as expiration_date,
        lp.number_of_users as quantity,
        lp.client_id,
        t.name as tool_name,
        c.name as client_name,
        c.email as client_email
      FROM license_purchases lp
      LEFT JOIN tools t ON lp.tool_id = t.id
      LEFT JOIN clients c ON lp.client_id = c.id
      WHERE lp.status = 'active'
      ORDER BY lp.expiry_date ASC
    `;

    let emailsSent = 0;
    let emailsFailed = 0;

    const adminEmail = process.env.ADMIN_EMAIL || 'admin@example.com';

    if (!adminEmail || adminEmail === 'admin@example.com') {
      console.warn('⚠️  Admin email not configured. Set ADMIN_EMAIL environment variable.');
    }

    for (const license of licenses) {
      const expiryDate = new Date(license.expiration_date);
      expiryDate.setHours(0, 0, 0, 0);

      const daysUntilExpiry = Math.floor((expiryDate.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));

      if (daysToCheck.includes(daysUntilExpiry)) {
        const adminSent = await sendExpiryEmail(adminEmail, license, daysUntilExpiry);
        if (adminSent) emailsSent++; else emailsFailed++;

        if (license.client_email) {
          const clientSent = await sendExpiryEmail(license.client_email, license, daysUntilExpiry);
          if (clientSent) emailsSent++; else emailsFailed++;
        }
      }
    }

    res.json({
      success: true,
      message: `Checked ${licenses.length} licenses, sent ${emailsSent} emails${emailsFailed > 0 ? `, ${emailsFailed} failed` : ''}`,
      emailsSent: emailsSent,
      emailsFailed: emailsFailed
    });
  } catch (error) {
    console.error('Error checking expiring licenses:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to check expiring licenses',
      error: error instanceof Error ? error.message : 'Unknown error'
    });
  }
});

app.post('/api/notifications/send-test-email', async (req, res) => {
  try {
    const { email } = req.body;

    if (!email) {
      return res.status(400).json({
        success: false,
        message: 'Email address is required'
      });
    }

    const ok = await sendExpiryEmail(email, {
      serial_no: 'TEST-001',
      tool_name: 'Test Tool',
      client_name: 'Test Client',
      quantity: 5,
      expiration_date: new Date().toISOString()
    }, 0);

    if (!ok) {
      return res.status(500).json({
        success: false,
        message: 'Failed to send test email'
      });
    }

    res.json({
      success: true,
      message: `Test email sent to ${email}`
    });
  } catch (error) {
    console.error('Error sending test email:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to send test email',
      error: error instanceof Error ? error.message : 'Unknown error'
    });
  }
});

// start server
async function startServer() {
  try {
    await initDatabase();

    // Listen on '::' so both IPv6 (::1) and IPv4 (127.0.0.1) proxies can connect.
    app.listen(PORT, '::', () => {
      console.log(`🚀 Server running on http://0.0.0.0:${PORT}`);
      console.log(`📊 API endpoints available at http://0.0.0.0:${PORT}/api`);
      if (!dbAvailable) {
        console.warn('⚠️  DB is not available — database routes will return 503 until DATABASE_URL is configured.');
      }
    });
  } catch (error) {
    console.error('❌ Failed to start server:', error);
    process.exit(1);
  }
}

startServer();
