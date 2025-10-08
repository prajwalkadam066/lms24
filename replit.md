# Overview

LicenseHub is a comprehensive enterprise software license management system designed to help organizations track, monitor, and manage their software licenses efficiently. The application provides automated license expiry notifications, cost tracking in multiple currencies, client management, and detailed reporting capabilities. It serves as a centralized platform for managing software procurement, renewal cycles, and compliance tracking.

# Recent Changes

**October 8, 2025 - Currency Conversion Display Enhancement**
- Enhanced vendor amount display to prioritize Indian Rupees (INR) as primary currency
- Display format now shows:
  - Top: INR amount in bold, larger font with green highlight (primary/prominent display)
  - Bottom: Original currency amount in smaller gray text (reference only)
- Backend API enhancement: `/api/vendors` endpoint now includes automatic INR conversion
- Calculates and returns both `amount_inr` and formatted display strings (`amount_formatted`, `amount_inr_formatted`)
- Real-time currency conversion in vendor form showing live INR equivalent as user types
- Supports multiple currencies: USD ($), EUR (€), GBP (£), INR (₹)
- Exchange rates: USD=83, EUR=90, GBP=105 to INR
- Currency conversion only displays for non-INR currencies to avoid redundancy

**October 8, 2025 - Email Notification System Implementation**
- Implemented Replit Mail integration for automated license expiry notifications
- Added email sending functionality using Replit Mail connector API
- Created `/api/notifications/check-expiring-licenses` endpoint to check and send expiry notifications
- Email system sends to both admin (configurable via ADMIN_EMAIL env var) and client email addresses
- Notifications respect user settings: 45, 30, 15, 5, 1 day before expiry, and on expiry date
- Added "Check & Send Emails Now" button in Notification Settings for manual testing
- Implemented proper error tracking with emailsSent and emailsFailed counters
- Email authentication using REPL_IDENTITY or WEB_REPL_RENEWAL environment variables
- Created `src/utils/replitmail.ts` utility following Replit Mail blueprint pattern
- System warns operators when admin email is not configured (defaults to admin@example.com)
- Email content includes license details: serial number, tool name, client name, quantity, expiry date
- Added PUT endpoint for license updates at `/api/licenses/:id`
- ManageLicenseModal now properly uses Node.js API endpoints (fixed from .php references)

**October 8, 2025 - Enhanced Vendor Form with Additional Business Fields**
- Added comprehensive vendor information fields to support complete business transactions:
  - GST Treatment (dropdown: Registered Business Regular/Composition, Unregistered, Consumer, Overseas, SEZ)
  - Source of Supply (text input for location)
  - PAN (text input with automatic uppercase conversion and 10-character validation)
  - Currency (dropdown populated from currencies table)
  - Mode of Payment (dropdown: Cash, Cheque, Bank Transfer, Credit/Debit Card, UPI, Net Banking, Others)
  - Amount (numeric input with decimal support)
  - Quantity (numeric input for integer values)
- Implemented robust PAN validation:
  - Frontend: Auto-converts to uppercase, enforces 10-character maximum length
  - Backend: Validates PAN is exactly 10 uppercase characters before saving
  - Prevents invalid PAN data from being stored in database
- Updated vendors database table schema to include all new fields with proper data types
- Modified backend API endpoints (POST/PUT) to handle and validate all new vendor fields
- Form properly handles numeric values (parseFloat for amount, parseInt for quantity)
- All fields integrated with existing vendor create/edit functionality
- Currency dropdown dynamically loads available currencies from database
- Successfully tested vendor creation and validation with all fields

**October 8, 2025 - Vendor Form Update and Database Fix**
- Fixed "Failed to fetch vendors" error by creating the vendors table in the database
- Updated vendor form fields to match requirements:
  - Vendor Name (required)
  - Contact Person
  - Email Address
  - Phone Number
  - Company Name (replaced Website field)
  - Address
- Added missing PUT endpoint for updating vendors in backend API
- Updated all vendor-related components to use company_name instead of website
- Vendor form now properly saves and displays vendors on the Vendor page
- Both Add Vendor button in Vendors page and vendor creation in License form are fully functional

**October 8, 2025 - License Form Redesign with Direct Input**
- Redesigned multi-step license form to replace dropdown selects with direct input fields
- Step 1 now features:
  - Client Information section (optional): Name, Phone, Email input fields
  - Vendor Information section (required): Name, Contact Person, Email, Phone, Address, Website input fields
- Implemented automatic client/vendor creation when clicking Next:
  - Client and vendor records are automatically created in the database
  - New IDs are assigned and used when creating the license
  - Client creation only happens if client name is provided (optional)
  - Vendor creation is required (vendor name must be provided)
- Removed dependency on pre-existing client/vendor lists
- Streamlined user experience with direct data entry instead of dropdown selection
- Updated form validation to require vendor name instead of vendor selection
- Removed unused fetch functions and state variables for cleaner code

**October 7, 2025 - Multi-Step Form and Role Management Implementation**
- Implemented two-step license form workflow:
  - Step 1: Client Information (client, invoice number, tool details, costs, dates)
  - Step 2: Vendor Information (select existing vendor or create new)
