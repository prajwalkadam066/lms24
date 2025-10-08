-- PostgreSQL Database Setup for LicenseHub
-- This schema is compatible with Neon serverless PostgreSQL

-- Drop tables if they exist (for clean setup)
DROP TABLE IF EXISTS license_usage_logs CASCADE;
DROP TABLE IF EXISTS notification_settings CASCADE;
DROP TABLE IF EXISTS email_notifications CASCADE;
DROP TABLE IF EXISTS license_allocations CASCADE;
DROP TABLE IF EXISTS license_purchases CASCADE;
DROP TABLE IF EXISTS tools CASCADE;
DROP TABLE IF EXISTS clients CASCADE;
DROP TABLE IF EXISTS currencies CASCADE;
DROP TABLE IF EXISTS users CASCADE;

-- Users table with PostgreSQL-compatible structure
CREATE TABLE users (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    email VARCHAR(255) NOT NULL UNIQUE,
    password VARCHAR(255) NOT NULL,
    role VARCHAR(20) NOT NULL DEFAULT 'user' CHECK (role IN ('admin', 'accounts', 'user')),
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX idx_users_email ON users(email);
CREATE INDEX idx_users_role ON users(role);

-- Clients table
CREATE TABLE clients (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL,
    name VARCHAR(255) NOT NULL,
    phone VARCHAR(50),
    email VARCHAR(255),
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE INDEX idx_clients_user_id ON clients(user_id);
CREATE INDEX idx_clients_name ON clients(name);

-- Currencies table
CREATE TABLE currencies (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    code VARCHAR(10) NOT NULL UNIQUE,
    name VARCHAR(100) NOT NULL,
    symbol VARCHAR(10) NOT NULL,
    exchange_rate_to_inr DECIMAL(10,4) NOT NULL DEFAULT 1.0000,
    is_default BOOLEAN DEFAULT FALSE,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX idx_currencies_code ON currencies(code);

-- Tools table
CREATE TABLE tools (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name VARCHAR(255) NOT NULL,
    description TEXT,
    vendor VARCHAR(255),
    cost_per_user DECIMAL(10,2) NOT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX idx_tools_name ON tools(name);
CREATE INDEX idx_tools_vendor ON tools(vendor);

-- License Purchases table
CREATE TABLE license_purchases (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    client_id UUID NOT NULL,
    tool_id UUID NOT NULL,
    user_id UUID NOT NULL,
    purchase_date DATE NOT NULL,
    expiry_date DATE NOT NULL,
    number_of_users INTEGER NOT NULL DEFAULT 1,
    cost_per_user DECIMAL(10,2) NOT NULL,
    total_cost DECIMAL(12,2) NOT NULL,
    currency_id UUID NOT NULL,
    status VARCHAR(20) DEFAULT 'active' CHECK (status IN ('active', 'expired', 'cancelled')),
    notes TEXT,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (client_id) REFERENCES clients(id) ON DELETE CASCADE,
    FOREIGN KEY (tool_id) REFERENCES tools(id) ON DELETE CASCADE,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (currency_id) REFERENCES currencies(id) ON DELETE CASCADE
);

CREATE INDEX idx_license_purchases_client_id ON license_purchases(client_id);
CREATE INDEX idx_license_purchases_tool_id ON license_purchases(tool_id);
CREATE INDEX idx_license_purchases_user_id ON license_purchases(user_id);
CREATE INDEX idx_license_purchases_status ON license_purchases(status);
CREATE INDEX idx_license_purchases_expiry_date ON license_purchases(expiry_date);

-- License Allocations table
CREATE TABLE license_allocations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    license_purchase_id UUID NOT NULL,
    user_email VARCHAR(255) NOT NULL,
    allocated_date DATE NOT NULL,
    status VARCHAR(20) DEFAULT 'active' CHECK (status IN ('active', 'inactive', 'revoked')),
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (license_purchase_id) REFERENCES license_purchases(id) ON DELETE CASCADE
);

CREATE INDEX idx_license_allocations_purchase_id ON license_allocations(license_purchase_id);
CREATE INDEX idx_license_allocations_user_email ON license_allocations(user_email);

-- Email Notifications table
CREATE TABLE email_notifications (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    license_purchase_id UUID NOT NULL,
    recipient_email VARCHAR(255) NOT NULL,
    subject VARCHAR(255) NOT NULL,
    message TEXT NOT NULL,
    sent_at TIMESTAMP,
    status VARCHAR(20) DEFAULT 'pending' CHECK (status IN ('pending', 'sent', 'failed')),
    error_message TEXT,
    notification_type VARCHAR(50) NOT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (license_purchase_id) REFERENCES license_purchases(id) ON DELETE CASCADE
);

CREATE INDEX idx_email_notifications_license_id ON email_notifications(license_purchase_id);
CREATE INDEX idx_email_notifications_status ON email_notifications(status);
CREATE INDEX idx_email_notifications_sent_at ON email_notifications(sent_at);

-- Notification Settings table
CREATE TABLE notification_settings (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL,
    notify_30_days BOOLEAN DEFAULT TRUE,
    notify_15_days BOOLEAN DEFAULT TRUE,
    notify_5_days BOOLEAN DEFAULT TRUE,
    notify_1_day BOOLEAN DEFAULT TRUE,
    notify_on_expiry BOOLEAN DEFAULT TRUE,
    notify_post_expiry BOOLEAN DEFAULT TRUE,
    email_enabled BOOLEAN DEFAULT TRUE,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE INDEX idx_notification_settings_user_id ON notification_settings(user_id);

-- License Usage Logs table
CREATE TABLE license_usage_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    license_purchase_id UUID NOT NULL,
    action VARCHAR(50) NOT NULL,
    performed_by UUID,
    details TEXT,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (license_purchase_id) REFERENCES license_purchases(id) ON DELETE CASCADE,
    FOREIGN KEY (performed_by) REFERENCES users(id) ON DELETE SET NULL
);

CREATE INDEX idx_license_usage_logs_purchase_id ON license_usage_logs(license_purchase_id);
CREATE INDEX idx_license_usage_logs_performed_by ON license_usage_logs(performed_by);

-- Insert default currencies
INSERT INTO currencies (code, name, symbol, exchange_rate_to_inr, is_default) VALUES
('INR', 'Indian Rupee', '₹', 1.0000, TRUE),
('USD', 'US Dollar', '$', 83.0000, FALSE),
('EUR', 'Euro', '€', 90.0000, FALSE),
('GBP', 'British Pound', '£', 105.0000, FALSE);

-- Insert default admin user (password: admin123)
INSERT INTO users (email, password, role) VALUES
('admin@example.com', 'admin123', 'admin');

-- Insert sample client
INSERT INTO clients (user_id, name, phone, email) 
SELECT id, 'Sample Client', '+1234567890', 'client@example.com' 
FROM users WHERE email = 'admin@example.com' LIMIT 1;

-- Insert sample tool
INSERT INTO tools (name, description, vendor, cost_per_user) VALUES
('Microsoft Office 365', 'Cloud-based productivity suite', 'Microsoft', 12.50);

-- Insert sample license purchase
INSERT INTO license_purchases (client_id, tool_id, user_id, purchase_date, expiry_date, number_of_users, cost_per_user, total_cost, currency_id, status)
SELECT 
    c.id,
    t.id,
    u.id,
    CURRENT_DATE,
    CURRENT_DATE + INTERVAL '365 days',
    10,
    12.50,
    125.00,
    cur.id,
    'active'
FROM clients c
CROSS JOIN tools t
CROSS JOIN users u
CROSS JOIN currencies cur
WHERE u.email = 'admin@example.com' 
AND cur.code = 'USD'
LIMIT 1;