- Added vendor management system with database table and API endpoints
- Implemented Role & Permission management in Settings:
  - User role assignment (Admin, Client, Vendor, Accounts, User)
  - CRUD permission controls for granular access management
- Enhanced form validation to require vendor selection before submission
- Added new backend API endpoints: /api/vendors, /api/user-roles
- Database schema updates: vendors table, user_roles table, vendor_id field in license_purchases

**October 7, 2025 - Project Import Migration Complete**
- Successfully migrated project from GitHub import to Replit environment
- Installed all Node.js dependencies (478 packages)
- Migrated from MySQL to PostgreSQL using Neon serverless database
- Created complete PostgreSQL schema with all tables and sample data
- Updated backend server to use @neondatabase/serverless driver
- Configured concurrent development workflow running both React frontend and Express backend
- Frontend (React/Vite) running on port 5000 with proper Replit proxy support
- Backend (Express) running on port 8000 connected to PostgreSQL database
- Added /api/auth/user endpoint for frontend session validation
- Successfully tested full-stack functionality: database connection, API endpoints working
- Application fully functional and accessible through Replit preview
- Login page rendering correctly with proper API integration

# User Preferences

Preferred communication style: Simple, everyday language.

# System Architecture

## Frontend Architecture
- **Framework**: React 18 with TypeScript for type safety and modern component patterns
- **Styling**: Tailwind CSS with custom dark mode support and responsive design
- **State Management**: React Hooks (useState, useEffect) with local component state
- **Routing**: React Router DOM for single-page application navigation
- **Build Tool**: Vite for fast development and optimized production builds
- **Component Structure**: Modular architecture with reusable components in `/components` and page-specific components in `/pages`

## Backend Architecture
- **Runtime**: Node.js with Express.js framework
- **Database Driver**: @neondatabase/serverless for PostgreSQL connectivity
- **Authentication**: Session-based authentication with local storage
- **API Design**: RESTful endpoints with CORS support for cross-origin requests
- **Database Connection**: Neon serverless PostgreSQL with direct SQL queries
- **Email Notifications**: Planned for future implementation

## Data Storage Solutions
- **Primary Database**: PostgreSQL (configured for Neon serverless)
- **Schema Management**: Drizzle migrations with type-safe schema definitions
- **Key Tables**:
  - `users`: User authentication and profile data
  - `license_purchases`: Core license tracking with expiry dates
  - `clients`: Customer/client management
  - `currencies`: Multi-currency support with exchange rates
  - `email_notifications`: Notification tracking and history
  - `notification_settings`: User-specific notification preferences

## Authentication & Authorization
- **Provider**: Supabase Auth with email/password authentication
- **Session Management**: JWT-based sessions with automatic refresh
- **Route Protection**: AuthWrapper component for protected routes
- **User Context**: Session state management across the application

## Notification System Architecture
- **Email Provider**: Replit Mail connector API (https://connectors.replit.com/api/v2/mailer/send)
- **Trigger Points**: 45, 30, 15, 5, 1, and 0 days before license expiry
- **Delivery Method**: Plain text email notifications with license details
- **Recipients**: Both admin (configurable via ADMIN_EMAIL env var) and client email addresses
- **Manual Trigger**: "Check & Send Emails Now" button in Notification Settings
- **Customization**: User-configurable notification schedule and email enablement
- **Tracking**: Separate counters for successful sends and failures
- **Authentication**: Uses REPL_IDENTITY or WEB_REPL_RENEWAL environment variables
- **Error Handling**: Proper tracking and reporting of email send failures

# External Dependencies

## Core Services
- **Supabase**: Backend-as-a-Service providing authentication, database, and edge functions
- **Neon Database**: Serverless PostgreSQL hosting with connection pooling
- **Drizzle ORM**: Type-safe database toolkit for schema management and queries

## Development & Build Tools
- **Vite**: Frontend build tool and development server
- **TypeScript**: Static type checking for both frontend and backend
- **ESLint**: Code linting with React and TypeScript configurations
- **Tailwind CSS**: Utility-first CSS framework with PostCSS processing

## Frontend Libraries
- **React Router DOM**: Client-side routing and navigation
- **Recharts**: Data visualization library for charts and graphs
- **Lucide React**: Icon library for consistent UI iconography
- **date-fns**: Date manipulation and formatting utilities

## Backend Dependencies
- **Express.js**: Web application framework for Node.js
- **CORS**: Cross-origin resource sharing middleware
- **WebSocket (ws)**: Real-time communication support for Neon database

## Email & Notification Infrastructure
- **Replit Mail Integration**: Official Replit email connector for reliable email delivery
- **Email Utility**: `src/utils/replitmail.ts` with TypeScript type safety using Zod schemas
- **Plain Text Templates**: Clear, formatted email content with license information
- **Configuration**: Admin email configurable via ADMIN_EMAIL environment variable
- **Testing Capability**: Built-in test email endpoint for verification

## Development Utilities
- **Concurrently**: Running multiple development processes simultaneously
- **tsx**: TypeScript execution for development workflow